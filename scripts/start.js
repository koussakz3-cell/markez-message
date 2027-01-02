'use strict';
const { spawn } = require('node:child_process');
const path = require('node:path');

// Start HTTP immediately so the platform health probe can reach the app.
// Database migrations run in a child process and never prevent the HTTP
// process from becoming healthy; DB-backed routes remain unavailable until
// the schema is ready, as reported by /api/health/ready.
if (process.env.DATABASE_URL) {
  const migration = spawn(
    process.execPath,
    [path.join(__dirname, 'migrate.js')],
    { stdio: 'inherit', env: process.env }
  );
  migration.on('error', error => {
    console.error('Could not launch database migrations:', error.message);
  });
  migration.on('exit', (code, signal) => {
    if (code === 0) {
      console.log('MARKEZ MESSAGE: database migrations completed.');
    } else {
      console.error('MARKEZ MESSAGE: database migrations did not complete.', { code, signal });
    }
  });
} else {
  console.warn('DATABASE_URL is not configured; starting MARKEZ MESSAGE in limited mode. Database-backed features will remain unavailable.');
}

require('../server');
