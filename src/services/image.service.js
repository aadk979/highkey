const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { randomUUID } = require('crypto');
const env = require('../config/env');
const productModel = require('../models/product.model');
const { NotFoundError, BadRequestError } = require('../utils/errors');
const logger = require('../config/logger');
const cache = require('../utils/cache');

const imageCache = new Map();
const IMAGE_CACHE_MAX_SIZE = 500;

// UUID format regex for sanitizing path components
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// SEC-026: Magic bytes signatures for allowed image types
const MAGIC_BYTES = {
  'image/jpeg': [Buffer.from([0xFF, 0xD8, 0xFF])],
  'image/png':  [Buffer.from([0x89, 0x50, 0x4E, 0x47])],
  'image/gif':  [Buffer.from([0x47, 0x49, 0x46, 0x38])],        // GIF87a or GIF89a
  'image/webp': [Buffer.from('RIFF'), Buffer.from('WEBP')],      // RIFF....WEBP
};

/**
 * SEC-026: Verify file content matches expected image format using magic bytes.
 * Returns true if the file is a valid image, false otherwise.
 */
function verifyMagicBytes(filePath, expectedMime) {
  try {
    const fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(12);
    fs.readSync(fd, buf, 0, 12, 0);
    fs.closeSync(fd);

    switch (expectedMime) {
      case 'image/jpeg':
        return buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF;
      case 'image/png':
        return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4E && buf[3] === 0x47;
      case 'image/gif':
        return buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38;
      case 'image/webp':
        // RIFF header at offset 0, WEBP at offset 8
        return buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP';
      default:
        return false;
    }
  } catch (err) {
    logger.error({ err, filePath }, 'Failed to verify magic bytes');
    return false;
  }
}

/**
 * Ensure upload directory exists for a product.
 */
function ensureProductDir(productId) {
  // Guard against path traversal — productId must be a valid UUID
  if (!UUID_RE.test(productId)) {
    throw new BadRequestError('Invalid product ID format');
  }
  const dir = path.resolve(env.uploadDir, 'products', productId);
  // Verify the resolved path is still under the intended uploads directory
  const uploadsRoot = path.resolve(env.uploadDir);
  if (!dir.startsWith(uploadsRoot)) {
    throw new BadRequestError('Invalid product path');
  }
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

/**
 * Multer storage config — partitioned by product ID.
 */
const storage = multer.diskStorage({
  destination: (req, _file, cb) => {
    const dir = ensureProductDir(req.params.id);
    cb(null, dir);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const id = randomUUID();
    cb(null, `${id}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: env.maxFileSizeMb * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = ['.jpg', '.jpeg', '.png', '.webp', '.gif'];
    const allowedMimes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
    const ext = path.extname(file.originalname).toLowerCase();
    if (!allowed.includes(ext) || !allowedMimes.includes(file.mimetype)) {
      return cb(new BadRequestError(`File type not allowed: ${ext} (${file.mimetype})`));
    }
    cb(null, true);
  },
});

/**
 * Upload images for a product. Appends new image IDs to the product's imageIds array.
 *
 * SEC-026: After Multer stores the file, verifies magic bytes to ensure
 * the file content matches the declared MIME type.
 */
async function uploadImages(productId, files) {
  const product = await productModel.findById(productId);
  if (!product) throw new NotFoundError('Product not found');

  // SEC-026: Verify magic bytes for each uploaded file
  for (const file of files) {
    if (!verifyMagicBytes(file.path, file.mimetype)) {
      // Delete the suspicious file
      try { fs.unlinkSync(file.path); } catch (_) { /* best effort */ }
      // Also clean up any other files already written in this batch
      for (const f of files) {
        if (f !== file) {
          try { fs.unlinkSync(f.path); } catch (_) { /* best effort */ }
        }
      }
      throw new BadRequestError(`File "${file.originalname}" content does not match its declared type (${file.mimetype}). Upload rejected.`);
    }
  }

  const newImageIds = files.map((f) => path.basename(f.filename, path.extname(f.filename)));
  const updatedIds = [...product.imageIds, ...newImageIds];

  await productModel.updateById(productId, { imageIds: updatedIds });

  // Invalidate image URL cache and product cache (product objects embed resolved URLs)
  imageCache.delete(productId);
  cache.flush('product:');
  if (imageCache.size > IMAGE_CACHE_MAX_SIZE) {
    const oldest = imageCache.keys().next().value;
    imageCache.delete(oldest);
  }

  return {
    productId,
    uploadedImages: files.map((f) => ({
      id: path.basename(f.filename, path.extname(f.filename)),
      filename: f.filename,
      url: `${env.serverUrl}/uploads/products/${productId}/${f.filename}`,
    })),
    totalImages: updatedIds.length,
  };
}

/**
 * Delete an image by ID from a product.
 */
async function deleteImage(productId, imageId) {
  const product = await productModel.findById(productId);
  if (!product) throw new NotFoundError('Product not found');

  if (!product.imageIds.includes(imageId)) {
    throw new NotFoundError('Image not found on this product');
  }

  // Find and delete the file
  const productDir = path.resolve(env.uploadDir, 'products', productId);
  if (fs.existsSync(productDir)) {
    const files = fs.readdirSync(productDir);
    const match = files.find((f) => f.startsWith(imageId));
    if (match) {
      fs.unlinkSync(path.join(productDir, match));
    }
  }

  // Remove from imageIds array
  const updatedIds = product.imageIds.filter((id) => id !== imageId);
  await productModel.updateById(productId, { imageIds: updatedIds });

  // Invalidate image URL cache and product cache
  imageCache.delete(productId);
  cache.flush('product:');

  return { productId, deletedImageId: imageId, remainingImages: updatedIds.length };
}

/**
 * Get image URLs for a product (cached).
 */
async function getImageUrls(productId) {
  if (imageCache.has(productId)) {
    return imageCache.get(productId);
  }

  const product = await productModel.findById(productId);
  if (!product) return [];

  const productDir = path.resolve(env.uploadDir, 'products', productId);
  const urls = [];

  if (fs.existsSync(productDir)) {
    const files = fs.readdirSync(productDir);
    for (const imageId of product.imageIds) {
      const match = files.find((f) => f.startsWith(imageId));
      if (match) {
        urls.push({
          id: imageId,
          url: `${env.serverUrl}/uploads/products/${productId}/${match}`,
        });
      }
    }
  }

  imageCache.set(productId, urls);
  return urls;
}

module.exports = { upload, uploadImages, deleteImage, getImageUrls };
