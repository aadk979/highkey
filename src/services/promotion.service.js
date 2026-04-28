const promotionModel = require('../models/promotion.model');
const { writeAuditLog } = require('./audit.service');
const { NotFoundError } = require('../utils/errors');
const { AuditActorType, AuditEntityType } = require('../constants/enums');
const { normalizePhone, normalizeCountryCode } = require('../utils/phone');
const cache = require('../utils/cache');

const TTL = 5 * 60 * 1000;

async function listActive(query) {
  const key = `promotion:active:${query.skip}:${query.limit}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const result = await promotionModel.findActiveList({ skip: query.skip, take: query.limit });
  return cache.set(key, result, TTL);
}

async function listAll(query) {
  const key = `promotion:all:${query.skip}:${query.limit}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const result = await promotionModel.findAllList({ skip: query.skip, take: query.limit });
  return cache.set(key, result, TTL);
}

async function getById(id) {
  const key = `promotion:id:${id}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const promo = await promotionModel.findById(id);
  if (!promo) throw new NotFoundError('Promotion not found');
  return cache.set(key, promo, TTL);
}

async function create(data, meta = {}) {
  const promo = await promotionModel.create(data);
  cache.flush('promotion:');
  await writeAuditLog({
    actorType: AuditActorType.ADMIN,
    accountId: meta.accountId,
    source: 'promotion.service',
    action: 'promotion.created',
    entityType: AuditEntityType.PROMOTION,
    entityId: promo.id,
    summary: `Promotion created: ${promo.id}`,
    afterData: promo,
    requestId: meta.requestId,
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });
  return promo;
}

async function update(id, data, meta = {}) {
  const before = await getById(id);
  const promo = await promotionModel.updateById(id, data);
  cache.flush('promotion:');
  await writeAuditLog({
    actorType: AuditActorType.ADMIN,
    accountId: meta.accountId,
    source: 'promotion.service',
    action: 'promotion.updated',
    entityType: AuditEntityType.PROMOTION,
    entityId: promo.id,
    summary: `Promotion updated: ${promo.id}`,
    beforeData: before,
    afterData: promo,
    requestId: meta.requestId,
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });
  return promo;
}

async function setActive(id, isActive, meta = {}) {
  const promo = await promotionModel.updateById(id, { isActive });
  cache.flush('promotion:');
  await writeAuditLog({
    actorType: AuditActorType.ADMIN,
    accountId: meta.accountId,
    source: 'promotion.service',
    action: isActive ? 'promotion.activated' : 'promotion.deactivated',
    entityType: AuditEntityType.PROMOTION,
    entityId: promo.id,
    summary: `Promotion ${isActive ? 'activated' : 'deactivated'}: ${promo.id}`,
    requestId: meta.requestId,
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });
  return promo;
}

/**
 * Validate and resolve a promotion for checkout.
 * The promotion record itself is served from cache; countUsageByPhone is always live.
 */
async function resolveForCheckout(promotionId, { productIds, countryCode, phone }) {
  if (!promotionId) return { promotion: null, applied: false, reason: 'No promotion provided' };

  const key = `promotion:id:${promotionId}`;
  let promo = cache.get(key);
  if (!promo) {
    promo = await promotionModel.findById(promotionId);
    if (promo) cache.set(key, promo, TTL);
  }

  if (!promo || !promo.isActive) {
    return { promotion: null, applied: false, reason: 'Promotion not found or inactive' };
  }

  const now = new Date();
  if (now < new Date(promo.startDate) || now > new Date(promo.endDate)) {
    return { promotion: null, applied: false, reason: 'Promotion not in valid date range' };
  }

  if (!promo.storeWide && promo.productId) {
    if (!productIds.includes(promo.productId)) {
      return { promotion: null, applied: false, reason: 'Promotion not applicable to cart items' };
    }
  }

  // Phone-limit check — always hits the DB; must not be cached
  if (promo.trackByPhone && promo.usageLimit) {
    const normalizedPhone = normalizePhone(phone);
    const normalizedCode = normalizeCountryCode(countryCode);
    const usageCount = await promotionModel.countUsageByPhone(promotionId, normalizedCode, normalizedPhone);
    if (usageCount >= promo.usageLimit) {
      return { promotion: null, applied: false, reason: 'Promotion usage limit reached for this phone number' };
    }
  }

  return { promotion: promo, applied: true, reason: null };
}

/**
 * SEC-004: Transaction-safe promotion validation (inside a DB transaction).
 * Intentionally bypasses cache — must see the transaction's snapshot.
 */
async function resolveForCheckoutInTx(tx, promotionId, { productIds, countryCode, phone }) {
  if (!promotionId) return { promotion: null, applied: false, reason: 'No promotion provided' };

  const promo = await tx.promotion.findUnique({ where: { id: promotionId } });
  if (!promo || !promo.isActive) {
    return { promotion: null, applied: false, reason: 'Promotion not found or inactive' };
  }

  const now = new Date();
  if (now < new Date(promo.startDate) || now > new Date(promo.endDate)) {
    return { promotion: null, applied: false, reason: 'Promotion not in valid date range' };
  }

  if (!promo.storeWide && promo.productId) {
    if (!productIds.includes(promo.productId)) {
      return { promotion: null, applied: false, reason: 'Promotion not applicable to cart items' };
    }
  }

  if (promo.trackByPhone && promo.usageLimit) {
    const normalizedPhone = normalizePhone(phone);
    const normalizedCode = normalizeCountryCode(countryCode);
    const usageCount = await tx.order.count({
      where: {
        promotionId,
        countryCode: normalizedCode,
        customerPhone: normalizedPhone,
        paymentStatus: { notIn: ['failed', 'cancelled'] },
      },
    });
    if (usageCount >= promo.usageLimit) {
      return { promotion: null, applied: false, reason: 'Promotion usage limit reached for this phone number' };
    }
  }

  return { promotion: promo, applied: true, reason: null };
}

module.exports = { listActive, listAll, getById, create, update, setActive, resolveForCheckout, resolveForCheckoutInTx };
