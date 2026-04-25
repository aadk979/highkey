const stripe = require('../config/stripe');
const paymentModel = require('../models/payment.model');
const orderModel = require('../models/order.model');
const stockService = require('./stock.service');
const { writeAuditLog } = require('./audit.service');
const { BadRequestError, NotFoundError } = require('../utils/errors');
const { AuditActorType, AuditEntityType, PaymentStatus, OrderStatus } = require('../constants/enums');
const logger = require('../config/logger');

/**
 * Handle checkout.session.completed — mark payment as paid, update order.
 */
async function handleCheckoutCompleted(session, tx) {
  logger.info({ sessionId: session.id, paymentIntent: session.payment_intent }, 'handleCheckoutCompleted — looking up payment by checkout session ID');
  const payment = await paymentModel.findByCheckoutSessionId(session.id);
  if (!payment) {
    logger.warn({ sessionId: session.id }, 'handleCheckoutCompleted — no payment found for checkout session');
    return null;
  }
  logger.info({ paymentId: payment.id, orderId: payment.orderId }, 'handleCheckoutCompleted — payment found, marking as paid');

  const piId = session.payment_intent;
  // SEC-031: Removed meaningless ternary (was `session.payment_intent ? null : null`)
  const chargeId = null; // Will be set by payment_intent.succeeded event

  await paymentModel.updateById(tx, payment.id, {
    status: PaymentStatus.PAID,
    stripePaymentIntentId: piId || null,
    stripeCustomerId: session.customer || null,
    amountReceivedCents: session.amount_total || payment.amountCents,
    checkoutCompletedAt: new Date(),
    paidAt: new Date(),
    rawLastPayload: session,
  });

  await orderModel.updateById(tx, payment.orderId, {
    paymentStatus: PaymentStatus.PAID,
    paidAt: new Date(),
  });

  return payment;
}

/**
 * SEC-019: Handle checkout.session.expired — restore stock for abandoned checkouts.
 *
 * When a Stripe Checkout Session expires (customer didn't complete payment),
 * mark the associated payment as cancelled and restore stock for the order items.
 * NOTE: Requires 'checkout.session.expired' event to be enabled in Stripe Dashboard webhook settings.
 */
async function handleCheckoutExpired(session, tx) {
  logger.info({ sessionId: session.id }, 'handleCheckoutExpired — processing expired checkout session');

  const payment = await paymentModel.findByCheckoutSessionId(session.id);
  if (!payment) {
    logger.warn({ sessionId: session.id }, 'handleCheckoutExpired — no payment found for checkout session');
    return null;
  }

  // Only process if payment is still pending
  if (payment.status !== PaymentStatus.PENDING) {
    logger.info({ paymentId: payment.id, status: payment.status }, 'handleCheckoutExpired — payment not pending, skipping');
    return payment;
  }

  // Mark payment as cancelled
  await paymentModel.updateById(tx, payment.id, {
    status: PaymentStatus.CANCELLED,
    cancelledAt: new Date(),
    rawLastPayload: session,
  });

  // Check if this order has any other pending/paid payments
  const orderPayments = await tx.payment.findMany({
    where: { orderId: payment.orderId },
  });
  const hasOtherActivePayment = orderPayments.some(
    (p) => p.id !== payment.id && [PaymentStatus.PENDING, PaymentStatus.PAID].includes(p.status)
  );

  // If no other active payments, cancel the order and restore stock
  if (!hasOtherActivePayment) {
    const order = await tx.order.findUnique({
      where: { id: payment.orderId },
      include: { items: true },
    });

    if (order && order.orderStatus === OrderStatus.RECEIVED && order.paymentStatus === PaymentStatus.PENDING) {
      // Restore stock
      await stockService.restoreStockForItems(tx, order.items);

      // Cancel the order
      await orderModel.updateById(tx, payment.orderId, {
        orderStatus: OrderStatus.CANCELLED,
        paymentStatus: PaymentStatus.CANCELLED,
        cancelledAt: new Date(),
      });

      logger.info({ orderId: payment.orderId }, 'handleCheckoutExpired — order cancelled and stock restored');
    }
  }

  return payment;
}

/**
 * Handle payment_intent.succeeded.
 */
async function handlePaymentIntentSucceeded(pi, tx) {
  logger.info({ paymentIntentId: pi.id }, 'handlePaymentIntentSucceeded — looking up payment by PI ID');
  let payment = await paymentModel.findByPaymentIntentId(pi.id);
  if (!payment) {
    // PI ID isn't stored during checkout — try to find via the checkout session
    logger.info({ paymentIntentId: pi.id }, 'handlePaymentIntentSucceeded — PI not found, looking up via Stripe checkout sessions');
    try {
      const sessions = await stripe.checkout.sessions.list({ payment_intent: pi.id, limit: 1 });
      if (sessions.data.length > 0) {
        const sessionId = sessions.data[0].id;
        logger.info({ paymentIntentId: pi.id, sessionId }, 'handlePaymentIntentSucceeded — found checkout session, looking up payment');
        payment = await paymentModel.findByCheckoutSessionId(sessionId);
      }
    } catch (lookupErr) {
      logger.error({ err: lookupErr, paymentIntentId: pi.id }, 'handlePaymentIntentSucceeded — failed to look up checkout session from Stripe');
    }
  }
  if (!payment) {
    logger.warn({ paymentIntentId: pi.id }, 'handlePaymentIntentSucceeded — no payment found for payment intent');
    return null;
  }
  logger.info({ paymentId: payment.id, orderId: payment.orderId }, 'handlePaymentIntentSucceeded — payment found, marking as paid');

  const chargeId = pi.latest_charge || null;

  await paymentModel.updateById(tx, payment.id, {
    status: PaymentStatus.PAID,
    stripePaymentIntentId: pi.id,
    stripeChargeId: chargeId,
    amountReceivedCents: pi.amount_received || pi.amount,
    paidAt: new Date(),
    rawLastPayload: pi,
  });

  await orderModel.updateById(tx, payment.orderId, {
    paymentStatus: PaymentStatus.PAID,
    paidAt: new Date(),
  });

  return payment;
}

/**
 * Handle payment_intent.payment_failed.
 */
async function handlePaymentIntentFailed(pi, tx) {
  const payment = await paymentModel.findByPaymentIntentId(pi.id);
  if (!payment) return null;

  await paymentModel.updateById(tx, payment.id, {
    status: PaymentStatus.FAILED,
    failedAt: new Date(),
    rawLastPayload: pi,
  });

  await orderModel.updateById(tx, payment.orderId, {
    paymentStatus: PaymentStatus.FAILED,
  });

  return payment;
}

/**
 * Handle payment_intent.canceled.
 */
async function handlePaymentIntentCanceled(pi, tx) {
  const payment = await paymentModel.findByPaymentIntentId(pi.id);
  if (!payment) return null;

  await paymentModel.updateById(tx, payment.id, {
    status: PaymentStatus.CANCELLED,
    cancelledAt: new Date(),
    rawLastPayload: pi,
  });

  await orderModel.updateById(tx, payment.orderId, {
    paymentStatus: PaymentStatus.CANCELLED,
  });

  return payment;
}

module.exports = {
  handleCheckoutCompleted,
  handleCheckoutExpired,
  handlePaymentIntentSucceeded,
  handlePaymentIntentFailed,
  handlePaymentIntentCanceled,
};
