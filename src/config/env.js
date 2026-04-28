const dotenv = require('dotenv');
dotenv.config();

const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT, 10) || 4000,
  databaseUrl: process.env.DATABASE_URL,

  jwtAccessSecret: process.env.JWT_ACCESS_SECRET,
  jwtRefreshSecret: process.env.JWT_REFRESH_SECRET,
  jwtAccessTtl: process.env.JWT_ACCESS_TTL || '15m',
  jwtRefreshTtl: process.env.JWT_REFRESH_TTL || '30d',

  stripeSecretKey: process.env.STRIPE_SECRET_KEY,
  stripeWebhookSecret: process.env.STRIPE_WEBHOOK_SECRET,
  stripeMode: process.env.STRIPE_MODE || 'test',

  frontendSuccessUrl: process.env.FRONTEND_SUCCESS_URL,
  frontendCancelUrl: process.env.FRONTEND_CANCEL_URL,

  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:3000',
  bcryptRounds: parseInt(process.env.BCRYPT_ROUNDS, 10) || 12,

  uploadDir: process.env.UPLOAD_DIR || 'uploads',
  maxFileSizeMb: parseInt(process.env.MAX_FILE_SIZE_MB, 10) || 5,

  serverUrl: process.env.SERVER_URL || `http://localhost:${process.env.PORT || 4000}`,

  // Set BOOTSTRAP_ENABLED=true only for the initial admin account creation.
  // In production this defaults to false so the endpoint is not reachable.
  bootstrapEnabled: process.env.BOOTSTRAP_ENABLED === 'true',
};

// Validate required vars in production
if (env.nodeEnv === 'production') {
  const required = [
    'databaseUrl', 'jwtAccessSecret', 'jwtRefreshSecret',
    'stripeSecretKey', 'stripeWebhookSecret',
    'frontendSuccessUrl', 'frontendCancelUrl', 'corsOrigin',
  ];
  for (const key of required) {
    if (!env[key]) {
      throw new Error(`Missing required env var: ${key}`);
    }
  }
  // Ensure JWT secrets are not default/weak values
  if (env.jwtAccessSecret.length < 32 || env.jwtAccessSecret.startsWith('change-me')) {
    throw new Error('JWT_ACCESS_SECRET is too weak or uses a default value');
  }
  if (env.jwtRefreshSecret.length < 32 || env.jwtRefreshSecret.startsWith('change-me')) {
    throw new Error('JWT_REFRESH_SECRET is too weak or uses a default value');
  }
  // Ensure Stripe is in live mode for production
  if (env.stripeMode !== 'live') {
    console.warn('WARNING: STRIPE_MODE is not set to "live" in production');
  }
}

module.exports = env;
