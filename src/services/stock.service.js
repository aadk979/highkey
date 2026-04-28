const productModel = require("../models/product.model");
const { writeAuditLog } = require("./audit.service");
const { BadRequestError, NotFoundError } = require("../utils/errors");
const { AuditActorType, AuditEntityType } = require("../constants/enums");
const prisma = require("../config/prisma");
const cache = require("../utils/cache");

/**
 * Adjust stock by delta (positive = add, negative = remove).
 * Uses a transaction to ensure atomicity and the DB CHECK constraint prevents going below 0.
 */
async function adjustStock(productId, delta, meta = {}) {
  const product = await productModel.findById(productId);
  if (!product) throw new NotFoundError("Product not found");

  // Atomic check-and-update in a single transaction to prevent TOCTOU race
  const updated = await prisma.$transaction(async (tx) => {
    const result = await tx.product.updateMany({
      where: {
        id: productId,
        ...(delta < 0 ? { availableStock: { gte: Math.abs(delta) } } : {}),
      },
      data: { availableStock: { increment: delta } },
    });

    if (result.count === 0 && delta < 0) {
      throw new BadRequestError(
        `Insufficient stock. Current: ${product.availableStock}, requested delta: ${delta}`,
      );
    }

    return tx.product.findUnique({ where: { id: productId } });
  });

  await writeAuditLog({
    actorType: meta.actorType || AuditActorType.ADMIN,
    accountId: meta.accountId,
    source: "stock.service",
    action: "product.stock_adjusted",
    entityType: AuditEntityType.PRODUCT,
    entityId: productId,
    summary: `Stock adjusted by ${delta}: ${product.availableStock} → ${updated.availableStock}`,
    beforeData: { availableStock: product.availableStock },
    afterData: { availableStock: updated.availableStock },
    requestId: meta.requestId,
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });

  cache.flush('product:');
  return updated;
}

/**
 * SEC-001: Decrement stock for multiple items inside a transaction.
 * Uses atomic updateMany with a WHERE availableStock >= quantity guard to
 * prevent overselling under concurrent checkout requests.
 * The check and decrement happen in a single SQL statement — no race window.
 */
async function decrementStockForItems(tx, items) {
  for (const item of items) {
    const result = await tx.product.updateMany({
      where: { id: item.productId, availableStock: { gte: item.quantity } },
      data: { availableStock: { decrement: item.quantity } },
    });
    if (result.count === 0) {
      const product = await tx.product.findUnique({
        where: { id: item.productId },
        select: { name: true },
      });
      throw new BadRequestError(
        `Insufficient stock for "${product?.name || item.productId}"`,
      );
    }
  }
}

/**
 * Restore stock for items (e.g., on cancellation or abandoned checkout).
 */
async function restoreStockForItems(tx, items) {
  for (const item of items) {
    await productModel.adjustStock(tx, item.productId, item.quantity);
  }
}

module.exports = { adjustStock, decrementStockForItems, restoreStockForItems };
