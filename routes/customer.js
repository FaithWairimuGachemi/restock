// Shoppers' accounts: sign up, sign in, forgot password, their orders and saved delivery details.
// Staff accounts are separate (routes/auth.js); the two kinds of token can't be swapped.
const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcrypt');
const db = require('../config/db');
const mail = require('../services/mail');
const { normalizePhone, maskPhone } = require('../services/shop');
const { STORE_SLUG } = require('../services/catalog');
const { signCustomer, requireCustomer } = require('../services/customerAuth');

const router = express.Router();

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const RESET_MINUTES = 30;
const MAX_ADDRESSES = 10;
const SITE_URL = () => (process.env.SITE_URL || 'https://restock.co.ke').replace(/\/+$/, '');
const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const localPhone = (p) => (p ? '0' + String(p).slice(3) : null); // 254712345678 -> 0712345678

const publicCustomer = (c) => ({ id: c.id, name: c.name, email: c.email, phone: localPhone(c.phone) });
const signedIn = (c) => ({ token: signCustomer(c), customer: publicCustomer(c) });

function checkPassword(password) {
  if (typeof password !== 'string' || password.length < 8) return 'Use at least 8 characters for the password.';
  if (password.length > 72) return 'Use 72 characters or fewer for the password.';
  return null;
}

// name, email and phone as typed on a form; returns [error, values]
function readDetails(body) {
  const name = String(body.name || '').trim();
  const email = String(body.email || '').trim().toLowerCase();
  const phoneText = String(body.phone || '').trim();
  if (!name || name.length > 80) return ['Enter your name (up to 80 characters).'];
  if (!EMAIL.test(email) || email.length > 120) return ['Enter a valid email address.'];
  const phone = phoneText ? normalizePhone(phoneText) : null;
  if (phoneText && !phone) return ['Enter a Safaricom number like 0712 345 678, or leave it empty.'];
  return [null, { name, email, phone }];
}

/* ---------- signing up and in ---------- */

router.post('/register', async (req, res) => {
  const [error, details] = readDetails(req.body);
  if (error) return res.status(400).json({ error });
  const bad = checkPassword(req.body.password);
  if (bad) return res.status(400).json({ error: bad });
  try {
    const hash = await bcrypt.hash(req.body.password, 10);
    const [r] = await db.query('INSERT INTO customers (name, email, phone, password_hash) VALUES (?, ?, ?, ?)',
      [details.name, details.email, details.phone, hash]);
    res.status(201).json(signedIn({ id: r.insertId, token_version: 0, ...details }));
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'That email already has an account. Sign in instead.' });
    throw err;
  }
});

router.post('/login', async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  if (!email || !password) return res.status(400).json({ error: 'Enter your email and password.' });
  const [[c]] = await db.query('SELECT * FROM customers WHERE email = ?', [email]);
  // the same answer for a wrong email and a wrong password
  if (!c || !(await bcrypt.compare(password, c.password_hash))) {
    return res.status(401).json({ error: 'That email and password do not match.' });
  }
  res.json(signedIn(c));
});

// Always the same answer, so nobody can find out which emails have accounts.
router.post('/forgot', async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  if (!EMAIL.test(email)) return res.status(400).json({ error: 'Enter a valid email address.' });
  const [[c]] = await db.query('SELECT id, name FROM customers WHERE email = ?', [email]);
  if (c) {
    const token = crypto.randomBytes(32).toString('hex');
    await db.query(
      `UPDATE customers SET reset_hash = ?, reset_expires = NOW() + INTERVAL ${RESET_MINUTES} MINUTE WHERE id = ?`,
      [sha256(token), c.id]
    );
    const link = `${SITE_URL()}/reset?token=${token}`;
    try {
      await mail.send({
        to: email,
        subject: 'Reset your Restock password',
        text: `Hi ${c.name},\n\nSomeone asked to reset the password for your Restock account. To choose a new one, open this link within ${RESET_MINUTES} minutes:\n\n${link}\n\nIf it was not you, ignore this email. Your password stays the same.\n\nRestock\n${SITE_URL()}`,
      });
    } catch (err) {
      console.error('Reset email failed:', err.message);
    }
  }
  res.json({ message: `If ${email} has a Restock account, we have sent it a link to reset the password. It works for ${RESET_MINUTES} minutes.` });
});

router.post('/reset', async (req, res) => {
  const token = String(req.body.token || '');
  const bad = checkPassword(req.body.password);
  if (bad) return res.status(400).json({ error: bad });
  if (!/^[0-9a-f]{64}$/.test(token)) return res.status(400).json({ error: 'This reset link is not valid. Ask for a new one.' });
  const [[c]] = await db.query('SELECT * FROM customers WHERE reset_hash = ? AND reset_expires > NOW()', [sha256(token)]);
  if (!c) return res.status(400).json({ error: 'This reset link has expired or was already used. Ask for a new one.' });
  const hash = await bcrypt.hash(req.body.password, 10);
  // the link works once, and every other device is signed out
  await db.query('UPDATE customers SET password_hash = ?, reset_hash = NULL, reset_expires = NULL, token_version = token_version + 1 WHERE id = ?',
    [hash, c.id]);
  res.json(signedIn({ ...c, token_version: c.token_version + 1 }));
});

/* ---------- the signed-in shopper ---------- */

router.use(requireCustomer);

router.get('/me', (req, res) => res.json(publicCustomer(req.customer)));

router.put('/me', async (req, res) => {
  const [error, details] = readDetails(req.body);
  if (error) return res.status(400).json({ error });
  try {
    await db.query('UPDATE customers SET name = ?, email = ?, phone = ? WHERE id = ?',
      [details.name, details.email, details.phone, req.customer.id]);
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Another account already uses that email.' });
    throw err;
  }
  res.json(publicCustomer({ id: req.customer.id, ...details }));
});

router.put('/password', async (req, res) => {
  const bad = checkPassword(req.body.password);
  if (bad) return res.status(400).json({ error: bad });
  const [[c]] = await db.query('SELECT * FROM customers WHERE id = ?', [req.customer.id]);
  if (!(await bcrypt.compare(String(req.body.current || ''), c.password_hash))) {
    return res.status(400).json({ error: 'The current password is not right.' });
  }
  const hash = await bcrypt.hash(req.body.password, 10);
  await db.query('UPDATE customers SET password_hash = ?, token_version = token_version + 1 WHERE id = ?', [hash, c.id]);
  // this device stays signed in with a new token; the others are signed out
  res.json(signedIn({ ...c, token_version: c.token_version + 1 }));
});

/* ---------- orders ---------- */

router.get('/orders', async (req, res) => {
  const [orders] = await db.query(
    `SELECT o.id, o.code, o.view_token, o.status, o.total, o.payment_mode, o.mpesa_receipt, o.customer_phone,
            o.delivery_note, o.created_at, o.paid_at, o.updated_at, u.shop_slug
     FROM orders o JOIN users u ON u.id = o.user_id
     WHERE o.customer_id = ? ORDER BY o.created_at DESC, o.id DESC LIMIT 50`,
    [req.customer.id]
  );
  const items = new Map();
  if (orders.length) {
    const [rows] = await db.query(
      `SELECT i.order_id, i.product_id, i.name, i.unit_price, i.quantity, p.image, p.price AS price_now,
              (p.id IS NOT NULL AND p.price > 0 AND p.quantity > 0) AS can_buy
       FROM order_items i LEFT JOIN products p ON p.id = i.product_id
       WHERE i.order_id IN (?) ORDER BY i.id`,
      [orders.map((o) => o.id)]
    );
    for (const r of rows) {
      if (!items.has(r.order_id)) items.set(r.order_id, []);
      items.get(r.order_id).push({
        product_id: r.product_id, name: r.name, unit_price: r.unit_price, quantity: r.quantity,
        image: r.image, can_buy: Boolean(r.can_buy),
      });
    }
  }
  res.json(orders.map((o) => ({
    code: o.code,
    token: o.view_token, // the shopper owns the order, so they get its tracking link
    status: o.status,
    total: o.total,
    receipt: o.mpesa_receipt === 'CONFIRMED' ? null : o.mpesa_receipt,
    phone: maskPhone(o.customer_phone),
    delivery_note: o.delivery_note,
    created_at: o.created_at,
    paid_at: o.paid_at,
    updated_at: o.updated_at,
    home: o.shop_slug === STORE_SLUG ? '/' : `/shop/${o.shop_slug}`,
    items: items.get(o.id) || [],
  })));
});

// Orders made on this phone before signing in move into the account. The order's own
// secret token proves the shopper placed it; an order already in an account stays there.
router.post('/orders/claim', async (req, res) => {
  const list = Array.isArray(req.body.orders) ? req.body.orders.slice(0, 20) : [];
  let claimed = 0;
  for (const o of list) {
    const code = String((o && o.code) || '').toUpperCase();
    const token = String((o && o.token) || '');
    if (!/^RS-[A-Z0-9]{6}$/.test(code) || !/^[0-9a-f]{32}$/.test(token)) continue;
    const [r] = await db.query('UPDATE orders SET customer_id = ? WHERE code = ? AND view_token = ? AND customer_id IS NULL',
      [req.customer.id, code, token]);
    claimed += r.affectedRows;
  }
  res.json({ claimed });
});

/* ---------- saved delivery details ---------- */

function readAddress(body) {
  const label = String(body.label || '').trim() || 'Home';
  const name = String(body.name || '').trim();
  const phone = normalizePhone(body.phone);
  const place = String(body.place || '').trim();
  if (label.length > 30) return ['Keep the label short, like Home or Hostel.'];
  if (!name || name.length > 80) return ['Enter the name to deliver to.'];
  if (!phone) return ['Enter the M-PESA number like 0712 345 678.'];
  if (!place || place.length > 200) return ['Say where to deliver (up to 200 characters).'];
  return [null, { label, name, phone, place }];
}

const publicAddress = (a) => ({
  id: a.id, label: a.label, name: a.name, phone: localPhone(a.phone), place: a.place, is_default: Boolean(a.is_default),
});

async function addressesOf(customerId) {
  const [rows] = await db.query('SELECT * FROM customer_addresses WHERE customer_id = ? ORDER BY is_default DESC, id', [customerId]);
  return rows.map(publicAddress);
}

// exactly one default while there are addresses
async function keepOneDefault(customerId, preferId) {
  if (preferId) {
    await db.query('UPDATE customer_addresses SET is_default = (id = ?) WHERE customer_id = ?', [preferId, customerId]);
    return;
  }
  const [[has]] = await db.query('SELECT COUNT(*) AS n FROM customer_addresses WHERE customer_id = ? AND is_default = 1', [customerId]);
  if (Number(has.n) === 0) {
    await db.query('UPDATE customer_addresses SET is_default = 1 WHERE customer_id = ? ORDER BY id LIMIT 1', [customerId]);
  }
}

router.get('/addresses', async (req, res) => res.json(await addressesOf(req.customer.id)));

router.post('/addresses', async (req, res) => {
  const [error, a] = readAddress(req.body);
  if (error) return res.status(400).json({ error });
  const [[count]] = await db.query('SELECT COUNT(*) AS n FROM customer_addresses WHERE customer_id = ?', [req.customer.id]);
  if (Number(count.n) >= MAX_ADDRESSES) return res.status(400).json({ error: `You can save up to ${MAX_ADDRESSES} places. Delete one first.` });
  const [r] = await db.query('INSERT INTO customer_addresses (customer_id, label, name, phone, place) VALUES (?, ?, ?, ?, ?)',
    [req.customer.id, a.label, a.name, a.phone, a.place]);
  await keepOneDefault(req.customer.id, req.body.is_default ? r.insertId : null);
  res.status(201).json(await addressesOf(req.customer.id));
});

router.put('/addresses/:id', async (req, res) => {
  const [error, a] = readAddress(req.body);
  if (error) return res.status(400).json({ error });
  const [r] = await db.query('UPDATE customer_addresses SET label = ?, name = ?, phone = ?, place = ? WHERE id = ? AND customer_id = ?',
    [a.label, a.name, a.phone, a.place, Number(req.params.id), req.customer.id]);
  if (r.affectedRows === 0) return res.status(404).json({ error: 'Address not found.' });
  if (req.body.is_default) await keepOneDefault(req.customer.id, Number(req.params.id));
  res.json(await addressesOf(req.customer.id));
});

router.post('/addresses/:id/default', async (req, res) => {
  const [[a]] = await db.query('SELECT id FROM customer_addresses WHERE id = ? AND customer_id = ?', [Number(req.params.id), req.customer.id]);
  if (!a) return res.status(404).json({ error: 'Address not found.' });
  await keepOneDefault(req.customer.id, a.id);
  res.json(await addressesOf(req.customer.id));
});

router.delete('/addresses/:id', async (req, res) => {
  const [r] = await db.query('DELETE FROM customer_addresses WHERE id = ? AND customer_id = ?', [Number(req.params.id), req.customer.id]);
  if (r.affectedRows === 0) return res.status(404).json({ error: 'Address not found.' });
  await keepOneDefault(req.customer.id);
  res.json(await addressesOf(req.customer.id));
});

module.exports = router;
