const express = require('express');
const crypto = require('crypto');
const fs = require('fs/promises');
const path = require('path');
const db = require('../config/db');
const auth = require('../middleware/auth');
const { syncAlert } = require('../services/stock');
const { CATEGORY_SLUGS } = require('../services/catalog');

const router = express.Router();
router.use(auth);

const isInt = (v) => Number.isInteger(v) && v >= 0;

// price in whole shillings. Missing on an edit means "keep the old price".
function readPrice(body, required) {
  if (body.price === undefined || body.price === null || body.price === '') return required ? 0 : null;
  const price = Number(body.price);
  return Number.isInteger(price) && price >= 0 && price <= 10000000 ? price : NaN;
}

// The store-front details. Each one is optional; on an edit, a missing field keeps its old value.
// Returns { fields: { column: value } } or { error }.
function readStoreFields(body) {
  const fields = {};
  const text = (key, max) => {
    if (body[key] === undefined) return;
    const v = body[key] === null ? '' : String(body[key]).trim();
    if (v.length > max) throw new Error(`Keep the ${key.replace('_', ' ')} under ${max} characters.`);
    fields[key] = v || null;
  };
  try {
    if (body.category !== undefined) {
      const c = String(body.category || '').trim().toLowerCase();
      if (c && !CATEGORY_SLUGS.includes(c)) throw new Error('Pick one of the store aisles.');
      fields.category = c || null;
    }
    text('brand', 40);
    text('description', 1000);
    if (body.old_price !== undefined) {
      const v = body.old_price === null || body.old_price === '' ? null : Number(body.old_price);
      if (v !== null && !(Number.isInteger(v) && v >= 0 && v <= 10000000)) throw new Error('The old price must be whole shillings.');
      fields.old_price = v || null;
    }
    if (body.specs !== undefined) {
      let specs = body.specs;
      if (typeof specs === 'string') specs = specs.trim() ? JSON.parse(specs) : null;
      if (specs !== null && (typeof specs !== 'object' || Array.isArray(specs))) throw new Error('Specs must be a list of label and value.');
      const clean = {};
      for (const [k, v] of Object.entries(specs || {}).slice(0, 20)) {
        const label = String(k).trim().slice(0, 40);
        const value = String(v ?? '').trim().slice(0, 120);
        if (label && value) clean[label] = value;
      }
      fields.specs = Object.keys(clean).length ? JSON.stringify(clean) : null;
    }
    if (body.image !== undefined) {
      const img = String(body.image || '').trim();
      // only photos stored on this site, so a product can't point at another server
      if (img && !/^\/(img\/products|uploads\/products)\/[\w.-]+\.(jpe?g|png|webp)$/i.test(img)) throw new Error('That photo address is not allowed.');
      fields.image = img || null;
    }
    if (body.sale_ends_at !== undefined) {
      if (body.sale_ends_at === null || body.sale_ends_at === '') fields.sale_ends_at = null;
      else {
        const d = new Date(body.sale_ends_at);
        if (Number.isNaN(d.getTime())) throw new Error('The flash sale end time is not a date.');
        fields.sale_ends_at = d;
      }
    }
  } catch (err) {
    return { error: err instanceof SyntaxError ? 'Specs must be a list of label and value.' : err.message };
  }
  return { fields };
}

const STORE_COLUMNS = 'category, brand, old_price, description, specs, image, sale_ends_at';

// A product name must be unique for one owner, ignoring capital letters.
// Some databases (TiDB for one) compare text case sensitively, so we check here as well.
async function nameTaken(conn, userId, name, exceptId = 0) {
  const [rows] = await conn.query(
    'SELECT id FROM products WHERE user_id = ? AND LOWER(name) = LOWER(?) AND id <> ? LIMIT 1',
    [userId, name, exceptId]
  );
  return rows.length > 0;
}

// List products, optionally filtered: GET /api/products?search=milk
router.get('/', async (req, res) => {
  const search = (req.query.search || '').trim();
  const [rows] = await db.query(
    `SELECT id, name, quantity, low_stock_level, price, ${STORE_COLUMNS},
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
  const price = readPrice(req.body, true);
  if (!name || !name.trim()) return res.status(400).json({ error: 'Product name is required.' });
  if (!isInt(quantity) || !isInt(level))
    return res.status(400).json({ error: 'Quantity and low-stock level must be whole numbers, 0 or more.' });
  if (Number.isNaN(price)) return res.status(400).json({ error: 'Price must be whole shillings, 0 or more.' });
  if (name.trim().length > 150) return res.status(400).json({ error: 'Keep the product name under 150 characters.' });
  const store = readStoreFields(req.body);
  if (store.error) return res.status(400).json({ error: store.error });

  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    if (await nameTaken(conn, req.user.id, name.trim())) {
      await conn.rollback();
      return res.status(409).json({ error: 'You already have a product with that name.' });
    }
    const [r] = await conn.query('INSERT INTO products SET ?', [
      { user_id: req.user.id, name: name.trim(), quantity, low_stock_level: level, price, ...store.fields },
    ]);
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
  const price = readPrice(req.body, false);
  if (!name || !name.trim()) return res.status(400).json({ error: 'Product name is required.' });
  if (!isInt(quantity) || !isInt(level))
    return res.status(400).json({ error: 'Quantity and low-stock level must be whole numbers, 0 or more.' });
  if (Number.isNaN(price)) return res.status(400).json({ error: 'Price must be whole shillings, 0 or more.' });
  if (name.trim().length > 150) return res.status(400).json({ error: 'Keep the product name under 150 characters.' });
  const store = readStoreFields(req.body);
  if (store.error) return res.status(400).json({ error: store.error });

  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    if (await nameTaken(conn, req.user.id, name.trim(), Number(req.params.id) || 0)) {
      await conn.rollback();
      return res.status(409).json({ error: 'You already have a product with that name.' });
    }
    const changes = { name: name.trim(), quantity, low_stock_level: level, ...store.fields };
    if (price !== null) changes.price = price;
    const [r] = await conn.query('UPDATE products SET ? WHERE id = ? AND user_id = ?', [changes, req.params.id, req.user.id]);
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
      `SELECT id, name, quantity, low_stock_level, price, ${STORE_COLUMNS}, IF(quantity < low_stock_level, 'low', 'ok') AS status FROM products WHERE id = ?`,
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

// Product photos the owner uploads are kept here and served as /uploads/products/<file>
const UPLOAD_DIR = path.join(__dirname, '..', 'public', 'uploads', 'products');

// the first bytes of each allowed photo type, so a renamed file of another kind is refused
function photoType(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  return null;
}

// POST /api/products/:id/photo  the body is the photo itself (image/jpeg, image/png or image/webp, up to 3 MB)
router.post(
  '/:id/photo',
  express.raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit: '3mb' }),
  async (req, res) => {
    const [[product]] = await db.query('SELECT id, image FROM products WHERE id = ? AND user_id = ?', [req.params.id, req.user.id]);
    if (!product) return res.status(404).json({ error: 'Product not found.' });
    const body = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    const ext = photoType(body);
    if (!ext) return res.status(400).json({ error: 'Send a JPG, PNG or WEBP photo.' });

    await fs.mkdir(UPLOAD_DIR, { recursive: true });
    const file = `${product.id}-${crypto.randomBytes(6).toString('hex')}.${ext}`;
    await fs.writeFile(path.join(UPLOAD_DIR, file), body);
    const image = `/uploads/products/${file}`;
    await db.query('UPDATE products SET image = ? WHERE id = ?', [image, product.id]);

    // remove the photo it replaced, if it was an upload (photos in /img are part of the site)
    if (product.image && product.image.startsWith('/uploads/products/')) {
      await fs.unlink(path.join(UPLOAD_DIR, path.basename(product.image))).catch(() => {});
    }
    res.status(201).json({ image });
  }
);

// GET /api/products/waiting  customers who asked to be told when a sold-out product is back
router.get('/waiting', async (req, res) => {
  const [rows] = await db.query(
    `SELECT r.id, r.phone, r.created_at, p.id AS product_id, p.name, p.quantity
     FROM stock_requests r JOIN products p ON p.id = r.product_id
     WHERE p.user_id = ? AND r.notified_at IS NULL
     ORDER BY p.quantity > 0 DESC, r.created_at`,
    [req.user.id]
  );
  res.json(rows.map((r) => ({ ...r, phone: '0' + String(r.phone).slice(3), back_in_stock: r.quantity > 0 })));
});

// POST /api/products/waiting/:id/done  the owner has told this customer
router.post('/waiting/:id/done', async (req, res) => {
  const [r] = await db.query(
    `UPDATE stock_requests r JOIN products p ON p.id = r.product_id
     SET r.notified_at = NOW() WHERE r.id = ? AND p.user_id = ?`,
    [req.params.id, req.user.id]
  );
  if (r.affectedRows === 0) return res.status(404).json({ error: 'Not found.' });
  res.json({ message: 'Marked as told.' });
});

module.exports = router;
