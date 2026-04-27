const authService = require('../services/auth.service');
const env = require('../config/env');
const { parseRefreshTtlToMs } = require('../utils/dates');

function setAuthCookies(res, { accessToken, refreshToken, sessionId }) {
  const isProd = env.nodeEnv === 'production';
  const refreshMs = parseRefreshTtlToMs(env.jwtRefreshTtl);
  
  res.cookie('accessToken', accessToken, { httpOnly: true, secure: isProd, sameSite: 'lax', maxAge: refreshMs });
  res.cookie('refreshToken', refreshToken, { httpOnly: true, secure: isProd, sameSite: 'lax', path: '/api/v1/admin/auth/refresh', maxAge: refreshMs });
  res.cookie('sessionId', sessionId, { httpOnly: true, secure: isProd, sameSite: 'lax', maxAge: refreshMs });
}

function clearAuthCookies(res) {
  const isProd = env.nodeEnv === 'production';
  res.clearCookie('accessToken', { httpOnly: true, secure: isProd, sameSite: 'lax' });
  res.clearCookie('refreshToken', { httpOnly: true, secure: isProd, sameSite: 'lax', path: '/api/v1/admin/auth/refresh' });
  res.clearCookie('sessionId', { httpOnly: true, secure: isProd, sameSite: 'lax' });
}

async function login(req, res) {
  const result = await authService.login(req.body, {
    ipAddress: req.ip,
    userAgent: req.get('user-agent'),
    requestId: req.id,
  });
  setAuthCookies(res, result);
  res.json({ message: 'Logged in successfully', admin: result.admin });
}

async function refresh(req, res) {
  const refreshToken = req.cookies.refreshToken;
  const sessionId = req.cookies.sessionId;
  
  if (!refreshToken || !sessionId) {
    return res.status(401).json({ error: 'Missing refresh token or session ID in cookies' });
  }

  const result = await authService.refresh({ refreshToken, sessionId }, {
    ipAddress: req.ip,
    userAgent: req.get('user-agent'),
    requestId: req.id,
  });
  setAuthCookies(res, result);
  res.json({ message: 'Token refreshed' });
}

// SEC-009: Pass accountId to logout for ownership verification
async function logout(req, res) {
  const sessionId = req.cookies.sessionId || req.body.sessionId;
  await authService.logout({ sessionId, accountId: req.admin.sub });
  clearAuthCookies(res);
  res.json({ message: 'Logged out' });
}

async function me(req, res) {
  const profile = await authService.getProfile(req.admin.sub);
  res.json(profile);
}

async function bootstrapAdmin(req, res) {
  const result = await authService.bootstrap(req.body);
  res.status(201).json(result);
}

// SEC-034: Password change endpoint
async function changePassword(req, res) {
  const result = await authService.changePassword(req.admin.sub, req.body, {
    ipAddress: req.ip,
    userAgent: req.get('user-agent'),
    requestId: req.id,
  });
  res.json(result);
}

module.exports = { login, refresh, logout, me, bootstrapAdmin, changePassword };
