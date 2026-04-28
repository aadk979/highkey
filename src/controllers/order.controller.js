const checkoutService = require('../services/checkout.service');
const orderService = require('../services/order.service');
const { parsePagination, paginatedResponse } = require('../utils/pagination');

// ── Public ──
async function quote(req, res) {
  const result = await checkoutService.buildQuote(req.body);
  res.json(result);
}

async function createCheckoutSession(req, res) {
  const result = await checkoutService.createSession(req.body, {
    ipAddress: req.ip,
    userAgent: req.get('user-agent'),
    requestId: req.id,
  });
  res.status(201).json(result);
}

async function getByPublicToken(req, res) {
  const order = await orderService.getByPublicToken(req.params.publicToken);
  res.json(order);
}

// ── Admin ──
async function listOrders(req, res) {
  const pag = parsePagination(req.query);
  const { status, paymentStatus, email, phone, orderNumber, from, to } = req.query;
  const { data, total } = await orderService.listOrders({ ...pag, status, paymentStatus, email, phone, orderNumber, from, to });
  res.json(paginatedResponse(data, total, pag));
}

async function getById(req, res) {
  const order = await orderService.getById(req.params.id);
  res.json(order);
}

async function updateStatus(req, res) {
  const order = await orderService.updateStatus(req.params.id, req.body.status, {
    accountId: req.admin.sub, requestId: req.id, ipAddress: req.ip, userAgent: req.get('user-agent'),
  });
  res.json(order);
}

async function cancelOrder(req, res) {
  const order = await orderService.cancelOrder(req.params.id, {
    accountId: req.admin.sub, requestId: req.id, ipAddress: req.ip, userAgent: req.get('user-agent'),
  });
  res.json(order);
}

async function getPayments(req, res) {
  const payments = await orderService.getPaymentTimeline(req.params.id);
  res.json(payments);
}

async function getAuditLogs(req, res) {
  const pag = parsePagination(req.query);
  const { data, total } = await orderService.getAuditLogs(req.params.id, pag);
  res.json(paginatedResponse(data, total, pag));
}

async function generatePaymentLink(req, res) {
  const result = await checkoutService.generatePaymentLink(req.params.id, {
    accountId: req.admin.sub, requestId: req.id, ipAddress: req.ip, userAgent: req.get('user-agent'),
  });
  res.json(result);
}

module.exports = { quote, createCheckoutSession, getByPublicToken, listOrders, getById, updateStatus, cancelOrder, getPayments, getAuditLogs, generatePaymentLink };
