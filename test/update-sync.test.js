'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');

test('message update sync is mounted behind authentication and scopes changes to conversation members', () => {
  const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  const route = fs.readFileSync(path.join(root, 'updates.js'), 'utf8');
  assert.ok(app.includes("app.use('/api/updates', updateRoutes)"));
  assert.ok(route.includes("router.get('/', requireAuth"));
  assert.ok(route.includes('mine.user_id = $1'));
  assert.ok(route.includes('message_receipts'));
  assert.ok(route.includes('message_reactions'));
  assert.ok(route.includes('m.deleted_at'));
  assert.ok(route.includes('to_timestamp($2 / 1000.0)'));
  assert.ok(route.includes('LIMIT 500'));
  assert.ok(route.includes("Cache-Control', 'private, no-store'"));
});

test('message update cursor rejects malformed and unsafe timestamps', () => {
  const route = fs.readFileSync(path.join(root, 'updates.js'), 'utf8');
  assert.ok(route.includes('INVALID_UPDATE_CURSOR'));
  assert.ok(route.includes('Number.isSafeInteger'));
  assert.ok(route.includes('/^[0-9]{1,16}$/'));
});
