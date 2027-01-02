'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');

test('WebRTC uses the selected STUN-only configuration without TURN credentials', () => {
  const route = fs.readFileSync(path.join(root, 'ice.js'), 'utf8');
  const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  const frontend = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.match(route, /router\.get\('\/', requireAuth/);
  assert.match(route, /stun:stun\.l\.google\.com:19302/);
  assert.match(route, /iceServers: \[\{ urls: DEFAULT_STUN \}\]/);
  assert.match(route, /Cache-Control', 'private, no-store'/);
  assert.match(app, /app\.use\('\/api\/ice', iceRoutes\)/);
  assert.match(frontend, /api\("\/api\/ice"\)/);
  assert.match(frontend, /new RTCPeerConnection\(\{iceServers:servers\}\)/);
  assert.doesNotMatch(route + frontend, /TURN_URLS|TURN_SHARED_SECRET|turns?:/i);
});
