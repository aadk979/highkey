const productModel = require('../models/product.model');
const { writeAuditLog } = require('./audit.service');
const { NotFoundError, BadRequestError } = require('../utils/errors');
const { AuditActorType, AuditEntityType } = require('../constants/enums');

async function listActive(query) {
  const where = {};
  if (query.type) where.productType = query.type;
  return productModel.findActiveList({ where, skip: query.skip, take: query.limit });
}

async function listAll(query) {
  const where = {};
  if (query.type) where.productType = query.type;
  return productModel.findAllList({ where, skip: query.skip, take: query.limit });
}

async function getBySlug(slug) {
  const product = await productModel.findBySlug(slug);
  if (!product) throw new NotFoundError('Product not found');
  return product;
}

async function getById(id) {
  const product = await productModel.findById(id);
  if (!product) throw new NotFoundError('Product not found');
  return product;
}

async function create(data, meta = {}) {
  const product = await productModel.create(data);
  await writeAuditLog({
    actorType: AuditActorType.ADMIN,
    accountId: meta.accountId,
    source: 'product.service',
    action: 'product.created',
    entityType: AuditEntityType.PRODUCT,
    entityId: product.id,
    summary: `Product created: ${product.name}`,
    afterData: product,
    requestId: meta.requestId,
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });
  return product;
}

async function update(id, data, meta = {}) {
  const before = await getById(id);
  const product = await productModel.updateById(id, data);
  await writeAuditLog({
    actorType: AuditActorType.ADMIN,
    accountId: meta.accountId,
    source: 'product.service',
    action: 'product.updated',
    entityType: AuditEntityType.PRODUCT,
    entityId: product.id,
    summary: `Product updated: ${product.name}`,
    beforeData: before,
    afterData: product,
    requestId: meta.requestId,
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });
  return product;
}

async function setActive(id, isActive, meta = {}) {
  const product = await productModel.updateById(id, { isActive });
  await writeAuditLog({
    actorType: AuditActorType.ADMIN,
    accountId: meta.accountId,
    source: 'product.service',
    action: isActive ? 'product.activated' : 'product.deactivated',
    entityType: AuditEntityType.PRODUCT,
    entityId: product.id,
    summary: `Product ${isActive ? 'activated' : 'deactivated'}: ${product.name}`,
    requestId: meta.requestId,
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });
  return product;
}

module.exports = { listActive, listAll, getBySlug, getById, create, update, setActive };
