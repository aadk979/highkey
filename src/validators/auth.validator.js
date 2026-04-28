const { z } = require('zod');

// Complexity rules applied to creation and change — not to login (which just verifies).
const strongPassword = z.string()
  .min(8)
  .max(128)
  .refine((pwd) => /[A-Z]/.test(pwd), { message: 'Password must contain at least one uppercase letter' })
  .refine((pwd) => /[a-z]/.test(pwd), { message: 'Password must contain at least one lowercase letter' })
  .refine((pwd) => /[0-9]/.test(pwd), { message: 'Password must contain at least one number' });

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8).max(128),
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
  password: strongPassword,
  name: z.string().min(1).max(255),
});

// SEC-034: Password change schema
const changePasswordSchema = z.object({
  currentPassword: z.string().min(8).max(128),
  newPassword: strongPassword,
});

module.exports = { loginSchema, refreshSchema, logoutSchema, bootstrapSchema, changePasswordSchema };
