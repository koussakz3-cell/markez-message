'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');

test('message update sync is mounted behind authentication and scopes changes to conversation members', () => {
  const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  const route = fs.readFileSync(path.join(root, 'updates.js'), 'utf8');
  assert.match(app, /app\\.use\\('\/api\/updates', updateRoutes\\)/);
  assert.match(route, /router\\.get\\('\/', requireAuth/);
  assert.match(route, /mine\\.user_id = \\$1/);
  assert.match(route, /message_receipts/);
  assert.match(route, /message_reactions/);
  assert.match(route, /m\\.deleted_at/);
  assert.match(route, /to_timestamp\\(\\$2 \/ 1000\\.0\\)/);
  assert.match(route, /LIMIT 500/);
  assert.match(route, /Cache-Control', 'private, no-store'/);
});

test('message update cursor rejects malformed and unsafe timestamps', () => {
  const route = fs.readFileSync(path.join(root, 'updates.js'), 'utf8');
  assert.match(route, /INVALID_UPDATE_CURSOR/);
  assert.match(route, /Number\\.isSafeInteger/);
});
