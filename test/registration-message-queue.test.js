'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

test('first-run registration uses the original direct account endpoint and restores its button', () => {
  const start = html.indexOf('if(first&&$("okc"))');
  const end = html.indexOf('$("file").onchange=', start);
  const block = html.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.match(block, /api\("\/api\/register"/);
  assert.match(block, /ACCOUNT_ALREADY_EXISTS/);
  assert.match(block, /api\("\/api\/login"/);
  assert.match(block, /button\.disabled=true/);
  assert.match(block, /finally\(function\(\)/);
  assert.match(block, /button\.disabled=false/);
  assert.doesNotMatch(block, /verification|sms/i);
});

test('message queue sends up to three conversations concurrently while preserving order within each', () => {
  const start = html.indexOf('function flush()');
  const end = html.indexOf('\nfunction ingest(', start);
  const block = html.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.match(block, /var contacts=S\.contacts\.slice\(\),next=0/);
  assert.match(block, /function worker\(\)/);
  assert.match(block, /chain=chain\.then\(function\(\)\{return sendOne\(c,m\);\}\)/);
  assert.match(block, /Promise\.all\(\[worker\(\),worker\(\),worker\(\)\]\)/);
});

test('a message cannot be submitted twice concurrently and becomes retryable after failure', () => {
  const start = html.indexOf('function sendOne(c,m)');
  const end = html.indexOf('\nfunction flush()', start);
  const sender = html.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.match(sender, /m\._sending\)return Promise\.resolve\(\)/);
  assert.match(sender, /m\._sending=true/);
  assert.match(sender, /m\.clientMessageId=uuid\(\)/);
  assert.match(sender, /finally\(function\(\)\{m\._sending=false;\}\)/);
});

test('registration includes country calling codes in both registration forms', () => {
  assert.match(html, /function countrySelectMarkup\(\)/);
  assert.ok(html.includes('["+237","Cameroun +237"]'));
  assert.ok(html.includes('["+33","France +33"]'));
  assert.ok(html.includes('["+1","États-Unis / Canada +1"]'));
  assert.match(html, /selectedRegistrationPhone\(\)/);
  assert.match(html, /countrySelectMarkup\(\)/);
  assert.match(html, /autocomplete="tel-national"/);
});
