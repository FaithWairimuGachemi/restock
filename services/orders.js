const db = require('../config/db');
const { syncAlert } = require('./stock');
const { newOrderCode, newViewToken } = require('./shop');
const mpesa = require('./mpesa');

// paid (Safaricom said so when asked) but the message with the receipt code has not come yet
const RECEIPT_PENDING = 'CONFIRMED';

// how long an unpaid order holds its items
const HOLD_MINUTES = 15;

// order status flow the owner moves through, one step at a time
const NEXT_STATUS = { paid: 'packed', packed: 'dispatched', dispatched: 'delivered' };

class OrderError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

// Holds the stock and saves the order. Everything happens in one transaction with the
// product rows locked, so two customers can't both take the last item.
async function createOrder(shopId, { name, phone, note, items, paymentMode, customerId = null }) {
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    const ids = items.map((i) => i.product_id);
    const [rows] = await conn.query(
      'SELECT id, name, price, quantity FROM products WHERE user_id = ? AND id IN (?) FOR UPDATE',
      [shopId, ids]
    );
    const byId = new Map(rows.map((r) => [r.id, r]));

    let total = 0;
    for (const item of items) {
      const p = byId.get(item.product_id);
      if (!p || p.price <= 0) throw new OrderError(400, 'One of the items is no longer sold here. Please refresh the shop.');
      if (item.quantity > p.quantity) {
        const msg = p.quantity === 0 ? `${p.name} has just sold out.` : `Only ${p.quantity} ${p.name} left.`;
        throw new OrderError(409, msg, { product_id: p.id, available: p.quantity });
      }
      total += p.price * item.quantity;
    }

    let code;
    let orderId;
    const token = newViewToken();
    for (let attempt = 0; attempt < 5 && !orderId; attempt += 1) {
      code = newOrderCode();
      try {
        const [r] = await conn.query(
          `INSERT INTO orders (user_id, code, view_token, customer_name, customer_phone, delivery_note, total, payment_mode, customer_id)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [shopId, code, token, name, phone, note || null, total, paymentMode, customerId]
        );
        orderId = r.insertId;
      } catch (err) {
        if (err.code !== 'ER_DUP_ENTRY') throw err;
      }
    }
    if (!orderId) throw new Error('Could not create an order code.');

    for (const item of items) {
      const p = byId.get(item.product_id);
      await conn.query(
        'INSERT INTO order_items (order_id, product_id, name, unit_price, quantity) VALUES (?, ?, ?, ?, ?)',
        [orderId, p.id, p.name, p.price, item.quantity]
      );
      await conn.query('UPDATE products SET quantity = quantity - ? WHERE id = ?', [item.quantity, p.id]);
      await syncAlert(conn, p.id);
    }
    await conn.commit();
    return { id: orderId, code, token, total };
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

// Payment confirmed: mark the order paid and count the items as sold for the sales report.
// Returns false when the order was not waiting for payment (already paid or cancelled).
async function markPaid(orderId, receipt) {
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    const [[order]] = await conn.query('SELECT status FROM orders WHERE id = ? FOR UPDATE', [orderId]);
    if (!order || order.status !== 'awaiting_payment') {
      await conn.rollback();
      return false;
    }
    await conn.query("UPDATE orders SET status = 'paid', paid_at = NOW(), mpesa_receipt = ? WHERE id = ?", [receipt, orderId]);
    await conn.query(
      `INSERT INTO stock_updates (product_id, quantity_sold, update_date)
       SELECT product_id, quantity, CURDATE() FROM order_items WHERE order_id = ? AND product_id IS NOT NULL`,
      [orderId]
    );
    await conn.commit();
    return true;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

// Unpaid order cancelled (payment failed, timed out or the owner cancelled it): put the items back.
async function cancelUnpaid(orderId) {
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    const [[order]] = await conn.query('SELECT status FROM orders WHERE id = ? FOR UPDATE', [orderId]);
    if (!order || order.status !== 'awaiting_payment') {
      await conn.rollback();
      return false;
    }
    const [items] = await conn.query(
      'SELECT product_id, quantity FROM order_items WHERE order_id = ? AND product_id IS NOT NULL',
      [orderId]
    );
    for (const item of items) {
      await conn.query('UPDATE products SET quantity = quantity + ? WHERE id = ?', [item.quantity, item.product_id]);
      await syncAlert(conn, item.product_id);
    }
    await conn.query("UPDATE orders SET status = 'cancelled' WHERE id = ?", [orderId]);
    await conn.commit();
    return true;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

/* ---------- real M-PESA: how a prompt ended ---------- */

// read when used, so the tests can shorten them
const firstCheckMs = () => Number(process.env.MPESA_FIRST_CHECK_SECONDS ?? 10) * 1000;
const checkEveryMs = () => Number(process.env.MPESA_CHECK_EVERY_SECONDS ?? 8) * 1000;
const lastAsked = new Map(); // charge id -> when we last asked Cyzora about it

// Asks Cyzora how an order's open prompt ended, at most once every few seconds per prompt.
// Returns { state: 'paid' | 'failed' | 'pending', receipt, reason }.
async function askProvider(order, everyMs = checkEveryMs()) {
  const id = order.mpesa_checkout_id;
  const now = Date.now();
  if (now - (lastAsked.get(id) || 0) < everyMs) return { state: 'pending' };
  if (lastAsked.size > 1000) lastAsked.clear();
  lastAsked.set(id, now);
  try {
    return await mpesa.checkPrompt(id, mpesa.promptAmount(order.total));
  } catch (err) {
    console.error('M-PESA status check failed:', err.message);
    return { state: 'pending' };
  }
}

// Applies how a prompt ended to its order. Paid: the order is paid (or its receipt code filled in).
// Failed: the order stays held, with the reason, so the customer can send the prompt again.
async function applyMpesaResult(order, result) {
  if (result.state === 'paid') {
    if (order.status === 'awaiting_payment') return markPaid(order.id, String(result.receipt || RECEIPT_PENDING).slice(0, 30));
    if (result.receipt && order.mpesa_receipt === RECEIPT_PENDING) {
      await db.query('UPDATE orders SET mpesa_receipt = ? WHERE id = ? AND mpesa_receipt = ?',
        [String(result.receipt).slice(0, 30), order.id, RECEIPT_PENDING]);
    }
    return false;
  }
  if (result.state !== 'failed') return false;
  const [done] = await db.query(
    `UPDATE orders SET mpesa_checkout_id = NULL, mpesa_note = ?
     WHERE id = ? AND status = 'awaiting_payment' AND mpesa_checkout_id = ?`,
    [String(result.reason).slice(0, 160), order.id, order.mpesa_checkout_id]
  );
  return done.affectedRows > 0;
}

// The order page asks every few seconds. The webhook normally says first; when it is late or
// not set up, once a prompt has been out a little while we ask Cyzora ourselves.
async function checkMpesa(order) {
  if (order.status !== 'awaiting_payment' || order.payment_mode !== 'mpesa'
      || !order.mpesa_checkout_id || !mpesa.isConfigured()) return false;
  if (Date.now() - new Date(order.updated_at).getTime() < firstCheckMs()) return false;
  return applyMpesaResult(order, await askProvider(order));
}

// Orders nobody paid for within HOLD_MINUTES give their items back.
// Called before the shop or the orders list is read, so no timer is needed.
async function releaseExpired(shopId) {
  const [rows] = await db.query(
    `SELECT id, status, total, payment_mode, mpesa_checkout_id, mpesa_receipt,
            created_at < NOW() - INTERVAL ${HOLD_MINUTES + 5} MINUTE AS long_gone
     FROM orders
     WHERE user_id = ? AND status = 'awaiting_payment' AND created_at < NOW() - INTERVAL ${HOLD_MINUTES} MINUTE`,
    [shopId]
  );
  for (const row of rows) {
    // the customer may have paid while the webhook got lost: ask Cyzora once more first
    if (row.payment_mode === 'mpesa' && row.mpesa_checkout_id && mpesa.isConfigured()) {
      const result = await askProvider(row, 30000);
      if (result.state === 'paid') {
        await markPaid(row.id, String(result.receipt || RECEIPT_PENDING).slice(0, 30));
        continue;
      }
      // no answer: keep the items a few more minutes and ask again later
      if (result.state === 'pending' && !row.long_gone) continue;
    }
    await cancelUnpaid(row.id);
  }
}

async function itemsFor(orderIds) {
  if (orderIds.length === 0) return new Map();
  const [rows] = await db.query(
    'SELECT order_id, product_id, name, unit_price, quantity FROM order_items WHERE order_id IN (?) ORDER BY id',
    [orderIds]
  );
  const map = new Map(orderIds.map((id) => [id, []]));
  for (const r of rows) {
    map.get(r.order_id).push({ product_id: r.product_id, name: r.name, unit_price: r.unit_price, quantity: r.quantity });
  }
  return map;
}

module.exports = {
  HOLD_MINUTES, NEXT_STATUS, RECEIPT_PENDING, OrderError, createOrder, markPaid, cancelUnpaid, releaseExpired, itemsFor,
  askProvider, applyMpesaResult, checkMpesa,
};
