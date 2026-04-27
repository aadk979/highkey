const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');
const path = require('path');
const env = require('./config/env');
const logger = require('./config/logger');
const { requestId } = require('./middlewares/requestId.middleware');
const { errorHandler } = require('./middlewares/error.middleware');
const routes = require('./routes');
const prisma = require('./config/prisma');

const app = express();

// ── Security ──
app.use(helmet());
app.use(cors({ origin: env.corsOrigin, credentials: true }));

// ── Request ID ──
app.use(requestId);

// ── Cookie parsing ──
app.use(cookieParser());

// ── Set request ID on response for tracing ──
app.use((req, res, next) => {
  res.setHeader('X-Request-Id', req.id);
  next();
});

// ── Request logging ──
app.use((req, _res, next) => {
  logger.info({ method: req.method, url: req.url, requestId: req.id }, 'incoming request');
  next();
});

// ── Body parsing ──
// JSON for all routes EXCEPT the Stripe webhook (which needs raw body)
app.use((req, res, next) => {
  if (req.originalUrl === '/api/v1/webhooks/stripe') {
    return next();
  }
  express.json({ limit: '2mb' })(req, res, next);
});
app.use((req, res, next) => {
  if (req.originalUrl === '/api/v1/webhooks/stripe') {
    return next();
  }
  express.urlencoded({ extended: true, limit: '2mb' })(req, res, next);
});

// ── Static files — uploaded images ──
app.use('/uploads', express.static(path.resolve(env.uploadDir), {
  maxAge: '1d',
  setHeaders: (res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=86400');
  },
}));

// ── Rate limiting ──
// SEC-023 TODO: The default in-memory store is NOT cluster-safe.
// In a multi-process/multi-pod deployment, each instance maintains independent
// counters, effectively multiplying the limit by the number of processes.
// For production multi-instance deployments, replace with a Redis-backed store:
//   const RedisStore = require('rate-limit-redis');
//   store: new RedisStore({ sendCommand: (...args) => redisClient.sendCommand(args) }),
const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 min
  max: 500,
  standardHeaders: true,
  legacyHeaders: false,
});
app.use(globalLimiter);

// ── Health / Readiness ──
app.get('/health', (_req, res) => res.json({ status: 'ok' }));
app.get('/ready', async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: 'ready', db: 'connected' });
  } catch {
    res.status(503).json({ status: 'not ready', db: 'disconnected' });
  }
});

// ── API routes ──
app.use(routes);

// ── 404 ──
app.use((_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// ── Global error handler ──
app.use(errorHandler);

module.exports = app;
