'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

test('refresh token survives an app reload', () => {
  assert.match(html, /refreshTokenMemory=S\.refreshToken\|\|null/);
  assert.match(html, /S\.refreshToken=j\.refreshToken/);
});

test('rotated refresh tokens are persisted after successful renewal', () => {
  assert.match(html, /refreshTokenMemory=j\.refreshToken;S\.refreshToken=j\.refreshToken;S\.acc\.phone/);
});

test('logout revokes the server refresh session before clearing local session data', () => {
  const logout = html.slice(html.indexOf('function renderAcct'), html.indexOf('function limitBytes'));
  assert.match(logout, /api\("\/api\/logout",\{body:\{refreshToken:refreshTokenMemory\}\}\)/);
  assert.ok(logout.indexOf('api("/api/logout"') < logout.indexOf('refreshTokenMemory=null'));
  assert.match(logout, /delete S\.refreshToken/);
});

test('exported backups never contain live refresh tokens', () => {
  assert.match(html, /function bkData\(\)\{var o=JSON\.parse\(JSON\.stringify\(S\)\);delete o\.acc;delete o\.refreshToken/);
});
