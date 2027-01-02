'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');

test('WebRTC exposes authenticated STUN and optional short-lived TURN credentials', () => {
  const route = fs.readFileSync(path.join(root, 'ice.js'), 'utf8');
  const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  const frontend = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const env = fs.readFileSync(path.join(root, '.env.example'), 'utf8');
  assert.match(route, /router\.get\('\/', requireAuth/);
  assert.match(route, /DEFAULT_STUN/);
  assert.match(route, /stun:/);
  assert.match(route, /TURN_URLS/);
  assert.match(route, /TURN_SHARED_SECRET/);
  assert.match(route, /createHmac\('sha1'/);
  assert.match(route, /TURN_CREDENTIAL_TTL/);
  assert.match(route, /Cache-Control', 'private, no-store'/);
  assert.match(app, /app\.use\('\/api\/ice', iceRoutes\)/);
  assert.match(frontend, /api\("\/api\/ice"\)/);
  assert.match(frontend, /new RTCPeerConnection\(\{iceServers:servers\}\)/);
  assert.match(env, /TURN_URLS=/);
  assert.match(env, /TURN_SHARED_SECRET=/);
});
