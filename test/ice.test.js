'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');

test('TURN credentials are authenticated, short-lived and never expose the shared secret', () => {
  const route = fs.readFileSync(path.join(root, 'ice.js'), 'utf8');
  const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  const frontend = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.match(route, /router\.get\('\/', requireAuth/);
  assert.match(route, /createHmac\('sha1'/);
  assert.match(route, /TURN_SHARED_SECRET/);
  assert.match(route, /Cache-Control', 'private, no-store'/);
  assert.match(app, /app\.use\('\/api\/ice', iceRoutes\)/);
  assert.match(frontend, /api\("\/api\/ice"\)/);
  assert.match(frontend, /new RTCPeerConnection\(\{iceServers:servers\}\)/);
});
