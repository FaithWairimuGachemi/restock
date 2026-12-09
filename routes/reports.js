const express = require('express');
const db = require('../config/db');
const auth = require('../middleware/auth');

const router = express.Router();
router.use(auth);

const PERIODS = [7, 30, 90];

// Units sold for each product over the last N days (today counts as the first day).
// Products with no sales are included with 0, so the page can list them too.
router.get('/sales', async (req, res) => {
  const days = req.query.days === undefined ? 7 : Number(req.query.days);
  if (!PERIODS.includes(days)) return res.status(400).json({ error: 'days must be 7, 30 or 90.' });

  const [rows] = await db.query(
    `SELECT p.id, p.name, p.quantity AS in_stock,
            COALESCE(SUM(s.quantity_sold), 0) AS units_sold,
            COUNT(DISTINCT s.update_date) AS days_with_sales
     FROM products p
     LEFT JOIN stock_updates s
            ON s.product_id = p.id AND s.update_date > DATE_SUB(CURDATE(), INTERVAL ? DAY)
     WHERE p.user_id = ?
     GROUP BY p.id, p.name, p.quantity
     ORDER BY units_sold DESC, LOWER(p.name), p.name`,
    [days, req.user.id]
  );

  // the database returns sums as text, so turn them into numbers
  const products = rows.map((r) => ({
    id: r.id,
    name: r.name,
    in_stock: Number(r.in_stock),
    units_sold: Number(r.units_sold),
    days_with_sales: Number(r.days_with_sales),
  }));
  const totalUnits = products.reduce((sum, p) => sum + p.units_sold, 0);

  res.json({ days, total_units: totalUnits, products });
});

module.exports = router;