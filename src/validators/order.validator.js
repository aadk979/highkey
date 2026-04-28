const { z } = require('zod');
const { OrderStatus, PaymentStatus } = require('../constants/enums');

const checkoutSchema = z.object({
  items: z.array(z.object({
    productId: z.string().uuid(),
    quantity: z.number().int().min(1).max(99),
  })).min(1).max(20),
  promotionId: z.string().uuid().optional().nullable(),
  customer: z.object({
    name: z.string().min(1).max(255),
    email: z.string().email(),
    countryCode: z.string().min(1).max(8),
    phone: z.string().min(1).max(32),
  }),
  fulfillment: z.object({
    method: z.enum(['self_collect', 'delivery']),
    collectionLocationId: z.string().uuid().optional().nullable(),
    deliveryAddress: z.string().optional().nullable(),
  }),
  // SEC-020: Replace z.any() with a bounded, structured schema.
  // Accepts a shallow key-value map with string/number/boolean values.
  // Max 50 keys, max 500 char per string value — prevents abuse and stored XSS vectors.
  customizationMeta: z.record(
    z.string().max(100),
    z.union([z.string().max(500), z.number(), z.boolean()])
  ).optional().nullable().refine(
    (val) => !val || Object.keys(val).length <= 50,
    { message: 'customizationMeta cannot have more than 50 keys' }
  ),
  customerNote: z.string().max(1000).optional().nullable(),
});

// SEC-007: Removed 'cancelled', 'refunded', 'disputed' from the enum.
// These states must only be reached via dedicated endpoints:
//   - cancelled → POST /orders/:id/cancel
//   - refunded  → via Stripe webhook (refund.created/charge.refunded)
//   - disputed  → via Stripe webhook (charge.dispute.created)
const updateStatusSchema = z.object({
  status: z.enum([
    'received', 'preparing', 'shipped_out', 'delivered',
    'collection_scheduled', 'collected',
  ]),
});

const listOrdersQuerySchema = z.object({
  status: z.enum(Object.values(OrderStatus)).optional(),
  paymentStatus: z.enum(Object.values(PaymentStatus)).optional(),
  email: z.string().max(255).optional(),
  phone: z.string().max(32).optional(),
  orderNumber: z.string().regex(/^\d+$/).optional(),
  from: z.string().datetime({ offset: true }).optional(),
  to: z.string().datetime({ offset: true }).optional(),
  page: z.string().regex(/^\d+$/).optional(),
  limit: z.string().regex(/^\d+$/).optional(),
});

module.exports = { checkoutSchema, updateStatusSchema, listOrdersQuerySchema };
