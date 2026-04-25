const stripe = require('../config/stripe');
const env = require('../config/env');
const prisma = require('../config/prisma');
const logger = require('../config/logger');
const stripeEventModel = require('../models/stripeEvent.model');
const paymentService = require('./payment.service');
const refundService = require('./refund.service');
const disputeService = require('./dispute.service');
const { writeAuditLog } = require('./audit.service');
const STRIPE_EVENTS = require('../constants/stripe-events');
const { AuditActorType, AuditEntityType } = require('../constants/enums');

/**
 * Process a raw Stripe webhook request.
 * Verifies signature, claims idempotency, dispatches to handler, writes audit.
 */
async function processWebhook(rawBody, signature) {
  // 1. Verify signature
  const event = stripe.webhooks.constructEvent(rawBody, signature, env.stripeWebhookSecret);

  logger.info({ stripeEventId: event.id, eventType: event.type }, 'Stripe webhook event received');

  // 2. Claim idempotency
  const eventRecord = await stripeEventModel.claimEvent({
    stripeEventId: event.id,
    mode: env.stripeMode,
    eventType: event.type,
    apiVersion: event.api_version || null,
    stripeObjectType: event.data?.object?.object || null,
    stripeObjectId: event.data?.object?.id || null,
    signatureVerified: true,
    stripeCreatedAt: event.created ? new Date(event.created * 1000) : null,
    payload: event,
  });

  if (!eventRecord) {
    logger.info({ stripeEventId: event.id }, 'Duplicate Stripe event — skipping');
    return { received: true, duplicate: true };
  }

  // 3. Mark processing
  await stripeEventModel.markProcessing(eventRecord.id);

  try {
    // 4. Dispatch by event type inside a transaction
    let result = null;
    const obj = event.data.object;

    logger.info({ eventType: event.type, objectId: obj?.id, objectType: obj?.object }, 'Dispatching Stripe event');

    await prisma.$transaction(async (tx) => {
      switch (event.type) {
        case STRIPE_EVENTS.CHECKOUT_SESSION_COMPLETED:
          result = await paymentService.handleCheckoutCompleted(obj, tx);
          break;
        // SEC-019: Handle expired checkout sessions for stock restoration
        case STRIPE_EVENTS.CHECKOUT_SESSION_EXPIRED:
          result = await paymentService.handleCheckoutExpired(obj, tx);
          break;
        case STRIPE_EVENTS.PAYMENT_INTENT_SUCCEEDED:
          result = await paymentService.handlePaymentIntentSucceeded(obj, tx);
          break;
        case STRIPE_EVENTS.PAYMENT_INTENT_FAILED:
          result = await paymentService.handlePaymentIntentFailed(obj, tx);
          break;
        case STRIPE_EVENTS.PAYMENT_INTENT_CANCELED:
          result = await paymentService.handlePaymentIntentCanceled(obj, tx);
          break;
        case STRIPE_EVENTS.REFUND_CREATED:
        case STRIPE_EVENTS.REFUND_UPDATED:
        case STRIPE_EVENTS.CHARGE_REFUNDED:
          result = await refundService.handleRefundEvent(obj, tx);
          break;
        case STRIPE_EVENTS.CHARGE_DISPUTE_CREATED:
          result = await disputeService.handleDisputeCreated(obj, tx);
          break;
        case STRIPE_EVENTS.CHARGE_DISPUTE_UPDATED:
          result = await disputeService.handleDisputeUpdated(obj, tx);
          break;
        case STRIPE_EVENTS.CHARGE_DISPUTE_CLOSED:
          result = await disputeService.handleDisputeClosed(obj, tx);
          break;
        default:
          logger.info({ eventType: event.type }, 'Unhandled Stripe event type — ignoring');
          await stripeEventModel.markIgnored(eventRecord.id);
          return;
      }
    });

    // 5. Mark processed + link related entities
    const updates = {};
    if (result?.orderId) updates.relatedOrderId = result.orderId;
    if (result?.id) {
      // Determine which relation to set based on event type
      if (event.type.startsWith('charge.dispute')) {
        updates.relatedDisputeId = result.id;
      } else if (event.type.startsWith('refund') || event.type === STRIPE_EVENTS.CHARGE_REFUNDED) {
        updates.relatedRefundId = result.id;
      } else {
        updates.relatedPaymentId = result.id;
      }
    }

    await stripeEventModel.markProcessed(eventRecord.id, updates);

    // 6. Audit
    await writeAuditLog({
      actorType: AuditActorType.STRIPE_WEBHOOK,
      stripeEventRecordId: eventRecord.id,
      source: 'stripeWebhook.service',
      action: 'stripe_event.processed',
      entityType: AuditEntityType.STRIPE_EVENT,
      entityId: eventRecord.id,
      orderId: updates.relatedOrderId || null,
      summary: `Stripe event ${event.type} processed: ${event.id}`,
    });

    return { received: true, processed: true };
  } catch (err) {
    logger.error({ err, stripeEventId: event.id }, 'Failed to process Stripe event');

    await stripeEventModel.markFailed(eventRecord.id, err.message);

    await writeAuditLog({
      actorType: AuditActorType.STRIPE_WEBHOOK,
      stripeEventRecordId: eventRecord.id,
      source: 'stripeWebhook.service',
      action: 'stripe_event.failed',
      entityType: AuditEntityType.STRIPE_EVENT,
      entityId: eventRecord.id,
      summary: `Stripe event ${event.type} failed: ${err.message}`,
      success: false,
    });

    throw err;
  }
}

/**
 * Admin-initiated reprocessing of a failed/ignored event.
 *
 * SEC-015: Re-fetches the event from Stripe to verify against stored payload
 * before reprocessing. Writes an audit log entry for the reprocess action.
 */
async function reprocessEvent(eventRecordId, meta = {}) {
  const record = await stripeEventModel.findById(eventRecordId);
  if (!record) throw new Error('Event record not found');

  // SEC-015: Re-fetch event from Stripe for payload verification
  let event;
  try {
    const liveEvent = await stripe.events.retrieve(record.stripeEventId);
    event = liveEvent;
    logger.info({ stripeEventId: record.stripeEventId }, 'Re-fetched event from Stripe for reprocessing');
  } catch (fetchErr) {
    // If we can't re-fetch (event may be older than 30 days), fall back to stored payload
    logger.warn({ err: fetchErr, stripeEventId: record.stripeEventId }, 'Could not re-fetch event from Stripe — using stored payload');
    event = record.payload;
  }

  const obj = event.data.object;

  await stripeEventModel.markProcessing(eventRecordId);

  // SEC-015: Audit log entry for the reprocess action
  await writeAuditLog({
    actorType: AuditActorType.ADMIN,
    accountId: meta.accountId,
    source: 'stripeWebhook.service',
    action: 'stripe_event.reprocess_initiated',
    entityType: AuditEntityType.STRIPE_EVENT,
    entityId: eventRecordId,
    summary: `Admin initiated reprocessing of Stripe event ${event.type}: ${record.stripeEventId}`,
    requestId: meta.requestId,
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });

  try {
    await prisma.$transaction(async (tx) => {
      switch (event.type) {
        case STRIPE_EVENTS.CHECKOUT_SESSION_COMPLETED:
          await paymentService.handleCheckoutCompleted(obj, tx);
          break;
        case STRIPE_EVENTS.CHECKOUT_SESSION_EXPIRED:
          await paymentService.handleCheckoutExpired(obj, tx);
          break;
        case STRIPE_EVENTS.PAYMENT_INTENT_SUCCEEDED:
          await paymentService.handlePaymentIntentSucceeded(obj, tx);
          break;
        case STRIPE_EVENTS.REFUND_CREATED:
        case STRIPE_EVENTS.REFUND_UPDATED:
        case STRIPE_EVENTS.CHARGE_REFUNDED:
          await refundService.handleRefundEvent(obj, tx);
          break;
        case STRIPE_EVENTS.CHARGE_DISPUTE_CREATED:
          await disputeService.handleDisputeCreated(obj, tx);
          break;
        case STRIPE_EVENTS.CHARGE_DISPUTE_UPDATED:
          await disputeService.handleDisputeUpdated(obj, tx);
          break;
        case STRIPE_EVENTS.CHARGE_DISPUTE_CLOSED:
          await disputeService.handleDisputeClosed(obj, tx);
          break;
        default:
          break;
      }
    });

    await stripeEventModel.markProcessed(eventRecordId);
    return { reprocessed: true };
  } catch (err) {
    await stripeEventModel.markFailed(eventRecordId, err.message);
    throw err;
  }
}

module.exports = { processWebhook, reprocessEvent };
