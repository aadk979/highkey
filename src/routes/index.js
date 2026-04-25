const express = require('express');
const router = express.Router();

const publicRoutes = require('./public.routes');
const adminRoutes = require('./admin.routes');
const webhookRoutes = require('./webhook.routes');

// Mount route groups
router.use('/api/v1', publicRoutes);
router.use('/api/v1/admin', adminRoutes);
router.use('/api/v1/webhooks', webhookRoutes);

module.exports = router;
