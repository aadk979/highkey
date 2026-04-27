const productModel = require('../models/product.model');
const { writeAuditLog } = require('./audit.service');
const { NotFoundError, BadRequestError } = require('../utils/errors');
const { AuditActorType, AuditEntityType } = require('../constants/enums');
const imageService = require('./image.service');
const env = require('../config/env');

async function attachImageUrls(product) {
  if (!product) return product;
  if (product.imageIds && product.imageIds.length > 0) {
    const urls = await imageService.getImageUrls(product.id);
    product.imageIds = product.imageIds.map(id => {
      const u = urls.find(x => x.id === id);
      return u ? u.url : `${env.serverUrl}/uploads/products/${product.id}/${id}`;
    });
  }
  return product;
}

async function listActive(query) {
  const where = {};
  if (query.type) where.productType = query.type;
  const result = await productModel.findActiveList({ where, skip: query.skip, take: query.limit });
  await Promise.all(result.data.map(attachImageUrls));
  return result;
}

async function listAll(query) {
  const where = {};
  if (query.type) where.productType = query.type;
  const result = await productModel.findAllList({ where, skip: query.skip, take: query.limit });
  await Promise.all(result.data.map(attachImageUrls));
  return result;
}

async function getBySlug(slug) {
  const product = await productModel.findBySlug(slug);
  if (!product) throw new NotFoundError('Product not found');
  return attachImageUrls(product);
}

async function getById(id) {
  const product = await productModel.findById(id);
  if (!product) throw new NotFoundError('Product not found');
  return attachImageUrls(product);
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
  return attachImageUrls(product);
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
  return attachImageUrls(product);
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
  return attachImageUrls(product);
}

module.exports = { listActive, listAll, getBySlug, getById, create, update, setActive };
