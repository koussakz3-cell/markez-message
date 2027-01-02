'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('production startup loads environment first and waits for PostgreSQL migrations', () => {
  const root = path.join(__dirname, '..');
  const entry = fs.readFileSync(path.join(root, 'scripts', 'start.js'), 'utf8');
  const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
  assert.ok(entry.indexOf("require('dotenv').config()") < entry.indexOf('process.env.DATABASE_URL'));
  assert.match(entry, /spawnSync/);
  assert.match(entry, /migrate\.js/);
  assert.match(entry, /migration\.status !== 0/);
  assert.match(entry, /DATABASE_URL is required in production/);
  assert.match(entry, /require\('\.\.\/server'\)/);
  assert.match(server, /server\.listen\(PORT, HOST/);
  assert.match(server, /setInterval\(refreshDatabaseStatus, 30000\)/);
});

test('Docker and managed deployment both use the guarded startup entry point', () => {
  const root = path.join(__dirname, '..');
  const config = fs.readFileSync(path.join(root, 'render.yaml'), 'utf8');
  const dockerfile = fs.readFileSync(path.join(root, 'Dockerfile'), 'utf8');
  assert.match(config, /startCommand: node scripts\/start\.js/);
  assert.match(dockerfile, /CMD \["node", "scripts\/start\.js"\]/);
  assert.doesNotMatch(dockerfile, /exec node server\.js/);
});

test('readiness is strict while the separate HTTP liveness route remains available', () => {
  const health = fs.readFileSync(path.join(__dirname, '..', 'health.js'), 'utf8');
  const app = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
  assert.match(health, /router\.get\('\/ready'/);
  assert.match(health, /res\.status\(503\)\.json/);
  assert.match(health, /status: 'not_ready'/);
  assert.match(health, /registrationReady: false/);
  assert.match(health, /res\.status\(200\)\.json/);
  assert.match(health, /status: 'ready'/);
  assert.match(app, /app\.get\('\/health'/);
});

test('HTTP binds and periodically rechecks PostgreSQL after successful migrations', () => {
  const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  assert.ok(server.indexOf('server.listen(PORT, HOST') < server.indexOf('refreshDatabaseStatus()'));
  assert.match(server, /setInterval\(refreshDatabaseStatus, 30000\)/);
  assert.match(server, /database connection lost or schema not ready; DB-backed features remain unavailable/);
});

test('registration readiness no longer requires the removed SMS signup flow', () => {
  const health = fs.readFileSync(path.join(__dirname, '..', 'health.js'), 'utf8');
  assert.match(health, /registrationReady: db\.available && authConfigured/);
  assert.doesNotMatch(health, /registrationReady: db\.available && authConfigured && smsProviderConfigured/);
});
