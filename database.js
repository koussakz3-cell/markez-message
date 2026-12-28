'use strict';

const { Pool } = require('pg');

const databaseConfigured = Boolean(process.env.DATABASE_URL);
const pool = new Pool({
  ...(databaseConfigured ? { connectionString: process.env.DATABASE_URL } : {}),
  ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: true } : undefined,
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000
});

let databaseAvailable = false;

async function checkDatabase() {
  if (!databaseConfigured) {
    databaseAvailable = false;
    console.warn('DATABASE_URL is not configured; database features are unavailable.');
    return false;
  }

  try {
    await pool.query('SELECT 1');
    databaseAvailable = true;
    return true;
  } catch (error) {
    databaseAvailable = false;
    console.warn('Database connection is not available:', error.message);
    return false;
  }
}

function isDatabaseAvailable() {
  return databaseAvailable;
}

module.exports = { pool, checkDatabase, isDatabaseAvailable };
