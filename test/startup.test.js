'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('production startup refuses to launch in limited mode without a database URL', () => {
  const entry = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'start.js'), 'utf8');
  assert.match(entry, /if \(process\.env\.DATABASE_URL\)/);
  assert.match(entry, /migrate\.js/);
  assert.match(entry, /migration\.status !== 0/);
  assert.match(entry, /DATABASE_URL is required in production/);
  assert.match(entry, /limited development mode/);
  assert.match(entry, /require\('\.\.\/server'\)/);
});

test('Docker and managed deployment both use the guarded startup entry point', () => {
  const root = path.join(__dirname, '..');
  const config = fs.readFileSync(path.join(root, 'render.yaml'), 'utf8');
  const dockerfile = fs.readFileSync(path.join(root, 'Dockerfile'), 'utf8');
  assert.match(config, /startCommand: node scripts\/start\.js/);
  assert.match(dockerfile, /CMD \["node", "scripts\/start\.js"\]/);
  assert.doesNotMatch(dockerfile, /exec node server\.js/);
});

test('production server refuses to serve registration in limited mode', () => {
  const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  assert.match(server, /NODE_ENV === 'production'/);
  assert.match(server, /if \(!databaseReady/);
  assert.match(server, /refusing limited-mode production startup/);
});
