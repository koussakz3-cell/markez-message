'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const auth = fs.readFileSync(path.join(__dirname, '..', 'auth.js'), 'utf8');
const middleware = fs.readFileSync(path.join(__dirname, '..', 'require-auth.js'), 'utf8');
const realtime = fs.readFileSync(path.join(__dirname, '..', 'realtime.js'), 'utf8');

test('every account login serializes on the account row and revokes all prior sessions', () => {
  assert.match(auth, /SELECT id FROM accounts WHERE id=\$1 FOR UPDATE/);
  assert.match(auth, /UPDATE refresh_sessions SET revoked_at=now\(\) WHERE account_id=\$1 AND revoked_at IS NULL/);
  assert.match(auth, /INSERT INTO refresh_sessions[\\s\\S]*?RETURNING id/);
  assert.doesNotMatch(auth, /if \\(creatorId && accountId === creatorId\\)/);
});

test('access tokens carry their refresh-session id', () => {
  assert.match(auth, /function issueAccessToken\\(accountId, sessionId\\)[\\s\\S]*?jwt\\.sign\\(\\{ sid: sessionId \\}/);
  assert.match(auth, /issueAccessToken\\(account\\.id, session\\.id\\)/);
});

test('all authenticated HTTP requests reject revoked or expired sessions', () => {
  assert.match(middleware, /payload\\.sid/);
  assert.match(middleware, /SELECT 1 FROM refresh_sessions WHERE id=\\$1 AND account_id=\\$2 AND revoked_at IS NULL AND expires_at>now\\(\\)/);
  assert.match(middleware, /SESSION_REVOKED/);
});

test('realtime connections require a live session and old sockets are disconnected after login', () => {
  assert.match(realtime, /refresh_sessions WHERE id=\\$1 AND account_id=\\$2 AND revoked_at IS NULL AND expires_at>now\\(\\)/);
  assert.match(auth, /disconnectPreviousRealtimeSessions\\(req, account\\.id\\)/);
  assert.match(auth, /disconnectPreviousRealtimeSessions\\(req, session\\.account_id\\)/);
});
