const { z } = require('zod');

const createLocationSchema = z.object({
  name: z.string().min(1).max(255),
  address: z.string().min(1),
  postalCode: z.string().max(16).optional(),
  instructions: z.string().optional(),
  isActive: z.boolean().optional().default(true),
});

const updateLocationSchema = z.object({
  name: z.string().min(1).max(255).optional(),
  address: z.string().min(1).optional(),
  postalCode: z.string().max(16).optional(),
  instructions: z.string().optional(),
  isActive: z.boolean().optional(),
});

module.exports = { createLocationSchema, updateLocationSchema };
