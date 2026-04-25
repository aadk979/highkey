const productService = require('../services/product.service');
const stockService = require('../services/stock.service');
const { parsePagination, paginatedResponse } = require('../utils/pagination');

// ── Public ──
async function listActive(req, res) {
  const pag = parsePagination(req.query);
  const { data, total } = await productService.listActive({ ...pag, type: req.query.type });
  res.json(paginatedResponse(data, total, pag));
}

async function getBySlug(req, res) {
  const product = await productService.getBySlug(req.params.slug);
  res.json(product);
}

// ── Admin ──
async function listAll(req, res) {
  const pag = parsePagination(req.query);
  const { data, total } = await productService.listAll({ ...pag, type: req.query.type });
  res.json(paginatedResponse(data, total, pag));
}

async function getById(req, res) {
  const product = await productService.getById(req.params.id);
  res.json(product);
}

async function create(req, res) {
  const product = await productService.create(req.body, {
    accountId: req.admin.sub,
    requestId: req.id,
    ipAddress: req.ip,
    userAgent: req.get('user-agent'),
  });
  res.status(201).json(product);
}

async function update(req, res) {
  const product = await productService.update(req.params.id, req.body, {
    accountId: req.admin.sub,
    requestId: req.id,
    ipAddress: req.ip,
    userAgent: req.get('user-agent'),
  });
  res.json(product);
}

async function adjustStock(req, res) {
  const product = await stockService.adjustStock(req.params.id, req.body.delta, {
    accountId: req.admin.sub,
    requestId: req.id,
    ipAddress: req.ip,
    userAgent: req.get('user-agent'),
  });
  res.json(product);
}

async function activate(req, res) {
  const product = await productService.setActive(req.params.id, true, {
    accountId: req.admin.sub, requestId: req.id, ipAddress: req.ip, userAgent: req.get('user-agent'),
  });
  res.json(product);
}

async function deactivate(req, res) {
  const product = await productService.setActive(req.params.id, false, {
    accountId: req.admin.sub, requestId: req.id, ipAddress: req.ip, userAgent: req.get('user-agent'),
  });
  res.json(product);
}

module.exports = { listActive, getBySlug, listAll, getById, create, update, adjustStock, activate, deactivate };
