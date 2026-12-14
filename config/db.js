const path = require('path');
const mysql = require('mysql2/promise');
// load .env from the app folder, whatever folder the script was started from
require('dotenv').config({ quiet: true, path: path.join(__dirname, '..', '.env') });

// Shop days follow Kenya time (CURDATE, NOW), whatever time zone the database server runs in.
// The same offset is given to mysql2 so dates read back as the right moment.
const TIME_ZONE = /^[+-]\d{2}:\d{2}$/.test(process.env.DB_TIMEZONE || '') ? process.env.DB_TIMEZONE : '+03:00';

const pool = mysql.createPool({
  host: process.env.DB_HOST,
  port: process.env.DB_PORT ? Number(process.env.DB_PORT) : 3306,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  // hosted databases usually need an encrypted connection: set DB_SSL=true
  ssl: process.env.DB_SSL === 'true' ? { minVersion: 'TLSv1.2', rejectUnauthorized: true } : undefined,
  waitForConnections: true,
  connectionLimit: 10,
  timezone: TIME_ZONE,
});

pool.on('connection', (conn) => conn.query(`SET time_zone = '${TIME_ZONE}'`));

module.exports = pool;