'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { Pool } = require('pg');

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error('DATABASE_URL is required before starting the hosted app.');
  process.exit(1);
}

const pool = new Pool({
  connectionString,
  ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: true } : undefined,
  max: 1,
  connectionTimeoutMillis: 10000,
  idleTimeoutMillis: 10000
});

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
  '021_status_media_metadata.sql'
];
const advisoryLockKey = 1296388931;

async function readSql(relativePath) {
  return fs.readFile(path.join(__dirname, '..', relativePath), 'utf8');
}

async function main() {
  const client = await pool.connect();
  let locked = false;
  try {
    // A direct PostgreSQL connection is used for deploy-time schema work.
    await client.query('SELECT pg_advisory_lock($1)', [advisoryLockKey]);
    locked = true;

    // schema.sql and the numbered migrations are deliberately idempotent.
    // This creates missing objects without deleting existing application data.
    await client.query('BEGIN');
    try {
      await client.query(await readSql('schema.sql'));
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }

    for (const file of migrationFiles) {
      try {
        await client.query(await readSql(path.join('migrations', file)));
        console.log('Database migration applied:', file);
      } catch (error) {
        try { await client.query('ROLLBACK'); } catch {}
        throw new Error(file + ': ' + error.message);
      }
    }

    await client.query('SELECT 1');
    console.log('MARKEZ MESSAGE database schema is ready.');
  } finally {
    if (locked) {
      try { await client.query('SELECT pg_advisory_unlock($1)', [advisoryLockKey]); } catch {}
    }
    client.release();
    await pool.end();
  }
}

main().catch((error) => {
  console.error('Database preparation failed:', error.message);
  process.exitCode = 1;
});
