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


test('communities appear only once in the bottom navigation, not in the side drawer', () => {
  const drawer = html.slice(html.indexOf("function buildDr"), html.indexOf("function openDr"));
  assert.doesNotMatch(drawer, /Communautés/);
});

test('main navigation exposes discussions, statuses, communities and calls only', () => {
  assert.match(html, /\["list","💬","Discussions"\],\["status","◉","Statuts"\],\["comm","🌐","Communautés"\],\["calls",\x27<svg class="nav-phone"/);
  assert.match(html, /function mainMenu\(\)/);
  const menu=html.slice(html.indexOf("function mainMenu"),html.indexOf("window.addEventListener",html.indexOf("function mainMenu")));
  assert.doesNotMatch(menu, /Communautés/);
  assert.match(html, /\["⚙ Paramètres"/);
});

test('hidden discussions open through a discreet long press on the original logo', () => {
  assert.match(html, /Accès discret aux discussions masquées/);
  assert.match(html, /a\.querySelector\("header \.logo"\)/);
  assert.match(html, /hiddenPressTimer=setTimeout\(function\(\)\{/);
  assert.match(html, /showHiddenChats=true;view="list";render\(\)/);
  assert.match(html, /"🔒 Espace privé"/);
  assert.doesNotMatch(html, /id="vh"/);
  assert.match(html, /showHiddenChats\?"DISCUSSIONS MASQUÉES":"MES DISCUSSIONS"/);
});


test('status screen has no color palette and accepts TikTok video links', () => {
  assert.match(html, /id="sturl"/);
  assert.match(html, /Ouvrir la vidéo TikTok/);
  assert.ok(html.includes("tiktok\\.com"));
  assert.doesNotMatch(html, /class="status-colors"/);
  assert.doesNotMatch(html, /var SC=/);
  assert.match(html, /MISES À JOUR DE MES CONTACTS/);
});

test('personalization offers an expanded palette while preserving the fixed brand logo', () => {
  assert.match(html, /Rouge corail/);
  assert.match(html, /Bleu profond/);
  assert.ok(html.includes("--bubble-out"));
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

test('social feed is removed from the frontend and channels have their own entry', () => {
  assert.match(html, /📡 Chaînes/);
  assert.doesNotMatch(html, /📰 Fil d’actualité/);
  assert.match(html, /function renderChannels/);
  assert.doesNotMatch(html, /function renderFeed|function loadFeed|\/api\/feed|\/api\/post/);
});

test('server indicator checks the HTTP health endpoint independently from realtime chats', () => {
  assert.match(html, /fetch\("\/api\/health"/);
  assert.match(html, /SERVER_STATE/);
  assert.match(html, /LIVE=true;upd\(\)/);
});
