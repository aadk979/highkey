const express = require('express');
const rateLimit = require('express-rate-limit');
const router = express.Router();

const { authenticate } = require('../middlewares/auth.middleware');
const { requireRole } = require('../middlewares/role.middleware');
const { validate, validateQuery } = require('../middlewares/validate.middleware');
const env = require('../config/env');

// Controllers
const authController = require('../controllers/auth.controller');
const productController = require('../controllers/product.controller');
const collectionLocationController = require('../controllers/collectionLocation.controller');
const promotionController = require('../controllers/promotion.controller');
const orderController = require('../controllers/order.controller');
const paymentController = require('../controllers/payment.controller');
const auditController = require('../controllers/audit.controller');
const refundService = require('../services/refund.service');
const imageService = require('../services/image.service');

// Validators
const { loginSchema, refreshSchema, logoutSchema, bootstrapSchema, changePasswordSchema } = require('../validators/auth.validator');
const { createProductSchema, updateProductSchema, adjustStockSchema } = require('../validators/product.validator');
const { createLocationSchema, updateLocationSchema } = require('../validators/collectionLocation.validator');
const { createPromotionSchema, updatePromotionSchema } = require('../validators/promotion.validator');
const { updateStatusSchema, listOrdersQuerySchema } = require('../validators/order.validator');
const { refundSchema } = require('../validators/adminOrder.validator');

// ── Auth (rate-limited, no JWT required) ──
// SEC-025: Reduced from 20 to 5 attempts per 15 minutes
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 5 });

router.post('/auth/login', authLimiter, validate(loginSchema), authController.login);
router.post('/auth/refresh', authLimiter, authController.refresh);

// Bootstrap is disabled in production unless BOOTSTRAP_ENABLED=true is explicitly set.
// Remove the env flag once the initial super admin account is created.
if (env.nodeEnv !== 'production' || env.bootstrapEnabled) {
  router.post('/auth/bootstrap', authLimiter, validate(bootstrapSchema), authController.bootstrapAdmin);
}

// ── All routes below require auth ──
router.use(authenticate);

router.post('/auth/logout', authController.logout);
router.get('/auth/me', authController.me);
// SEC-034: Password change endpoint
router.patch('/auth/password', validate(changePasswordSchema), authController.changePassword);

// ── Products ──
router.get('/products', productController.listAll);
router.post('/products', validate(createProductSchema), productController.create);
router.get('/products/:id', productController.getById);
router.patch('/products/:id', validate(updateProductSchema), productController.update);
router.patch('/products/:id/stock', validate(adjustStockSchema), productController.adjustStock);
router.patch('/products/:id/activate', productController.activate);
router.patch('/products/:id/deactivate', productController.deactivate);

// Product images — validate UUID params to prevent path traversal
const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

router.post('/products/:id/images', imageService.upload.array('images', 10), async (req, res) => {
  if (!uuidRegex.test(req.params.id)) return res.status(400).json({ error: 'Invalid product ID' });
  const result = await imageService.uploadImages(req.params.id, req.files);
  res.status(201).json(result);
});
router.delete('/products/:id/images/:imageId', async (req, res) => {
  if (!uuidRegex.test(req.params.id)) return res.status(400).json({ error: 'Invalid product ID' });
  if (!uuidRegex.test(req.params.imageId)) return res.status(400).json({ error: 'Invalid image ID' });
  const result = await imageService.deleteImage(req.params.id, req.params.imageId);
  res.json(result);
});
router.get('/products/:id/images', async (req, res) => {
  if (!uuidRegex.test(req.params.id)) return res.status(400).json({ error: 'Invalid product ID' });
  const urls = await imageService.getImageUrls(req.params.id);
  res.json({ images: urls });
});

// ── Collection Locations ──
router.get('/collection-locations', collectionLocationController.listAll);
router.post('/collection-locations', validate(createLocationSchema), collectionLocationController.create);
router.get('/collection-locations/:id', collectionLocationController.getById);
router.patch('/collection-locations/:id', validate(updateLocationSchema), collectionLocationController.update);
router.patch('/collection-locations/:id/activate', collectionLocationController.activate);
router.patch('/collection-locations/:id/deactivate', collectionLocationController.deactivate);

// ── Promotions ──
router.get('/promotions', promotionController.listAll);
router.post('/promotions', validate(createPromotionSchema), promotionController.create);
router.get('/promotions/:id', promotionController.getById);
router.patch('/promotions/:id', validate(updatePromotionSchema), promotionController.update);
router.patch('/promotions/:id/activate', promotionController.activate);
router.patch('/promotions/:id/deactivate', promotionController.deactivate);

// ── Orders ──
router.get('/orders', validateQuery(listOrdersQuerySchema), orderController.listOrders);
router.get('/orders/:id', orderController.getById);
router.patch('/orders/:id/status', validate(updateStatusSchema), orderController.updateStatus);
router.post('/orders/:id/cancel', orderController.cancelOrder);
// SEC-014: Restrict refund endpoint to super_admin role
router.post('/orders/:id/refunds', requireRole('super_admin'), validate(refundSchema), async (req, res) => {
  const result = await refundService.createRefund(req.params.id, req.body, {
    accountId: req.admin.sub, requestId: req.id, ipAddress: req.ip, userAgent: req.get('user-agent'),
  });
  res.json(result);
});
router.get('/orders/:id/payments', orderController.getPayments);
router.get('/orders/:id/audit-logs', orderController.getAuditLogs);
router.post('/orders/:id/payment-link', orderController.generatePaymentLink);

// ── Finance / API ops ──
router.get('/payments', paymentController.listPayments);
router.get('/refunds', auditController.listRefunds);
router.get('/disputes', auditController.listDisputes);
router.get('/stripe-events', auditController.listStripeEvents);
router.post('/stripe-events/:id/reprocess', requireRole('super_admin'), auditController.reprocessEvent);
router.get('/audit-logs', auditController.listAuditLogs);

module.exports = router;
