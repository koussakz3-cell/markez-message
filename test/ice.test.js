'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = path.join(__dirname, '..');

test('WebRTC exposes authenticated configurable STUN and optional short-lived TURN credentials', () => {
  const route = fs.readFileSync(path.join(root, 'ice.js'), 'utf8');
  const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  const frontend = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const env = fs.readFileSync(path.join(root, '.env.example'), 'utf8');
  assert.match(route, /router\.get\('\/', requireAuth/);
  assert.match(route, /DEFAULT_STUN_URLS/);
  assert.match(route, /STUN_URLS/);
  assert.match(route, /stun:/);
  assert.match(route, /TURN_URLS/);
  assert.match(route, /TURN_SHARED_SECRET/);
  assert.match(route, /createHmac\('sha1'/);
  assert.match(route, /turnAvailable/);
  assert.match(route, /Cache-Control', 'private, no-store'/);
  assert.match(app, /app\.use\('\/api\/ice', iceRoutes\)/);
  assert.match(frontend, /api\("\/api\/ice"\)/);
  assert.match(frontend, /new RTCPeerConnection\(\{iceServers:servers\}\)/);
  assert.match(env, /STUN_URLS=/);
  assert.match(env, /TURN_URLS=/);
  assert.match(env, /TURN_SHARED_SECRET=/);
});

test('STUN URLs are configurable, deduplicated, and fall back to safe defaults', () => {
  const original = process.env.STUN_URLS;
  try {
    process.env.STUN_URLS = 'stun:one.example:3478,turn:ignored.example:3478,stuns:two.example:5349,stun:one.example:3478';
    const { configuredStunUrls } = require('../ice');
    assert.deepEqual(configuredStunUrls(), ['stun:one.example:3478', 'stuns:two.example:5349']);
    process.env.STUN_URLS = 'invalid-value';
    assert.deepEqual(configuredStunUrls(), [
      'stun:stun.l.google.com:19302',
      'stun:stun.cloudflare.com:3478'
    ]);
  } finally {
    if (original === undefined) delete process.env.STUN_URLS;
    else process.env.STUN_URLS = original;
  }
});

test('TURN credentials are short-lived, user-bound and require a strong coturn REST secret', () => {
  const original = {
    urls: process.env.TURN_URLS,
    secret: process.env.TURN_SHARED_SECRET,
    ttl: process.env.TURN_CREDENTIAL_TTL
  };
  try {
    process.env.TURN_URLS = 'turn:relay.example:3478,turns:relay.example:5349';
    process.env.TURN_SHARED_SECRET = 'test-only-secret-with-at-least-32-characters';
    process.env.TURN_CREDENTIAL_TTL = '1800';
    const { configuredTurnServers } = require('../ice');
    const userId = '00000000-0000-4000-8000-000000000001';
    const result = configuredTurnServers(userId, 1000);
    assert.equal(result.length, 1);
    assert.deepEqual(result[0].urls, ['turn:relay.example:3478', 'turns:relay.example:5349']);
    assert.equal(result[0].username, '2800:' + userId);
    assert.equal(result[0].credential, crypto.createHmac('sha1', process.env.TURN_SHARED_SECRET).update(result[0].username).digest('base64'));
    assert.doesNotMatch(JSON.stringify(result), /test-only-secret/);
    process.env.TURN_SHARED_SECRET = 'too-short';
    assert.deepEqual(configuredTurnServers(userId, 1000), []);
    process.env.TURN_SHARED_SECRET = 'test-only-secret-with-at-least-32-characters';
    process.env.TURN_CREDENTIAL_TTL = '10';
    assert.equal(configuredTurnServers(userId, 1000)[0].username, '4600:' + userId);
  } finally {
    for (const [key, value] of Object.entries({ TURN_URLS: original.urls, TURN_SHARED_SECRET: original.secret, TURN_CREDENTIAL_TTL: original.ttl })) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
});
