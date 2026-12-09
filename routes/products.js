const express = require('express');
const db = require('../config/db');
const auth = require('../middleware/auth');

const router = express.Router();
router.use(auth);

const isInt = (v) => Number.isInteger(v) && v >= 0;

// A product name must be unique for one owner, ignoring capital letters.
// Some databases (TiDB for one) compare text case sensitively, so we check here as well.
async function nameTaken(conn, userId, name, exceptId = 0) {
  const [rows] = await conn.query(
    'SELECT id FROM products WHERE user_id = ? AND LOWER(name) = LOWER(?) AND id <> ? LIMIT 1',
    [userId, name, exceptId]
  );
  return rows.length > 0;
}

// Alert rule: add an alert when quantity is below low_stock_level,
// and close it when the product is restocked.
async function syncAlert(conn, productId) {
  const [[p]] = await conn.query('SELECT name, quantity, low_stock_level FROM products WHERE id = ?', [productId]);
  const [open] = await conn.query('SELECT id FROM alerts WHERE product_id = ? AND is_resolved = FALSE', [productId]);

  if (p.quantity < p.low_stock_level) {
    if (open.length === 0) {
      await conn.query('INSERT INTO alerts (product_id, message) VALUES (?, ?)', [
        productId,
        `${p.name} is low: ${p.quantity} left (alert level ${p.low_stock_level}).`,
      ]);
    }
  } else if (open.length > 0) {
    await conn.query('UPDATE alerts SET is_resolved = TRUE WHERE product_id = ? AND is_resolved = FALSE', [productId]);
  }
}

// List products, optionally filtered: GET /api/products?search=milk
router.get('/', async (req, res) => {
  const search = (req.query.search || '').trim();
  const [rows] = await db.query(
    `SELECT id, name, quantity, low_stock_level,
            IF(quantity < low_stock_level, 'low', 'ok') AS status
     FROM products
     WHERE user_id = ? AND LOWER(name) LIKE LOWER(?)
     ORDER BY LOWER(name), name`,
    [req.user.id, `%${search}%`]
  );
  res.json(rows);
});

router.post('/', async (req, res) => {
  const { name } = req.body;
  const quantity = Number(req.body.quantity ?? 0);
  const level = Number(req.body.low_stock_level ?? 20);
  if (!name || !name.trim()) return res.status(400).json({ error: 'Product name is required.' });
  if (!isInt(quantity) || !isInt(level))
    return res.status(400).json({ error: 'Quantity and low-stock level must be whole numbers, 0 or more.' });

  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    if (await nameTaken(conn, req.user.id, name.trim())) {
      await conn.rollback();
      return res.status(409).json({ error: 'You already have a product with that name.' });
    }
    const [r] = await conn.query(
      'INSERT INTO products (user_id, name, quantity, low_stock_level) VALUES (?, ?, ?, ?)',
      [req.user.id, name.trim(), quantity, level]
    );
    await syncAlert(conn, r.insertId);
    await conn.commit();
    res.status(201).json({ id: r.insertId });
  } catch (err) {
    await conn.rollback();
    if (err.code === 'ER_DUP_ENTRY')
      return res.status(409).json({ error: 'You already have a product with that name.' });
    console.error(err);
    res.status(500).json({ error: 'Something went wrong.' });
  } finally {
    conn.release();
  }
});

router.put('/:id', async (req, res) => {
  const { name } = req.body;
  const quantity = Number(req.body.quantity);
  const level = Number(req.body.low_stock_level);
  if (!name || !name.trim()) return res.status(400).json({ error: 'Product name is required.' });
  if (!isInt(quantity) || !isInt(level))
    return res.status(400).json({ error: 'Quantity and low-stock level must be whole numbers, 0 or more.' });

  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    if (await nameTaken(conn, req.user.id, name.trim(), Number(req.params.id) || 0)) {
      await conn.rollback();
      return res.status(409).json({ error: 'You already have a product with that name.' });
    }
    const [r] = await conn.query(
      'UPDATE products SET name = ?, quantity = ?, low_stock_level = ? WHERE id = ? AND user_id = ?',
      [name.trim(), quantity, level, req.params.id, req.user.id]
    );
    if (r.affectedRows === 0) {
      await conn.rollback();
      return res.status(404).json({ error: 'Product not found.' });
    }
    await syncAlert(conn, req.params.id);
    await conn.commit();
    res.json({ message: 'Product updated.' });
  } catch (err) {
    await conn.rollback();
    if (err.code === 'ER_DUP_ENTRY')
      return res.status(409).json({ error: 'You already have a product with that name.' });
    console.error(err);
    res.status(500).json({ error: 'Something went wrong.' });
  } finally {
    conn.release();
  }
});

router.delete('/:id', async (req, res) => {
  const [r] = await db.query('DELETE FROM products WHERE id = ? AND user_id = ?', [req.params.id, req.user.id]);
  if (r.affectedRows === 0) return res.status(404).json({ error: 'Product not found.' });
  res.json({ message: 'Product deleted.' });
});

// End of day update: subtract what was sold, save it, check alerts
router.post('/:id/update-stock', async (req, res) => {
  const sold = Number(req.body.quantity_sold);
  if (!Number.isInteger(sold) || sold <= 0)
    return res.status(400).json({ error: 'Quantity sold must be a whole number greater than 0.' });

  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.query(
      'SELECT quantity FROM products WHERE id = ? AND user_id = ? FOR UPDATE',
      [req.params.id, req.user.id]
    );
    if (!rows[0]) {
      await conn.rollback();
      return res.status(404).json({ error: 'Product not found.' });
    }
    if (sold > rows[0].quantity) {
      await conn.rollback();
      return res.status(400).json({ error: `Only ${rows[0].quantity} in stock. You can't sell ${sold}.` });
    }

    await conn.query('UPDATE products SET quantity = quantity - ? WHERE id = ?', [sold, req.params.id]);
    await conn.query('INSERT INTO stock_updates (product_id, quantity_sold, update_date) VALUES (?, ?, CURDATE())', [
      req.params.id,
      sold,
    ]);
    await syncAlert(conn, req.params.id);
    await conn.commit();

    const [[updated]] = await db.query(
      "SELECT id, name, quantity, low_stock_level, IF(quantity < low_stock_level, 'low', 'ok') AS status FROM products WHERE id = ?",
      [req.params.id]
    );
    res.json(updated);
  } catch (err) {
    await conn.rollback();
    console.error(err);
    res.status(500).json({ error: 'Something went wrong.' });
  } finally {
    conn.release();
  }
});

module.exports = router;