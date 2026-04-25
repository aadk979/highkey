const express = require('express');
const rateLimit = require('express-rate-limit');
const router = express.Router();
const productController = require('../controllers/product.controller');
const collectionLocationController = require('../controllers/collectionLocation.controller');
const orderController = require('../controllers/order.controller');

// Products
router.get('/products', productController.listActive);
router.get('/products/:slug', productController.getBySlug);

// Collection locations
router.get('/collection-locations', collectionLocationController.listActive);

// Checkout
const { validate } = require('../middlewares/validate.middleware');
const { checkoutSchema } = require('../validators/order.validator');

const checkoutLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  message: { error: 'Too many checkout requests, please try again later' },
});

router.post('/checkout/quote', checkoutLimiter, validate(checkoutSchema), orderController.quote);
router.post('/checkout/session', checkoutLimiter, validate(checkoutSchema), orderController.createCheckoutSession);

// SEC-024: Dedicated rate limiter for public order token lookup
const orderLookupLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  message: { error: 'Too many order lookup requests, please try again later' },
});

// Public order lookup
router.get('/orders/:publicToken', orderLookupLimiter, orderController.getByPublicToken);

module.exports = router;
