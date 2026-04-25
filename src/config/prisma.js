const { PrismaClient } = require('@prisma/client');
const { PrismaPg } = require('@prisma/adapter-pg');
const { Pool } = require('pg');
const env = require('./env');
const logger = require('./logger');

// SEC-033: Use validated env module instead of reading process.env.DATABASE_URL directly
const connectionString = env.databaseUrl;
const pool = new Pool({ 
  connectionString,
  ssl: { rejectUnauthorized: env.nodeEnv === 'production' }
});
const adapter = new PrismaPg(pool);

const prisma = new PrismaClient({
  adapter,
  log: [
    { level: 'error', emit: 'event' },
    { level: 'warn', emit: 'event' },
  ],
});

prisma.$on('error', (e) => {
  logger.error({ prismaError: e }, 'Prisma client error');
});

prisma.$on('warn', (e) => {
  logger.warn({ prismaWarn: e }, 'Prisma client warning');
});

module.exports = prisma;
