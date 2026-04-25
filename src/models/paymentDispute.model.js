const prisma = require('../config/prisma');

async function upsertByStripeDisputeId(stripeDisputeId, data) {
  return prisma.paymentDispute.upsert({
    where: { stripeDisputeId },
    create: { stripeDisputeId, ...data },
    update: data,
  });
}

async function findById(id) {
  return prisma.paymentDispute.findUnique({ where: { id }, include: { payment: true, order: true } });
}

async function list({ where = {}, skip = 0, take = 20 }) {
  const [data, total] = await Promise.all([
    prisma.paymentDispute.findMany({ where, skip, take, orderBy: { createdAt: 'desc' }, include: { order: true, payment: true } }),
    prisma.paymentDispute.count({ where }),
  ]);
  return { data, total };
}

module.exports = { upsertByStripeDisputeId, findById, list };
