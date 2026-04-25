const prisma = require('../config/prisma');

/**
 * Claim idempotency: insert event row, return null if already exists.
 */
async function claimEvent(data) {
  try {
    return await prisma.stripeEvent.create({ data });
  } catch (err) {
    // Unique constraint on stripeEventId — already processed
    if (err.code === 'P2002') return null;
    throw err;
  }
}

async function markProcessing(id) {
  return prisma.stripeEvent.update({
    where: { id },
    data: { processingStatus: 'processing' },
  });
}

async function markProcessed(id, updates = {}) {
  return prisma.stripeEvent.update({
    where: { id },
    data: { processingStatus: 'processed', processedAt: new Date(), ...updates },
  });
}

async function markFailed(id, errorMessage) {
  return prisma.stripeEvent.update({
    where: { id },
    data: { processingStatus: 'failed', errorMessage, processedAt: new Date() },
  });
}

async function markIgnored(id) {
  return prisma.stripeEvent.update({
    where: { id },
    data: { processingStatus: 'ignored', processedAt: new Date() },
  });
}

async function findById(id) {
  return prisma.stripeEvent.findUnique({ where: { id } });
}

async function findByStripeEventId(stripeEventId) {
  return prisma.stripeEvent.findUnique({ where: { stripeEventId } });
}

async function list({ where = {}, skip = 0, take = 20 }) {
  const [data, total] = await Promise.all([
    prisma.stripeEvent.findMany({ where, skip, take, orderBy: { receivedAt: 'desc' } }),
    prisma.stripeEvent.count({ where }),
  ]);
  return { data, total };
}

module.exports = { claimEvent, markProcessing, markProcessed, markFailed, markIgnored, findById, findByStripeEventId, list };
