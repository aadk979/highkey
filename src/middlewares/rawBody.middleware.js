const express = require('express');

/**
 * Captures the raw request body for Stripe webhook signature verification.
 * Must be applied BEFORE any JSON body parser on the webhook route.
 */
function rawBody(req, res, next) {
  express.raw({ type: 'application/json', limit: '100kb' })(req, res, (err) => {
    if (err) return next(err);
    // express.raw sets req.body to a Buffer; keep it for signature verification
    req.rawBody = req.body;
    next();
  });
}

module.exports = { rawBody };
