'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const route = fs.readFileSync(path.join(__dirname, '..', 'hidden-conversations.js'), 'utf8');
const migration = fs.readFileSync(path.join(__dirname, '..', 'migrations', '012_hidden_conversations.sql'), 'utf8');
test('hidden discussions load from the server after conversation sync', () => { assert.match(html, /function syncHiddenConversations\(\)/); assert.match(html, /return syncHiddenConversations\(\)/); });
test('hide and restore actions persist per authenticated conversation', () => { assert.match(html, /\/api\/hidden-conversations\/.*method:"PUT"/); assert.match(html, /body:\{hidden:next\}/); });
test('hidden conversation API checks membership and scopes rows to the authenticated account', () => { assert.match(route, /h\.user_id=\$1/); assert.match(route, /cm\.conversation_id=\$1 AND cm\.user_id=\$2/); assert.match(route, /active_profile_id=h\.profile_id/); assert.match(route, /NOT_CONVERSATION_MEMBER/); });
test('hidden conversation migration is additive and unique per account and conversation', () => { assert.match(migration, /PRIMARY KEY \(user_id, conversation_id\)/); assert.match(migration, /ON DELETE CASCADE/); });

test('hidden conversation state is keyed by the active profile', () => {
 const migration = fs.readFileSync(path.join(__dirname, '..', 'migrations', '016_profile_hidden_conversations.sql'), 'utf8');
 assert.match(migration, /profile_id UUID/);
 assert.match(migration, /PRIMARY KEY\(user_id,profile_id,conversation_id\)/);
 assert.match(route, /hidden_conversations\(user_id,profile_id,conversation_id\)/);
});
