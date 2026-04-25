const paymentModel = require('../models/payment.model');
const paymentDisputeModel = require('../models/paymentDispute.model');
const orderModel = require('../models/order.model');
const { PaymentStatus, OrderStatus } = require('../constants/enums');

/**
 * Handle charge.dispute.created.
 */
async function handleDisputeCreated(dispute, tx) {
  const payment = await paymentModel.findByChargeId(dispute.charge);
  if (!payment) return null;

  const disputeRecord = await paymentDisputeModel.upsertByStripeDisputeId(dispute.id, {
    paymentId: payment.id,
    orderId: payment.orderId,
    amountCents: dispute.amount,
    currencyCode: (dispute.currency || 'sgd').toUpperCase(),
    reason: dispute.reason || null,
    status: dispute.status,
    dueBy: dispute.evidence_details?.due_by ? new Date(dispute.evidence_details.due_by * 1000) : null,
    rawPayload: dispute,
  });

  await paymentModel.updateById(tx, payment.id, { status: PaymentStatus.DISPUTED });

  await orderModel.updateById(tx, payment.orderId, {
    orderStatus: OrderStatus.DISPUTED,
    paymentStatus: PaymentStatus.DISPUTED,
    disputeReason: dispute.reason || null,
    disputeStatus: dispute.status,
    disputeDueBy: disputeRecord.dueBy,
    disputedAt: new Date(),
  });

  return disputeRecord;
}

/**
 * Handle charge.dispute.updated.
 */
async function handleDisputeUpdated(dispute, tx) {
  const payment = await paymentModel.findByChargeId(dispute.charge);
  if (!payment) return null;

  const disputeRecord = await paymentDisputeModel.upsertByStripeDisputeId(dispute.id, {
    paymentId: payment.id,
    orderId: payment.orderId,
    amountCents: dispute.amount,
    currencyCode: (dispute.currency || 'sgd').toUpperCase(),
    reason: dispute.reason || null,
    status: dispute.status,
    dueBy: dispute.evidence_details?.due_by ? new Date(dispute.evidence_details.due_by * 1000) : null,
    evidenceSubmittedAt: dispute.evidence_details?.submission_count > 0 ? new Date() : null,
    rawPayload: dispute,
  });

  await orderModel.updateById(tx, payment.orderId, {
    disputeStatus: dispute.status,
  });

  return disputeRecord;
}

/**
 * Handle charge.dispute.closed.
 */
async function handleDisputeClosed(dispute, tx) {
  const payment = await paymentModel.findByChargeId(dispute.charge);
  if (!payment) return null;

  const isWon = dispute.status === 'won';
  const isLost = dispute.status === 'lost';

  const updateData = {
    paymentId: payment.id,
    orderId: payment.orderId,
    amountCents: dispute.amount,
    currencyCode: (dispute.currency || 'sgd').toUpperCase(),
    reason: dispute.reason || null,
    status: dispute.status,
    rawPayload: dispute,
  };

  if (isWon) updateData.wonAt = new Date();
  if (isLost) updateData.lostAt = new Date();

  const disputeRecord = await paymentDisputeModel.upsertByStripeDisputeId(dispute.id, updateData);

  const paymentStatus = isWon ? PaymentStatus.DISPUTED_WON : isLost ? PaymentStatus.DISPUTED_LOST : PaymentStatus.DISPUTED;

  await paymentModel.updateById(tx, payment.id, { status: paymentStatus });
  await orderModel.updateById(tx, payment.orderId, {
    paymentStatus,
    disputeStatus: dispute.status,
    disputeResolvedAt: new Date(),
  });

  return disputeRecord;
}

module.exports = { handleDisputeCreated, handleDisputeUpdated, handleDisputeClosed };
