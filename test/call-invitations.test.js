'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('incoming calls are persisted with strict caller and recipient profile ownership', () => {
  const migration = read('migrations/020_call_invitations.sql');
  const realtime = read('realtime.js');
  const route = read('call-invitations.js');
  const runner = read('scripts/migrate.js');
  assert.match(migration, /CREATE TABLE IF NOT EXISTS call_invitations/);
  assert.match(migration, /caller_profile_id, caller_user_id/);
  assert.match(migration, /recipient_profile_id, recipient_user_id/);
  assert.match(realtime, /INSERT INTO call_invitations/);
  assert.match(realtime, /notifyCallInvitation/);
  assert.match(route, /router\.get\('\/pending', requireAuth/);
  assert.match(route, /router\.get\('\/history', requireAuth/);
  assert.match(route, /recipient_profile_id=me\.active_profile_id/);
  assert.match(runner, /020_call_invitations\.sql/);
});

test('incoming call push is generic and opens app for pending invitation recovery', () => {
  const push = read('push.js');
  const worker = read('sw.js');
  const html = read('index.html');
  assert.match(push, /BitChat · MARKEZ MESSAGE/);
  assert.match(push, /notifyCallInvitation/);
  assert.match(worker, /notificationclick/);
  assert.match(html, /loadPendingCalls\(\)/);
  assert.match(html, /\/api\/call-invitations\/pending/);
  assert.match(html, /function acceptCall\(s\)/);
  assert.match(html, /status:"declined"/);
});


test('call history includes both incoming and outgoing calls for the active profile', () => {
  const route = read('call-invitations.js');
  const html = read('index.html');
  assert.match(route, /CASE WHEN i\.caller_user_id=\$1 THEN 'outgoing' ELSE 'incoming' END AS direction/);
  assert.match(route, /i\.caller_profile_id=me\.active_profile_id/);
  assert.match(route, /i\.recipient_profile_id=me\.active_profile_id/);
  assert.match(html, /function renderCalls\(a\)/);
  assert.match(html, /\/api\/call-invitations\/history/);
  assert.match(html, /data-ref-view="calls"/);
  assert.match(html, /data-ref-view="calls"/);
  assert.match(html, /<svg class="nav-phone"/);
  assert.match(html, /function referenceQuickNav\\(active\\)/);
  assert.match(html, /function referenceQuickNav\\(active\\)/);
});


test('call signal lifecycle maps answer, busy and end to valid invitation states', () => {
  const realtime = read('realtime.js');
  assert.match(realtime, /signal\.type === 'answer'[\s\S]*?\? 'accepted'[\s\S]*?: signal\.type === 'busy' \? 'declined' : 'cancelled'/);
});

test('incoming call invitations and realtime signals include the caller profile photo', () => {
  const route = read('call-invitations.js');
  const realtime = read('realtime.js');
  assert.ok(route.includes('LEFT JOIN profile_avatars av ON av.profile_id=i.caller_profile_id'));
  assert.ok(route.includes('avatar: row.avatar'));
  assert.ok(realtime.includes('avatar: participants.rows[0].sender_avatar'));
  assert.ok(realtime.includes('LEFT JOIN profile_avatars avatar ON avatar.profile_id=mine.active_profile_id'));
});
