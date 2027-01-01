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
let databaseErrorCode = databaseConfigured ? 'NOT_CHECKED' : 'DATABASE_URL_NOT_CONFIGURED';

async function checkDatabase() {
  if (!databaseConfigured) {
    databaseAvailable = false;
    databaseErrorCode = 'DATABASE_URL_NOT_CONFIGURED';
    console.warn('DATABASE_URL is not configured; database features are unavailable.');
    return false;
  }

  try {
    await pool.query('SELECT 1');
    databaseAvailable = true;
    databaseErrorCode = null;
    return true;
  } catch (error) {
    databaseAvailable = false;
    databaseErrorCode = /^[A-Z0-9_]{2,32}$/.test(error.code || '') ? error.code : 'DATABASE_CONNECTION_FAILED';
    console.warn('Database connection is not available:', databaseErrorCode);
    return false;
  }
}

function isDatabaseAvailable() {
  return databaseAvailable;
}

function getDatabaseStatus() {
  return {
    configured: databaseConfigured,
    available: databaseAvailable,
    errorCode: databaseErrorCode
  };
}

module.exports = { pool, checkDatabase, isDatabaseAvailable, getDatabaseStatus };
