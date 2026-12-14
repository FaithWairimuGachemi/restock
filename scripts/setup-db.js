// Creates the Restock tables in the database named by DB_NAME in .env
// Run with: npm run setup-db
// It is safe to run more than once, tables that already exist are left alone.
const fs = require('fs');
const path = require('path');
const db = require('../config/db');
const { ensureShopSlug } = require('../services/shop');

const SYSTEM_DATABASES = ['sys', 'mysql', 'information_schema', 'performance_schema', 'metrics_schema'];

async function main() {
  const [[current]] = await db.query('SELECT DATABASE() AS name');
  if (!current.name) {
    throw new Error('DB_NAME is empty in .env. Set it to the database that should hold the tables.');
  }
  if (SYSTEM_DATABASES.includes(current.name.toLowerCase())) {
    throw new Error(`"${current.name}" is a system database. Set DB_NAME in .env to "restock" or the database your host gave you.`);
  }
  console.log('Creating tables in database:', current.name);

  const sql = fs.readFileSync(path.join(__dirname, '..', 'docs', 'schema.sql'), 'utf8');
  const statements = sql
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n')
    .split(';')
    .map((s) => s.trim())
    // the database already exists and is already selected, so skip these two
    .filter((s) => s && !/^(CREATE DATABASE|USE)\b/i.test(s));

  for (const statement of statements) {
    await db.query(statement.replace(/^CREATE TABLE /i, 'CREATE TABLE IF NOT EXISTS '));
  }

  // Columns added after the first version. CREATE TABLE IF NOT EXISTS skips tables
  // that are already there, so older databases get the new columns here.
  const newColumns = [
    ['users', 'shop_slug', 'VARCHAR(60) NULL', 'ALTER TABLE users ADD UNIQUE INDEX uniq_shop_slug (shop_slug)'],
    ['products', 'price', 'INT NOT NULL DEFAULT 0', null],
    ['products', 'category', 'VARCHAR(30) NULL', 'ALTER TABLE products ADD INDEX idx_product_category (user_id, category)'],
    ['products', 'brand', 'VARCHAR(40) NULL', null],
    ['products', 'old_price', 'INT NULL', null],
    ['products', 'description', 'VARCHAR(1000) NULL', null],
    ['products', 'specs', 'TEXT NULL', null],
    ['products', 'image', 'VARCHAR(200) NULL', null],
    ['products', 'sale_ends_at', 'DATETIME NULL', null],
    ['orders', 'mpesa_note', 'VARCHAR(160) NULL', null],
    ['orders', 'customer_id', 'INT NULL',
      'ALTER TABLE orders ADD INDEX idx_order_customer (customer_id), ADD CONSTRAINT fk_order_customer FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE SET NULL'],
  ];
  for (const [table, column, type, extra] of newColumns) {
    const [[found]] = await db.query(
      'SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?',
      [table, column]
    );
    if (Number(found.n) === 0) {
      await db.query(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
      if (extra) await db.query(extra);
      console.log(`Added ${table}.${column}`);
    }
  }

  // product names grew from 100 to 150 characters for long store titles
  for (const table of ['products', 'order_items']) {
    const [[col]] = await db.query(
      "SELECT CHARACTER_MAXIMUM_LENGTH AS len FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = 'name'",
      [table]
    );
    if (col && Number(col.len) < 150) {
      await db.query(`ALTER TABLE ${table} MODIFY name VARCHAR(150) NOT NULL`);
      console.log(`Widened ${table}.name to 150`);
    }
  }

  // every shop needs its public address
  const [noSlug] = await db.query('SELECT id FROM users WHERE shop_slug IS NULL');
  for (const u of noSlug) await ensureShopSlug(db, u.id);

  const [tables] = await db.query('SHOW TABLES');
  console.log('Tables now:', tables.map((t) => Object.values(t)[0]).sort().join(', '));
  await db.end();
}

main().catch((err) => {
  console.error(err.code || 'Error', err.message);
  process.exit(1);
});