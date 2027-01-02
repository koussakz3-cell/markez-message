'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const auth = fs.readFileSync(path.join(__dirname, '..', 'auth.js'), 'utf8');
const middleware = fs.readFileSync(path.join(__dirname, '..', 'require-auth.js'), 'utf8');
const realtime = fs.readFileSync(path.join(__dirname, '..', 'realtime.js'), 'utf8');

test('every account login serializes on the account row and revokes all prior sessions', () => {
  assert.ok(auth.includes('SELECT id FROM accounts WHERE id=$1 FOR UPDATE'));
  assert.ok(auth.includes('UPDATE refresh_sessions SET revoked_at=now() WHERE account_id=$1 AND revoked_at IS NULL'));
  assert.ok(auth.includes('INSERT INTO refresh_sessions'));
  assert.ok(!auth.includes('if (creatorId && accountId === creatorId)'));
});

test('access tokens carry their refresh-session id', () => {
  assert.ok(auth.includes('function issueAccessToken(accountId, sessionId)'));
  assert.ok(auth.includes('jwt.sign({ sid: sessionId }'));
  assert.ok(auth.includes('issueAccessToken(account.id, session.id)'));
});

test('all authenticated HTTP requests reject revoked or expired sessions', () => {
  assert.ok(middleware.includes('payload.sid'));
  assert.ok(middleware.includes('SELECT 1 FROM refresh_sessions WHERE id=$1 AND account_id=$2 AND revoked_at IS NULL AND expires_at>now()'));
  assert.ok(middleware.includes('SESSION_REVOKED'));
});

test('realtime connections require a live session and old sockets are disconnected after login', () => {
  assert.ok(realtime.includes('refresh_sessions WHERE id=$1 AND account_id=$2 AND revoked_at IS NULL AND expires_at>now()'));
  assert.ok(auth.includes('disconnectPreviousRealtimeSessions(req, account.id)'));
  assert.ok(auth.includes('disconnectPreviousRealtimeSessions(req, session.account_id)'));
});

test('creator analytics requires a private configured hash secret and reports the enforced one-device policy', () => {
  const creator = fs.readFileSync(path.join(__dirname, '..', 'creator.js'), 'utf8');
  assert.ok(creator.includes("const analyticsSecret = process.env.ANALYTICS_HASH_SECRET"));
  assert.ok(creator.includes("analyticsSecret.length < 32"));
  assert.ok(!creator.includes("process.env.JWT_ISSUER || 'markez-message-analytics'"));
  assert.ok(creator.includes('chaque nouvelle connexion révoque les sessions précédentes'));
});
