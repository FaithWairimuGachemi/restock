// Run with: npm test
// Uses the database from your .env. Every test user has an email ending in
// @restock-test.invalid and is deleted when the tests finish.
process.env.NODE_ENV = 'test';
// the store front sells the products of the account with this address; a test below creates it
const STORE_STAMP = Date.now();
process.env.STORE_SLUG = `store-test-${STORE_STAMP}`;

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
    await db.query('DELETE FROM customers WHERE email LIKE ?', [TEST_EMAIL]);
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

// ---------- online shop ----------

async function shopOf(token) {
  return (await call('GET', '/api/profile', { token })).data.shop_slug;
}

async function addPriced(token, name, quantity, price, level = 5) {
  const r = await call('POST', '/api/products', { token, body: { name, quantity, low_stock_level: level, price } });
  assert.equal(r.status, 201);
  return r.data.id;
}

const placeOrder = (slug, items, extra = {}) =>
  call('POST', `/api/shop/${slug}/orders`, {
    body: { customer_name: 'Test Buyer', customer_phone: '0712345678', delivery_note: 'Gate B', items, ...extra },
  });

test('prices: saved, kept on an edit without a price, and must be whole shillings', async () => {
  const { token } = await newUser('price');
  const id = await addPriced(token, 'Milk 500ml', 10, 65);
  let list = (await call('GET', '/api/products', { token })).data;
  assert.equal(list[0].price, 65);

  await call('PUT', `/api/products/${id}`, { token, body: { name: 'Milk 500ml', quantity: 12, low_stock_level: 5 } });
  list = (await call('GET', '/api/products', { token })).data;
  assert.equal(list[0].price, 65);

  for (const price of [-1, 12.5, 'abc']) {
    const bad = await call('POST', '/api/products', { token, body: { name: 'Bread ' + price, quantity: 1, price } });
    assert.equal(bad.status, 400);
  }
});

test('shop page: every account gets an address, only priced products show, no owner settings leak', async () => {
  const { token } = await newUser('shopview');
  const slug = await shopOf(token);
  assert.match(slug, /^[a-z0-9-]+$/);
  await addPriced(token, 'Sugar 1kg', 30, 160);
  await addPriced(token, 'Salt', 2, 30);
  await addPriced(token, 'Matches', 0, 5);
  await addProduct(token, 'Not for sale', 9);

  const r = await call('GET', `/api/shop/${slug}`);
  assert.equal(r.status, 200);
  assert.equal(r.data.payment, 'test');
  assert.deepEqual(
    r.data.products.map((p) => [p.name, p.price, p.stock, p.available]),
    [['Matches', 5, 'out', 0], ['Salt', 30, 'low', 2], ['Sugar 1kg', 160, 'in', 30]]
  );
  assert.equal(r.data.products[0].low_stock_level, undefined);
  assert.equal((await call('GET', '/api/shop/no-such-shop-' + stamp)).status, 404);
});

test('ordering holds the stock, refuses more than is left, and checks the customer details', async () => {
  const { token } = await newUser('order');
  const slug = await shopOf(token);
  const oil = await addPriced(token, 'Oil 1L', 3, 320, 2);

  const tooMany = await placeOrder(slug, [{ product_id: oil, quantity: 4 }]);
  assert.equal(tooMany.status, 409);
  assert.equal(tooMany.data.available, 3);

  for (const bad of [{ customer_phone: '12345' }, { customer_name: '' }, { items: [] }, { items: [{ product_id: oil, quantity: 0 }] }]) {
    assert.equal((await placeOrder(slug, [{ product_id: oil, quantity: 1 }], bad)).status, 400);
  }

  const ok = await placeOrder(slug, [{ product_id: oil, quantity: 1 }, { product_id: oil, quantity: 1 }]);
  assert.equal(ok.status, 201);
  assert.equal(ok.data.total, 640);
  assert.match(ok.data.code, /^RS-[A-Z0-9]{6}$/);

  // held: only 1 left for everybody else, and it is below the alert level
  const shop = (await call('GET', `/api/shop/${slug}`)).data;
  assert.equal(shop.products[0].available, 1);
  assert.equal((await alertsOf(token)).length, 1);
  assert.equal((await placeOrder(slug, [{ product_id: oil, quantity: 2 }])).status, 409);
});

test('test payment marks the order paid and counts the sale in the report', async () => {
  const { token } = await newUser('pay');
  const slug = await shopOf(token);
  const rice = await addPriced(token, 'Rice 2kg', 10, 280);
  const order = (await placeOrder(slug, [{ product_id: rice, quantity: 3 }])).data;

  const wrongToken = await call('GET', `/api/shop/orders/${order.code}?t=${'0'.repeat(32)}`);
  assert.equal(wrongToken.status, 404);
  const before = await call('GET', `/api/shop/orders/${order.code}?t=${order.token}`);
  assert.equal(before.data.status, 'awaiting_payment');
  assert.equal(before.data.phone, '0712 *** 678');

  const noPin = await call('POST', `/api/shop/orders/${order.code}/test-pay`, { body: { token: order.token, pin: '12' } });
  assert.equal(noPin.status, 400);
  const paid = await call('POST', `/api/shop/orders/${order.code}/test-pay`, { body: { token: order.token, pin: '1234' } });
  assert.equal(paid.status, 200);
  assert.match(paid.data.receipt, /^TEST/);
  const again = await call('POST', `/api/shop/orders/${order.code}/test-pay`, { body: { token: order.token, pin: '1234' } });
  assert.equal(again.status, 409);

  const after = await call('GET', `/api/shop/orders/${order.code}?t=${order.token}`);
  assert.equal(after.data.status, 'paid');
  const report = await call('GET', '/api/reports/sales?days=7', { token });
  assert.equal(report.data.products[0].units_sold, 3);
  assert.equal((await call('GET', '/api/products', { token })).data[0].quantity, 7);
});

test('a cancelled or expired unpaid order puts the items back', async () => {
  const { token } = await newUser('expire');
  const slug = await shopOf(token);
  const soap = await addPriced(token, 'Soap', 5, 60);

  const a = (await placeOrder(slug, [{ product_id: soap, quantity: 2 }])).data;
  assert.equal((await call('POST', `/api/shop/orders/${a.code}/cancel`, { body: { token: a.token } })).status, 200);
  assert.equal((await call('GET', `/api/shop/${slug}`)).data.products[0].available, 5);

  const b = (await placeOrder(slug, [{ product_id: soap, quantity: 5 }])).data;
  assert.equal((await call('GET', `/api/shop/${slug}`)).data.products[0].stock, 'out');
  await db.query('UPDATE orders SET created_at = NOW() - INTERVAL 20 MINUTE WHERE code = ?', [b.code]);
  assert.equal((await call('GET', `/api/shop/${slug}`)).data.products[0].available, 5);
  const late = await call('POST', `/api/shop/orders/${b.code}/test-pay`, { body: { token: b.token, pin: '1234' } });
  assert.equal(late.status, 409);
});

test('owner moves a paid order one step at a time; other owners can not see or touch it', async () => {
  const owner = await newUser('ownord');
  const other = await newUser('othord');
  const slug = await shopOf(owner.token);
  const tea = await addPriced(owner.token, 'Tea leaves', 20, 90);
  const o = (await placeOrder(slug, [{ product_id: tea, quantity: 2 }])).data;

  let list = (await call('GET', '/api/orders?view=waiting', { token: owner.token })).data;
  assert.equal(list.orders.length, 1);
  assert.equal(list.counts.waiting, 1);
  await call('POST', `/api/shop/orders/${o.code}/test-pay`, { body: { token: o.token, pin: '0000' } });

  list = (await call('GET', '/api/orders', { token: owner.token })).data;
  assert.equal(list.counts.to_pack, 1);
  assert.equal(list.counts.paid_today, 180);
  const order = list.orders[0];
  assert.equal(order.next_status, 'packed');
  assert.deepEqual(order.items.map((i) => [i.name, i.quantity, i.unit_price]), [['Tea leaves', 2, 90]]);

  const move = (token, status) => call('PUT', `/api/orders/${order.id}/status`, { token, body: { status } });
  assert.equal((await move(owner.token, 'delivered')).status, 409);
  assert.equal((await move(owner.token, 'cancelled')).status, 409);
  assert.equal((await move(other.token, 'packed')).status, 404);
  assert.deepEqual((await call('GET', '/api/orders?view=all', { token: other.token })).data.orders, []);
  for (const step of ['packed', 'dispatched', 'delivered']) assert.equal((await move(owner.token, step)).status, 200);
  assert.equal((await call('GET', `/api/shop/orders/${o.code}?t=${o.token}`)).data.status, 'delivered');
  assert.equal((await call('GET', '/api/orders?view=bogus', { token: owner.token })).status, 400);
});

test('two customers racing for the last item: only one order gets it', async () => {
  const { token } = await newUser('race');
  const slug = await shopOf(token);
  const last = await addPriced(token, 'Last loaf', 1, 65);
  const results = await Promise.all([1, 2, 3].map(() => placeOrder(slug, [{ product_id: last, quantity: 1 }])));
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 409, 409]);
});

test('the shop and order pages load', async () => {
  for (const path of ['/shop/anything', '/order/RS-ABCDEF']) {
    const res = await fetch(base + path);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /html/);
  }
});

test('a shop link preview shows the shop name, safely escaped', async () => {
  const email = `preview-${stamp}@restock-test.invalid`;
  const reg = await call('POST', '/api/register', {
    body: { username: `Preview <b>"Shop"</b> ${stamp}`, email, password: 'password123' },
  });
  assert.equal(reg.status, 201);
  const { token } = (await call('POST', '/api/login', { body: { email, password: 'password123' } })).data;
  const slug = await shopOf(token);
  const html = await (await fetch(`${base}/shop/${slug}`)).text();
  assert.match(html, /<meta property="og:title" content="[^"]*Preview &lt;b&gt;&quot;Shop&quot;&lt;\/b&gt;[^"]*">/);
  assert.match(html, new RegExp(`og:url" content="[^"]*/shop/${slug}"`));
  assert.ok(!html.includes('<b>"Shop"</b>'), 'the name must not appear unescaped');
  const unknown = await (await fetch(`${base}/shop/no-such-shop-here`)).text();
  assert.match(unknown, /og:title" content="A shop on Restock"/);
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

/* ---------- the store front ---------- */

// a tiny real PNG (1x1 pixel), for the photo upload
const PNG_1PX = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
);

let store; // { token, ids: { name: id } }

async function storeOwner() {
  if (store) return store;
  const email = `store-${STORE_STAMP}@restock-test.invalid`;
  const reg = await call('POST', '/api/register', { body: { username: `Store test ${STORE_STAMP}`, email, password: 'password123' } });
  assert.equal(reg.status, 201);
  const { token } = (await call('POST', '/api/login', { body: { email, password: 'password123' } })).data;
  const ids = {};
  const soon = new Date(Date.now() + 3 * 3600e3).toISOString();
  const items = [
    { name: 'Test TV 43', quantity: 10, low_stock_level: 3, price: 30000, old_price: 40000, category: 'tvs', brand: 'Hisense',
      specs: { Screen: '43 inch Full HD', Warranty: '2 years' }, description: 'A test TV.', image: '/img/products/tv-43-b.jpg', sale_ends_at: soon },
    { name: 'Test TV 55', quantity: 2, low_stock_level: 3, price: 50000, category: 'tvs', brand: 'LG', specs: { Screen: '55 inch 4K' } },
    { name: 'Test Phone', quantity: 0, low_stock_level: 3, price: 15000, old_price: 18000, category: 'phones', brand: 'Tecno' },
    { name: 'Test Hidden', quantity: 5, low_stock_level: 1, price: 0, category: 'tvs', brand: 'Hisense' },
  ];
  for (const item of items) {
    const r = await call('POST', '/api/products', { token, body: item });
    assert.equal(r.status, 201, JSON.stringify(r.data));
    ids[item.name] = r.data.id;
  }
  store = { token, ids };
  return store;
}

test('the owner saves store details on a product, and bad ones are refused', async () => {
  const { token, ids } = await storeOwner();
  const list = (await call('GET', '/api/products', { token })).data;
  const tv = list.find((p) => p.id === ids['Test TV 43']);
  assert.equal(tv.category, 'tvs');
  assert.equal(tv.brand, 'Hisense');
  assert.equal(tv.old_price, 40000);
  assert.deepEqual(JSON.parse(tv.specs), { Screen: '43 inch Full HD', Warranty: '2 years' });

  // an edit without the store fields keeps them
  const put = await call('PUT', `/api/products/${tv.id}`, { token, body: { name: 'Test TV 43', quantity: 10, low_stock_level: 3 } });
  assert.equal(put.status, 200);
  const again = (await call('GET', '/api/products', { token })).data.find((p) => p.id === tv.id);
  assert.equal(again.brand, 'Hisense');
  assert.equal(again.price, 30000);

  for (const bad of [{ category: 'cars' }, { image: 'https://evil.example/x.jpg' }, { image: '/img/../server.js' }, { old_price: -5 }, { specs: '[1,2]' }]) {
    const r = await call('PUT', `/api/products/${tv.id}`, { token, body: { name: 'Test TV 43', quantity: 10, low_stock_level: 3, ...bad } });
    assert.equal(r.status, 400, JSON.stringify(bad));
  }
});

test('the store home shows aisles, brands, the flash sale and no owner settings', async () => {
  const { ids } = await storeOwner();
  const r = await call('GET', '/api/store');
  assert.equal(r.status, 200);
  const tvs = r.data.categories.find((c) => c.slug === 'tvs');
  assert.equal(tvs.count, 2, 'the product with no price is not in the store');
  assert.equal(tvs.from_price, 30000);
  assert.deepEqual(r.data.brands.map((b) => b.name).sort(), ['Hisense', 'LG', 'Tecno']);
  assert.deepEqual(r.data.flash.products.map((p) => p.id), [ids['Test TV 43']]);
  const p = r.data.flash.products[0];
  assert.equal(p.discount, 25);
  assert.equal(p.stock, 'in');
  assert.equal(p.low_stock_level, undefined);
  assert.equal(p.quantity, undefined);
});

test('the footer shelf count adds up what is on sale, by aisle, and hides the rest', async () => {
  const { token } = await storeOwner();
  const r = await call('GET', '/api/store/shelf');
  assert.equal(r.status, 200);
  const onSale = (await call('GET', '/api/products', { token })).data.filter((p) => Number(p.price) > 0);
  assert.equal(r.data.products, 3, 'the product with no price is not counted');
  assert.equal(r.data.in_stock, 2);
  assert.equal(r.data.sold_out, 1);
  assert.equal(r.data.units, onSale.reduce((t, p) => t + Math.max(0, p.quantity), 0));
  assert.deepEqual(r.data.aisles.map((a) => a.slug), ['tvs', 'phones']);
  assert.equal(r.data.aisles.find((a) => a.slug === 'phones').units, 0);
  assert.deepEqual(r.data.brands.sort(), ['Hisense', 'LG', 'Tecno']);
  assert.equal(r.data.aisles[0].quantity, undefined);
});

test('store aisles filter, search the specs, sort and look up cart items', async () => {
  const { ids } = await storeOwner();
  const tvs = (await call('GET', '/api/store/products?category=tvs&sort=price-desc')).data;
  assert.deepEqual(tvs.products.map((p) => p.name), ['Test TV 55', 'Test TV 43']);
  assert.equal(tvs.total, 2);

  const lg = (await call('GET', '/api/store/products?category=tvs&brand=LG')).data;
  assert.deepEqual(lg.products.map((p) => p.name), ['Test TV 55']);
  assert.equal(lg.facets.brands.length, 2, 'the brand list stays whole so more brands can be ticked');

  const inch = (await call('GET', '/api/store/products?q=43%20inch')).data;
  assert.deepEqual(inch.products.map((p) => p.name), ['Test TV 43']);

  const cheap = (await call('GET', '/api/store/products?max=20000')).data;
  assert.deepEqual(cheap.products.map((p) => p.name), ['Test Phone']);
  assert.equal((await call('GET', '/api/store/products?instock=1&max=20000')).data.total, 0);
  assert.equal((await call('GET', '/api/store/products?deals=1')).data.total, 2);

  // a search for "%" is a plain character, not a wildcard
  assert.equal((await call('GET', '/api/store/products?q=%25')).data.total, 0);
  assert.equal((await call('GET', '/api/store/products?category=cars')).status, 404);

  const cart = (await call('GET', `/api/store/products?ids=${ids['Test Phone']},${ids['Test Hidden']},999999999`)).data;
  assert.deepEqual(cart.products.map((p) => p.name), ['Test Phone']);
});

test('a store product page has its specs and similar items, and its link preview names it', async () => {
  const { ids } = await storeOwner();
  const r = await call('GET', `/api/store/products/${ids['Test TV 43']}`);
  assert.equal(r.status, 200);
  assert.deepEqual(r.data.product.specs, [{ label: 'Screen', value: '43 inch Full HD' }, { label: 'Warranty', value: '2 years' }]);
  assert.equal(r.data.product.category_name, 'TVs');
  assert.deepEqual(r.data.similar.map((p) => p.name), ['Test TV 55']);
  assert.equal((await call('GET', `/api/store/products/${ids['Test Hidden']}`)).status, 404);

  const html = await (await fetch(`${base}/p/${ids['Test TV 43']}-test-tv-43`)).text();
  assert.match(html, /<meta property="og:title" content="Test TV 43">/);
  assert.match(html, /og:image" content="[^"]*\/img\/products\/tv-43-b\.jpg"/);
  assert.match(html, /KSh 30,000 \(was KSh 40,000\)/);
  for (const path of ['/', '/c/tvs', '/search?q=tv', '/cart']) {
    assert.equal((await fetch(base + path)).status, 200, path);
  }
});

test('"tell me when it is back" works only for sold-out products, and the owner sees the list', async () => {
  const { token, ids } = await storeOwner();
  const inStock = await call('POST', `/api/store/products/${ids['Test TV 43']}/notify`, { body: { phone: '0712345678' } });
  assert.equal(inStock.status, 409);
  assert.equal((await call('POST', `/api/store/products/${ids['Test Phone']}/notify`, { body: { phone: '12' } })).status, 400);
  const ok = await call('POST', `/api/store/products/${ids['Test Phone']}/notify`, { body: { phone: '0712 345 678' } });
  assert.equal(ok.status, 201);
  // asking twice keeps one request
  assert.equal((await call('POST', `/api/store/products/${ids['Test Phone']}/notify`, { body: { phone: '+254712345678' } })).status, 201);

  const waiting = (await call('GET', '/api/products/waiting', { token })).data;
  assert.equal(waiting.length, 1);
  assert.equal(waiting[0].phone, '0712345678');
  assert.equal(waiting[0].name, 'Test Phone');
  const done = await call('POST', `/api/products/waiting/${waiting[0].id}/done`, { token });
  assert.equal(done.status, 200);
  assert.equal((await call('GET', '/api/products/waiting', { token })).data.length, 0);

  // another owner can't see or close this store's list
  const other = await newUser('other');
  assert.equal((await call('POST', `/api/products/waiting/${waiting[0].id}/done`, { token: other.token })).status, 404);
});

test('the owner uploads a product photo; other files are refused', async () => {
  const { token, ids } = await storeOwner();
  const send = (body, type, who = token) =>
    fetch(`${base}/api/products/${ids['Test TV 55']}/photo`, { method: 'POST', headers: { 'Content-Type': type, Authorization: 'Bearer ' + who }, body });
  const up = await send(PNG_1PX, 'image/png');
  assert.equal(up.status, 201);
  const { image } = await up.json();
  assert.match(image, /^\/uploads\/products\/\d+-[0-9a-f]{12}\.png$/);
  const served = await fetch(base + image);
  assert.equal(served.status, 200);
  assert.equal(Buffer.compare(Buffer.from(await served.arrayBuffer()), PNG_1PX), 0);

  assert.equal((await send(Buffer.from('<?php echo 1; ?>'), 'image/png')).status, 400);
  const other = await newUser('photo');
  assert.equal((await send(PNG_1PX, 'image/png', other.token)).status, 404);

  // a second photo replaces the first file
  const second = await (await send(PNG_1PX, 'image/png')).json();
  assert.equal((await fetch(base + image)).status, 404);
  const fs = require('fs/promises');
  await fs.unlink(require('path').join(__dirname, '..', 'public', second.image)).catch(() => {});
});

test('sign-up can be closed for a one-store site', async () => {
  process.env.SIGNUP_OPEN = 'false';
  try {
    const r = await call('POST', '/api/register', { body: { username: 'Closed', email: `closed-${stamp}@restock-test.invalid`, password: 'password123' } });
    assert.equal(r.status, 403);
  } finally {
    delete process.env.SIGNUP_OPEN;
  }
});


/* ---------- real M-PESA through Cyzora Pay, with Cyzora played by a small local server ---------- */

// waits until check() is true (the webhook is handled after Cyzora gets its answer)
async function until(check, ms = 3000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await check()) return true;
    await new Promise((r) => setTimeout(r, 50));
  }
  return false;
}

// A stand-in for api.cyzora.co.ke: creates charges and reports whatever status the test sets.
function fakeCyzora() {
  const http = require('http');
  const charges = new Map();
  const requests = [];
  const srv = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      const send = (status, data) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(data)); };
      if (req.headers['x-api-key'] !== 'sk_live_fake') return send(401, { error: 'Invalid API key' });
      if (req.method === 'POST' && req.url === '/api/v1/charges') {
        const b = JSON.parse(body);
        requests.push({ ...b, key: req.headers['idempotency-key'] });
        if (b.phone === '254711111111') return send(422, { error: 'Safaricom rejected the phone number' });
        const id = `chg-${charges.size + 1}`;
        charges.set(id, { id, reference: `chg_ref_${charges.size + 1}`, amount: b.amount, currency: 'KES', status: 'pending', livemode: true });
        return send(200, charges.get(id));
      }
      const m = req.url.match(/^\/api\/v1\/charges\/([^/?]+)$/);
      if (req.method === 'GET' && m && charges.has(m[1])) return send(200, charges.get(m[1]));
      send(404, { error: 'Not found' });
    });
  });
  return { srv, charges, requests };
}

test('real M-PESA via Cyzora: demo amount, a failed prompt sent again, signed webhook, payment checked with Cyzora', async () => {
  const cz = fakeCyzora();
  await new Promise((r) => cz.srv.listen(0, '127.0.0.1', r));
  const KEYS = {
    CYZORA_API_KEY: 'sk_live_fake', CYZORA_API_URL: `http://127.0.0.1:${cz.srv.address().port}`,
    CYZORA_WEBHOOK_SECRET: 'whsec_test', MPESA_TEST_AMOUNT: '1',
    MPESA_FIRST_CHECK_SECONDS: '0', MPESA_CHECK_EVERY_SECONDS: '0',
  };
  const before = Object.fromEntries(Object.keys(KEYS).map((k) => [k, process.env[k]]));
  Object.assign(process.env, KEYS);
  const crypto = require('crypto');
  const webhook = (payload, secret = 'whsec_test') => {
    const raw = JSON.stringify(payload);
    return fetch(base + '/api/mpesa/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Cyzora-Signature': crypto.createHmac('sha256', secret).update(raw).digest('hex') },
      body: raw,
    });
  };

  try {
    const { token } = await newUser('mpesa');
    const slug = await shopOf(token);
    const tv = await addPriced(token, 'TV 43', 4, 27999);
    const stock = async () => (await call('GET', '/api/products', { token })).data[0].quantity;

    // a number M-PESA refuses: the customer is told, and nothing stays held
    const refused = await placeOrder(slug, [{ product_id: tv, quantity: 1 }], { customer_phone: '0711111111' });
    assert.equal(refused.status, 502);
    assert.match(refused.data.error, /did not accept that number/);
    assert.equal(await stock(), 4);

    const placed = await placeOrder(slug, [{ product_id: tv, quantity: 1 }]);
    assert.equal(placed.status, 201);
    assert.equal(placed.data.payment, 'mpesa');
    const first = cz.requests[cz.requests.length - 1];
    assert.equal(first.amount, 100, 'the demo prompt asks for KSh 1, in cents');
    assert.equal(first.phone, '254712345678');
    assert.equal(first.account_ref, placed.data.code);
    assert.ok(first.key, 'every charge has an idempotency key');
    const { code } = placed.data;
    const url = `/api/shop/orders/${code}?t=${placed.data.token}`;
    const again = (extra = {}) => call('POST', `/api/shop/orders/${code}/pay-again`, { body: { token: placed.data.token, ...extra } });

    // the prompt is out and not answered yet
    let o = (await call('GET', url)).data;
    assert.equal(o.status, 'awaiting_payment');
    assert.equal(o.can_resend, false);
    assert.equal(o.payment_env, 'live');
    assert.equal(o.prompt_amount, 1);
    assert.equal((await call('POST', `/api/shop/orders/${code}/test-pay`, { body: { token: placed.data.token, pin: '1234' } })).status, 404);
    assert.equal((await again()).status, 409, 'no second prompt while the first is open');

    // the customer cancels the prompt: the order stays held and says why
    Object.assign(cz.charges.get('chg-1'), { status: 'failed', result_code: '1032' });
    o = (await call('GET', url)).data;
    assert.equal(o.status, 'awaiting_payment');
    assert.equal(o.can_resend, true);
    assert.match(o.mpesa_note, /cancelled/);
    assert.equal(await stock(), 3);

    // send it again, to another number
    assert.equal((await again({ phone: '12345' })).status, 400);
    assert.equal((await again({ phone: '0798 765 432' })).status, 200);
    assert.equal(cz.requests[cz.requests.length - 1].phone, '254798765432');
    assert.notEqual(cz.requests[cz.requests.length - 1].key, first.key);
    o = (await call('GET', url)).data;
    assert.equal(o.can_resend, false);
    assert.equal(o.mpesa_note, null);
    assert.equal(o.phone, '0798 *** 432');

    // paid for the wrong amount: not counted as paid
    Object.assign(cz.charges.get('chg-2'), { status: 'succeeded', amount: 50, mpesa_receipt: 'WRONG00000' });
    assert.equal((await call('GET', url)).data.status, 'awaiting_payment');

    // a webhook with a bad signature is refused; a signed one is still checked with Cyzora
    Object.assign(cz.charges.get('chg-2'), { amount: 100, mpesa_receipt: 'TST9X8Y7Z6' });
    process.env.MPESA_FIRST_CHECK_SECONDS = '3600'; // the order page waits, so the webhook does the work
    const bad = await webhook({ event: 'charge.succeeded', charge_id: 'chg-2' }, 'whsec_wrong');
    assert.equal(bad.status, 401);
    assert.equal((await call('GET', url)).data.status, 'awaiting_payment');
    const good = await webhook({ event: 'charge.succeeded', charge_id: 'chg-2' });
    assert.equal(good.status, 200);
    assert.ok(await until(async () => (await call('GET', url)).data.status === 'paid'));
    o = (await call('GET', url)).data;
    assert.equal(o.receipt, 'TST9X8Y7Z6');
    assert.equal(await stock(), 3);
    const report = await call('GET', '/api/reports/sales?days=7', { token });
    assert.equal(report.data.products[0].units_sold, 1);
    process.env.MPESA_FIRST_CHECK_SECONDS = '0';

    // an order whose time ran out is paid, not cancelled, when Cyzora says it was paid
    const late = (await placeOrder(slug, [{ product_id: tv, quantity: 1 }])).data;
    Object.assign(cz.charges.get('chg-3'), { status: 'succeeded', mpesa_receipt: 'LATE000001' });
    await db.query('UPDATE orders SET created_at = NOW() - INTERVAL 20 MINUTE WHERE code = ?', [late.code]);
    await call('GET', `/api/shop/${slug}`);
    const lateNow = (await call('GET', `/api/shop/orders/${late.code}?t=${late.token}`)).data;
    assert.equal(lateNow.status, 'paid');
    assert.equal(lateNow.receipt, 'LATE000001');

    // no answer from Cyzora: held a little longer, then the items go back
    const lost = (await placeOrder(slug, [{ product_id: tv, quantity: 1 }])).data;
    await db.query('UPDATE orders SET created_at = NOW() - INTERVAL 17 MINUTE WHERE code = ?', [lost.code]);
    await call('GET', `/api/shop/${slug}`);
    assert.equal((await call('GET', `/api/shop/orders/${lost.code}?t=${lost.token}`)).data.status, 'awaiting_payment');
    await db.query('UPDATE orders SET created_at = NOW() - INTERVAL 25 MINUTE WHERE code = ?', [lost.code]);
    await call('GET', `/api/shop/${slug}`);
    assert.equal((await call('GET', `/api/shop/orders/${lost.code}?t=${lost.token}`)).data.status, 'cancelled');
    assert.equal(await stock(), 2);

    // the store pages say the prompt is real and asks for KSh 1
    assert.match((await call('GET', '/api/store/products?ids=1')).data.payment_notice, /real and asks for KSh 1/);
  } finally {
    for (const [k, v] of Object.entries(before)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    await new Promise((r) => cz.srv.close(r));
  }
});

/* ---------- shoppers' accounts ---------- */

async function newShopper(label, extra = {}) {
  counter += 1;
  const email = `${label}${counter}-${stamp}@restock-test.invalid`;
  const r = await call('POST', '/api/customer/register', { body: { name: 'Amina Wanjiru', email, password: 'password123', ...extra } });
  assert.equal(r.status, 201);
  return { email, token: r.data.token, customer: r.data.customer };
}

test('shoppers sign up and in; shopper and staff tokens can not be swapped', async () => {
  for (const bad of [{ name: '' }, { email: 'nope' }, { password: 'short' }, { phone: '12345' }]) {
    const body = { name: 'A', email: `bad${stamp}@restock-test.invalid`, password: 'password123', ...bad };
    assert.equal((await call('POST', '/api/customer/register', { body })).status, 400);
  }
  const a = await newShopper('shopper', { phone: '0712 345 678' });
  assert.equal(a.customer.phone, '0712345678');
  assert.equal((await call('POST', '/api/customer/register', { body: { name: 'X', email: a.email.toUpperCase(), password: 'password123' } })).status, 409);
  assert.equal((await call('POST', '/api/customer/login', { body: { email: a.email, password: 'wrong-password' } })).status, 401);
  const login = await call('POST', '/api/customer/login', { body: { email: a.email, password: 'password123' } });
  assert.equal(login.status, 200);
  assert.equal((await call('GET', '/api/customer/me', { token: login.data.token })).data.name, 'Amina Wanjiru');

  // a shopper token is no good on the staff side, and a staff token is no good here
  const staff = await newUser('staffswap');
  assert.equal((await call('GET', '/api/products', { token: a.token })).status, 401);
  assert.equal((await call('GET', '/api/profile', { token: a.token })).status, 401);
  assert.equal((await call('GET', '/api/customer/me', { token: staff.token })).status, 401);
  assert.equal((await call('GET', '/api/customer/me')).status, 401);
});

test('a signed-in order goes into the account; guest orders are claimed only with their token', async () => {
  const { token: owner } = await newUser('shopowner');
  const slug = await shopOf(owner);
  const tv = await addPriced(owner, 'TV 32', 9, 13499);
  const a = await newShopper('buyer');
  const b = await newShopper('other');

  const mine = await call('POST', `/api/shop/${slug}/orders`, {
    token: a.token, body: { customer_name: 'Amina', customer_phone: '0712345678', items: [{ product_id: tv, quantity: 1 }] },
  });
  assert.equal(mine.status, 201);
  let list = (await call('GET', '/api/customer/orders', { token: a.token })).data;
  assert.equal(list.length, 1);
  assert.equal(list[0].code, mine.data.code);
  assert.equal(list[0].token, mine.data.token, 'the account gets the tracking link');
  assert.equal(list[0].items[0].name, 'TV 32');
  assert.equal(list[0].items[0].can_buy, true);
  assert.equal((await call('GET', '/api/customer/orders', { token: b.token })).data.length, 0);

  // a guest order on this phone moves in with its token, and only once
  const guest = (await placeOrder(slug, [{ product_id: tv, quantity: 2 }])).data;
  const wrong = await call('POST', '/api/customer/orders/claim', { token: b.token, body: { orders: [{ code: guest.code, token: '0'.repeat(32) }] } });
  assert.equal(wrong.data.claimed, 0);
  const claim = await call('POST', '/api/customer/orders/claim', { token: b.token, body: { orders: [{ code: guest.code, token: guest.token }, { code: 'junk', token: 'x' }] } });
  assert.equal(claim.data.claimed, 1);
  const steal = await call('POST', '/api/customer/orders/claim', { token: a.token, body: { orders: [{ code: guest.code, token: guest.token }] } });
  assert.equal(steal.data.claimed, 0, 'an order already in an account stays there');
  list = (await call('GET', '/api/customer/orders', { token: b.token })).data;
  assert.equal(list.length, 1);
  assert.equal(list[0].items[0].quantity, 2);
});

test('saved delivery details: add, one default, edit, delete, and only your own', async () => {
  const a = await newShopper('places');
  const b = await newShopper('nosy');
  const add = (token, body) => call('POST', '/api/customer/addresses', { token, body });
  assert.equal((await add(a.token, { label: 'Home', name: 'Amina', phone: '123', place: 'Kisumu' })).status, 400);
  assert.equal((await add(a.token, { label: 'Home', name: 'Amina', phone: '0712345678', place: '' })).status, 400);

  let list = (await add(a.token, { label: 'Home', name: 'Amina', phone: '0712345678', place: 'Maseno, Nyabundi' })).data;
  assert.equal(list.length, 1);
  assert.equal(list[0].is_default, true, 'the first place is the default');
  list = (await add(a.token, { label: 'Hostel', name: 'Amina', phone: '254798765432', place: 'Hostel B room 12', is_default: true })).data;
  assert.equal(list[0].label, 'Hostel', 'the default comes first');
  assert.equal(list[0].phone, '0798765432');
  assert.equal(list.filter((x) => x.is_default).length, 1);

  const home = list.find((x) => x.label === 'Home');
  list = (await call('POST', `/api/customer/addresses/${home.id}/default`, { token: a.token })).data;
  assert.equal(list[0].id, home.id);
  const edited = await call('PUT', `/api/customer/addresses/${home.id}`, { token: a.token, body: { label: 'Home', name: 'Amina W', phone: '0712345678', place: 'Maseno town' } });
  assert.equal(edited.data.find((x) => x.id === home.id).place, 'Maseno town');

  // someone else's place: as if it did not exist
  assert.equal((await call('PUT', `/api/customer/addresses/${home.id}`, { token: b.token, body: { label: 'X', name: 'X', phone: '0712345678', place: 'X' } })).status, 404);
  assert.equal((await call('DELETE', `/api/customer/addresses/${home.id}`, { token: b.token })).status, 404);
  assert.equal((await call('GET', '/api/customer/addresses', { token: b.token })).data.length, 0);

  // deleting the default makes the other one the default
  list = (await call('DELETE', `/api/customer/addresses/${home.id}`, { token: a.token })).data;
  assert.equal(list.length, 1);
  assert.equal(list[0].is_default, true);
});

test('forgot password emails a link that works once; changing the password signs out other devices', async () => {
  const mail = require('../services/mail');
  const a = await newShopper('reset');
  const unknown = await call('POST', '/api/customer/forgot', { body: { email: `nobody${stamp}@restock-test.invalid` } });
  const known = await call('POST', '/api/customer/forgot', { body: { email: a.email } });
  assert.equal(unknown.status, 200);
  assert.equal(known.status, 200);
  assert.match(known.data.message, /If .* has a Restock account/);
  const sent = mail.outbox.filter((m) => m.to === a.email);
  assert.equal(sent.length, 1, 'only a real account gets an email');
  const token = sent[0].text.match(/\/reset\?token=([0-9a-f]{64})/)[1];

  assert.equal((await call('POST', '/api/customer/reset', { body: { token, password: 'short' } })).status, 400);
  assert.equal((await call('POST', '/api/customer/reset', { body: { token: 'f'.repeat(64), password: 'newpassword1' } })).status, 400);
  const reset = await call('POST', '/api/customer/reset', { body: { token, password: 'newpassword1' } });
  assert.equal(reset.status, 200);
  assert.equal((await call('POST', '/api/customer/reset', { body: { token, password: 'newpassword2' } })).status, 400, 'the link works once');
  assert.equal((await call('GET', '/api/customer/me', { token: a.token })).status, 401, 'the old session is signed out');
  assert.equal((await call('POST', '/api/customer/login', { body: { email: a.email, password: 'password123' } })).status, 401);

  // an expired link does not work
  await call('POST', '/api/customer/forgot', { body: { email: a.email } });
  const late = mail.outbox.filter((m) => m.to === a.email).pop().text.match(/token=([0-9a-f]{64})/)[1];
  await db.query('UPDATE customers SET reset_expires = NOW() - INTERVAL 1 MINUTE WHERE email = ?', [a.email]);
  assert.equal((await call('POST', '/api/customer/reset', { body: { token: late, password: 'newpassword3' } })).status, 400);

  // change password: this device gets a new token, the old one stops working
  const t1 = reset.data.token;
  assert.equal((await call('PUT', '/api/customer/password', { token: t1, body: { current: 'wrong', password: 'another-pass1' } })).status, 400);
  const changed = await call('PUT', '/api/customer/password', { token: t1, body: { current: 'newpassword1', password: 'another-pass1' } });
  assert.equal(changed.status, 200);
  assert.equal((await call('GET', '/api/customer/me', { token: t1 })).status, 401);
  assert.equal((await call('GET', '/api/customer/me', { token: changed.data.token })).status, 200);

  // details: a taken email is refused
  const b = await newShopper('taken');
  const clash = await call('PUT', '/api/customer/me', { token: changed.data.token, body: { name: 'Amina', email: b.email } });
  assert.equal(clash.status, 409);
});

test('the account pages and the web app files load', async () => {
  for (const path of ['/signin', '/reset?token=x', '/account', '/offline.html', '/sw.js']) {
    assert.equal((await fetch(base + path)).status, 200, path);
  }
  const manifest = await fetch(base + '/manifest.json');
  assert.equal(manifest.status, 200);
  assert.match(manifest.headers.get('content-type'), /json/);
  const m = await manifest.json();
  assert.equal(m.display, 'standalone');
  for (const icon of m.icons) assert.equal((await fetch(base + icon.src)).status, 200, icon.src);
  assert.match(await (await fetch(base + '/')).text(), /rel="manifest"/);
});

