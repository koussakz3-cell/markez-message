'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const express = require('express');

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL is required for the disposable registration smoke test.');
}
process.env.NODE_ENV = 'test';
process.env.JWT_ISSUER = 'markez-message-ci';
process.env.JWT_AUDIENCE = 'markez-message-ci';
const keys = crypto.generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
});
process.env.JWT_PRIVATE_KEY = keys.privateKey;
process.env.JWT_PUBLIC_KEY = keys.publicKey;

const { pool, checkDatabase } = require('../database');
const { router } = require('../auth');

async function main() {
  let server;
  let phone;
  try {
    assert.equal(await checkDatabase(), true, 'database schema must be ready before registration');
    phone = '+2376' + String(crypto.randomInt(10000000, 99999999));
    const password = 'CI-only-password-2047';
    await pool.query(
      `INSERT INTO phone_verification_challenges(phone_e164, expires_at, verified_at)
       VALUES ($1, now() + interval '10 minutes', now())`,
      [phone]
    );

    const app = express();
    app.use(express.json());
    app.use('/api', router);
    server = app.listen(0, '127.0.0.1');
    await new Promise((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
    const address = server.address();
    const base = 'http://127.0.0.1:' + address.port;

    const registration = await fetch(base + '/api/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ phone, name: 'CI Registration', password })
    });
    const registered = await registration.json();
    assert.equal(registration.status, 200, 'registration endpoint must create the account');
    assert.equal(registered.phoneVerified, true, 'registration response must confirm verified phone');
    assert.ok(registered.token, 'registration must return an access token');
    assert.ok(registered.refreshToken, 'registration must return a refresh token');

    const stored = await pool.query(
      `SELECT a.id, a.active_profile_id, a.phone_verified_at,
              (SELECT count(*)::int FROM profiles p WHERE p.account_id=a.id) AS profiles,
              (SELECT count(*)::int FROM refresh_sessions s WHERE s.account_id=a.id AND s.revoked_at IS NULL) AS active_sessions
       FROM accounts a WHERE a.phone_e164=$1`,
      [phone]
    );
    assert.equal(stored.rowCount, 1, 'account row must be committed');
    assert.ok(stored.rows[0].active_profile_id, 'first profile must be selected');
    assert.ok(stored.rows[0].phone_verified_at, 'verified phone timestamp must be stored');
    assert.equal(stored.rows[0].profiles, 1, 'registration must create exactly one profile');
    assert.equal(stored.rows[0].active_sessions, 1, 'registration must create one active session');

    const challenge = await pool.query(
      'SELECT consumed_at FROM phone_verification_challenges WHERE phone_e164=$1 ORDER BY created_at DESC LIMIT 1',
      [phone]
    );
    assert.ok(challenge.rows[0] && challenge.rows[0].consumed_at, 'verification challenge must be consumed atomically');

    const login = await fetch(base + '/api/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ phone, password })
    });
    const loggedIn = await login.json();
    assert.equal(login.status, 200, 'new account must be able to log in');
    assert.ok(loggedIn.token, 'login must return a fresh access token');
    assert.equal(loggedIn.phoneVerified, true, 'login must preserve verified phone state');

    const sessions = await pool.query(
      'SELECT count(*)::int AS active FROM refresh_sessions WHERE account_id=$1 AND revoked_at IS NULL',
      [stored.rows[0].id]
    );
    assert.equal(sessions.rows[0].active, 1, 'a new login must rotate the previous refresh session');
    console.log('PASS: PostgreSQL registration, profile creation, verification consumption, session creation and login.');
  } finally {
    if (phone) {
      await pool.query('DELETE FROM accounts WHERE phone_e164=$1', [phone]).catch(() => {});
      await pool.query('DELETE FROM phone_verification_challenges WHERE phone_e164=$1', [phone]).catch(() => {});
    }
    if (server) await new Promise(resolve => server.close(resolve));
    await pool.end();
  }
}

main().catch(error => {
  console.error('Registration smoke test failed:', error.message);
  process.exitCode = 1;
});
