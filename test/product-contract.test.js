'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

test('conserve l’identité de marque MARKEZ MESSAGE', () => {
  assert.match(html, /<title>MARKEZ MESSAGE<\\/title>/);
  assert.match(html, /--head:#071B3A/);
  assert.match(html, /--green:#00c896/);
  assert.match(html, /--bg:#071b25/);
  assert.match(html, /MESSAGE • CONNECT • SHARE/);
});

test('applique les quotas de stockage annoncés', () => {
  assert.match(html, /function limitBytes\\(\\)\\{return\\(\\(S\\.acc&&S\\.acc\\.plan==="premium"\\)\\?700:250\\)\\*1048576;\\}/);
  assert.match(html, /Limite : 250 Mo en gratuit, 700 Mo en Premium\\./);
});

test('les messages vocaux ne sont pas arrêtés par une minuterie de durée', () => {
  const recorderStart = html.indexOf('function recToggle()');
  assert.notEqual(recorderStart, -1, 'fonction recToggle présente');
  const nextFunction = html.indexOf('\nfunction ', recorderStart + 1);
  const recorder = html.slice(recorderStart, nextFunction === -1 ? undefined : nextFunction);
  assert.match(recorder, /new MediaRecorder/);
  assert.match(recorder, /mr\\.onstop/);
  assert.doesNotMatch(recorder, /setTimeout|180000|300000|3 minutes maximum|5 minutes maximum/);
  assert.match(recorder, /REC\\.stop\\(\\)/);
  assert.match(html, /function sendAtt\\(b,name,text\\)[\\s\\S]*?b\\.size>3000000/);
});
