const prisma = require('../config/prisma');
const orderModel = require('../models/order.model');
const stockService = require('./stock.service');
const { writeAuditLog } = require('./audit.service');
const { NotFoundError, BadRequestError } = require('../utils/errors');
const { AuditActorType, AuditEntityType, OrderStatus, PaymentStatus } = require('../constants/enums');
const cache = require('../utils/cache');

async function getById(id) {
  const order = await orderModel.findById(id);
  if (!order) throw new NotFoundError('Order not found');
  return order;
}

async function getByPublicToken(publicToken) {
  const order = await orderModel.findByPublicToken(publicToken);
  if (!order) throw new NotFoundError('Order not found');
  return order;
}

async function listOrders(query) {
  const where = {};
  if (query.status) where.orderStatus = query.status;
  if (query.paymentStatus) where.paymentStatus = query.paymentStatus;
  if (query.email) where.customerEmail = { contains: query.email, mode: 'insensitive' };
  if (query.phone) where.customerPhone = { contains: query.phone };
  if (query.orderNumber) {
    const parsed = parseInt(query.orderNumber, 10);
    if (!Number.isNaN(parsed)) where.orderNumber = parsed;
  }
  if (query.from || query.to) {
    where.createdAt = {};
    if (query.from) where.createdAt.gte = new Date(query.from);
    if (query.to) where.createdAt.lte = new Date(query.to);
  }
  return orderModel.list({ where, skip: query.skip, take: query.limit });
}

// Valid order status transitions
// SEC-007: CANCELLED removed from valid transitions.
// Cancellation must go through POST /orders/:id/cancel which has proper
// side effects (stock restoration, payment status update, cancelledAt).
// REFUNDED and DISPUTED are set only by Stripe webhook handlers.
const VALID_TRANSITIONS = {
  [OrderStatus.RECEIVED]: [OrderStatus.PREPARING],
  [OrderStatus.PREPARING]: [OrderStatus.SHIPPED_OUT, OrderStatus.COLLECTION_SCHEDULED],
  [OrderStatus.SHIPPED_OUT]: [OrderStatus.DELIVERED],
  [OrderStatus.COLLECTION_SCHEDULED]: [OrderStatus.COLLECTED],
  [OrderStatus.DELIVERED]: [],
  [OrderStatus.COLLECTED]: [],
  [OrderStatus.CANCELLED]: [],
  [OrderStatus.REFUNDED]: [],
  [OrderStatus.DISPUTED]: [],
};

async function updateStatus(orderId, newStatus, meta = {}) {
  const order = await getById(orderId);
  const before = order.orderStatus;

  // Validate transition
  const allowed = VALID_TRANSITIONS[before];
  if (allowed && !allowed.includes(newStatus)) {
    throw new BadRequestError(`Invalid status transition: ${before} → ${newStatus}`);
  }

  const updated = await orderModel.updateById(null, orderId, { orderStatus: newStatus });

  await writeAuditLog({
    actorType: AuditActorType.ADMIN,
    accountId: meta.accountId,
    source: 'order.service',
    action: 'order.status_updated',
    entityType: AuditEntityType.ORDER,
    entityId: orderId,
    orderId,
    summary: `Order status: ${before} → ${newStatus}`,
    beforeData: { orderStatus: before },
    afterData: { orderStatus: newStatus },
    requestId: meta.requestId,
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });

  return updated;
}

async function cancelOrder(orderId, meta = {}) {
  const order = await getById(orderId);

  if ([OrderStatus.CANCELLED, OrderStatus.REFUNDED].includes(order.orderStatus)) {
    throw new BadRequestError('Order is already cancelled or refunded');
  }

  const updated = await prisma.$transaction(async (tx) => {
    // Restore stock for unpaid/unfulfilled orders
    if ([PaymentStatus.PENDING, PaymentStatus.FAILED, PaymentStatus.CANCELLED].includes(order.paymentStatus)) {
      const items = await orderModel.findOrderItems(orderId);
      await stockService.restoreStockForItems(tx, items);
    }

    const data = {
      orderStatus: OrderStatus.CANCELLED,
      cancelledAt: new Date(),
    };

    // If not paid yet, also cancel payment status
    if ([PaymentStatus.PENDING, PaymentStatus.FAILED].includes(order.paymentStatus)) {
      data.paymentStatus = PaymentStatus.CANCELLED;
    }

    const updated = await orderModel.updateById(tx, orderId, data);

    await writeAuditLog({
      actorType: AuditActorType.ADMIN,
      accountId: meta.accountId,
      source: 'order.service',
      action: 'order.cancelled',
      entityType: AuditEntityType.ORDER,
      entityId: orderId,
      orderId,
      summary: `Order #${order.orderNumber} cancelled`,
      requestId: meta.requestId,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return updated;
  });

  // Stock may have been restored inside the transaction; flush stale product cache.
  cache.flush('product:');
  return updated;
}

async function getPaymentTimeline(orderId) {
  const paymentModel = require('../models/payment.model');
  return paymentModel.findByOrderId(orderId);
}

async function getAuditLogs(orderId, query) {
  const auditLogModel = require('../models/auditLog.model');
  return auditLogModel.listByOrderId(orderId, { skip: query.skip, take: query.limit });
}

module.exports = { getById, getByPublicToken, listOrders, updateStatus, cancelOrder, getPaymentTimeline, getAuditLogs };
