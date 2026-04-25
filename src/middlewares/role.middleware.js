const { ForbiddenError } = require('../utils/errors');

/**
 * Returns middleware that checks if the authenticated admin has one of the allowed roles.
 * Must be used AFTER authenticate middleware.
 */
function requireRole(...allowedRoles) {
  return (req, _res, next) => {
    if (!req.admin || !allowedRoles.includes(req.admin.role)) {
      throw new ForbiddenError('Insufficient permissions');
    }
    next();
  };
}

module.exports = { requireRole };
