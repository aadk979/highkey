const auditLogModel = require('../models/auditLog.model');
const logger = require('../config/logger');

/**
 * Normalized audit log writer. Called from services, never from controllers.
 *
 * @param {Object} entry
 * @param {string} entry.actorType - 'admin' | 'system' | 'stripe_webhook'
 * @param {string|null} entry.accountId
 * @param {string|null} entry.stripeEventRecordId
 * @param {string} entry.source - e.g. 'auth.service'
 * @param {string} entry.action - e.g. 'account.login'
 * @param {string} entry.entityType - e.g. 'account'
 * @param {string} entry.entityId
 * @param {string|null} entry.orderId
 * @param {string|null} entry.requestId
 * @param {string|null} entry.correlationId
 * @param {string|null} entry.ipAddress
 * @param {string|null} entry.userAgent
 * @param {string} entry.summary
 * @param {Object|null} entry.beforeData
 * @param {Object|null} entry.afterData
 * @param {Object|null} entry.metadata
 * @param {boolean} entry.success
 */
async function writeAuditLog(entry) {
  try {
    await auditLogModel.create({
      actorType: entry.actorType,
      accountId: entry.accountId || null,
      stripeEventRecordId: entry.stripeEventRecordId || null,
      source: entry.source,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId,
      orderId: entry.orderId || null,
      requestId: entry.requestId || null,
      correlationId: entry.correlationId || null,
      ipAddress: entry.ipAddress || null,
      userAgent: entry.userAgent || null,
      summary: entry.summary,
      beforeData: entry.beforeData || null,
      afterData: entry.afterData || null,
      metadata: entry.metadata || null,
      success: entry.success !== undefined ? entry.success : true,
    });
  } catch (err) {
    // Audit log write should never crash the request — log and continue
    logger.error({ err, entry }, 'Failed to write audit log');
  }
}

module.exports = { writeAuditLog };
