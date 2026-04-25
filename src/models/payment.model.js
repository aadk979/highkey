const prisma = require('../config/prisma');

async function createPending(tx, data) {
  return tx.payment.create({ data });
}

async function attachCheckoutSession(tx, paymentId, stripeCheckoutSessionId) {
  return tx.payment.update({
    where: { id: paymentId },
    data: { stripeCheckoutSessionId },
  });
}

async function findById(id) {
  return prisma.payment.findUnique({
    where: { id },
    include: { refunds: true, disputes: true, order: true },
  });
}

async function findByCheckoutSessionId(sessionId) {
  return prisma.payment.findUnique({ where: { stripeCheckoutSessionId: sessionId } });
}

async function findByPaymentIntentId(piId) {
  return prisma.payment.findUnique({ where: { stripePaymentIntentId: piId } });
}

async function findByChargeId(chargeId) {
  return prisma.payment.findUnique({ where: { stripeChargeId: chargeId } });
}

async function updateById(tx, id, data) {
  const client = tx || prisma;
  return client.payment.update({ where: { id }, data });
}

async function list({ where = {}, skip = 0, take = 20 }) {
  const [data, total] = await Promise.all([
    prisma.payment.findMany({ where, skip, take, orderBy: { createdAt: 'desc' }, include: { order: true } }),
    prisma.payment.count({ where }),
  ]);
  return { data, total };
}

async function findByOrderId(orderId) {
  return prisma.payment.findMany({
    where: { orderId },
    orderBy: { createdAt: 'desc' },
    include: { refunds: true, disputes: true },
  });
}

module.exports = {
  createPending, attachCheckoutSession, findById,
  findByCheckoutSessionId, findByPaymentIntentId, findByChargeId,
  updateById, list, findByOrderId,
};
