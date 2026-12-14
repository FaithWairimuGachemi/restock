const crypto = require('crypto');

// "Mama Njeri's Shop!" -> "mama-njeris-shop"
function slugify(text) {
  const slug = String(text || '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50)
    .replace(/-+$/g, '');
  // "orders" is part of the API address, so a shop can't use it
  if (!slug || slug === 'orders') return (slug ? slug + '-' : '') + 'shop';
  return slug;
}

// Gives a user a shop address if they don't have one yet, and returns it.
// A number is added when the name is already used by another shop.
async function ensureShopSlug(conn, userId) {
  const [[user]] = await conn.query('SELECT username, shop_slug FROM users WHERE id = ?', [userId]);
  if (!user) return null;
  if (user.shop_slug) return user.shop_slug;

  const base = slugify(user.username);
  for (let n = 1; n < 1000; n += 1) {
    const candidate = n === 1 ? base : `${base}-${n}`;
    try {
      const [r] = await conn.query('UPDATE users SET shop_slug = ? WHERE id = ? AND shop_slug IS NULL', [candidate, userId]);
      if (r.affectedRows === 1) return candidate;
      const [[again]] = await conn.query('SELECT shop_slug FROM users WHERE id = ?', [userId]);
      return again.shop_slug;
    } catch (err) {
      if (err.code !== 'ER_DUP_ENTRY') throw err;
    }
  }
  throw new Error('Could not find a free shop address.');
}

// Accepts 0712345678, 712345678, +254712345678 or 254712345678 (07.. and 01.. numbers).
// Returns 2547XXXXXXXX / 2541XXXXXXXX, or null when it is not a Kenyan mobile number.
function normalizePhone(input) {
  const digits = String(input || '').replace(/[\s\-()+]/g, '');
  const m = digits.match(/^(?:254|0)?([17]\d{8})$/);
  return m ? '254' + m[1] : null;
}

// 254712345678 -> 0712 *** 678, for pages a stranger could see
function maskPhone(phone) {
  const local = '0' + String(phone).slice(3);
  return `${local.slice(0, 4)} *** ${local.slice(-3)}`;
}

// short code the customer can read out on the phone, e.g. RS-K7M2QX
const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function newOrderCode() {
  const bytes = crypto.randomBytes(6);
  let code = '';
  for (const b of bytes) code += CODE_LETTERS[b % CODE_LETTERS.length];
  return 'RS-' + code;
}

const newViewToken = () => crypto.randomBytes(16).toString('hex');

function sameToken(a, b) {
  const x = Buffer.from(String(a || ''));
  const y = Buffer.from(String(b || ''));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

module.exports = { slugify, ensureShopSlug, normalizePhone, maskPhone, newOrderCode, newViewToken, sameToken };
