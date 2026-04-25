const promotionService = require('../services/promotion.service');
const { parsePagination, paginatedResponse } = require('../utils/pagination');

// SEC-030: Removed unused listActive function (was defined but never routed)

async function listAll(req, res) {
  const pag = parsePagination(req.query);
  const { data, total } = await promotionService.listAll(pag);
  res.json(paginatedResponse(data, total, pag));
}

async function getById(req, res) {
  const promo = await promotionService.getById(req.params.id);
  res.json(promo);
}

async function create(req, res) {
  const promo = await promotionService.create(req.body, {
    accountId: req.admin.sub, requestId: req.id, ipAddress: req.ip, userAgent: req.get('user-agent'),
  });
  res.status(201).json(promo);
}

async function update(req, res) {
  const promo = await promotionService.update(req.params.id, req.body, {
    accountId: req.admin.sub, requestId: req.id, ipAddress: req.ip, userAgent: req.get('user-agent'),
  });
  res.json(promo);
}

async function activate(req, res) {
  const promo = await promotionService.setActive(req.params.id, true, {
    accountId: req.admin.sub, requestId: req.id, ipAddress: req.ip, userAgent: req.get('user-agent'),
  });
  res.json(promo);
}

async function deactivate(req, res) {
  const promo = await promotionService.setActive(req.params.id, false, {
    accountId: req.admin.sub, requestId: req.id, ipAddress: req.ip, userAgent: req.get('user-agent'),
  });
  res.json(promo);
}

module.exports = { listAll, getById, create, update, activate, deactivate };
