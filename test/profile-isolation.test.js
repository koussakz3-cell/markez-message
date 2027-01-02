'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('conversation listing and creation are scoped to the selected profile', () => {
  const route = read('conversations.js');
  assert.match(route, /mine\.profile_id = current_account\.active_profile_id/);
  assert.match(route, /a\.profile_id=\$3/);
  assert.match(route, /b\.profile_id=\$4/);
  assert.match(route, /conversation_members \(conversation_id,user_id,profile_id/);
  assert.match(route, /profile_id=\$3/);
  assert.match(route, /directLockKey/);
  const migration = read('migrations/015_profile_conversation_isolation.sql');
  assert.match(migration, /conversation_members_conversation_user_unique/);

  assert.match(route, /sort\(\(left, right\) => left\[0\]\.localeCompare\(right\[0\]\)\)/);
});

test('messages require active-profile membership and persist the sender profile', () => {
  const route = read('messages.js');
  assert.ok(messages.includes('SELECT active_profile_id, premium_until FROM accounts WHERE id=$1 FOR SHARE'));
  assert.match(route, /profile_id=\$3 LIMIT 1/);
  assert.match(route, /INSERT INTO messages \(conversation_id, sender_user_id, profile_id/);
  assert.match(route, /old\.profile_id !== activeProfileId/);
  assert.match(route, /a\.active_profile_id=cm\.profile_id/);
});

test('realtime, push and update sync use active-profile membership', () => {
  const realtime = read('realtime.js');
  const push = read('push.js');
  const updates = read('updates.js');
  assert.match(realtime, /mine_member\.profile_id = mine\.active_profile_id/);
  assert.match(realtime, /a\.active_profile_id=cm\.profile_id/);
  assert.match(push, /cm\.profile_id = \(SELECT active_profile_id FROM accounts WHERE id=ps\.account_id\)/);
  assert.match(updates, /current_account\.active_profile_id = mine\.profile_id/);
});

test('hidden discussions and contact discovery use profile-scoped memberships', () => {
  const hidden = read('hidden-conversations.js');
  const contacts = read('contacts.js');
  const presence = read('presence.js');
  const statuses = read('statuses.js');
  assert.match(hidden, /active_profile_id=h\.profile_id/);
  assert.match(contacts, /mine\.profile_id=\(SELECT active_profile_id FROM accounts WHERE id=\$2\)/);
  assert.match(contacts, /other\.profile_id=a\.active_profile_id/);
  assert.match(presence, /mine\.active_profile_id=mine_member\.profile_id/);
  assert.match(presence, /other\.active_profile_id=other_member\.profile_id/);
  assert.match(statuses, /author_profile_id/);
  assert.match(statuses, /recipient_profile_id/);
  assert.match(statuses, /mine_member\.profile_id=\$3/);

});

test('profile switch refreshes all connected devices and closes stale realtime rooms', () => {
  const html = read('index.html');
  const profiles = read('profiles.js');
  assert.match(html, /api\("\/api\/profiles\/active"[\s\S]*?location\.reload\(\)/);
  assert.match(html, /ES\.on\('profile:changed',function\(\)\{location\.reload\(\);\}\)/);
  assert.match(profiles, /realtime\.to\('user:' \+ req\.user\.id\)\.emit\('profile:changed'\)/);
});
