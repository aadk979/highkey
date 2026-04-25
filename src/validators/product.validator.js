const { z } = require('zod');

const createProductSchema = z.object({
  name: z.string().min(1).max(255),
  slug: z.string().min(1).max(255),
  description: z.string().optional(),
  productType: z.enum(['base', 'accessory']),
  isCustomizable: z.boolean().optional().default(false),
  basePriceCents: z.number().int().min(0),
  currencyCode: z.string().length(3).optional().default('SGD'),
  imageIds: z.array(z.string()).optional().default([]),
  isActive: z.boolean().optional().default(true),
  availableStock: z.number().int().min(0).optional().default(0),
});

const updateProductSchema = z.object({
  name: z.string().min(1).max(255).optional(),
  slug: z.string().min(1).max(255).optional(),
  description: z.string().optional(),
  productType: z.enum(['base', 'accessory']).optional(),
  isCustomizable: z.boolean().optional(),
  basePriceCents: z.number().int().min(0).optional(),
  imageIds: z.array(z.string()).optional(),
  isActive: z.boolean().optional(),
});

const adjustStockSchema = z.object({
  delta: z.number().int(),
});

module.exports = { createProductSchema, updateProductSchema, adjustStockSchema };
