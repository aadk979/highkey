const express = require('express');
const router = express.Router();
const { rawBody } = require('../middlewares/rawBody.middleware');
const webhookController = require('../controllers/webhook.controller');

// Stripe webhook — uses raw body for signature verification
router.post('/stripe', rawBody, webhookController.handleStripeWebhook);

module.exports = router;
