const stripeWebhookService = require('../services/stripeWebhook.service');
const logger = require('../config/logger');

async function handleStripeWebhook(req, res) {
  const signature = req.headers['stripe-signature'];
  if (!signature) {
    return res.status(400).json({ error: 'Missing stripe-signature header' });
  }
  if (!req.rawBody || !Buffer.isBuffer(req.rawBody)) {
    return res.status(400).json({ error: 'Missing or invalid raw body' });
  }

  try {
    const result = await stripeWebhookService.processWebhook(req.rawBody, signature);
    res.json(result);
  } catch (err) {
    logger.error({ err }, 'Webhook processing error');
    // Return 200 to Stripe to prevent retries for signature/parsing errors
    // Return 500 only for truly unexpected errors
    if (err.type === 'StripeSignatureVerificationError') {
      return res.status(400).json({ error: 'Invalid signature' });
    }
    res.status(500).json({ error: 'Webhook processing failed' });
  }
}

module.exports = { handleStripeWebhook };
