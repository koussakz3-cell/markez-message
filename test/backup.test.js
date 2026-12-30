'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');

test('cloud backups are authenticated and scoped to the current account', () => {
  const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  const routes = fs.readFileSync(path.join(root, 'backup.js'), 'utf8');
  assert.ok(app.includes("app.use('/api/backup', backupRoutes)"));
  assert.ok(routes.includes("router.get('/', requireAuth"));
  assert.ok(routes.includes("router.post('/', requireAuth"));
  assert.ok(routes.includes('WHERE account_id=$1'));
  assert.ok(routes.includes('ON CONFLICT (account_id)'));
  assert.ok(routes.includes('Cache-Control'));
});

test('cloud backup migration stores opaque ciphertext and is idempotent', () => {
  const sql = fs.readFileSync(path.join(root, 'migrations', '009_cloud_backups.sql'), 'utf8');
  assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS cloud_backups'));
  assert.ok(sql.includes('encrypted_data TEXT NOT NULL'));
  assert.ok(sql.includes('ON DELETE CASCADE'));
  assert.doesNotMatch(sql, /DROP TABLE|TRUNCATE|DELETE FROM/i);
  const runner = fs.readFileSync(path.join(root, 'scripts', 'migrate.js'), 'utf8');
  assert.ok(runner.includes("'009_cloud_backups.sql'"));
});
