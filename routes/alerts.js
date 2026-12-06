const express = require('express');
const db = require('../config/db');
const auth = require('../middleware/auth');

const router = express.Router();
router.use(auth);

// Active (unresolved) alerts for the logged-in user's products
router.get('/', async (req, res) => {
  const [rows] = await db.query(
    `SELECT a.id, a.message, a.is_read, a.created_at, p.id AS product_id, p.name
     FROM alerts a JOIN products p ON p.id = a.product_id
     WHERE p.user_id = ? AND a.is_resolved = FALSE
     ORDER BY a.created_at DESC`,
    [req.user.id]
  );
  res.json(rows);
});

router.put('/:id/read', async (req, res) => {
  const [r] = await db.query(
    `UPDATE alerts a JOIN products p ON p.id = a.product_id
     SET a.is_read = TRUE WHERE a.id = ? AND p.user_id = ?`,
    [req.params.id, req.user.id]
  );
  if (r.affectedRows === 0) return res.status(404).json({ error: 'Alert not found.' });
  res.json({ message: 'Marked as read.' });
});

module.exports = router;
