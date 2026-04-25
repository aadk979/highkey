const stripe = require('../config/stripe');
const paymentModel = require('../models/payment.model');
const paymentRefundModel = require('../models/paymentRefund.model');
const orderModel = require('../models/order.model');
const { writeAuditLog } = require('./audit.service');
const { BadRequestError, NotFoundError } = require('../utils/errors');
const { AuditActorType, AuditEntityType, PaymentStatus } = require('../constants/enums');
const { randomUUID } = require('crypto');

/**
 * Admin-initiated refund. Calls Stripe API, placeholder record created.
 * Final state comes from webhook events.
 */
async function createRefund(orderId, { amountCents, full, reason, note }, meta = {}) {
  const order = await orderModel.findById(orderId);
  if (!order) throw new NotFoundError('Order not found');

  // Find the paid payment
  const payments = order.payments.filter((p) => p.status === PaymentStatus.PAID);
  if (payments.length === 0) throw new BadRequestError('No paid payment found for this order');
  const payment = payments[0];

  // SEC-017: Guard against null stripePaymentIntentId before calling Stripe
  if (!payment.stripePaymentIntentId) {
    throw new BadRequestError('Cannot refund: payment has no associated Stripe Payment Intent');
  }

  // Determine refund amount
  const maxRefundable = payment.amountReceivedCents - payment.amountRefundedCents;
  let refundAmount;
  if (full) {
    refundAmount = maxRefundable;
  } else if (amountCents) {
    if (amountCents > maxRefundable) {
      throw new BadRequestError(`Refund amount exceeds refundable balance: max ${maxRefundable} cents`);
    }
    refundAmount = amountCents;
  } else {
    throw new BadRequestError('Specify amountCents or full: true');
  }

  // Create Stripe refund with idempotency key
  const idempotencyKey = `refund-${orderId}-${randomUUID()}`;
  const stripeRefund = await stripe.refunds.create(
    {
      payment_intent: payment.stripePaymentIntentId,
      amount: refundAmount,
      reason: reason || 'requested_by_customer',
    },
    { idempotencyKey }
  );

  await writeAuditLog({
    actorType: AuditActorType.ADMIN,
    accountId: meta.accountId,
    source: 'refund.service',
    action: 'payment.refund_requested',
    entityType: AuditEntityType.PAYMENT,
    entityId: payment.id,
    orderId,
    summary: `Refund of ${refundAmount} cents requested for order #${order.orderNumber}`,
    metadata: { stripeRefundId: stripeRefund.id, note },
    requestId: meta.requestId,
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });

  return { message: 'Refund requested', orderId, stripeRefundId: stripeRefund.id };
}

/**
 * Handle refund webhook events (refund.created / refund.updated / charge.refunded).
 *
 * SEC-013: Uses atomic Prisma increment for amountRefundedCents to prevent
 * race conditions when multiple refund webhooks fire concurrently for the same payment.
 */
async function handleRefundEvent(refundObj, tx) {
  // Find payment by charge ID or payment intent
  let payment;
  if (refundObj.charge) {
    payment = await paymentModel.findByChargeId(refundObj.charge);
  }
  if (!payment && refundObj.payment_intent) {
    payment = await paymentModel.findByPaymentIntentId(refundObj.payment_intent);
  }
  if (!payment) return null;

  // Upsert refund record
  const refundRecord = await paymentRefundModel.upsertByStripeRefundId(refundObj.id, {
    paymentId: payment.id,
    orderId: payment.orderId,
    amountCents: refundObj.amount,
    currencyCode: (refundObj.currency || 'sgd').toUpperCase(),
    status: refundObj.status,
    reason: refundObj.reason || null,
    failureReason: refundObj.failure_reason || null,
    refundedAt: refundObj.status === 'succeeded' ? new Date() : null,
    rawPayload: refundObj,
  });

  // Update payment totals using atomic increment
  if (refundObj.status === 'succeeded') {
    // SEC-013: Read payment INSIDE the transaction for consistency, then use atomic increment
    const freshPayment = await tx.payment.findUnique({ where: { id: payment.id } });
    if (!freshPayment) return refundRecord;

    const newRefundedTotal = (freshPayment.amountRefundedCents || 0) + refundObj.amount;
    const isFullRefund = newRefundedTotal >= freshPayment.amountReceivedCents;

    await tx.payment.update({
      where: { id: payment.id },
      data: {
        amountRefundedCents: { increment: refundObj.amount },
        status: isFullRefund ? PaymentStatus.REFUNDED : PaymentStatus.PARTIALLY_REFUNDED,
      },
    });

    await orderModel.updateById(tx, payment.orderId, {
      refundedAmountCents: { increment: refundObj.amount },
      paymentStatus: isFullRefund ? PaymentStatus.REFUNDED : PaymentStatus.PARTIALLY_REFUNDED,
      ...(isFullRefund && { refundedAt: new Date(), orderStatus: 'refunded' }),
    });
  }

  return refundRecord;
}

module.exports = { createRefund, handleRefundEvent };
