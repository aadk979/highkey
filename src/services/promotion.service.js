const promotionModel = require('../models/promotion.model');
const { writeAuditLog } = require('./audit.service');
const { NotFoundError, BadRequestError } = require('../utils/errors');
const { AuditActorType, AuditEntityType } = require('../constants/enums');
const { normalizePhone, normalizeCountryCode } = require('../utils/phone');

async function listActive(query) {
  return promotionModel.findActiveList({ skip: query.skip, take: query.limit });
}

async function listAll(query) {
  return promotionModel.findAllList({ skip: query.skip, take: query.limit });
}

async function getById(id) {
  const promo = await promotionModel.findById(id);
  if (!promo) throw new NotFoundError('Promotion not found');
  return promo;
}

async function create(data, meta = {}) {
  const promo = await promotionModel.create(data);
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
 * Returns { promotion, applied: true, reason: null } or { promotion: null, applied: false, reason: '...' }
 */
async function resolveForCheckout(promotionId, { productIds, countryCode, phone }) {
  if (!promotionId) return { promotion: null, applied: false, reason: 'No promotion provided' };

  const promo = await promotionModel.findById(promotionId);
  if (!promo || !promo.isActive) {
    return { promotion: null, applied: false, reason: 'Promotion not found or inactive' };
  }

  const now = new Date();
  if (now < new Date(promo.startDate) || now > new Date(promo.endDate)) {
    return { promotion: null, applied: false, reason: 'Promotion not in valid date range' };
  }

  // Scope check: if product-specific, ensure at least one cart item matches
  if (!promo.storeWide && promo.productId) {
    if (!productIds.includes(promo.productId)) {
      return { promotion: null, applied: false, reason: 'Promotion not applicable to cart items' };
    }
  }

  // Phone-limit check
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
 * SEC-004: Transaction-safe promotion validation.
 * Re-validates the promotion phone-limit INSIDE a transaction to prevent
 * TOCTOU race conditions on concurrent checkout requests.
 * The count query runs under the transaction's snapshot isolation.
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

  // Phone-limit check INSIDE the transaction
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
