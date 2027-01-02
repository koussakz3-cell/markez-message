'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

test('first-run registration prevents duplicate submissions and always restores its button', () => {
  const start = html.indexOf('if(first&&$("okc"))');
  const end = html.indexOf('$("file").onchange=', start);
  const block = html.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.match(block, /button\.disabled=true/);
  assert.match(block, /ACCOUNT_ALREADY_EXISTS/);
  assert.match(block, /apiMessage\(j\.error\)/);
  assert.match(block, /finally\(function\(\)/);
  assert.match(block, /button\.disabled=false/);
});

test('account registration and login validate input and reject incomplete session responses', () => {
  const start = html.indexOf('function renderAcct');
  const end = html.indexOf('function limitBytes', start);
  const block = html.slice(start, end);
  assert.match(block, /isRegister&&password\.length<8/);
  assert.match(block, /buttons\.forEach\(function\(b\)\{if\(b\)b\.disabled=true/);
  assert.match(block, /if\(!j\.token\|\|!j\.refreshToken\)/);
  assert.match(block, /Compte créé et connecté/);
  assert.match(block, /finally\(function\(\)/);
});

test('message queue sends up to three different conversations concurrently while preserving order within each conversation', () => {
  assert.match(html, /function flush\(\)\{var contacts=S\.contacts\.slice\(\),next=0;function worker\(\)/);
  assert.match(html, /Promise\.all\(\[worker\(\),worker\(\),worker\(\)\]\)/);
  assert.match(html, /var c=contacts\[next\+\+\],list=\(S\.msgs\[c\.id\]\|\|\[\]\)\.slice\(\),chain=Promise\.resolve\(\)/);
});

test('each message can only be submitted once at a time and returns to retryable state after a failed request', () => {
  assert.match(html, /function sendOne\(c,m\)[\s\S]*?m\._sending\)return Promise\.resolve\(\)/);
  assert.match(html, /m\._sending=true/);
  assert.match(html, /finally\(function\(\)\{m\._sending=false;\}\)/);
});

test('registration shows a country flag and calling code selector in both registration forms', () => {
  assert.match(html, /function countrySelectMarkup\(\)/);
  assert.match(html, /🇨🇲 Cameroun \(\+237\)/);
  assert.match(html, /🇫🇷 France \(\+33\)/);
  assert.match(html, /🇺🇸 États-Unis \(\+1\)/);
  assert.match(html, /selectedRegistrationPhone\(\)/);
  assert.match(html, /countrySelectMarkup\(\)/);
  assert.match(html, /autocomplete="tel-national"/);
});
