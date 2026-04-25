const authService = require('../services/auth.service');

async function login(req, res) {
  const result = await authService.login(req.body, {
    ipAddress: req.ip,
    userAgent: req.get('user-agent'),
    requestId: req.id,
  });
  res.json(result);
}

async function refresh(req, res) {
  const result = await authService.refresh(req.body, {
    ipAddress: req.ip,
    userAgent: req.get('user-agent'),
    requestId: req.id,
  });
  res.json(result);
}

// SEC-009: Pass accountId to logout for ownership verification
async function logout(req, res) {
  await authService.logout({ sessionId: req.body.sessionId, accountId: req.admin.sub });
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
