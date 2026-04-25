const productModel = require('../models/product.model');
const promotionService = require('./promotion.service');
const { BadRequestError } = require('../utils/errors');
const { percentageDiscount } = require('../utils/money');

/**
 * Build a full price quote from cart payload.
 * Computes subtotal, discount, shipping, tax, and grand total — all server-side.
 *
 * @param {Object} payload - { items, promotionId, customer, fulfillment }
 * @returns {Object} { items, subtotalCents, discountTotalCents, taxTotalCents, shippingTotalCents, grandTotalCents, promotionResult, orderData, itemRows, stripeLineItems }
 */
async function buildQuote(payload) {
  const { items, promotionId, customer, fulfillment } = payload;

  if (!items || items.length === 0) throw new BadRequestError('Cart is empty');
  if (items.length > 50) throw new BadRequestError('Cart cannot exceed 50 line items');

  // Check for duplicate productIds
  const seen = new Set();
  for (const item of items) {
    if (seen.has(item.productId)) {
      throw new BadRequestError(`Duplicate product in cart: ${item.productId}`);
    }
    seen.add(item.productId);
  }

  // Fetch all products
  const productIds = items.map((i) => i.productId);
  const products = await productModel.findByIds(productIds);
  const productMap = new Map(products.map((p) => [p.id, p]));

  // Validate products
  for (const item of items) {
    const product = productMap.get(item.productId);
    if (!product) throw new BadRequestError(`Product not found: ${item.productId}`);
    if (!product.isActive) throw new BadRequestError(`Product not active: ${product.name}`);
    // SEC-021: Generic error without revealing exact stock count
    if (product.availableStock < item.quantity) {
      throw new BadRequestError(`Requested quantity is not available for ${product.name}`);
    }
  }

  // Resolve promotion
  const promotionResult = await promotionService.resolveForCheckout(promotionId, {
    productIds,
    countryCode: customer?.countryCode,
    phone: customer?.phone,
  });

  const promo = promotionResult.promotion;

  // Compute line items
  let subtotalCents = 0;
  let discountTotalCents = 0;

  const computedItems = items.map((item) => {
    const product = productMap.get(item.productId);
    const unitPriceCents = product.basePriceCents;
    const lineSubtotal = unitPriceCents * item.quantity;
    let discountCents = 0;

    if (promo) {
      const isApplicable = promo.storeWide || promo.productId === item.productId;
      if (isApplicable) {
        if (promo.discountPercentage) {
          discountCents = percentageDiscount(lineSubtotal, promo.discountPercentage);
        } else if (promo.discountValueCents) {
          // Fixed discount applied per line (capped at line subtotal)
          discountCents = Math.min(promo.discountValueCents * item.quantity, lineSubtotal);
        }
      }
    }

    const lineTotalCents = lineSubtotal - discountCents;
    subtotalCents += lineSubtotal;
    discountTotalCents += discountCents;

    return {
      productId: item.productId,
      name: product.name,
      slug: product.slug,
      quantity: item.quantity,
      unitPriceCents,
      discountCents,
      lineTotalCents,
      appliedPromotionId: discountCents > 0 ? promo?.id : null,
    };
  });

  // Shipping (placeholder logic — extend later)
  const shippingTotalCents = fulfillment?.method === 'delivery' ? 500 : 0;

  // Tax (placeholder — extend later)
  const taxTotalCents = 0;

  const grandTotalCents = Math.max(0, subtotalCents - discountTotalCents + shippingTotalCents + taxTotalCents);

  // SEC-010: Build Stripe line items at the original unit price per item.
  // Discounts are applied as a separate negative-priced "Discount" line item
  // to avoid rounding errors from dividing lineTotalCents by quantity.
  const stripeLineItems = computedItems.map((item) => ({
    price_data: {
      currency: 'sgd',
      product_data: { name: item.name },
      unit_amount: item.unitPriceCents,
    },
    quantity: item.quantity,
  }));

  // Add discount as a separate line item (negative not supported by Stripe,
  // so we use a dedicated coupon-like line). Actually, Stripe doesn't support
  // negative unit_amount, so the clean approach is to use the discounted
  // per-unit amount with careful rounding that ensures total matches.
  // We track any rounding remainder and add it to the first line item.
  if (discountTotalCents > 0) {
    // Recalculate Stripe line items with discounted per-unit amounts
    let stripeTotal = 0;
    for (let i = 0; i < computedItems.length; i++) {
      const item = computedItems[i];
      const perUnit = Math.round(item.lineTotalCents / item.quantity);
      stripeLineItems[i].price_data.unit_amount = perUnit;
      stripeTotal += perUnit * item.quantity;
    }
    // Handle rounding remainder: adjust the first product line item
    const expectedTotal = grandTotalCents - shippingTotalCents - taxTotalCents;
    const diff = expectedTotal - stripeTotal;
    if (diff !== 0 && stripeLineItems.length > 0) {
      stripeLineItems[0].price_data.unit_amount += diff;
    }
  }

  // Add shipping as a line item if applicable
  if (shippingTotalCents > 0) {
    stripeLineItems.push({
      price_data: {
        currency: 'sgd',
        product_data: { name: 'Shipping' },
        unit_amount: shippingTotalCents,
      },
      quantity: 1,
    });
  }

  return {
    items: computedItems,
    subtotalCents,
    discountTotalCents,
    taxTotalCents,
    shippingTotalCents,
    grandTotalCents,
    currencyCode: 'SGD',
    promotionResult: {
      id: promo?.id || null,
      applied: promotionResult.applied,
      reason: promotionResult.reason,
    },
    stripeLineItems,
  };
}

module.exports = { buildQuote };
