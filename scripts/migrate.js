'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { Pool } = require('pg');

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error('DATABASE_URL is required to run database migrations.');
  process.exit(1);
}

const pool = new Pool({
  connectionString,
  ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: true } : undefined,
  max: 1,
  connectionTimeoutMillis: 15000,
  idleTimeoutMillis: 10000
});

const advisoryLockKey = 1296388931;
const migrationsDirectory = path.join(__dirname, '..', 'migrations');

function checksum(sql) {
  return crypto.createHash('sha256').update(sql).digest('hex');
}

function stripOuterTransaction(sql, filename) {
  const withoutBegin = sql.replace(/^\uFEFF?\s*BEGIN\s*;\s*/i, '');
  const withoutCommit = withoutBegin.replace(/\s*COMMIT\s*;\s*$/i, '');
  if (withoutCommit === sql) {
    throw new Error(filename + ': migration must have one outer BEGIN; and COMMIT;');
  }
  return withoutCommit;
}

async function applyTrackedSql(client, filename, sql) {
  const digest = checksum(sql);
  const existing = await client.query(
    'SELECT checksum FROM app_schema_migrations WHERE filename=$1',
    [filename]
  );
  if (existing.rowCount) {
    if (existing.rows[0].checksum !== digest) {
      throw new Error(filename + ': checksum changed after it was applied; create a new migration instead.');
    }
    console.log('Database migration already applied:', filename);
    return;
  }

  await client.query('BEGIN');
  try {
    const executableSql = filename === '000_schema.sql'
      ? sql
      : stripOuterTransaction(sql, filename);
    await client.query(executableSql);
    await client.query(
      'INSERT INTO app_schema_migrations(filename, checksum) VALUES ($1, $2)',
      [filename, digest]
    );
    await client.query('COMMIT');
    console.log('Database migration applied:', filename);
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch {}
    throw new Error(filename + ': ' + error.message);
  }
}

async function main() {
  const client = await pool.connect();
  let locked = false;
  try {
    await client.query('SELECT pg_advisory_lock($1)', [advisoryLockKey]);
    locked = true;

    await client.query(`
      CREATE TABLE IF NOT EXISTS app_schema_migrations (
        filename TEXT PRIMARY KEY,
        checksum TEXT NOT NULL,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);

    const schemaSql = await fs.readFile(path.join(__dirname, '..', 'schema.sql'), 'utf8');
    await applyTrackedSql(client, '000_schema.sql', schemaSql);

    const files = (await fs.readdir(migrationsDirectory))
      .filter(file => /^\d{3}_[a-z0-9_-]+\.sql$/i.test(file))
      .sort((a, b) => a.localeCompare(b, 'en'));

    if (!files.length) throw new Error('No numbered SQL migrations were found.');

    for (const file of files) {
      const sql = await fs.readFile(path.join(migrationsDirectory, file), 'utf8');
      await applyTrackedSql(client, file, sql);
    }

    await client.query('SELECT 1');
    console.log('MARKEZ MESSAGE PostgreSQL schema is ready; all migrations are tracked.');
  } finally {
    if (locked) {
      try { await client.query('SELECT pg_advisory_unlock($1)', [advisoryLockKey]); } catch {}
    }
    client.release();
    await pool.end();
  }
}

main().catch(error => {
  console.error('Database preparation failed:', error.message);
  process.exitCode = 1;
});
