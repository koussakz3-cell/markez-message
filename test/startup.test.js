'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('production startup can serve the HTTP shell in limited mode without a database URL', () => {
  const root = path.join(__dirname, '..');
  const entry = fs.readFileSync(path.join(root, 'scripts', 'start.js'), 'utf8');
  const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
  assert.match(entry, /if \(process\.env\.DATABASE_URL\)/);
  assert.match(entry, /migrate\.js/);
  assert.match(entry, /migration\.on\('exit', \(code, signal\)/);
  assert.match(entry, /DATABASE_URL is not configured; starting MARKEZ MESSAGE in limited mode/);
  assert.doesNotMatch(entry, /DATABASE_URL is required in production/);
  assert.match(entry, /require\('\.\.\/server'\)/);
  assert.match(server, /database connection lost or schema not ready; DB-backed features remain unavailable/);
  assert.match(server, /server\.listen\(PORT, HOST/);
  assert.doesNotMatch(server, /refusing limited-mode production startup/);
});

test('Docker and managed deployment both use the guarded startup entry point', () => {
  const root = path.join(__dirname, '..');
  const config = fs.readFileSync(path.join(root, 'render.yaml'), 'utf8');
  const dockerfile = fs.readFileSync(path.join(root, 'Dockerfile'), 'utf8');
  assert.match(config, /startCommand: node scripts\/start\.js/);
  assert.match(dockerfile, /CMD \["node", "scripts\/start\.js"\]/);
  assert.doesNotMatch(dockerfile, /exec node server\.js/);
});

test('health endpoint reports degraded mode without misreporting the HTTP process as down', () => {
  const health = fs.readFileSync(path.join(__dirname, '..', 'health.js'), 'utf8');
  assert.match(health, /router\.get\('\/ready'/);
  assert.match(health, /res\.status\(200\)\.json/);
  assert.match(health, /status: fullReady \? 'ready' : 'degraded'/);
  assert.match(health, /httpService: 'ready'/);
  assert.match(health, /registrationReady: db\.available && authConfigured/);
});


test('HTTP binds before PostgreSQL readiness checks and health stays independent', () => {
  const app = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
  const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  assert.ok(server.indexOf('server.listen(PORT, HOST') < server.indexOf('refreshDatabaseStatus()'));
  assert.match(server, /setInterval\(refreshDatabaseStatus, 30000\)/);
  assert.match(app, /app\.get\('\/health'/);
});

test('registration readiness no longer requires the removed SMS signup flow', () => {
  const health = fs.readFileSync(path.join(__dirname, '..', 'health.js'), 'utf8');
  assert.match(health, /registrationReady: db\.available && authConfigured/);
  assert.doesNotMatch(health, /registrationReady: db\.available && authConfigured && smsProviderConfigured/);
});
