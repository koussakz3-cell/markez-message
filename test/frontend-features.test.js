'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

test('hidden discussions are reversible and excluded from the normal list', () => {
  assert.match(html, /var showHiddenChats=false/);
  assert.match(html, /\(\!\!c\.hidden\)===showHiddenChats/);
  assert.match(html, /Masquer cette discussion/);
  assert.match(html, /Réafficher cette discussion/);
});

test('international country calling codes include broad regional coverage', () => {
  for (const code of ['+237', '+33', '+234', '+212', '+225', '+254', '+27', '+91', '+81', '+61', '+55', '+971']) {
    assert.ok(html.includes(code), 'missing calling code ' + code);
  }
});

test('push logout deletes the server subscription before clearing the session', () => {
  assert.match(html, /var token=ac\.token/);
  assert.match(html, /fetch\("\/api\/push\/subscription",\{method:"DELETE"/);
  assert.match(html, /refreshTokenMemory=null/);
});

test('production chat does not expose the fake incoming-message simulator', () => {
  assert.doesNotMatch(html, /id="sim"|function simulate\(\)|var FAKE=/);
  assert.match(html, /\$\("sd"\)\.onclick=send/);
  assert.match(html, /\$\("mn"\)\.onclick=chatMenu/);
});


test('main navigation exposes discussions, statuses, communities and calls only', () => {
  assert.match(html, /\["list","💬","Discussions"\],\["status","◉","Statuts"\],\["comm","🌐","Communautés"\],\["calls",\x27<svg class="nav-phone"/);
  assert.match(html, /function mainMenu\(\)/);
  assert.match(html, /\["⚙ Réglages"/);
});

test('hidden discussions are reachable only through the discreet main menu', () => {
  assert.match(html, /"🔒 Espace privé"/);
  assert.doesNotMatch(html, /id="vh"/);
  assert.match(html, /showHiddenChats\?"ESPACE PRIVÉ":"MES DISCUSSIONS"/);
});


test('status screen uses expanded story cards and a broader status color palette', () => {
  assert.match(html, /class="status-card"/);
  assert.match(html, /class="status-ring"/);
  assert.match(html, /MISES À JOUR DE MES CONTACTS/);
  assert.match(html, /#d65c9f/);
  assert.match(html, /#b76b4c/);
});

test('personalization offers an expanded palette while preserving the fixed brand logo', () => {
  assert.match(html, /Rouge corail/);
  assert.match(html, /Bleu profond/);
  assert.match(html, /function applyCfg\(\)[\\s\\S]*?--bubble-out/);
  assert.match(html, /aria-label="Logo MARKEZ MESSAGE"/);
});

test('calls navigation uses a classic handset outline icon', () => {
  assert.match(html, /class="nav-phone"/);
  assert.match(html, /stroke-linecap="round"/);
});


test('each conversation can keep its own selected color from the expanded palette', () => {
  assert.match(html, /function chatColorMenu\(c\)/);
  assert.match(html, /Couleur de la discussion/);
  assert.match(html, /a\.style\.setProperty\("--bubble-out",c\.color/);
  assert.match(html, /Couleur par défaut/);
});

test('status cards retain the selected safe background color', () => {
  assert.match(html, /function stCard\(s\)[\\s\\S]*?var bg=\/\^#[0-9a-fA-F]\{6\}\$\//);
  assert.match(html, /style="background:\'+bg\+'"/);
});
