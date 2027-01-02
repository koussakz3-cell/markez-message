'use strict';
const { spawnSync } = require('node:child_process');
const path = require('node:path');

// If a database is configured, migrations must succeed. Without one, keep
// the HTTP service available in clearly reported limited mode.
if (process.env.DATABASE_URL) {
  const migration = spawnSync(process.execPath, [path.join(__dirname, 'migrate.js')], { stdio: 'inherit', env: process.env });
  if (migration.error) {
    console.error('Could not start database migrations:', migration.error.message);
    process.exit(1);
  }
  if (migration.status !== 0) {
    console.error('Database migrations failed; refusing to start against an unprepared database.');
    process.exit(migration.status || 1);
  }
} else {
  console.warn('DATABASE_URL is not configured; starting MARKEZ MESSAGE in limited mode. Database-backed features will remain unavailable.');
}
require('../server');
