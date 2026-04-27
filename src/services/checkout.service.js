const prisma = require('../config/prisma');
const orderModel = require('../models/order.model');
const paymentModel = require('../models/payment.model');
const pricingService = require('./pricing.service');
const stockService = require('./stock.service');
const promotionService = require('./promotion.service');
const { writeAuditLog } = require('./audit.service');
const stripe = require('../config/stripe');
const env = require('../config/env');
const { generatePublicToken } = require('../utils/tokens');
const { normalizePhone, normalizeCountryCode } = require('../utils/phone');
const { BadRequestError } = require('../utils/errors');
const { AuditActorType, AuditEntityType, FulfillmentMethod, PaymentStatus } = require('../constants/enums');
const logger = require('../config/logger');

/**
 * Build a quote without creating an order.
 */
async function buildQuote(payload) {
  const quote = await pricingService.buildQuote(payload);
  return {
    currencyCode: quote.currencyCode,
    items: quote.items.map((i) => ({
      productId: i.productId,
      name: i.name,
      quantity: i.quantity,
      unitPriceCents: i.unitPriceCents,
      discountCents: i.discountCents,
      lineTotalCents: i.lineTotalCents,
    })),
    subtotalCents: quote.subtotalCents,
    discountTotalCents: quote.discountTotalCents,
    taxTotalCents: quote.taxTotalCents,
    shippingTotalCents: quote.shippingTotalCents,
    grandTotalCents: quote.grandTotalCents,
    promotion: quote.promotionResult,
  };
}

/**
 * Create order + items + payment + Stripe Checkout Session.
 *
 * SEC-002: Stripe session creation is now OUTSIDE the DB transaction
 * to prevent orphaned Stripe sessions on DB rollback.
 *
 * SEC-004: Promotion phone-limit is re-validated inside the transaction
 * to prevent TOCTOU race on concurrent checkout requests.
 */
async function createSession(payload, meta = {}) {
  const quote = await pricingService.buildQuote(payload);
  const { customer, fulfillment, customizationMeta } = payload;

  // Validate fulfillment
  if (fulfillment.method === FulfillmentMethod.SELF_COLLECT && !fulfillment.collectionLocationId) {
    throw new BadRequestError('Collection location is required for self-collect orders');
  }
  if (fulfillment.method === FulfillmentMethod.DELIVERY && !fulfillment.deliveryAddress) {
    throw new BadRequestError('Delivery address is required for delivery orders');
  }

  const publicToken = generatePublicToken();
  const normalizedPhone = normalizePhone(customer.phone);
  const normalizedCode = normalizeCountryCode(customer.countryCode);

  // ── SEC-002: DB-only transaction — no external API calls inside ──
  const { order, payment } = await prisma.$transaction(async (tx) => {
    // SEC-004: Re-validate promotion phone-limit inside the transaction
    // This narrows the TOCTOU window because the count query runs under
    // the transaction's READ COMMITTED snapshot.
    if (quote.promotionResult.applied && quote.promotionResult.id && payload.promotionId) {
      const promoRecheck = await promotionService.resolveForCheckoutInTx(
        tx,
        payload.promotionId,
        {
          productIds: payload.items.map((i) => i.productId),
          countryCode: customer.countryCode,
          phone: customer.phone,
        }
      );
      if (!promoRecheck.applied) {
        throw new BadRequestError(promoRecheck.reason || 'Promotion no longer valid');
      }
    }

    // Create order
    const order = await orderModel.createOrder(tx, {
      publicToken,
      customerName: customer.name,
      customerEmail: customer.email,
      countryCode: normalizedCode,
      customerPhone: normalizedPhone,
      fulfillmentMethod: fulfillment.method,
      deliveryAddress: fulfillment.deliveryAddress || null,
      collectionLocationId: fulfillment.collectionLocationId || null,
      subtotalCents: quote.subtotalCents,
      discountTotalCents: quote.discountTotalCents,
      taxTotalCents: quote.taxTotalCents,
      shippingTotalCents: quote.shippingTotalCents,
      grandTotalCents: quote.grandTotalCents,
      currencyCode: quote.currencyCode,
      promotionId: quote.promotionResult.applied ? quote.promotionResult.id : null,
      customizationMeta: customizationMeta || null,
      customerNote: payload.customerNote || null,
    });

    // Create order items
    const itemRows = quote.items.map((item) => ({
      orderId: order.id,
      productId: item.productId,
      appliedPromotionId: item.appliedPromotionId,
      snapshotName: item.name,
      snapshotSlug: item.slug,
      quantity: item.quantity,
      unitPriceCents: item.unitPriceCents,
      discountCents: item.discountCents,
      lineTotalCents: item.lineTotalCents,
    }));
    await orderModel.createOrderItems(tx, itemRows);

    // Decrement stock (SEC-001: uses atomic updateMany with gte guard)
    await stockService.decrementStockForItems(tx, quote.items);

    // Create pending payment
    const payment = await paymentModel.createPending(tx, {
      orderId: order.id,
      amountCents: quote.grandTotalCents,
      currencyCode: quote.currencyCode,
      mode: env.stripeMode,
    });

    return { order, payment };
  });

  // ── SEC-002: Stripe session creation OUTSIDE the transaction ──
  let session;
  try {
    session = await stripe.checkout.sessions.create({
      mode: 'payment',
      payment_method_types: ["paynow", "grabpay", "card" ],
      client_reference_id: order.id,
      customer_email: order.customerEmail,
      line_items: quote.stripeLineItems,
      success_url: `${env.frontendSuccessUrl}?order=${order.publicToken}`,
      cancel_url: `${env.frontendCancelUrl}?order=${order.publicToken}`,
      metadata: {
        orderId: order.id,
        paymentId: payment.id,
      },
    });
  } catch (stripeErr) {
    // Stripe session creation failed — log and re-throw.
    // The order + payment exist in DB but have no Stripe session.
    // The admin can retry via generatePaymentLink.
    logger.error({ err: stripeErr, orderId: order.id }, 'Stripe checkout session creation failed after order creation');
    throw stripeErr;
  }

  // Attach the Stripe session ID to the payment record
  try {
    await paymentModel.attachCheckoutSession(prisma, payment.id, session.id);
  } catch (attachErr) {
    // Attempt to expire the orphaned Stripe session
    logger.error({ err: attachErr, orderId: order.id, sessionId: session.id }, 'Failed to attach Stripe session to payment — expiring orphaned session');
    try {
      await stripe.checkout.sessions.expire(session.id);
    } catch (expireErr) {
      logger.error({ err: expireErr, sessionId: session.id }, 'Failed to expire orphaned Stripe session');
    }
    throw attachErr;
  }

  // Audit logs AFTER transaction commits (order now exists in DB, so FK is valid)
  await writeAuditLog({
    actorType: AuditActorType.SYSTEM,
    source: 'checkout.service',
    action: 'order.created',
    entityType: AuditEntityType.ORDER,
    entityId: order.id,
    orderId: order.id,
    summary: `Order #${order.orderNumber} created via checkout`,
    afterData: { orderId: order.id, grandTotalCents: quote.grandTotalCents },
    requestId: meta.requestId,
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });

  await writeAuditLog({
    actorType: AuditActorType.SYSTEM,
    source: 'checkout.service',
    action: 'payment.checkout_session_created',
    entityType: AuditEntityType.PAYMENT,
    entityId: payment.id,
    orderId: order.id,
    summary: `Stripe checkout session created for order #${order.orderNumber}`,
    requestId: meta.requestId,
  });

  return {
    orderId: order.id,
    orderNumber: order.orderNumber,
    publicToken: order.publicToken,
    checkoutUrl: session.url,
  };
}

/**
 * Generate a new Stripe Checkout Session for an existing unpaid order.
 * Used by admins to send a payment link to the customer.
 *
 * SEC-003: Expires all existing pending Stripe sessions before creating a new one.
 * SEC-010: Fixes line-item discount formula to avoid rounding discrepancies.
 * SEC-016: Cleans up orphaned payment records if Stripe call fails.
 */
async function generatePaymentLink(orderId, meta = {}) {
  const order = await orderModel.findById(orderId);
  if (!order) throw new BadRequestError('Order not found');

  // Only allow for unpaid orders
  const unpaidStatuses = ['pending', 'failed', 'cancelled'];
  if (!unpaidStatuses.includes(order.paymentStatus)) {
    throw new BadRequestError(`Cannot generate payment link — order payment status is "${order.paymentStatus}"`);
  }

  // ── SEC-003: Expire all existing pending Stripe checkout sessions ──
  const pendingPayments = order.payments.filter(
    (p) => p.status === PaymentStatus.PENDING && p.stripeCheckoutSessionId
  );
  for (const pp of pendingPayments) {
    try {
      await stripe.checkout.sessions.expire(pp.stripeCheckoutSessionId);
      logger.info({ sessionId: pp.stripeCheckoutSessionId, paymentId: pp.id }, 'Expired old pending Stripe checkout session');
    } catch (expireErr) {
      // Session may already be expired/completed — log and continue
      logger.warn({ err: expireErr, sessionId: pp.stripeCheckoutSessionId }, 'Could not expire old Stripe session (may already be expired)');
    }
    // Cancel the orphaned pending payment record
    await paymentModel.updateById(null, pp.id, { status: PaymentStatus.CANCELLED, cancelledAt: new Date() });
  }

  // ── SEC-010: Use lineTotalCents / quantity for per-unit Stripe amount ──
  // This avoids the incorrect formula that split the total line discount
  // back into per-unit amounts using unitPriceCents - round(discountCents/qty).
  const lineItems = order.items.map((item) => ({
    price_data: {
      currency: order.currencyCode.toLowerCase(),
      product_data: { name: item.snapshotName },
      unit_amount: Math.round(item.lineTotalCents / item.quantity),
    },
    quantity: item.quantity,
  }));

  // Add shipping as a line item if applicable
  if (order.shippingTotalCents > 0) {
    lineItems.push({
      price_data: {
        currency: order.currencyCode.toLowerCase(),
        product_data: { name: 'Shipping' },
        unit_amount: order.shippingTotalCents,
      },
      quantity: 1,
    });
  }

  // ── SEC-016: Create payment record, then Stripe session, with cleanup on failure ──
  const payment = await paymentModel.createPending(prisma, {
    orderId: order.id,
    amountCents: order.grandTotalCents,
    currencyCode: order.currencyCode,
    mode: env.stripeMode,
  });

  let session;
  try {
    session = await stripe.checkout.sessions.create({
      mode: 'payment',
      client_reference_id: order.id,
      customer_email: order.customerEmail,
      line_items: lineItems,
      success_url: `${env.frontendSuccessUrl}?order=${order.publicToken}`,
      cancel_url: `${env.frontendCancelUrl}?order=${order.publicToken}`,
      metadata: {
        orderId: order.id,
        paymentId: payment.id,
      },
    });
  } catch (stripeErr) {
    // Clean up orphaned payment record on Stripe failure
    logger.error({ err: stripeErr, orderId: order.id, paymentId: payment.id }, 'Stripe session creation failed — cleaning up orphaned payment');
    await paymentModel.updateById(null, payment.id, { status: PaymentStatus.FAILED, failedAt: new Date() });
    throw stripeErr;
  }

  try {
    await paymentModel.attachCheckoutSession(prisma, payment.id, session.id);
  } catch (attachErr) {
    logger.error({ err: attachErr, paymentId: payment.id, sessionId: session.id }, 'Failed to attach session — expiring orphaned Stripe session');
    try { await stripe.checkout.sessions.expire(session.id); } catch (_) { /* best effort */ }
    await paymentModel.updateById(null, payment.id, { status: PaymentStatus.FAILED, failedAt: new Date() });
    throw attachErr;
  }

  await writeAuditLog({
    actorType: AuditActorType.ADMIN,
    accountId: meta.accountId,
    source: 'checkout.service',
    action: 'payment.payment_link_generated',
    entityType: AuditEntityType.PAYMENT,
    entityId: payment.id,
    orderId: order.id,
    summary: `Payment link generated for order #${order.orderNumber}`,
    requestId: meta.requestId,
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });

  return {
    orderId: order.id,
    orderNumber: order.orderNumber,
    paymentId: payment.id,
    checkoutUrl: session.url,
  };
}

module.exports = { buildQuote, createSession, generatePaymentLink };
