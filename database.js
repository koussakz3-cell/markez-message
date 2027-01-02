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

const requiredTables = [
  'accounts',
  'profiles',
  'refresh_sessions',
  'conversations',
  'messages',
  'phone_verification_challenges',
  'app_schema_migrations'
];

const requiredColumns = [
  ['accounts', 'phone_e164'],
  ['accounts', 'password_hash'],
  ['accounts', 'status'],
  ['accounts', 'active_profile_id'],
  ['accounts', 'phone_verified_at'],
  ['accounts', 'premium_until'],
  ['profiles', 'account_id'],
  ['profiles', 'display_name'],
  ['profiles', 'created_at'],
  ['refresh_sessions', 'account_id'],
  ['refresh_sessions', 'refresh_token_hash'],
  ['refresh_sessions', 'expires_at'],
  ['refresh_sessions', 'revoked_at'],
  ['phone_verification_challenges', 'phone_e164'],
  ['phone_verification_challenges', 'expires_at'],
  ['phone_verification_challenges', 'verified_at'],
  ['phone_verification_challenges', 'consumed_at'],
  ['app_schema_migrations', 'filename'],
  ['app_schema_migrations', 'checksum']
];

let databaseAvailable = false;
let databaseErrorCode = databaseConfigured ? 'NOT_CHECKED' : 'DATABASE_URL_NOT_CONFIGURED';
let missingSchemaObjects = [];

async function checkDatabase() {
  if (!databaseConfigured) {
    databaseAvailable = false;
    databaseErrorCode = 'DATABASE_URL_NOT_CONFIGURED';
    missingSchemaObjects = [];
    console.warn('DATABASE_URL is not configured; database features are unavailable.');
    return false;
  }

  try {
    await pool.query('SELECT 1');

    const tables = await pool.query(
      `SELECT name
       FROM unnest($1::text[]) AS required(name)
       WHERE to_regclass('public.' || name) IS NULL`,
      [requiredTables]
    );
    const columns = await pool.query(
      `SELECT required.table_name || '.' || required.column_name AS name
       FROM unnest($1::text[], $2::text[]) AS required(table_name, column_name)
       WHERE NOT EXISTS (
         SELECT 1 FROM information_schema.columns c
         WHERE c.table_schema='public'
           AND c.table_name=required.table_name
           AND c.column_name=required.column_name
       )`,
      [requiredColumns.map(item => item[0]), requiredColumns.map(item => item[1])]
    );

    missingSchemaObjects = [
      ...tables.rows.map(row => row.name),
      ...columns.rows.map(row => row.name)
    ];
    if (missingSchemaObjects.length) {
      databaseAvailable = false;
      databaseErrorCode = 'DATABASE_SCHEMA_NOT_READY';
      console.error('PostgreSQL is reachable but the MARKEZ MESSAGE schema is incomplete:', missingSchemaObjects.join(', '));
      return false;
    }

    databaseAvailable = true;
    databaseErrorCode = null;
    return true;
  } catch (error) {
    databaseAvailable = false;
    databaseErrorCode = /^[A-Z0-9_]{2,32}$/.test(error.code || '') ? error.code : 'DATABASE_CONNECTION_FAILED';
    console.warn('Database connection or schema check failed:', databaseErrorCode);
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
    errorCode: databaseErrorCode,
    missingSchemaObjects
  };
}

module.exports = { pool, checkDatabase, isDatabaseAvailable, getDatabaseStatus };
