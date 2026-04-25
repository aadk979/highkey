const prisma = require('../config/prisma');

async function upsertByStripeRefundId(stripeRefundId, data) {
  return prisma.paymentRefund.upsert({
    where: { stripeRefundId },
    create: { stripeRefundId, ...data },
    update: data,
  });
}

async function findById(id) {
  return prisma.paymentRefund.findUnique({ where: { id }, include: { payment: true, order: true } });
}

async function findByStripeRefundId(stripeRefundId) {
  return prisma.paymentRefund.findUnique({ where: { stripeRefundId } });
}

async function list({ where = {}, skip = 0, take = 20 }) {
  const [data, total] = await Promise.all([
    prisma.paymentRefund.findMany({ where, skip, take, orderBy: { createdAt: 'desc' }, include: { order: true, payment: true } }),
    prisma.paymentRefund.count({ where }),
  ]);
  return { data, total };
}

module.exports = { upsertByStripeRefundId, findById, findByStripeRefundId, list };
