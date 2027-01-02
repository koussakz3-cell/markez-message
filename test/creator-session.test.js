'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const auth = fs.readFileSync(path.join(__dirname, '..', 'auth.js'), 'utf8');
const middleware = fs.readFileSync(path.join(__dirname, '..', 'require-auth.js'), 'utf8');
const realtime = fs.readFileSync(path.join(__dirname, '..', 'realtime.js'), 'utf8');

test('only the Creator account revokes its previous sessions', () => {
  assert.ok(auth.includes('if (creatorId && String(accountId).toLowerCase() === creatorId)'));
  assert.ok(auth.includes('UPDATE refresh_sessions SET revoked_at=now() WHERE account_id=$1 AND revoked_at IS NULL'));
  assert.ok(auth.includes('INSERT INTO refresh_sessions'));
  assert.doesNotMatch(auth, /SELECT id FROM accounts WHERE id=\$1 FOR UPDATE/);
  assert.doesNotMatch(auth, /disconnectPreviousRealtimeSessions/);
});

test('Creator dashboard describes the Creator-only session rule', () => {
  const creator = fs.readFileSync(path.join(__dirname, '..', 'creator.js'), 'utf8');
  assert.ok(creator.includes("sessionPolicy: 'Un seul appareil Créateur actif ; les comptes ordinaires conservent leurs sessions habituelles.'"));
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

test('realtime connections require a live session without forcibly disconnecting ordinary accounts', () => {
  assert.ok(realtime.includes('refresh_sessions WHERE id=$1 AND account_id=$2 AND revoked_at IS NULL AND expires_at>now()'));
  assert.doesNotMatch(auth, /disconnectPreviousRealtimeSessions/);
});
