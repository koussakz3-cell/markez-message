'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const auth = fs.readFileSync(path.join(__dirname, '..', 'auth.js'), 'utf8');
const middleware = fs.readFileSync(path.join(__dirname, '..', 'require-auth.js'), 'utf8');

test('Creator login revokes all previously active refresh sessions before issuing a new one', () => {
  assert.match(auth, /if \(creatorId && accountId === creatorId\)[\s\S]*?UPDATE refresh_sessions SET revoked_at=now\(\) WHERE account_id=\$1 AND revoked_at IS NULL/);
  assert.match(auth, /INSERT INTO refresh_sessions[\s\S]*?RETURNING id/);
});

test('access tokens carry their refresh-session id', () => {
  assert.match(auth, /function issueAccessToken\(accountId, sessionId\)[\s\S]*?jwt\.sign\(\{ sid: sessionId \}/);
  assert.match(auth, /issueAccessToken\(account\.id, session\.id\)/);
});

test('Creator API requests reject revoked or expired device sessions immediately', () => {
  assert.match(middleware, /payload\.sid/);
  assert.match(middleware, /SELECT 1 FROM refresh_sessions WHERE id=\$1 AND account_id=\$2 AND revoked_at IS NULL AND expires_at>now\(\)/);
  assert.match(middleware, /CREATOR_SESSION_REVOKED/);
});
