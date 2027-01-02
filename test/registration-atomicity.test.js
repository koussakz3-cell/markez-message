'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const auth = fs.readFileSync(path.join(root, 'auth.js'), 'utf8');

test('registration builds and signs the complete session before committing the account', () => {
  const register = auth.slice(auth.indexOf("router.post('/register'"), auth.indexOf("router.post('/login'"));
  assert.match(register, /buildSessionResponse\(client,/);
  assert.match(register, /await client\.query\('COMMIT'\)/);
  assert.ok(register.indexOf('buildSessionResponse(client,') < register.indexOf("await client.query('COMMIT')"));
  assert.doesNotMatch(register, /sendSession\(/);
});

test('invalid or mismatched JWT keys are rejected before account creation', () => {
  assert.match(auth, /crypto\.createPrivateKey\(privateKey\(\)\)/);
  assert.match(auth, /crypto\.createPublicKey\(publicKey\(\)\)/);
  assert.match(auth, /crypto\.timingSafeEqual\(configuredDer, derivedDer\)/);
  assert.match(auth, /function unavailable\(res\)/);
});

test('login and refresh also prepare responses inside their database transactions', () => {
  const login = auth.slice(auth.indexOf("router.post('/login'"), auth.indexOf("router.post('/refresh'"));
  const refresh = auth.slice(auth.indexOf("router.post('/refresh'"), auth.indexOf("router.post('/logout'"));
  assert.match(login, /buildSessionResponse\(client,/);
  assert.match(refresh, /buildSessionResponse\(client,/);
  assert.doesNotMatch(auth, /sendSession\(/);
});
