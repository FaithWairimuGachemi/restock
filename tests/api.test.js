// Run with: npm test
// Uses the database from your .env. Every test user has an email ending in
// @restock-test.invalid and is deleted when the tests finish.
process.env.NODE_ENV = 'test';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const app = require('../server');
const db = require('../config/db');

const stamp = Date.now();
const TEST_EMAIL = '%@restock-test.invalid';
let server;
let base;
let counter = 0;

async function call(method, path, { body, token, raw } = {}) {
  const headers = {};
  if (body !== undefined || raw !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = 'Bearer ' + token;
  const res = await fetch(base + path, {
    method,
    headers,
    body: raw !== undefined ? raw : body !== undefined ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch { /* no JSON body */ }
  return { status: res.status, data, headers: res.headers };
}

// makes a new account and logs in
async function newUser(label) {
  counter += 1;
  const email = `${label}${counter}-${stamp}@restock-test.invalid`;
  const reg = await call('POST', '/api/register', {
    body: { username: `${label}${counter}_${stamp}`, email, password: 'password123' },
  });
  assert.equal(reg.status, 201);
  const login = await call('POST', '/api/login', { body: { email, password: 'password123' } });
  assert.equal(login.status, 200);
  return { email, token: login.data.token };
}

async function addProduct(token, name, quantity, level = 20) {
  const r = await call('POST', '/api/products', { token, body: { name, quantity, low_stock_level: level } });
  assert.equal(r.status, 201);
  return r.data.id;
}

const sell = (token, id, n) => call('POST', `/api/products/${id}/update-stock`, { token, body: { quantity_sold: n } });
const alertsOf = async (token) => (await call('GET', '/api/alerts', { token })).data;

before(async () => {
  try {
    await db.query('DELETE FROM users WHERE email LIKE ?', [TEST_EMAIL]);
  } catch (err) {
    // one clear message is more useful than 22 repeated errors
    console.error('\nThe tests cannot use the database from .env: ' + (err.code || err.message));
    console.error('Check DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME and DB_SSL in .env.');
    console.error('If the tables are missing, run: npm run setup-db\n');
    process.exit(1);
  }
  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  try {
    await db.query('DELETE FROM users WHERE email LIKE ?', [TEST_EMAIL]);
  } catch { /* nothing to clean up if the database is unreachable */ }
  if (server) await new Promise((resolve) => server.close(resolve));
  await db.end();
});

test('health check says the database is connected', async () => {
  const r = await call('GET', '/api/health');
  assert.equal(r.status, 200);
  assert.equal(r.data.status, 'ok');
});

test('the host health check answers without needing the database', async () => {
  const res = await fetch(base + '/healthz');
  assert.equal(res.status, 200);
  assert.equal(await res.text(), 'ok');
});

test('security headers are set', async () => {
  const r = await call('GET', '/api/health');
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.ok(r.headers.get('content-security-policy'));
  assert.equal(r.headers.get('x-powered-by'), null);
});

test('register rejects bad input', async () => {
  const bad = [
    [{ username: '', email: 'a@restock-test.invalid', password: 'password123' }, /required/],
    [{ username: 'x', email: 'not-an-email', password: 'password123' }, /valid email/],
    [{ username: 'x', email: 'a@restock-test.invalid', password: 'short' }, /at least 8/],
    [{ username: 'x', email: 'a@restock-test.invalid', password: 'p'.repeat(73) }, /72/],
  ];
  for (const [body, message] of bad) {
    const r = await call('POST', '/api/register', { body });
    assert.equal(r.status, 400);
    assert.match(r.data.error, message);
  }
});

test('register rejects a repeated email or username', async () => {
  const user = await newUser('dup');
  const sameEmail = await call('POST', '/api/register', {
    body: { username: 'other_' + stamp, email: user.email, password: 'password123' },
  });
  assert.equal(sameEmail.status, 409);
});

test('passwords are stored hashed', async () => {
  const user = await newUser('hash');
  const [[row]] = await db.query('SELECT password_hash FROM users WHERE email = ?', [user.email]);
  assert.notEqual(row.password_hash, 'password123');
  assert.match(row.password_hash, /^\$2[aby]\$/);
});

test('wrong password and unknown email give the same error', async () => {
  const user = await newUser('login');
  const wrong = await call('POST', '/api/login', { body: { email: user.email, password: 'nope-nope-1' } });
  const unknown = await call('POST', '/api/login', { body: { email: 'nobody@restock-test.invalid', password: 'password123' } });
  assert.equal(wrong.status, 401);
  assert.equal(unknown.status, 401);
  assert.equal(wrong.data.error, unknown.data.error);
});

test('protected routes need a valid token', async () => {
  for (const path of ['/api/products', '/api/alerts', '/api/profile', '/api/reports/sales']) {
    assert.equal((await call('GET', path)).status, 401, path);
    assert.equal((await call('GET', path, { token: 'garbage' })).status, 401, path);
  }
});

test('products: add, list, and reject bad values', async () => {
  const { token } = await newUser('prod');
  await addProduct(token, 'Sugar', 25);
  const list = await call('GET', '/api/products', { token });
  assert.equal(list.data.length, 1);
  assert.deepEqual(
    { name: list.data[0].name, quantity: list.data[0].quantity, level: list.data[0].low_stock_level, status: list.data[0].status },
    { name: 'Sugar', quantity: 25, level: 20, status: 'ok' }
  );

  const dup = await call('POST', '/api/products', { token, body: { name: 'Sugar', quantity: 1 } });
  assert.equal(dup.status, 409);
  const negative = await call('POST', '/api/products', { token, body: { name: 'Rice', quantity: -1 } });
  assert.equal(negative.status, 400);
  const noName = await call('POST', '/api/products', { token, body: { name: '  ', quantity: 1 } });
  assert.equal(noName.status, 400);
  const decimal = await call('POST', '/api/products', { token, body: { name: 'Rice', quantity: 1.5 } });
  assert.equal(decimal.status, 400);
});

test('update-stock subtracts, saves the sale and refuses bad numbers', async () => {
  const { token } = await newUser('sell');
  const id = await addProduct(token, 'Flour', 50);

  const ok = await sell(token, id, 10);
  assert.equal(ok.status, 200);
  assert.equal(ok.data.quantity, 40);
  const [[log]] = await db.query('SELECT COUNT(*) AS n, SUM(quantity_sold) AS total FROM stock_updates WHERE product_id = ?', [id]);
  assert.equal(Number(log.n), 1);
  assert.equal(Number(log.total), 10);

  for (const bad of [0, -5, 1.5, 'abc']) {
    assert.equal((await sell(token, id, bad)).status, 400, String(bad));
  }
  const tooMany = await sell(token, id, 41);
  assert.equal(tooMany.status, 400);
  assert.match(tooMany.data.error, /Only 40 in stock/);
  const all = await sell(token, id, 40);
  assert.equal(all.data.quantity, 0);
});

test('alert rule: none at the level, one below it, no duplicates, closed when restocked', async () => {
  const { token } = await newUser('alert');
  const id = await addProduct(token, 'Sugar', 25);

  await sell(token, id, 5); // 20 left, exactly the level
  assert.equal((await alertsOf(token)).length, 0);

  await sell(token, id, 1); // 19 left
  let alerts = await alertsOf(token);
  assert.equal(alerts.length, 1);
  assert.match(alerts[0].message, /19 left/);
  const firstId = alerts[0].id;

  await sell(token, id, 1); // 18 left, still the same alert
  alerts = await alertsOf(token);
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].id, firstId);

  const edit = await call('PUT', `/api/products/${id}`, { token, body: { name: 'Sugar', quantity: 50, low_stock_level: 20 } });
  assert.equal(edit.status, 200);
  assert.equal((await alertsOf(token)).length, 0);
  const [[open]] = await db.query('SELECT COUNT(*) AS n FROM alerts WHERE product_id = ? AND is_resolved = FALSE', [id]);
  assert.equal(Number(open.n), 0);
});

test('a product added below its level gets an alert straight away', async () => {
  const { token } = await newUser('low');
  await addProduct(token, 'Rice', 8);
  const alerts = await alertsOf(token);
  assert.equal(alerts.length, 1);
  assert.match(alerts[0].message, /Rice is low: 8 left/);
});

test('raising the alert level above the stock creates an alert', async () => {
  const { token } = await newUser('level');
  const id = await addProduct(token, 'Tea', 30);
  assert.equal((await alertsOf(token)).length, 0);
  await call('PUT', `/api/products/${id}`, { token, body: { name: 'Tea', quantity: 30, low_stock_level: 40 } });
  assert.equal((await alertsOf(token)).length, 1);
});

test('alerts can be marked as read', async () => {
  const { token } = await newUser('read');
  await addProduct(token, 'Rice', 5);
  const [alert] = await alertsOf(token);
  assert.equal(Boolean(alert.is_read), false);
  assert.equal((await call('PUT', `/api/alerts/${alert.id}/read`, { token })).status, 200);
  const [after] = await alertsOf(token);
  assert.equal(Boolean(after.is_read), true);
});

test('search filters by name and ignores capital letters', async () => {
  const { token } = await newUser('search');
  await addProduct(token, 'Brown Sugar', 30);
  await addProduct(token, 'Salt', 30);
  const hit = await call('GET', '/api/products?search=SUG', { token });
  assert.deepEqual(hit.data.map((p) => p.name), ['Brown Sugar']);
  const none = await call('GET', '/api/products?search=zzz', { token });
  assert.deepEqual(none.data, []);
});

test('product names are unique for one owner, ignoring capital letters', async () => {
  const { token } = await newUser('case');
  await addProduct(token, 'Sugar', 30);
  const dup = await call('POST', '/api/products', { token, body: { name: 'sugar', quantity: 1 } });
  assert.equal(dup.status, 409);

  const riceId = await addProduct(token, 'Rice', 30);
  const rename = await call('PUT', `/api/products/${riceId}`, { token, body: { name: 'SUGAR', quantity: 30, low_stock_level: 20 } });
  assert.equal(rename.status, 409);
  const keep = await call('PUT', `/api/products/${riceId}`, { token, body: { name: 'rice', quantity: 30, low_stock_level: 20 } });
  assert.equal(keep.status, 200);

  // another owner may use the same name
  const other = await newUser('case2');
  assert.equal((await call('POST', '/api/products', { token: other.token, body: { name: 'sugar', quantity: 1 } })).status, 201);
});

test('products are listed alphabetically, ignoring capital letters', async () => {
  const { token } = await newUser('sort');
  await addProduct(token, 'banana', 30);
  await addProduct(token, 'Zebra cake', 30);
  await addProduct(token, 'Apple', 30);
  await addProduct(token, 'cherry', 30);
  const list = await call('GET', '/api/products', { token });
  assert.deepEqual(list.data.map((p) => p.name), ['Apple', 'banana', 'cherry', 'Zebra cake']);
});

test('users cannot see or change each other\'s data', async () => {
  const a = await newUser('owner');
  const b = await newUser('other');
  const id = await addProduct(a.token, 'Secret', 5);

  assert.deepEqual((await call('GET', '/api/products', { token: b.token })).data, []);
  assert.deepEqual(await alertsOf(b.token), []);
  assert.equal((await sell(b.token, id, 1)).status, 404);
  assert.equal((await call('PUT', `/api/products/${id}`, { token: b.token, body: { name: 'X', quantity: 1, low_stock_level: 1 } })).status, 404);
  assert.equal((await call('DELETE', `/api/products/${id}`, { token: b.token })).status, 404);

  const [alert] = await alertsOf(a.token);
  assert.equal((await call('PUT', `/api/alerts/${alert.id}/read`, { token: b.token })).status, 404);

  // the owner's data is untouched
  const mine = await call('GET', '/api/products', { token: a.token });
  assert.equal(mine.data[0].quantity, 5);
});

test('profile can be read and edited, and rejects a taken email', async () => {
  const a = await newUser('profa');
  const b = await newUser('profb');
  const me = await call('GET', '/api/profile', { token: a.token });
  assert.equal(me.data.email, a.email);
  assert.equal(me.data.password_hash, undefined);

  const newName = 'renamed_' + stamp;
  assert.equal((await call('PUT', '/api/profile', { token: a.token, body: { username: newName, email: a.email } })).status, 200);
  assert.equal((await call('GET', '/api/profile', { token: a.token })).data.username, newName);

  const taken = await call('PUT', '/api/profile', { token: a.token, body: { username: newName, email: b.email } });
  assert.equal(taken.status, 409);
});

test('deleting a product removes its alerts and sales history', async () => {
  const { token } = await newUser('del');
  const id = await addProduct(token, 'Milk', 30);
  await sell(token, id, 15);
  assert.equal((await call('DELETE', `/api/products/${id}`, { token })).status, 200);
  const [[a]] = await db.query('SELECT COUNT(*) AS n FROM alerts WHERE product_id = ?', [id]);
  const [[s]] = await db.query('SELECT COUNT(*) AS n FROM stock_updates WHERE product_id = ?', [id]);
  assert.equal(Number(a.n), 0);
  assert.equal(Number(s.n), 0);
});

test('sales report adds up units and lists best sellers first', async () => {
  const { token } = await newUser('rep');
  const sugar = await addProduct(token, 'Sugar', 50);
  const rice = await addProduct(token, 'Rice', 30);
  await addProduct(token, 'Flour', 40);
  await sell(token, sugar, 5);
  await sell(token, sugar, 3);
  await sell(token, rice, 2);

  const r = await call('GET', '/api/reports/sales?days=7', { token });
  assert.equal(r.status, 200);
  assert.equal(r.data.days, 7);
  assert.equal(r.data.total_units, 10);
  assert.deepEqual(r.data.products.map((p) => p.name), ['Sugar', 'Rice', 'Flour']);
  assert.deepEqual(r.data.products.map((p) => p.units_sold), [8, 2, 0]);
  assert.equal(r.data.products[0].days_with_sales, 1);
  assert.equal(r.data.products[0].in_stock, 42);
  assert.equal(typeof r.data.products[0].units_sold, 'number');

  // the default period is 7 days
  assert.equal((await call('GET', '/api/reports/sales', { token })).data.days, 7);
});

test('sales report only counts the chosen period and rejects other periods', async () => {
  const { token } = await newUser('per');
  const id = await addProduct(token, 'Oil', 40);
  await db.query(
    'INSERT INTO stock_updates (product_id, quantity_sold, update_date) VALUES (?, 4, DATE_SUB(CURDATE(), INTERVAL 10 DAY))',
    [id]
  );
  const week = await call('GET', '/api/reports/sales?days=7', { token });
  const month = await call('GET', '/api/reports/sales?days=30', { token });
  assert.equal(week.data.total_units, 0);
  assert.equal(month.data.total_units, 4);

  for (const bad of ['5', 'abc', '0', '-7']) {
    assert.equal((await call('GET', '/api/reports/sales?days=' + bad, { token })).status, 400, bad);
  }
});

test('sales report only shows your own products', async () => {
  const a = await newUser('repa');
  const b = await newUser('repb');
  const id = await addProduct(a.token, 'Mine', 20);
  await sell(a.token, id, 3);
  const r = await call('GET', '/api/reports/sales?days=7', { token: b.token });
  assert.deepEqual(r.data.products, []);
  assert.equal(r.data.total_units, 0);
});

test('unknown API paths and broken JSON return JSON errors', async () => {
  const missing = await call('GET', '/api/nope');
  assert.equal(missing.status, 404);
  assert.equal(missing.data.error, 'Not found.');
  const broken = await call('POST', '/api/login', { raw: '{bad json' });
  assert.equal(broken.status, 400);
  assert.equal(broken.data.error, 'Invalid request.');
});

test('unknown pages show the 404 page', async () => {
  const res = await fetch(base + '/no-such-page');
  assert.equal(res.status, 404);
  assert.match(await res.text(), /Page not found/);
});