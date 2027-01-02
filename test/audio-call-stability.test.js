'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

test('voice recording selects a browser-supported audio format and records in chunks', () => {
  const start = html.indexOf('function recToggle()');
  const end = html.indexOf('\nfunction sheet(', start);
  const recorder = html.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.match(recorder, /MediaRecorder\.isTypeSupported/);
  assert.match(recorder, /audio\/webm;codecs=opus/);
  assert.match(recorder, /audio\/ogg;codecs=opus/);
  assert.match(recorder, /mr\.start\(1000\)/);
  assert.match(recorder, /mr\.onerror/);
  assert.match(recorder, /sendAtt\(blob/);
  assert.match(recorder, /release\(\)/);
});

test('incoming calls are recovered by polling pending invitations as well as realtime events', () => {
  assert.match(html, /function startCallPoll\(\)\{[\s\S]*?loadPendingCalls\(\);CPOLL=setInterval/);
  assert.match(html, /},5000\);\}/);
  assert.match(html, /ES\.on\('call:signal',function\(event\)\{if\(event\)onCall\(event\);\}\)/);
  assert.match(html, /ES\.on\('connect',function\(\)\{loadPendingCalls\(\);\}\)/);
  assert.match(html, /startCallPoll\(\);/);
});

test('remote media playback handles streams without an explicit stream list and retries transient disconnects', () => {
  assert.match(html, /e\.streams&&e\.streams\[0\]\?e\.streams\[0\]:new MediaStream\(\[e\.track\]\)/);
  assert.match(html, /v\.play\(\)/);
  assert.match(html, /state==="disconnected"/);
  assert.match(html, /Rétablissement de la connexion/);
  assert.match(html, /CALL\.disconnectTimer=setTimeout/);
  assert.match(html, /Connexion interrompue/);
});

test('call polling is stopped when the account logs out', () => {
  assert.match(html, /if\(CPOLL\)\{clearInterval\(CPOLL\);CPOLL=null;\}if\(ES\)ES\.close\(\)/);
});
