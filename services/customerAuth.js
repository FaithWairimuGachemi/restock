// Shopper sign-in. Shopper tokens are signed with a key derived from JWT_SECRET, so a shopper
// token can never pass as a staff token (or the other way round).
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const db = require('../config/db');

const secret = () => crypto.createHmac('sha256', process.env.JWT_SECRET).update('restock customers').digest('hex');

const signCustomer = (c) =>
  jwt.sign({ id: c.id, v: c.token_version, kind: 'customer' }, secret(), { expiresIn: '30d' });

// the signed-in shopper, or null. A token from before a password change no longer works.
async function readCustomer(req) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return null;
  let payload;
  try {
    payload = jwt.verify(header.slice(7), secret());
  } catch {
    return null;
  }
  if (payload.kind !== 'customer') return null;
  const [[c]] = await db.query('SELECT id, name, email, phone, token_version FROM customers WHERE id = ?', [payload.id]);
  return c && c.token_version === payload.v ? c : null;
}

async function requireCustomer(req, res, next) {
  try {
    const c = await readCustomer(req);
    if (!c) return res.status(401).json({ error: 'Please sign in again.' });
    req.customer = c;
    next();
  } catch (err) {
    next(err);
  }
}

module.exports = { signCustomer, readCustomer, requireCustomer };
