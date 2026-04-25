const logger = require('../config/logger');
const { AppError } = require('../utils/errors');

/**
 * Global Express error handler.
 * Express 5 automatically forwards async errors here.
 */
function errorHandler(err, req, res, _next) {
  // Handle known application errors
  if (err instanceof AppError) {
    logger.warn(
      { requestId: req.id, statusCode: err.statusCode, message: err.message },
      'Application error'
    );
    return res.status(err.statusCode).json({
      error: err.message,
      ...(err.details && { details: err.details }),
    });
  }

  // Zod validation errors
  if (err.name === 'ZodError') {
    return res.status(400).json({
      error: 'Validation failed',
      details: err.errors.map((e) => ({
        path: e.path.join('.'),
        message: e.message,
      })),
    });
  }

  // Multer file upload errors
  if (err.name === 'MulterError') {
    const status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
    return res.status(status).json({ error: `Upload error: ${err.message}` });
  }

  // Prisma known errors — do NOT expose error codes or metadata to client
  if (err.code && err.code.startsWith('P')) {
    logger.error({ requestId: req.id, prismaCode: err.code, meta: err.meta }, 'Prisma error');
    return res.status(409).json({ error: 'A database constraint was violated' });
  }

  // Unknown errors
  logger.error({ requestId: req.id, err }, 'Unhandled error');
  res.status(500).json({ error: 'Internal server error' });
}

module.exports = { errorHandler };
