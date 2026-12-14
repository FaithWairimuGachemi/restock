// The owner's side of online orders: list them and move them along.
const express = require('express');
const db = require('../config/db');
const auth = require('../middleware/auth');
const { NEXT_STATUS, cancelUnpaid, releaseExpired, itemsFor } = require('../services/orders');

const router = express.Router();
router.use(auth);

const VIEWS = {
  // what still needs the owner's hands
  active: "o.status IN ('paid', 'packed', 'dispatched')",
  waiting: "o.status = 'awaiting_payment'",
  done: "o.status IN ('delivered', 'cancelled')",
  all: '1 = 1',
};

// GET /api/orders?view=active|waiting|done|all
router.get('/', async (req, res) => {
  const view = req.query.view || 'active';
  if (!VIEWS[view]) return res.status(400).json({ error: 'view must be active, waiting, done or all.' });
  await releaseExpired(req.user.id);

  const [rows] = await db.query(
    `SELECT o.id, o.code, o.customer_name, o.customer_phone, o.delivery_note, o.total, o.status,
            o.payment_mode, o.mpesa_receipt, o.created_at, o.paid_at, o.updated_at
     FROM orders o WHERE o.user_id = ? AND ${VIEWS[view]}
     ORDER BY o.created_at DESC LIMIT 200`,
    [req.user.id]
  );
  const items = await itemsFor(rows.map((r) => r.id));

  const [[counts]] = await db.query(
    `SELECT SUM(status = 'paid') AS to_pack,
            SUM(status IN ('packed', 'dispatched')) AS on_the_way,
            SUM(status = 'awaiting_payment') AS waiting,
            COALESCE(SUM(IF(status NOT IN ('awaiting_payment', 'cancelled') AND DATE(paid_at) = CURDATE(), total, 0)), 0) AS paid_today
     FROM orders WHERE user_id = ?`,
    [req.user.id]
  );

  res.json({
    counts: {
      to_pack: Number(counts.to_pack || 0),
      on_the_way: Number(counts.on_the_way || 0),
      waiting: Number(counts.waiting || 0),
      paid_today: Number(counts.paid_today || 0),
    },
    orders: rows.map((r) => ({ ...r, items: items.get(r.id), next_status: NEXT_STATUS[r.status] || null })),
  });
});

// PUT /api/orders/:id/status  { status }  one step forward, or cancel an unpaid order
router.put('/:id/status', async (req, res) => {
  const want = req.body.status;
  const [[order]] = await db.query('SELECT id, status FROM orders WHERE id = ? AND user_id = ?', [req.params.id, req.user.id]);
  if (!order) return res.status(404).json({ error: 'Order not found.' });

  if (want === 'cancelled') {
    if (!(await cancelUnpaid(order.id)))
      return res.status(409).json({ error: 'A paid order can not be cancelled here. Refund the customer first.' });
    return res.json({ status: 'cancelled' });
  }
  if (NEXT_STATUS[order.status] !== want)
    return res.status(409).json({ error: `This order is ${order.status.replace('_', ' ')}, so it can't be marked ${want}.` });

  // the status in WHERE stops two clicks from moving it twice
  const [r] = await db.query('UPDATE orders SET status = ? WHERE id = ? AND status = ?', [want, order.id, order.status]);
  if (r.affectedRows === 0) return res.status(409).json({ error: 'The order changed. Please refresh.' });
  res.json({ status: want });
});

module.exports = router;
