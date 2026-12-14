// The store front API: the home page, aisles with filters, product pages and
// "tell me when it's back". Anyone can read it; no login is needed.
const express = require('express');
const db = require('../config/db');
const mpesa = require('../services/mpesa');
const { normalizePhone } = require('../services/shop');
const { releaseExpired } = require('../services/orders');
const {
  CATEGORIES,
  CATEGORY_SLUGS,
  categoryName,
  findStore,
  parseSpecs,
  publicProduct,
  PRODUCT_COLUMNS,
  SOLD_30,
} = require('../services/catalog');

const router = express.Router();
const PER_PAGE = 24;
const signupOpen = () => process.env.SIGNUP_OPEN !== 'false';

// every store request needs the store account; held stock from unpaid orders is released first
async function loadStore(req, res, next) {
  try {
    const store = await findStore();
    if (!store) return res.status(503).json({ error: 'The store is not set up yet.' });
    await releaseExpired(store.id);
    req.store = store;
    next();
  } catch (err) {
    next(err);
  }
}
router.use(loadStore);

const toCard = (r) => publicProduct(r, r.sold30);

async function query(storeId, where = '', params = [], order = 'p.id', limit = 12) {
  const [rows] = await db.query(
    `SELECT ${PRODUCT_COLUMNS}, ${SOLD_30} AS sold30 FROM products p
     WHERE p.user_id = ? AND p.price > 0 ${where}
     ORDER BY ${order} LIMIT ?`,
    [storeId, ...params, limit]
  );
  return rows.map(toCard);
}

// sold-out products go after the ones you can buy, whatever the sort
const AVAILABLE_FIRST = '(p.quantity <= 0)';

// GET /api/store  everything the home page shows
router.get('/', async (req, res) => {
  const id = req.store.id;
  const [counts] = await db.query(
    `SELECT category, COUNT(*) AS n, MIN(price) AS lowest FROM products
     WHERE user_id = ? AND price > 0 AND category IS NOT NULL GROUP BY category`,
    [id]
  );
  const countOf = new Map(counts.map((c) => [c.category, Number(c.n)]));
  const lowestOf = new Map(counts.map((c) => [c.category, Number(c.lowest)]));

  // the photo on each aisle tile is its best seller that has a photo
  const [tileRows] = await db.query(
    `SELECT p.category, p.image FROM products p
     WHERE p.user_id = ? AND p.price > 0 AND p.image IS NOT NULL AND p.category IS NOT NULL
     ORDER BY ${SOLD_30} DESC, p.id`,
    [id]
  );
  const tileOf = new Map();
  for (const t of tileRows) if (!tileOf.has(t.category)) tileOf.set(t.category, t.image);

  const [brands] = await db.query(
    `SELECT brand AS name, COUNT(*) AS count FROM products
     WHERE user_id = ? AND price > 0 AND brand IS NOT NULL AND brand <> '' AND brand <> 'Generic'
     GROUP BY brand ORDER BY count DESC, brand`,
    [id]
  );

  const flash = await query(id, 'AND p.sale_ends_at > NOW() AND p.quantity > 0', [], 'p.sale_ends_at, p.id', 12);
  const endsAt = flash.length ? flash.map((p) => p.flash_ends_at).sort()[0] : null;

  const top = await query(id, 'AND p.quantity > 0', [], `${SOLD_30} DESC, p.id`, 12);
  const deals = await query(id, 'AND p.old_price > p.price AND p.quantity > 0', [], '(p.old_price - p.price) / p.old_price DESC, p.id', 12);

  const rows = [];
  for (const c of CATEGORIES) {
    if (!countOf.get(c.slug)) continue;
    rows.push({ ...c, products: await query(id, 'AND p.category = ?', [c.slug], `${AVAILABLE_FIRST}, ${SOLD_30} DESC, p.id`, 12) });
  }

  res.json({
    store: { name: req.store.name, slug: req.store.slug },
    payment: mpesa.isConfigured() ? 'mpesa' : 'test',
    payment_notice: mpesa.notice(),
    signup_open: signupOpen(),
    categories: CATEGORIES.map((c) => ({
      ...c,
      count: countOf.get(c.slug) || 0,
      from_price: lowestOf.get(c.slug) || null,
      image: tileOf.get(c.slug) || null,
    })),
    brands: brands.map((b) => ({ name: b.name, count: Number(b.count) })),
    flash: { ends_at: endsAt, products: flash },
    top,
    deals,
    rows,
  });
});

// GET /api/store/shelf  the live shelf count the footer shows on every page
router.get('/shelf', async (req, res) => {
  const [rows] = await db.query(
    `SELECT category,
            COUNT(*) AS products,
            SUM(quantity > 0) AS in_stock,
            SUM(quantity > 0 AND quantity <= low_stock_level) AS low,
            SUM(GREATEST(quantity, 0)) AS units
     FROM products WHERE user_id = ? AND price > 0 GROUP BY category`,
    [req.store.id]
  );
  const aisles = CATEGORIES.map((c) => {
    const r = rows.find((x) => x.category === c.slug) || {};
    return { slug: c.slug, name: c.name, products: Number(r.products || 0), units: Number(r.units || 0) };
  }).filter((a) => a.products > 0);
  const sum = (k) => rows.reduce((t, r) => t + Number(r[k] || 0), 0);
  const [brands] = await db.query(
    `SELECT brand AS name FROM products
     WHERE user_id = ? AND price > 0 AND brand IS NOT NULL AND brand <> '' AND brand <> 'Generic'
     GROUP BY brand ORDER BY COUNT(*) DESC, brand LIMIT 14`,
    [req.store.id]
  );
  res.set('Cache-Control', 'no-store');
  res.json({
    products: sum('products'),
    in_stock: sum('in_stock'),
    low: sum('low'),
    sold_out: sum('products') - sum('in_stock'),
    units: sum('units'),
    aisles,
    brands: brands.map((b) => b.name),
    at: new Date().toISOString(),
  });
});

const SORTS = {
  popular: `${AVAILABLE_FIRST}, ${SOLD_30} DESC, p.id`,
  new: `${AVAILABLE_FIRST}, p.created_at DESC, p.id DESC`,
  'price-asc': `${AVAILABLE_FIRST}, p.price ASC, p.id`,
  'price-desc': `${AVAILABLE_FIRST}, p.price DESC, p.id`,
  discount: `${AVAILABLE_FIRST}, COALESCE((p.old_price - p.price) / p.old_price, 0) DESC, p.id`,
};

const wholeNumber = (v) => {
  const n = Number(v);
  return v !== undefined && v !== '' && Number.isInteger(n) && n >= 0 ? n : null;
};

// GET /api/store/products  an aisle, a brand or a search, with filters and sorting
//   ?category=tvs&brand=Samsung,LG&q=43 inch&min=20000&max=60000&instock=1&deals=1&flash=1&sort=price-asc&page=2
//   ?ids=3,7,9  the cart asks for exactly these products
router.get('/products', async (req, res) => {
  const id = req.store.id;

  if (req.query.ids !== undefined) {
    const ids = String(req.query.ids)
      .split(',')
      .map(Number)
      .filter((n) => Number.isInteger(n) && n > 0)
      .slice(0, 60);
    const payment = mpesa.isConfigured() ? 'mpesa' : 'test';
    const payment_notice = mpesa.notice();
    if (ids.length === 0) return res.json({ products: [], payment, payment_notice });
    const products = await query(id, 'AND p.id IN (?)', [ids], 'p.id', ids.length);
    return res.json({ products, payment, payment_notice });
  }

  const category = String(req.query.category || '').toLowerCase();
  if (category && !CATEGORY_SLUGS.includes(category)) return res.status(404).json({ error: 'That aisle does not exist.' });

  // the base filter: aisle and search words. Brand and price facets are counted inside it.
  let base = '';
  const baseParams = [];
  if (category) {
    base += ' AND p.category = ?';
    baseParams.push(category);
  }
  const words = String(req.query.q || '').trim().toLowerCase().split(/\s+/).filter(Boolean).slice(0, 6);
  for (const w of words) {
    // the name, brand, aisle and specs are searched, so "43 inch" finds a TV whose specs say so
    base += " AND LOWER(CONCAT(p.name, ' ', COALESCE(p.brand, ''), ' ', COALESCE(p.category, ''), ' ', COALESCE(p.specs, ''))) LIKE ?";
    baseParams.push(`%${w.replace(/[\\%_]/g, (c) => '\\' + c)}%`);
  }

  let filter = base;
  const params = [...baseParams];
  const brands = String(req.query.brand || '').split(',').map((b) => b.trim()).filter(Boolean).slice(0, 20);
  if (brands.length) {
    filter += ' AND p.brand IN (?)';
    params.push(brands);
  }
  const min = wholeNumber(req.query.min);
  const max = wholeNumber(req.query.max);
  if (min !== null) {
    filter += ' AND p.price >= ?';
    params.push(min);
  }
  if (max !== null) {
    filter += ' AND p.price <= ?';
    params.push(max);
  }
  if (req.query.instock === '1') filter += ' AND p.quantity > 0';
  if (req.query.deals === '1') filter += ' AND p.old_price > p.price';
  if (req.query.flash === '1') filter += ' AND p.sale_ends_at > NOW()';

  const sort = SORTS[req.query.sort] ? req.query.sort : 'popular';
  const [[{ total }]] = await db.query(
    `SELECT COUNT(*) AS total FROM products p WHERE p.user_id = ? AND p.price > 0 ${filter}`,
    [id, ...params]
  );
  const pages = Math.max(1, Math.ceil(Number(total) / PER_PAGE));
  const page = Math.min(Math.max(wholeNumber(req.query.page) || 1, 1), pages);

  const [rows] = await db.query(
    `SELECT ${PRODUCT_COLUMNS}, ${SOLD_30} AS sold30 FROM products p
     WHERE p.user_id = ? AND p.price > 0 ${filter}
     ORDER BY ${SORTS[sort]} LIMIT ? OFFSET ?`,
    [id, ...params, PER_PAGE, (page - 1) * PER_PAGE]
  );

  const [brandFacet] = await db.query(
    `SELECT p.brand AS name, COUNT(*) AS count FROM products p
     WHERE p.user_id = ? AND p.price > 0 AND p.brand IS NOT NULL AND p.brand <> '' ${base}
     GROUP BY p.brand ORDER BY p.brand`,
    [id, ...baseParams]
  );
  const [[range]] = await db.query(
    `SELECT MIN(p.price) AS lo, MAX(p.price) AS hi FROM products p WHERE p.user_id = ? AND p.price > 0 ${base}`,
    [id, ...baseParams]
  );

  res.json({
    category: category ? { slug: category, name: categoryName(category) } : null,
    q: words.join(' '),
    sort,
    total: Number(total),
    page,
    pages,
    per_page: PER_PAGE,
    products: rows.map(toCard),
    facets: {
      brands: brandFacet.map((b) => ({ name: b.name, count: Number(b.count) })),
      price: { min: range.lo === null ? 0 : Number(range.lo), max: range.hi === null ? 0 : Number(range.hi) },
    },
  });
});

async function findProduct(storeId, productId) {
  const n = Number(productId);
  if (!Number.isInteger(n) || n <= 0) return null;
  const [[row]] = await db.query(
    `SELECT ${PRODUCT_COLUMNS}, p.description, p.specs, ${SOLD_30} AS sold30 FROM products p
     WHERE p.user_id = ? AND p.id = ? AND p.price > 0`,
    [storeId, n]
  );
  return row || null;
}

// GET /api/store/products/:id  one product page
router.get('/products/:id', async (req, res) => {
  const row = await findProduct(req.store.id, req.params.id);
  if (!row) return res.status(404).json({ error: 'That product is not in the store.' });
  const similar = row.category
    ? await query(req.store.id, 'AND p.category = ? AND p.id <> ?', [row.category, row.id], `${AVAILABLE_FIRST}, ${SOLD_30} DESC, p.id`, 10)
    : [];
  res.json({
    product: {
      ...publicProduct(row, row.sold30),
      category_name: categoryName(row.category),
      description: row.description || '',
      specs: parseSpecs(row.specs),
    },
    similar,
    payment: mpesa.isConfigured() ? 'mpesa' : 'test',
    payment_notice: mpesa.notice(),
  });
});

// POST /api/store/products/:id/notify  { phone }  "tell me when it's back"
router.post('/products/:id/notify', async (req, res) => {
  const row = await findProduct(req.store.id, req.params.id);
  if (!row) return res.status(404).json({ error: 'That product is not in the store.' });
  const phone = normalizePhone(req.body.phone);
  if (!phone) return res.status(400).json({ error: 'Enter a phone number like 0712 345 678.' });
  if (row.quantity > 0) return res.status(409).json({ error: 'Good news: it is in stock right now.' });
  await db.query(
    'INSERT INTO stock_requests (product_id, phone) VALUES (?, ?) ON DUPLICATE KEY UPDATE notified_at = NULL',
    [row.id, phone]
  );
  res.status(201).json({ message: "We'll let you know when it's back." });
});

module.exports = router;
