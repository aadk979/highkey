/**
 * Stripe event types the webhook handler processes.
 */
const STRIPE_EVENTS = Object.freeze({
  CHECKOUT_SESSION_COMPLETED: 'checkout.session.completed',
  // SEC-019: Handle expired checkout sessions for stock restoration
  CHECKOUT_SESSION_EXPIRED: 'checkout.session.expired',
  PAYMENT_INTENT_SUCCEEDED: 'payment_intent.succeeded',
  PAYMENT_INTENT_FAILED: 'payment_intent.payment_failed',
  PAYMENT_INTENT_CANCELED: 'payment_intent.canceled',
  REFUND_CREATED: 'refund.created',
  REFUND_UPDATED: 'refund.updated',
  CHARGE_REFUNDED: 'charge.refunded',
  CHARGE_DISPUTE_CREATED: 'charge.dispute.created',
  CHARGE_DISPUTE_UPDATED: 'charge.dispute.updated',
  CHARGE_DISPUTE_CLOSED: 'charge.dispute.closed',
});

module.exports = STRIPE_EVENTS;
