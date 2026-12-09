// Creates the Restock tables in the database named by DB_NAME in .env
// Run with: npm run setup-db
// It is safe to run more than once, tables that already exist are left alone.
const fs = require('fs');
const path = require('path');
const db = require('../config/db');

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

  const [tables] = await db.query('SHOW TABLES');
  console.log('Tables now:', tables.map((t) => Object.values(t)[0]).sort().join(', '));
  await db.end();
}

main().catch((err) => {
  console.error(err.code || 'Error', err.message);
  process.exit(1);
});