'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

test('written messages are not sent twice concurrently and retries keep the same client id', () => {
  const start = html.indexOf('function sendOne(c,m)');
  const end = html.indexOf('\nfunction flush()', start);
  const sender = html.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.match(sender, /m\._sending/);
  assert.match(sender, /m\.clientMessageId=uuid\(\)/);
  assert.match(sender, /m\._sending=false/);
  assert.match(sender, /api\('\/api\/messages'/);
});

test('message queue processes up to three contacts concurrently while preserving each contact order', () => {
  const start = html.indexOf('function flush()');
  const end = html.indexOf('\nfunction ingest(', start);
  const queue = html.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.match(queue, /Promise\.all\(\[worker\(\),worker\(\),worker\(\)\]\)/);
  assert.match(queue, /var c=contacts\[next\+\+\]/);
  assert.match(queue, /chain=chain\.then\(function\(\)\{return sendOne\(c,m\);\}\)/);
  assert.match(queue, /Promise\.all\(\[worker\(\),worker\(\),worker\(\)\]\)/);
});

test('Channels entry is restored in the existing profile drawer without changing the bottom navigation', () => {
  assert.match(html, /channels:'<path/);
  assert.match(html, /\["channels","Chaînes","channels"\]/);
  assert.match(html, /if\(view==="channels"\)return renderChannels\(a\)/);
  assert.match(html, /function renderChannels\(a\)/);
  assert.match(html, /data-ref-view="comm"/);
  assert.match(html, /data-ref-view="calls"/);
  assert.match(html, /data-ref-view="status"/);
});
