const { randomUUID } = require('crypto');

/**
 * Attaches a unique server-generated request ID to each incoming request.
 *
 * SEC-022: The authoritative request ID is always server-generated.
 * Client-supplied X-Request-Id is stored separately as correlationId
 * for distributed tracing, but never used as the primary request ID.
 */
function requestId(req, _res, next) {
  req.id = randomUUID();
  // Preserve client-supplied ID for correlation only
  req.correlationId = req.headers['x-request-id'] || null;
  next();
}

module.exports = { requestId };
