'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('production startup serves HTTP immediately while database migrations run separately', () => {
  const root = path.join(__dirname, '..');
  const entry = fs.readFileSync(path.join(root, 'scripts', 'start.js'), 'utf8');
  const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
  assert.match(entry, /spawn\(/);
  assert.match(entry, /migration\.on\('exit'/);
  assert.match(entry, /require\('\.\.\/server'\)/);
  assert.match(entry, /DATABASE_URL is not configured; starting MARKEZ MESSAGE in limited mode/);
  assert.doesNotMatch(entry, /spawnSync|process\.exit/);
  assert.match(server, /server\.listen\(PORT, HOST/);
  assert.ok(server.indexOf('server.listen(PORT, HOST') < server.indexOf('refreshDatabaseStatus()'),
    'HTTP must bind before the first database readiness check');
  assert.match(server, /if \(checkingDatabase\) return/);
});

test('SnapDeploy conventional health path returns HTTP 200 independently of PostgreSQL', () => {
  const app = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
  assert.match(app, /app\.get\('\/health'/);
  assert.match(app, /res\.status\(200\)\.json\(\{ status: 'ok', service: 'MARKEZ MESSAGE' \}\)/);
});

test('Docker and managed deployment use the startup entry point and platform port', () => {
  const root = path.join(__dirname, '..');
  const dockerfile = fs.readFileSync(path.join(root, 'Dockerfile'), 'utf8');
  const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
  assert.match(dockerfile, /EXPOSE 3000/);
  assert.match(dockerfile, /CMD \["node", "scripts\/start\.js"\]/);
  assert.match(server, /process\.env\.PORT/);
  assert.match(server, /process\.env\.HOST/);
});

test('API readiness still reports degraded dependencies without hiding HTTP health', () => {
  const health = fs.readFileSync(path.join(__dirname, '..', 'health.js'), 'utf8');
  assert.match(health, /router\.get\('\/ready'/);
  assert.match(health, /res\.status\(200\)\.json/);
  assert.match(health, /status: fullReady \? 'ready' : 'degraded'/);
  assert.match(health, /httpService: 'ready'/);
});
