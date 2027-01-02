'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');

test('HTTP binds before PostgreSQL readiness checks', () => {
  const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
  assert.match(server, /server\.listen\(PORT, HOST/);
  assert.ok(server.indexOf('server.listen(PORT, HOST') < server.indexOf('refreshDatabaseStatus()'));
  assert.match(server, /if \(checkingDatabase\) return/);
});

test('SnapDeploy /health stays available independently of database readiness', () => {
  const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  assert.match(app, /app\.get\('\/health'/);
  assert.match(app, /res\.status\(200\)\.json\(\{ status: 'ok', service: 'MARKEZ MESSAGE' \}\)/);
});

test('migrations run separately and do not block HTTP startup', () => {
  const entry = fs.readFileSync(path.join(root, 'scripts', 'start.js'), 'utf8');
  assert.match(entry, /spawn\(/);
  assert.match(entry, /migration\.on\('exit'/);
  assert.match(entry, /require\('\.\.\/server'\)/);
  assert.doesNotMatch(entry, /spawnSync|process\.exit/);
});

test('registration readiness requires PostgreSQL and JWT only, not the removed SMS signup flow', () => {
  const health = fs.readFileSync(path.join(root, 'health.js'), 'utf8');
  assert.match(health, /registrationReady: db\.available && authConfigured/);
  assert.doesNotMatch(health, /registrationReady: db\.available && authConfigured && smsProviderConfigured/);
});
