const env = require('./config/env');
const logger = require('./config/logger');
const app = require('./app');

const prisma = require('./config/prisma');

const server = app.listen(env.port, () => {
  logger.info({ port: env.port, env: env.nodeEnv }, '🚀 HighKey backend running');
});

// Graceful shutdown
const shutdown = async (signal) => {
  logger.info({ signal }, 'Shutting down gracefully…');
  server.close(async () => {
    try {
      await prisma.$disconnect();
      logger.info('Database connections closed');
    } catch (err) {
      logger.error({ err }, 'Error disconnecting Prisma');
    }
    logger.info('HTTP server closed');
    process.exit(0);
  });
  setTimeout(() => {
    logger.error('Forced shutdown after timeout');
    process.exit(1);
  }, 10_000);
};

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('unhandledRejection', (err) => {
  logger.fatal({ err }, 'Unhandled rejection');
  process.exit(1);
});
process.on('uncaughtException', (err) => {
  logger.fatal({ err }, 'Uncaught exception');
  process.exit(1);
});
