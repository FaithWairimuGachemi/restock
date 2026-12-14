require('dotenv').config({ quiet: true });
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const path = require('path');
const fs = require('fs/promises');
const db = require('./config/db');
const { apiLimiter, loginLimiter, registerLimiter, orderLimiter, promptLimiter, resetLimiter } = require('./middleware/rateLimit');

const isProd = process.env.NODE_ENV === 'production';

// stop early with a clear message instead of failing on the first login
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  console.error('JWT_SECRET is missing or too short. Put a random string of at least 32 characters in .env');
  process.exit(1);
}

const app = express();

// hosting services put a proxy in front of the app, this lets rate limits see the real address
if (isProd) app.set('trust proxy', 1);

// upgrade-insecure-requests would break plain http on localhost, so only use it in production
const csp = isProd ? {} : { 'upgrade-insecure-requests': null };
app.use(helmet({ contentSecurityPolicy: { directives: csp } }));

// the pages and the API are on the same address, so no other site needs access
app.use(cors({ origin: process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(',') : false }));
// the M-PESA webhook's signature is worked out from the body exactly as it arrived
app.use(express.json({
  limit: '10kb',
  verify: (req, _res, buf) => {
    if (req.originalUrl.startsWith('/api/mpesa/')) req.rawBody = buf;
  },
}));
app.use(express.static(path.join(__dirname, 'public')));

// the hosting service calls this every few seconds, so it must not touch the database
app.get('/healthz', (req, res) => res.type('text').send('ok'));

app.use('/api', apiLimiter);
app.use('/api/login', loginLimiter);
app.use('/api/register', registerLimiter);
// only placing an order is limited here, not reading the shop or the order page
app.post('/api/shop/:slug/orders', orderLimiter);
app.post('/api/store/products/:id/notify', orderLimiter);
app.post('/api/shop/orders/:code/pay-again', promptLimiter);
app.post('/api/customer/login', loginLimiter);
app.post('/api/customer/register', registerLimiter);
app.post(['/api/customer/forgot', '/api/customer/reset'], resetLimiter);

// restock.co.ke is one store, so new accounts can be closed with SIGNUP_OPEN=false
app.post('/api/register', (req, res, next) =>
  process.env.SIGNUP_OPEN === 'false' ? res.status(403).json({ error: 'New accounts are closed. Ask the store owner for a staff login.' }) : next()
);

app.use('/api', require('./routes/auth'));
app.use('/api/profile', require('./routes/profile'));
app.use('/api/products', require('./routes/products'));
app.use('/api/alerts', require('./routes/alerts'));
app.use('/api/reports', require('./routes/reports'));
app.use('/api/orders', require('./routes/orders'));
app.use('/api/shop', require('./routes/shop'));
app.use('/api/mpesa', require('./routes/mpesa'));
app.use('/api/store', require('./routes/store'));
app.use('/api/customer', require('./routes/customer'));

// the public shop and order pages: one HTML file each, the script reads the address
// Shop pages carry the shop's own name in the link preview. WhatsApp and Facebook read the
// HTML without running scripts, so the name has to be in the page the server sends.
const SITE_URL = (process.env.SITE_URL || 'https://restock.co.ke').replace(/\/+$/, '');
const escapeHtml = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const { STORE_SLUG, findStore, publicProduct, PRODUCT_COLUMNS } = require('./services/catalog');
const page = (name) => path.join(__dirname, 'public', name);
const money = (n) => 'KSh ' + Number(n).toLocaleString('en-KE');

// the store pages: one HTML file each, the script reads the address
app.get(['/c/:category', '/search', '/brand/:brand'], (req, res) => res.sendFile(page('category.html')));
app.get('/cart', (req, res) => res.sendFile(page('cart.html')));
app.get(['/signin', '/reset'], (req, res) => res.sendFile(page('signin.html')));
app.get('/account', (req, res) => res.sendFile(page('account.html')));

// A product page carries the product's name, price and photo in its link preview,
// so a product shared on WhatsApp shows what it is.
app.get('/p/:id', async (req, res, next) => {
  try {
    let html = await fs.readFile(page('product.html'), 'utf8');
    const id = parseInt(req.params.id, 10);
    let row;
    try {
      const store = await findStore();
      if (store && id > 0) {
        [[row]] = await db.query(`SELECT ${PRODUCT_COLUMNS} FROM products p WHERE p.user_id = ? AND p.id = ? AND p.price > 0`, [store.id, id]);
      }
    } catch {
      // the page still works without the database; it just gets the general preview
    }
    if (row) {
      const p = publicProduct(row);
      const name = escapeHtml(p.name);
      const was = p.old_price ? ` (was ${money(p.old_price)})` : '';
      const stock = p.stock === 'out' ? 'Sold out right now' : p.stock === 'low' ? `Only ${p.available} left` : 'In stock';
      const desc = escapeHtml(`${money(p.price)}${was}. ${stock}. Pay with M-PESA at Restock.`);
      html = html
        .replace('<title>Product | Restock</title>', `<title>${name} | Restock</title>`)
        .replace('content="A product at Restock"', `content="${name}"`)
        .replaceAll('content="Electronics with live stock. Pay with M-PESA."', `content="${desc}"`)
        .replace('<meta property="og:url" content="https://restock.co.ke/">',
          `<meta property="og:url" content="https://restock.co.ke/p/${p.id}-${p.slug}">`);
      if (p.image) {
        html = html
          .replace('content="https://restock.co.ke/img/og-home.jpg?v=3"', `content="https://restock.co.ke${escapeHtml(p.image)}"`)
          .replace('<meta property="og:image:width" content="1200">', '<meta property="og:image:width" content="900">')
          .replace('<meta property="og:image:height" content="630">', '<meta property="og:image:height" content="900">')
          .replace('<meta name="twitter:card" content="summary_large_image">', '<meta name="twitter:card" content="summary">');
      }
    }
    res.type('html').send(html.replaceAll('https://restock.co.ke', SITE_URL));
  } catch (err) {
    next(err);
  }
});

app.get('/shop/:slug', async (req, res, next) => {
  // the store's own shop address is now the home page
  if (String(req.params.slug).toLowerCase() === STORE_SLUG) return res.redirect(301, '/');
  try {
    let html = await fs.readFile(path.join(__dirname, 'public', 'shop.html'), 'utf8');
    const slug = String(req.params.slug).toLowerCase();
    let shop;
    try {
      [[shop]] = await db.query('SELECT username AS name FROM users WHERE shop_slug = ?', [slug]);
    } catch {
      // the page still works without the database; it just gets the general preview
    }
    if (shop) {
      const name = escapeHtml(shop.name);
      html = html
        .replace('<title>Shop | Restock</title>', `<title>${name} | Restock</title>`)
        .replace('content="A shop on Restock"', `content="${name}"`)
        .replace(/content="See what is in stock right now/g, `content="Order from ${name}. See what is in stock right now`)
        .replace('<meta property="og:url" content="https://restock.co.ke/">',
          `<meta property="og:url" content="https://restock.co.ke/shop/${encodeURIComponent(slug)}">`);
    }
    res.type('html').send(html.replaceAll('https://restock.co.ke', SITE_URL));
  } catch (err) {
    next(err);
  }
});
app.get('/order/:code', (req, res) => res.sendFile(path.join(__dirname, 'public', 'order.html')));

// check that the server and database are connected
app.get('/api/health', async (req, res) => {
  try {
    await db.query('SELECT 1');
    res.json({ status: 'ok' });
  } catch {
    res.status(500).json({ status: 'database unreachable' });
  }
});

// unknown API paths get JSON, any other unknown page gets the 404 page
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));
app.use((req, res) => res.status(404).sendFile(path.join(__dirname, 'public', '404.html')));

// anything that throws ends up here
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid request.' });
  console.error(err);
  res.status(500).json({ error: 'Something went wrong.' });
});

// the tests load this file without starting the server
if (require.main === module) {
  const PORT = process.env.PORT || 3000;
  app.listen(PORT, () => console.log(`Restock running on http://localhost:${PORT}`));
}

module.exports = app;