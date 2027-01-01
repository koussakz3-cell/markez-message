'use strict';

// Production entry point: run migrations only when PostgreSQL is configured.
// Without DATABASE_URL, start the API in its documented limited mode.
const { spawnSync } = require('node:child_process');
const path = require('node:path');

if (process.env.DATABASE_URL) {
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
} else {
  console.warn('DATABASE_URL is not configured; skipping migrations and starting in limited mode.');
}

require('../server');
