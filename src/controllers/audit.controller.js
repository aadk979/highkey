const auditLogModel = require('../models/auditLog.model');
const stripeEventModel = require('../models/stripeEvent.model');
const paymentRefundModel = require('../models/paymentRefund.model');
const paymentDisputeModel = require('../models/paymentDispute.model');
const stripeWebhookService = require('../services/stripeWebhook.service');
const { parsePagination, paginatedResponse } = require('../utils/pagination');

async function listAuditLogs(req, res) {
  const pag = parsePagination(req.query);
  const where = {};
  if (req.query.actorType) where.actorType = req.query.actorType;
  if (req.query.entityType) where.entityType = req.query.entityType;
  if (req.query.accountId) where.accountId = req.query.accountId;
  if (req.query.orderId) where.orderId = req.query.orderId;
  if (req.query.action) where.action = { contains: req.query.action };
  const { data, total } = await auditLogModel.list({ where, skip: pag.skip, take: pag.limit });
  res.json(paginatedResponse(data, total, pag));
}

async function listStripeEvents(req, res) {
  const pag = parsePagination(req.query);
  const where = {};
  if (req.query.eventType) where.eventType = req.query.eventType;
  if (req.query.processingStatus) where.processingStatus = req.query.processingStatus;
  const { data, total } = await stripeEventModel.list({ where, skip: pag.skip, take: pag.limit });
  res.json(paginatedResponse(data, total, pag));
}

async function reprocessEvent(req, res) {
  // SEC-015: Pass admin metadata for audit logging
  const result = await stripeWebhookService.reprocessEvent(req.params.id, {
    accountId: req.admin.sub,
    requestId: req.id,
    ipAddress: req.ip,
    userAgent: req.get('user-agent'),
  });
  res.json(result);
}

async function listRefunds(req, res) {
  const pag = parsePagination(req.query);
  const where = {};
  if (req.query.orderId) where.orderId = req.query.orderId;
  if (req.query.status) where.status = req.query.status;
  const { data, total } = await paymentRefundModel.list({ where, skip: pag.skip, take: pag.limit });
  res.json(paginatedResponse(data, total, pag));
}

async function listDisputes(req, res) {
  const pag = parsePagination(req.query);
  const where = {};
  if (req.query.orderId) where.orderId = req.query.orderId;
  if (req.query.status) where.status = req.query.status;
  const { data, total } = await paymentDisputeModel.list({ where, skip: pag.skip, take: pag.limit });
  res.json(paginatedResponse(data, total, pag));
}

module.exports = { listAuditLogs, listStripeEvents, reprocessEvent, listRefunds, listDisputes };
