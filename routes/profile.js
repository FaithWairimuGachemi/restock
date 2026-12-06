const express = require('express');
const db = require('../config/db');
const auth = require('../middleware/auth');

const router = express.Router();
router.use(auth);

router.get('/', async (req, res) => {
  const [rows] = await db.query(
    'SELECT id, username, email, created_at FROM users WHERE id = ?',
    [req.user.id]
  );
  if (!rows[0]) return res.status(404).json({ error: 'User not found.' });
  res.json(rows[0]);
});

router.put('/', async (req, res) => {
  const { username, email } = req.body;
  if (!username || !email)
    return res.status(400).json({ error: 'Username and email are required.' });
  try {
    await db.query('UPDATE users SET username = ?, email = ? WHERE id = ?', [
      username.trim(),
      email.trim().toLowerCase(),
      req.user.id,
    ]);
    res.json({ message: 'Profile updated.' });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY')
      return res.status(409).json({ error: 'Username or email already in use.' });
    console.error(err);
    res.status(500).json({ error: 'Something went wrong.' });
  }
});

module.exports = router;
