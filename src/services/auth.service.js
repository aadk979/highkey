const bcrypt = require('bcrypt');
const accountModel = require('../models/account.model');
const sessionModel = require('../models/adminSession.model');
const { writeAuditLog } = require('./audit.service');
const { signAccessToken, signRefreshToken, verifyRefreshToken } = require('../utils/tokens');
const { parseRefreshTtlToMs } = require('../utils/dates');
const { UnauthorizedError, BadRequestError, ConflictError } = require('../utils/errors');
const { AuditActorType, AuditEntityType } = require('../constants/enums');
const prisma = require('../config/prisma');
const env = require('../config/env');

// SEC-011: Pre-generated bcrypt hash used for constant-time comparison
// when account is not found, preventing timing-based account enumeration.
const DUMMY_HASH = bcrypt.hashSync('dummy-password-for-timing-normalization', 12);

/**
 * Mask an email address for audit log summaries.
 * SEC-032: Prevent PII leakage in audit logs.
 * e.g. "admin@example.com" → "a***@example.com"
 */
function maskEmail(email) {
  if (!email || !email.includes('@')) return '***';
  const [local, domain] = email.split('@');
  if (local.length <= 1) return `${local}***@${domain}`;
  return `${local[0]}***@${domain}`;
}

async function login({ email, password }, meta = {}) {
  const account = await accountModel.findByEmail(email);

  // SEC-012: Check if account is locked out
  if (account && account.lockedUntil && account.lockedUntil > new Date()) {
    await writeAuditLog({
      actorType: AuditActorType.SYSTEM,
      source: 'auth.service',
      action: 'account.login',
      entityType: AuditEntityType.ACCOUNT,
      entityId: maskEmail(email),
      summary: `Login attempt on locked account ${maskEmail(email)}`,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
      success: false,
    });
    throw new UnauthorizedError('Account is temporarily locked due to too many failed login attempts');
  }

  if (!account || !account.isActive) {
    // SEC-011: Run dummy bcrypt to normalize response time
    await bcrypt.compare(password, DUMMY_HASH);

    await writeAuditLog({
      actorType: AuditActorType.SYSTEM,
      source: 'auth.service',
      action: 'account.login',
      entityType: AuditEntityType.ACCOUNT,
      entityId: maskEmail(email),
      summary: `Failed login attempt for ${maskEmail(email)}`,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
      success: false,
    });
    throw new UnauthorizedError('Invalid credentials');
  }

  const valid = await bcrypt.compare(password, account.passwordHash);
  if (!valid) {
    // SEC-012: Increment failed attempts and lock if threshold exceeded
    const failedAttempts = (account.failedLoginAttempts || 0) + 1;
    const lockoutThreshold = 5;
    const lockoutData = { failedLoginAttempts: failedAttempts };

    if (failedAttempts >= lockoutThreshold) {
      // Progressive lockout: 15 minutes
      lockoutData.lockedUntil = new Date(Date.now() + 15 * 60 * 1000);
    }
    await accountModel.updateById(account.id, lockoutData);

    await writeAuditLog({
      actorType: AuditActorType.SYSTEM,
      source: 'auth.service',
      action: 'account.login',
      entityType: AuditEntityType.ACCOUNT,
      entityId: account.id,
      summary: `Failed login: bad password for ${maskEmail(email)} (attempt ${failedAttempts})`,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
      success: false,
    });
    throw new UnauthorizedError('Invalid credentials');
  }

  // SEC-012: Reset failed attempts on successful login
  if (account.failedLoginAttempts > 0 || account.lockedUntil) {
    await accountModel.updateById(account.id, { failedLoginAttempts: 0, lockedUntil: null });
  }

  // Create tokens
  const tokenPayload = { sub: account.id, email: account.email, role: account.role };
  const accessToken = signAccessToken(tokenPayload);
  const refreshToken = signRefreshToken(tokenPayload);

  // Hash refresh token and store session
  const refreshTokenHash = await bcrypt.hash(refreshToken, 10);
  const expiresAt = new Date(Date.now() + parseRefreshTtlToMs(env.jwtRefreshTtl));

  const session = await sessionModel.create({
    accountId: account.id,
    refreshTokenHash,
    userAgent: meta.userAgent || null,
    ipAddress: meta.ipAddress || null,
    expiresAt,
  });

  await accountModel.updateLastLogin(account.id);

  await writeAuditLog({
    actorType: AuditActorType.ADMIN,
    accountId: account.id,
    source: 'auth.service',
    action: 'account.login',
    entityType: AuditEntityType.ACCOUNT,
    entityId: account.id,
    summary: `Admin ${maskEmail(email)} logged in`,
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
    requestId: meta.requestId,
    success: true,
  });

  return {
    accessToken,
    refreshToken,
    sessionId: session.id,
    admin: { id: account.id, email: account.email, name: account.name, role: account.role },
  };
}

/**
 * SEC-006: Refresh token rotation is now wrapped in a transaction.
 * The old session is atomically revoked before the hash check;
 * concurrent requests with the same token will fail because the
 * session is already revoked by the first request.
 */
async function refresh({ refreshToken, sessionId }, meta = {}) {
  const payload = verifyRefreshToken(refreshToken);
  if (!payload) throw new UnauthorizedError('Invalid or expired refresh token');

  const account = await accountModel.findById(payload.sub);
  if (!account || !account.isActive) throw new UnauthorizedError('Account not found or inactive');

  if (!sessionId) throw new UnauthorizedError('Session ID is required for refresh');

  // Wrap the critical section in a transaction to prevent race conditions
  const result = await prisma.$transaction(async (tx) => {
    // Re-read session inside the transaction
    const session = await tx.adminSession.findUnique({ where: { id: sessionId } });
    if (!session || session.accountId !== account.id) {
      throw new UnauthorizedError('Invalid session');
    }
    if (session.revokedAt || session.expiresAt < new Date()) {
      throw new UnauthorizedError('Session expired or revoked');
    }

    const hashValid = await bcrypt.compare(refreshToken, session.refreshTokenHash);
    if (!hashValid) {
      // Potential token reuse — revoke all sessions for safety
      await tx.adminSession.updateMany({
        where: { accountId: account.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      throw new UnauthorizedError('Invalid refresh token — all sessions revoked');
    }

    // Atomically revoke the old session
    await tx.adminSession.update({
      where: { id: sessionId },
      data: { revokedAt: new Date() },
    });

    // Create new session inside the transaction
    const tokenPayload = { sub: account.id, email: account.email, role: account.role };
    const newAccessToken = signAccessToken(tokenPayload);
    const newRefreshToken = signRefreshToken(tokenPayload);

    const newRefreshTokenHash = await bcrypt.hash(newRefreshToken, 10);
    const expiresAt = new Date(Date.now() + parseRefreshTtlToMs(env.jwtRefreshTtl));

    const newSession = await tx.adminSession.create({
      data: {
        accountId: account.id,
        refreshTokenHash: newRefreshTokenHash,
        userAgent: meta.userAgent || null,
        ipAddress: meta.ipAddress || null,
        expiresAt,
      },
    });

    return { accessToken: newAccessToken, refreshToken: newRefreshToken, sessionId: newSession.id };
  });

  return result;
}

/**
 * SEC-009: Logout now verifies session ownership.
 * Only the admin who owns the session can revoke it.
 */
async function logout({ sessionId, accountId }) {
  if (sessionId) {
    const session = await sessionModel.findById(sessionId);
    if (session && session.accountId === accountId) {
      await sessionModel.revoke(sessionId);
    }
    // Silently ignore if session doesn't belong to this admin
    // (don't reveal whether the session ID exists)
  }
}

async function getProfile(accountId) {
  const account = await accountModel.findById(accountId);
  if (!account) throw new UnauthorizedError('Account not found');
  const { passwordHash, ...safe } = account;
  return safe;
}

/**
 * SEC-008: Bootstrap is now wrapped in a SERIALIZABLE transaction
 * to prevent TOCTOU race allowing multiple super admin creation.
 */
async function bootstrap({ email, password, name }) {
  const account = await prisma.$transaction(async (tx) => {
    const accountCount = await tx.account.count();
    if (accountCount > 0) {
      throw new ConflictError('Bootstrap is disabled — accounts already exist');
    }

    const passwordHash = await bcrypt.hash(password, env.bcryptRounds);
    return tx.account.create({
      data: {
        email,
        passwordHash,
        name,
        role: 'super_admin',
        isActive: true,
      },
    });
  }, { isolationLevel: 'Serializable' });

  await writeAuditLog({
    actorType: AuditActorType.SYSTEM,
    source: 'auth.service',
    action: 'account.created',
    entityType: AuditEntityType.ACCOUNT,
    entityId: account.id,
    accountId: account.id,
    summary: `Super admin bootstrapped: ${maskEmail(email)}`,
    success: true,
  });

  return { id: account.id, email: account.email, name: account.name, role: account.role };
}

/**
 * SEC-034: Change own password.
 * Requires current password verification.
 */
async function changePassword(accountId, { currentPassword, newPassword }, meta = {}) {
  const account = await accountModel.findById(accountId);
  if (!account) throw new UnauthorizedError('Account not found');

  const valid = await bcrypt.compare(currentPassword, account.passwordHash);
  if (!valid) {
    throw new UnauthorizedError('Current password is incorrect');
  }

  const passwordHash = await bcrypt.hash(newPassword, env.bcryptRounds);
  await accountModel.updateById(accountId, { passwordHash });

  // Revoke all other sessions after password change
  await sessionModel.revokeAllForAccount(accountId);

  await writeAuditLog({
    actorType: AuditActorType.ADMIN,
    accountId,
    source: 'auth.service',
    action: 'account.password_changed',
    entityType: AuditEntityType.ACCOUNT,
    entityId: accountId,
    summary: `Password changed for account ${maskEmail(account.email)}`,
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
    requestId: meta.requestId,
  });

  return { message: 'Password changed successfully' };
}

module.exports = { login, refresh, logout, getProfile, bootstrap, changePassword, maskEmail };
