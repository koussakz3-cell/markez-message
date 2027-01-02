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
const migrationFiles = [
  '001_core_accounts_conversations.sql',
  '002_message_receipts.sql',
  '003_message_soft_delete.sql',
  '004_message_reactions.sql',
  '005_message_attachments.sql',
  '006_statuses.sql',
  '007_contacts_privacy.sql',
  '008_manual_payments.sql',
  '009_cloud_backups.sql',
  '010_social_feed_communities.sql',
  '011_web_push_subscriptions.sql',
  '012_hidden_conversations.sql',
  '013_profile_avatars.sql',
  '014_active_profile.sql',
  '015_profile_conversation_isolation.sql',
  '016_profile_hidden_conversations.sql',
  '017_profile_scoped_statuses.sql',
  '019_payment_channels.sql',
  '020_call_invitations.sql',
  '021_status_media_metadata.sql',
  '022_subscription_billing_periods.sql',
  '023_creator_analytics.sql',
  '024_channels.sql',
  '025_phone_verification.sql'
];

function checksum(sql) {
  return crypto.createHash('sha256').update(sql).digest('hex');
}

function stripOuterTransaction(sql, filename) {
  // SQL migration files begin with comments, followed by one outer transaction.
  const beginIndex = sql.indexOf('BEGIN;');
  if (beginIndex < 0) {
    throw new Error(filename + ': outer BEGIN; statement is missing.');
  }
  const withoutBegin = sql.slice(0, beginIndex) + sql.slice(beginIndex + 'BEGIN;'.length);
  const commitIndex = withoutBegin.lastIndexOf('COMMIT;');
  if (commitIndex < 0 || withoutBegin.slice(commitIndex + 'COMMIT;'.length).trim()) {
    throw new Error(filename + ': outer COMMIT; statement is missing.');
  }
  return withoutBegin.slice(0, commitIndex);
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

    for (const file of migrationFiles) {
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
