const prisma = require('../config/prisma');

async function createOrder(tx, data) {
  return tx.order.create({ data });
}

async function createOrderItems(tx, items) {
  return tx.orderItem.createMany({ data: items });
}

async function findById(id) {
  return prisma.order.findUnique({
    where: { id },
    include: {
      items: { include: { product: true, appliedPromotion: true } },
      payments: { include: { refunds: true, disputes: true } },
      promotion: true,
      collectionLocation: true,
    },
  });
}

async function findByPublicToken(publicToken) {
  return prisma.order.findUnique({
    where: { publicToken },
    include: {
      items: { include: { product: true } },
      collectionLocation: true,
      promotion: true,
    },
  });
}

async function findByOrderNumber(orderNumber) {
  return prisma.order.findUnique({
    where: { orderNumber },
    include: { items: true, payments: true },
  });
}

async function updateById(tx, id, data) {
  const client = tx || prisma;
  return client.order.update({ where: { id }, data });
}

async function list({ where = {}, skip = 0, take = 20 }) {
  const _skip = parseInt(skip, 10) || 0;
  const _take = parseInt(take, 10) || 20;
  const [data, total] = await Promise.all([
    prisma.order.findMany({
      where,
      skip: _skip,
      take: _take,
      orderBy: { createdAt: 'desc' },
      include: {
        items: true,
        payments: true,
        collectionLocation: true,
      },
    }),
    prisma.order.count({ where }),
  ]);
  return { data, total };
}

async function findOrderItems(orderId) {
  return prisma.orderItem.findMany({ where: { orderId }, include: { product: true } });
}

module.exports = { createOrder, createOrderItems, findById, findByPublicToken, findByOrderNumber, updateById, list, findOrderItems };
