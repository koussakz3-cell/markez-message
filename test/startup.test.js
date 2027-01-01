'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('production startup skips migrations only when no database is configured', () => {
  const entry = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'start.js'), 'utf8');
  assert.match(entry, /if \(process\.env\.DATABASE_URL\)/);
  assert.match(entry, /scripts', 'migrate\.js/);
  assert.match(entry, /migration\.status !== 0/);
  assert.match(entry, /skipping migrations and starting in limited mode/);
  assert.match(entry, /require\('\.\.\/server'\)/);
});

test('deployment uses the guarded startup entry point instead of forcing migrations first', () => {
  const config = fs.readFileSync(path.join(__dirname, '..', 'render.yaml'), 'utf8');
  assert.match(config, /startCommand: node scripts\/start\.js/);
  assert.doesNotMatch(config, /startCommand: node scripts\/migrate\.js && node server\.js/);
});
