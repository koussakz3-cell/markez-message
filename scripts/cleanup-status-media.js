'use strict';

require('dotenv').config();
const { Pool } = require('pg');
const storage = require('../status-media-storage');

async function main() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
  if (!storage.isConfigured()) throw new Error('Status media storage is not configured');
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
  try {
    const expired = await pool.query(
      `SELECT id, media_object_key FROM statuses
       WHERE expires_at <= now()
       ORDER BY expires_at ASC
       LIMIT 100`
    );
    let deleted = 0;
    for (const row of expired.rows) {
      if (row.media_object_key) {
        try { await storage.deleteObject(row.media_object_key); }
        catch (error) {
          console.error('Could not delete expired status object', row.id, error.message);
          continue;
        }
      }
      const result = await pool.query('DELETE FROM statuses WHERE id=$1 AND expires_at <= now()', [row.id]);
      deleted += result.rowCount;
    }
    console.log('Expired statuses removed:', deleted);
  } finally {
    await pool.end();
  }
}

main().catch(error => {
  console.error('Status cleanup failed:', error.message);
  process.exitCode = 1;
});
