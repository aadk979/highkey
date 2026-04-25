const collectionLocationService = require('../services/collectionLocation.service');
const { parsePagination, paginatedResponse } = require('../utils/pagination');

async function listActive(req, res) {
  const pag = parsePagination(req.query);
  const { data, total } = await collectionLocationService.listActive(pag);
  res.json(paginatedResponse(data, total, pag));
}

async function listAll(req, res) {
  const pag = parsePagination(req.query);
  const { data, total } = await collectionLocationService.listAll(pag);
  res.json(paginatedResponse(data, total, pag));
}

async function getById(req, res) {
  const loc = await collectionLocationService.getById(req.params.id);
  res.json(loc);
}

async function create(req, res) {
  const loc = await collectionLocationService.create(req.body, {
    accountId: req.admin.sub, requestId: req.id, ipAddress: req.ip, userAgent: req.get('user-agent'),
  });
  res.status(201).json(loc);
}

async function update(req, res) {
  const loc = await collectionLocationService.update(req.params.id, req.body, {
    accountId: req.admin.sub, requestId: req.id, ipAddress: req.ip, userAgent: req.get('user-agent'),
  });
  res.json(loc);
}

async function activate(req, res) {
  const loc = await collectionLocationService.setActive(req.params.id, true, {
    accountId: req.admin.sub, requestId: req.id, ipAddress: req.ip, userAgent: req.get('user-agent'),
  });
  res.json(loc);
}

async function deactivate(req, res) {
  const loc = await collectionLocationService.setActive(req.params.id, false, {
    accountId: req.admin.sub, requestId: req.id, ipAddress: req.ip, userAgent: req.get('user-agent'),
  });
  res.json(loc);
}

module.exports = { listActive, listAll, getById, create, update, activate, deactivate };
