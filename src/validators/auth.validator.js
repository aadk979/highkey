const { z } = require('zod');

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
});

const refreshSchema = z.object({
  refreshToken: z.string().min(1),
  sessionId: z.string().uuid(),
});

const logoutSchema = z.object({
  sessionId: z.string().uuid().optional(),
});

const bootstrapSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8).max(128),
  name: z.string().min(1).max(255),
});

// SEC-034: Password change schema
const changePasswordSchema = z.object({
  currentPassword: z.string().min(8),
  newPassword: z.string().min(8).max(128),
});

module.exports = { loginSchema, refreshSchema, logoutSchema, bootstrapSchema, changePasswordSchema };
