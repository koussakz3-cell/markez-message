'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const route = fs.readFileSync(path.join(root, 'profiles.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const migration = fs.readFileSync(path.join(root, 'migrations', '013_profile_avatars.sql'), 'utf8');
const activeMigration = fs.readFileSync(path.join(root, 'migrations', '014_active_profile.sql'), 'utf8');
const runner = fs.readFileSync(path.join(root, 'scripts', 'migrate.js'), 'utf8');
test('profile API is authenticated and only reads profiles owned by the account', () => {
  assert.match(route, /router\.get\('\/', requireAuth/);
  assert.match(route, /WHERE p\.account_id=\$1/);
  assert.match(route, /WHERE id=\$1 AND account_id=\$2/);
});
test('profile creation, update and deletion enforce the three-profile model', () => {
  assert.match(route, /router\.post\('\/', requireAuth/);
  assert.match(route, /PROFILE_LIMIT_REACHED/);
  assert.match(route, /LAST_PROFILE_REQUIRED/);
  assert.match(route, /PROFILE_IN_USE/);

  assert.match(route, /router\.patch\('\/:id', requireAuth/);
  assert.match(route, /router\.delete\('\/:id', requireAuth/);
});
test('avatars are stored per profile with a bounded image size and safe content types', () => {
  assert.match(migration, /profile_id UUID PRIMARY KEY REFERENCES profiles\(id\) ON DELETE CASCADE/);
  assert.match(migration, /octet_length\(image_data\) BETWEEN 1 AND 300000/);
  assert.match(route, /image\/jpeg.*image\/png.*image\/webp/);
  assert.match(route, /AVATAR_CONTENT_TYPE_MISMATCH/);
  assert.match(route, /isJpeg.*isPng.*isWebp/s);
});
test('profile management UI supports create, rename, avatar update and delete', () => {
  for (const part of ['/api/profiles', 'data-rename=', 'data-avatar=', 'data-delete=', 'Photo synchronisée']) assert.ok(html.includes(part), part);
});
test('profile avatar migration is included in deployment migration runner', () => {
  assert.ok(runner.includes("'013_profile_avatars.sql'"));
});

test('profile deletion locks the account before counting profiles', () => {
  const deleteStart = route.indexOf("router.delete('/:id', requireAuth");
  const deleteRoute = route.slice(deleteStart);
  const accountLock = deleteRoute.indexOf("SELECT id FROM accounts WHERE id=$1 FOR UPDATE");
  const profileLock = deleteRoute.indexOf("SELECT id FROM profiles WHERE id=$1 AND account_id=$2 FOR UPDATE");
  const countProfiles = deleteRoute.indexOf("SELECT count(*)::int AS total FROM profiles WHERE account_id=$1");
  assert.ok(accountLock >= 0, 'account row must be locked');
  assert.ok(profileLock > accountLock, 'account lock must precede profile lock');
  assert.ok(countProfiles > profileLock, 'profile count must happen after locks');
});

test('active profile selection is authenticated and restricted to profiles owned by the account', () => {
  assert.match(route, /router\.post\('\/active', requireAuth/);
  assert.match(route, /p\.account_id=a\.id/);
  assert.match(route, /active_profile_id=p\.id/);
  assert.match(activeMigration, /ADD COLUMN IF NOT EXISTS active_profile_id UUID/);
  assert.match(activeMigration, /FOREIGN KEY \(active_profile_id\) REFERENCES profiles\(id\)/);
  assert.match(runner, /'014_active_profile\.sql'/);
  assert.match(html, /data-active=/);
  assert.match(html, /\/api\/profiles\/active/);
  assert.match(html, /Les conversations et messages privés sont associés au profil actif/);
});

test('conversation and message isolation migrations are registered', () => {
  const conversationMigration = fs.readFileSync(path.join(root, 'migrations', '015_profile_conversation_isolation.sql'), 'utf8');
  const hiddenMigration = fs.readFileSync(path.join(root, 'migrations', '016_profile_hidden_conversations.sql'), 'utf8');
  assert.match(conversationMigration, /conversation_members ADD COLUMN IF NOT EXISTS profile_id UUID/);
  assert.match(conversationMigration, /messages ADD COLUMN IF NOT EXISTS profile_id UUID/);
  assert.match(conversationMigration, /FOREIGN KEY \(profile_id,user_id\) REFERENCES profiles\(id,account_id\)/);
  assert.match(hiddenMigration, /hidden_conversations ADD COLUMN IF NOT EXISTS profile_id UUID/);
  assert.match(runner, /'015_profile_conversation_isolation\.sql'/);
  assert.match(runner, /'016_profile_hidden_conversations\.sql'/);
});

test('profile photo and name updates notify the other participants in shared conversations', () => {
  assert.ok(route.includes("emit('profile:updated')"));
  assert.ok(route.includes('SELECT DISTINCT peer.active_profile_id AS profile_id'));
  assert.ok(html.includes("ES.on('profile:updated'"));
  assert.ok(html.includes('if(x.other_avatar)c.photo=x.other_avatar'));
});

test('profile changes notify the currently active profile of each other account in shared chats', () => {
  assert.match(route, /SELECT DISTINCT peer\.active_profile_id AS profile_id/);
  assert.match(route, /JOIN accounts peer ON peer\.id=cm\.user_id AND peer\.status='active'/);
  assert.match(route, /mine\.user_id=\$2 AND cm\.user_id<>\$2/);
  assert.match(route, /emit\('profile:updated'\)/);
});

test('photo selected on first signup is uploaded to the authenticated active profile', () => {
  assert.match(html, /function syncProfileAvatar\\(photoData\\)/);
  assert.match(html, /newlyRegistered&&tmpPhoto\\?syncProfileAvatar\\(tmpPhoto\\)/);
  assert.match(html, /api\\("\\/api\\/profiles\\/"\\+encodeURIComponent\\(p\\.id\\),\\{method:"PATCH",body:\\{avatar:/);
});
