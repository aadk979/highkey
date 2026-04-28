const jwt = require('jsonwebtoken');
const { randomBytes } = require('crypto');
const env = require('../config/env');

// SEC-028: JWT signing and verification options with audience, issuer, and algorithm pinning
const JWT_SIGN_OPTIONS = {
  issuer: 'highkey-backend',
  audience: 'highkey-admin',
  algorithm: 'HS256',
};

const JWT_VERIFY_OPTIONS = {
  issuer: 'highkey-backend',
  audience: 'highkey-admin',
  algorithms: ['HS256'],
};

function signAccessToken(payload) {
  return jwt.sign(payload, env.jwtAccessSecret, { ...JWT_SIGN_OPTIONS, expiresIn: env.jwtAccessTtl });
}

function signRefreshToken(payload) {
  return jwt.sign(payload, env.jwtRefreshSecret, { ...JWT_SIGN_OPTIONS, expiresIn: env.jwtRefreshTtl });
}

function verifyAccessToken(token) {
  try {
    return jwt.verify(token, env.jwtAccessSecret, JWT_VERIFY_OPTIONS);
  } catch {
    return null;
  }
}

function verifyRefreshToken(token) {
  try {
    return jwt.verify(token, env.jwtRefreshSecret, JWT_VERIFY_OPTIONS);
  } catch {
    return null;
  }
}

/**
 * Generate a URL-safe public token for order lookup.
 * Produces `length` hex characters from ceil(length/2) random bytes.
 */
function generatePublicToken(length = 32) {
  return randomBytes(Math.ceil(length / 2)).toString('hex').slice(0, length);
}

module.exports = {
  signAccessToken,
  signRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
  generatePublicToken,
};
