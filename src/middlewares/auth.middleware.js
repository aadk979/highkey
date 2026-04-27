const { verifyAccessToken } = require('../utils/tokens');
const { UnauthorizedError } = require('../utils/errors');
const accountModel = require('../models/account.model');

/**
 * SEC-005: Account liveness cache.
 * Caches account active status for a short TTL to avoid a DB hit on every request
 * while still catching deactivated accounts within ~30 seconds.
 */
const ACCOUNT_ACTIVE_CACHE = new Map();
const CACHE_TTL_MS = 30_000; // 30 seconds

async function isAccountActive(accountId) {
  const cached = ACCOUNT_ACTIVE_CACHE.get(accountId);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
    return cached.isActive;
  }
  const account = await accountModel.findById(accountId);
  const isActive = account?.isActive === true;
  ACCOUNT_ACTIVE_CACHE.set(accountId, { isActive, timestamp: Date.now() });

  // Cap cache size to prevent unbounded growth
  if (ACCOUNT_ACTIVE_CACHE.size > 1000) {
    const oldest = ACCOUNT_ACTIVE_CACHE.keys().next().value;
    ACCOUNT_ACTIVE_CACHE.delete(oldest);
  }

  return isActive;
}

/**
 * Invalidate the account cache entry (call on deactivation).
 */
function invalidateAccountCache(accountId) {
  ACCOUNT_ACTIVE_CACHE.delete(accountId);
}

/**
 * Verifies JWT access token from Authorization header.
 * Attaches decoded admin payload to req.admin.
 *
 * SEC-005: Also verifies that the account is still active in the database
 * (cached with a 30-second TTL to balance security and performance).
 */
async function authenticate(req, _res, next) {
  const token = req.cookies?.accessToken || (req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : null);
  
  if (!token) {
    throw new UnauthorizedError('Missing access token');
  }

  const payload = verifyAccessToken(token);
  if (!payload) {
    throw new UnauthorizedError('Invalid or expired access token');
  }

  // SEC-005: Verify account is still active (cached DB check)
  const active = await isAccountActive(payload.sub);
  if (!active) {
    throw new UnauthorizedError('Account has been deactivated');
  }

  req.admin = payload;
  next();
}

module.exports = { authenticate, invalidateAccountCache };
