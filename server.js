require('dotenv').config({ quiet: true });
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const path = require('path');
const db = require('./config/db');
const { apiLimiter, loginLimiter, registerLimiter } = require('./middleware/rateLimit');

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
app.use(express.json({ limit: '10kb' }));
app.use(express.static(path.join(__dirname, 'public')));

// the hosting service calls this every few seconds, so it must not touch the database
app.get('/healthz', (req, res) => res.type('text').send('ok'));

app.use('/api', apiLimiter);
app.use('/api/login', loginLimiter);
app.use('/api/register', registerLimiter);

app.use('/api', require('./routes/auth'));
app.use('/api/profile', require('./routes/profile'));
app.use('/api/products', require('./routes/products'));
app.use('/api/alerts', require('./routes/alerts'));
app.use('/api/reports', require('./routes/reports'));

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