/**
 * Shared enum constants — mirrors Prisma enums for use in service/validation logic.
 */

const AdminRole = Object.freeze({
  ADMIN: 'admin',
  SUPER_ADMIN: 'super_admin',
});

const FulfillmentMethod = Object.freeze({
  SELF_COLLECT: 'self_collect',
  DELIVERY: 'delivery',
});

const OrderStatus = Object.freeze({
  RECEIVED: 'received',
  PREPARING: 'preparing',
  SHIPPED_OUT: 'shipped_out',
  DELIVERED: 'delivered',
  COLLECTION_SCHEDULED: 'collection_scheduled',
  COLLECTED: 'collected',
  CANCELLED: 'cancelled',
  REFUNDED: 'refunded',
  DISPUTED: 'disputed',
});

const PaymentStatus = Object.freeze({
  PENDING: 'pending',
  REQUIRES_ACTION: 'requires_action',
  PAID: 'paid',
  FAILED: 'failed',
  CANCELLED: 'cancelled',
  PARTIALLY_REFUNDED: 'partially_refunded',
  REFUNDED: 'refunded',
  DISPUTED: 'disputed',
  DISPUTED_WON: 'disputed_won',
  DISPUTED_LOST: 'disputed_lost',
});

const PaymentProvider = Object.freeze({
  STRIPE: 'stripe',
});

const ProductType = Object.freeze({
  BASE: 'base',
  ACCESSORY: 'accessory',
});

const StripeMode = Object.freeze({
  TEST: 'test',
  LIVE: 'live',
});

const StripeEventProcessingStatus = Object.freeze({
  RECEIVED: 'received',
  PROCESSING: 'processing',
  PROCESSED: 'processed',
  FAILED: 'failed',
  IGNORED: 'ignored',
});

const AuditActorType = Object.freeze({
  ADMIN: 'admin',
  SYSTEM: 'system',
  STRIPE_WEBHOOK: 'stripe_webhook',
});

const AuditEntityType = Object.freeze({
  ACCOUNT: 'account',
  ADMIN_SESSION: 'admin_session',
  PRODUCT: 'product',
  PROMOTION: 'promotion',
  COLLECTION_LOCATION: 'collection_location',
  ORDER: 'order',
  ORDER_ITEM: 'order_item',
  PAYMENT: 'payment',
  PAYMENT_REFUND: 'payment_refund',
  PAYMENT_DISPUTE: 'payment_dispute',
  STRIPE_EVENT: 'stripe_event',
});

module.exports = {
  AdminRole,
  FulfillmentMethod,
  OrderStatus,
  PaymentStatus,
  PaymentProvider,
  ProductType,
  StripeMode,
  StripeEventProcessingStatus,
  AuditActorType,
  AuditEntityType,
};
