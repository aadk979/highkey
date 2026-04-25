const { z } = require('zod');

const createPromotionSchema = z.object({
  productId: z.string().uuid().optional().nullable(),
  storeWide: z.boolean().default(false),
  discountPercentage: z.number().min(0).max(100).optional().nullable(),
  discountValueCents: z.number().int().min(0).optional().nullable(),
  startDate: z.string().datetime(),
  endDate: z.string().datetime(),
  trackByPhone: z.boolean().default(false),
  usageLimit: z.number().int().min(1).optional().nullable(),
  isActive: z.boolean().optional().default(true),
}).refine(
  (data) => {
    const hasPct = data.discountPercentage != null && data.discountPercentage > 0;
    const hasVal = data.discountValueCents != null && data.discountValueCents > 0;
    return hasPct || hasVal;
  },
  { message: 'Either discountPercentage or discountValueCents must be provided' }
).refine(
  (data) => new Date(data.endDate) > new Date(data.startDate),
  { message: 'endDate must be after startDate' }
);

// SEC-027: Added zero-discount refinement to match createPromotionSchema.
// Prevents accidentally setting both discount fields to 0 during an update.
const updatePromotionSchema = z.object({
  productId: z.string().uuid().optional().nullable(),
  storeWide: z.boolean().optional(),
  discountPercentage: z.number().min(0).max(100).optional().nullable(),
  discountValueCents: z.number().int().min(0).optional().nullable(),
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
  trackByPhone: z.boolean().optional(),
  usageLimit: z.number().int().min(1).optional().nullable(),
  isActive: z.boolean().optional(),
}).refine(
  (data) => {
    // Only enforce if both discount fields are explicitly provided
    const pctProvided = data.discountPercentage !== undefined;
    const valProvided = data.discountValueCents !== undefined;
    if (!pctProvided && !valProvided) return true; // not touching discount fields
    const hasPct = data.discountPercentage != null && data.discountPercentage > 0;
    const hasVal = data.discountValueCents != null && data.discountValueCents > 0;
    // If either field is provided, at least one must be > 0
    return hasPct || hasVal;
  },
  { message: 'At least one of discountPercentage or discountValueCents must be greater than 0' }
);

module.exports = { createPromotionSchema, updatePromotionSchema };
