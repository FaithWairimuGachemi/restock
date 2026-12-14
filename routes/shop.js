// The public side: anyone can open a shop, order and pay. No login needed.
const express = require('express');
const db = require('../config/db');
const mpesa = require('../services/mpesa');
const { normalizePhone, maskPhone, sameToken } = require('../services/shop');
const { STORE_SLUG } = require('../services/catalog');
const { readCustomer } = require('../services/customerAuth');
const {
  HOLD_MINUTES, RECEIPT_PENDING, OrderError, createOrder, markPaid, cancelUnpaid, releaseExpired, itemsFor,
  askProvider, applyMpesaResult, checkMpesa,
} = require('../services/orders');

const router = express.Router();

async function findShop(slug) {
  const [[shop]] = await db.query('SELECT id, username AS name, shop_slug AS slug FROM users WHERE shop_slug = ?', [
    String(slug || '').toLowerCase(),
  ]);
  return shop;
}

// what the customer may see of a product: no alert levels or other owner settings
function stockState(p) {
  if (p.quantity <= 0) return 'out';
  if (p.quantity < p.low_stock_level) return 'low';
  return 'in';
}

// GET /api/shop/:slug  the shop page: products with a price, and live stock
router.get('/:slug', async (req, res) => {
  const shop = await findShop(req.params.slug);
  if (!shop) return res.status(404).json({ error: 'This shop does not exist.' });
  await releaseExpired(shop.id);

  const [rows] = await db.query(
    `SELECT id, name, price, quantity, low_stock_level FROM products
     WHERE user_id = ? AND price > 0 ORDER BY LOWER(name), name`,
    [shop.id]
  );
  res.json({
    shop: { name: shop.name, slug: shop.slug },
    payment: mpesa.isConfigured() ? 'mpesa' : 'test',
    products: rows.map((p) => ({
      id: p.id,
      name: p.name,
      price: p.price,
      stock: stockState(p),
      available: Math.max(p.quantity, 0),
    })),
  });
});

// POST /api/shop/:slug/orders  place an order and start the payment
router.post('/:slug/orders', async (req, res) => {
  const shop = await findShop(req.params.slug);
  if (!shop) return res.status(404).json({ error: 'This shop does not exist.' });

  const name = String(req.body.customer_name || '').trim();
  const phone = normalizePhone(req.body.customer_phone);
  const note = String(req.body.delivery_note || '').trim();
  if (name.length < 2 || name.length > 80) return res.status(400).json({ error: 'Enter your name.' });
  if (!phone) return res.status(400).json({ error: 'Enter an M-PESA number like 0712 345 678.' });
  if (note.length > 200) return res.status(400).json({ error: 'Keep the delivery note under 200 characters.' });

  // join repeated lines for the same product into one
  const wanted = new Map();
  for (const item of Array.isArray(req.body.items) ? req.body.items : []) {
    const id = Number(item && item.product_id);
    const qty = Number(item && item.quantity);
    if (!Number.isInteger(id) || id <= 0 || !Number.isInteger(qty) || qty <= 0)
      return res.status(400).json({ error: 'The cart has an item with a wrong quantity.' });
    wanted.set(id, (wanted.get(id) || 0) + qty);
  }
  const items = [...wanted].map(([product_id, quantity]) => ({ product_id, quantity }));
  if (items.length === 0) return res.status(400).json({ error: 'Your cart is empty.' });
  if (items.length > 50 || items.some((i) => i.quantity > 999))
    return res.status(400).json({ error: 'That order is too big for one checkout.' });

  await releaseExpired(shop.id);
  const paymentMode = mpesa.isConfigured() ? 'mpesa' : 'test';
  let order;
  try {
    // a signed-in shopper's order goes into their account
    const customer = await readCustomer(req);
    order = await createOrder(shop.id, { name, phone, note, items, paymentMode, customerId: customer ? customer.id : null });
  } catch (err) {
    if (err instanceof OrderError) return res.status(err.status).json({ error: err.message, ...err.extra });
    throw err;
  }

  if (paymentMode === 'mpesa') {
    try {
      const checkoutId = await mpesa.stkPush({
        phone,
        amount: mpesa.promptAmount(order.total),
        reference: order.code,
        key: `${order.code}-1`,
      });
      await db.query('UPDATE orders SET mpesa_checkout_id = ? WHERE id = ?', [checkoutId, order.id]);
    } catch (err) {
      console.error('M-PESA prompt failed:', err.message);
      await cancelUnpaid(order.id);
      const message = err instanceof mpesa.PromptError ? err.message : 'M-PESA could not send the payment prompt. Please try again.';
      return res.status(502).json({ error: message });
    }
  }

  res.status(201).json({ code: order.code, token: order.token, total: order.total, payment: paymentMode, hold_minutes: HOLD_MINUTES });
});

async function findOrder(code, token) {
  const [[order]] = await db.query(
    `SELECT o.*, u.username AS shop_name, u.shop_slug FROM orders o JOIN users u ON u.id = o.user_id WHERE o.code = ?`,
    [String(code || '').toUpperCase()]
  );
  // a wrong token looks exactly like a missing order
  if (!order || !sameToken(order.view_token, token)) return null;
  return order;
}

// GET /api/shop/orders/:code?t=token  the customer's order page
router.get('/orders/:code', async (req, res) => {
  let order = await findOrder(req.params.code, req.query.t);
  if (!order) return res.status(404).json({ error: 'Order not found.' });
  if (order.status === 'awaiting_payment') {
    await checkMpesa(order);
    await releaseExpired(order.user_id);
    order = await findOrder(req.params.code, req.query.t);
  }
  const items = (await itemsFor([order.id])).get(order.id);
  const realMpesa = order.payment_mode === 'mpesa';
  res.json({
    code: order.code,
    shop: { name: order.shop_name, slug: order.shop_slug, home: order.shop_slug === STORE_SLUG ? '/' : `/shop/${order.shop_slug}` },
    status: order.status,
    payment: order.payment_mode,
    receipt: order.mpesa_receipt === RECEIPT_PENDING ? null : order.mpesa_receipt,
    receipt_pending: order.mpesa_receipt === RECEIPT_PENDING,
    payment_env: realMpesa ? mpesa.env() : null,
    prompt_amount: realMpesa ? mpesa.promptAmount(order.total) : order.total,
    // why the last prompt failed, and whether the customer can send it again
    mpesa_note: order.status === 'awaiting_payment' ? order.mpesa_note : null,
    can_resend: order.status === 'awaiting_payment' && realMpesa && !order.mpesa_checkout_id,
    customer_name: order.customer_name,
    phone: maskPhone(order.customer_phone),
    delivery_note: order.delivery_note,
    total: order.total,
    items,
    created_at: order.created_at,
    paid_at: order.paid_at,
    hold_minutes: HOLD_MINUTES,
  });
});

// POST /api/shop/orders/:code/test-pay  the practice M-PESA prompt, only in test mode
router.post('/orders/:code/test-pay', async (req, res) => {
  if (mpesa.isConfigured()) return res.status(404).json({ error: 'Not found.' });
  const order = await findOrder(req.params.code, req.body.token);
  if (!order) return res.status(404).json({ error: 'Order not found.' });
  if (!/^\d{4}$/.test(String(req.body.pin || ''))) return res.status(400).json({ error: 'Enter any 4 numbers as the PIN.' });
  if (order.payment_mode !== 'test') return res.status(400).json({ error: 'This order is paid with real M-PESA.' });

  const receipt = 'TEST' + Math.random().toString(36).slice(2, 8).toUpperCase();
  const paid = await markPaid(order.id, receipt);
  if (!paid) return res.status(409).json({ error: order.status === 'cancelled' ? 'This order was cancelled.' : 'This order is already paid.' });
  res.json({ status: 'paid', receipt });
});

// POST /api/shop/orders/:code/pay-again  send the M-PESA prompt again (optionally to another number)
router.post('/orders/:code/pay-again', async (req, res) => {
  if (!mpesa.isConfigured()) return res.status(404).json({ error: 'Not found.' });
  let order = await findOrder(req.params.code, req.body.token);
  if (!order) return res.status(404).json({ error: 'Order not found.' });
  if (order.status !== 'awaiting_payment' || order.payment_mode !== 'mpesa') {
    return res.status(409).json({ error: 'This order is not waiting for payment.' });
  }
  const leftMs = new Date(order.created_at).getTime() + HOLD_MINUTES * 60000 - Date.now();
  if (leftMs < 60000) return res.status(409).json({ error: 'The time to pay this order is up. Please order again.' });

  let phone = order.customer_phone;
  if (req.body.phone) {
    phone = normalizePhone(req.body.phone);
    if (!phone) return res.status(400).json({ error: 'Enter a Safaricom number like 0712 345 678.' });
  }

  // a prompt is still out: find out how it ended first, so nobody can pay twice
  if (order.mpesa_checkout_id) {
    const result = await askProvider(order, 0);
    if (result.state === 'pending') {
      return res.status(409).json({ error: 'The last prompt is still open on the phone. Answer it, or wait about a minute for it to close.' });
    }
    await applyMpesaResult(order, result);
    order = await findOrder(req.params.code, req.body.token);
    if (order.status !== 'awaiting_payment') return res.json({ status: order.status });
  }

  try {
    const checkoutId = await mpesa.stkPush({
      phone,
      amount: mpesa.promptAmount(order.total),
      reference: order.code,
      key: `${order.code}-${Date.now()}`,
    });
    await db.query(
      "UPDATE orders SET mpesa_checkout_id = ?, mpesa_note = NULL, customer_phone = ? WHERE id = ? AND status = 'awaiting_payment'",
      [checkoutId, phone, order.id]
    );
  } catch (err) {
    console.error('M-PESA prompt failed:', err.message);
    const message = err instanceof mpesa.PromptError ? err.message : 'M-PESA could not send the payment prompt. Please try again.';
    return res.status(502).json({ error: message });
  }
  res.json({ status: 'awaiting_payment' });
});

// POST /api/shop/orders/:code/cancel  the customer changed their mind before paying
router.post('/orders/:code/cancel', async (req, res) => {
  const order = await findOrder(req.params.code, req.body.token);
  if (!order) return res.status(404).json({ error: 'Order not found.' });
  const done = await cancelUnpaid(order.id);
  if (!done) return res.status(409).json({ error: 'Only an unpaid order can be cancelled here.' });
  res.json({ status: 'cancelled' });
});

module.exports = router;
