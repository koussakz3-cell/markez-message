'use strict';

// Load local .env before reading DATABASE_URL. Managed hosts inject the same
// variables into process.env; dotenv does not overwrite values already set.
require('dotenv').config();

const { spawnSync } = require('node:child_process');
const path = require('node:path');

if (process.env.DATABASE_URL) {
  // Prepare PostgreSQL completely before the application accepts traffic.
  // spawnSync intentionally preserves the original production startup contract:
  // a failed connection or migration prevents a broken deployment from serving.
  const migration = spawnSync(
    process.execPath,
    [path.join(__dirname, 'migrate.js')],
    { stdio: 'inherit', env: process.env }
  );

  if (migration.error) {
    console.error('Could not start database migrations:', migration.error.message);
    process.exit(1);
  }
  if (migration.status !== 0) {
    console.error('Database migrations failed; refusing to start against an unprepared database.');
    process.exit(migration.status || 1);
  }
} else if (process.env.NODE_ENV === 'production') {
  console.error('DATABASE_URL is required in production. Configure the managed PostgreSQL connection before starting MARKEZ MESSAGE.');
  process.exit(1);
} else {
  console.warn('DATABASE_URL is not configured; skipping migrations and starting in limited development mode.');
}

require('../server');
