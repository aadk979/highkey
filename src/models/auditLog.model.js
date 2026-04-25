const prisma = require('../config/prisma');

async function create(data) {
  return prisma.auditLog.create({ data });
}

async function list({ where = {}, skip = 0, take = 20, orderBy = { occurredAt: 'desc' } }) {
  const [data, total] = await Promise.all([
    prisma.auditLog.findMany({ where, skip, take, orderBy }),
    prisma.auditLog.count({ where }),
  ]);
  return { data, total };
}

async function listByOrderId(orderId, { skip = 0, take = 50 }) {
  return list({ where: { orderId }, skip, take });
}

module.exports = { create, list, listByOrderId };
