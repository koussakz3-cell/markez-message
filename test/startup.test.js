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
  assert.match(entry, /DATABASE_URL is required in production/);\n  assert.match(entry, /limited development mode/);
  assert.match(entry, /require\('\.\.\/server'\)/);
});

test('deployment uses the guarded startup entry point instead of forcing migrations first', () => {
  const config = fs.readFileSync(path.join(__dirname, '..', 'render.yaml'), 'utf8');
  assert.match(config, /startCommand: node scripts\/start\.js/);
  assert.doesNotMatch(config, /startCommand: node scripts\/migrate\.js && node server\.js/);
});
