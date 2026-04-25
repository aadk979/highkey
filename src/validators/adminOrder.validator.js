const { z } = require('zod');

const refundSchema = z.object({
  amountCents: z.number().int().min(1).optional(),
  full: z.boolean().optional(),
  reason: z.enum(['requested_by_customer', 'duplicate', 'fraudulent', 'other']).optional().default('requested_by_customer'),
  note: z.string().max(500).optional(),
});

module.exports = { refundSchema };
