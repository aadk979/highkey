const prisma = require('../config/prisma');

async function findActiveList({ where = {}, skip = 0, take = 20 }) {
  const filter = { ...where, isActive: true };
  const [data, total] = await Promise.all([
    prisma.promotion.findMany({ where: filter, skip, take, orderBy: { createdAt: 'desc' }, include: { product: true } }),
    prisma.promotion.count({ where: filter }),
  ]);
  return { data, total };
}

async function findAllList({ where = {}, skip = 0, take = 20 }) {
  const [data, total] = await Promise.all([
    prisma.promotion.findMany({ where, skip, take, orderBy: { createdAt: 'desc' }, include: { product: true } }),
    prisma.promotion.count({ where }),
  ]);
  return { data, total };
}

async function findById(id) {
  return prisma.promotion.findUnique({ where: { id }, include: { product: true } });
}

async function create(data) {
  return prisma.promotion.create({ data, include: { product: true } });
}

async function updateById(id, data) {
  return prisma.promotion.update({ where: { id }, data, include: { product: true } });
}

/**
 * Find active promo applicable now for a given product or store-wide.
 */
async function findApplicable(productId, now = new Date()) {
  return prisma.promotion.findFirst({
    where: {
      isActive: true,
      startDate: { lte: now },
      endDate: { gte: now },
      OR: [
        { storeWide: true },
        { productId },
      ],
    },
    include: { product: true },
  });
}

/**
 * Count usage of a promo by phone (for phone-limited promos).
 */
async function countUsageByPhone(promotionId, countryCode, phone) {
  return prisma.order.count({
    where: {
      promotionId,
      countryCode,
      customerPhone: phone,
      paymentStatus: { notIn: ['failed', 'cancelled'] },
    },
  });
}

module.exports = { findActiveList, findAllList, findById, create, updateById, findApplicable, countUsageByPhone };
