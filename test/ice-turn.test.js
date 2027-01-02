'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

test('TURN credentials are short-lived, user-bound and generated with the REST shared secret', () => {
  const original = {
    urls: process.env.TURN_URLS,
    secret: process.env.TURN_SHARED_SECRET,
    ttl: process.env.TURN_CREDENTIAL_TTL
  };
  try {
    process.env.TURN_URLS = 'turn:relay.example:3478, turns:relay.example:5349';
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
  } finally {
    for (const [key, value] of Object.entries({ TURN_URLS: original.urls, TURN_SHARED_SECRET: original.secret, TURN_CREDENTIAL_TTL: original.ttl })) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
});

test('TURN is not advertised without a valid server-side shared secret', () => {
  const original = { urls: process.env.TURN_URLS, secret: process.env.TURN_SHARED_SECRET };
  try {
    process.env.TURN_URLS = 'turn:relay.example:3478';
    process.env.TURN_SHARED_SECRET = 'too-short';
    const { configuredTurnServers } = require('../ice');
    assert.deepEqual(configuredTurnServers('account-id', 1000), []);
  } finally {
    if (original.urls === undefined) delete process.env.TURN_URLS; else process.env.TURN_URLS = original.urls;
    if (original.secret === undefined) delete process.env.TURN_SHARED_SECRET; else process.env.TURN_SHARED_SECRET = original.secret;
  }
});
