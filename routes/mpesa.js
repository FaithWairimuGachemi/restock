// Cyzora Pay tells us here when an M-PESA prompt ends (set the URL on Cyzora's Webhooks page:
// https://<site>/api/mpesa/webhook, events charge.succeeded and charge.failed).
const crypto = require('crypto');
const express = require('express');
const db = require('../config/db');
const mpesa = require('../services/mpesa');
const { RECEIPT_PENDING, askProvider, applyMpesaResult } = require('../services/orders');

const router = express.Router();

// the signature is a hex HMAC-SHA256 of the raw body, keyed with the webhook secret
function signedByCyzora(req) {
  const secret = process.env.CYZORA_WEBHOOK_SECRET;
  if (!secret) return true; // optional: every webhook is checked with Cyzora anyway
  const expected = crypto.createHmac('sha256', secret).update(req.rawBody || '').digest('hex');
  const given = String(req.get('X-Cyzora-Signature') || '');
  return given.length === expected.length && crypto.timingSafeEqual(Buffer.from(given), Buffer.from(expected));
}

router.post('/webhook', async (req, res) => {
  if (!signedByCyzora(req)) return res.status(401).json({ error: 'Bad signature.' });
  // answer straight away, whatever we do with it, so Cyzora does not send it again
  res.json({ received: true });
  const chargeId = req.body && req.body.charge_id;
  if (!chargeId || !mpesa.isConfigured()) return;

  try {
    const [[order]] = await db.query(
      'SELECT id, status, total, mpesa_checkout_id, mpesa_receipt FROM orders WHERE mpesa_checkout_id = ?',
      [String(chargeId)]
    );
    // still waiting, or paid but the receipt code is not known yet
    if (!order || !(order.status === 'awaiting_payment' || order.mpesa_receipt === RECEIPT_PENDING)) return;
    // never trust the webhook alone: ask Cyzora how this prompt really ended
    await applyMpesaResult(order, await askProvider(order, 0));
  } catch (err) {
    console.error('M-PESA webhook failed:', err.message);
  }
});

module.exports = router;
