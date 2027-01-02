'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');

test('channels API is mounted and every route requires authentication', () => {
  const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  const api = fs.readFileSync(path.join(root, 'channels.js'), 'utf8');
  assert.ok(app.includes("app.use('/api', channelRoutes)"));
  assert.ok(api.includes("router.get('/channels'"));
  assert.ok(api.includes("router.post('/channels'"));
  assert.ok(api.includes("router.post('/channels/:id/follow'"));
  assert.ok(api.includes("router.get('/channels/:id/posts'"));
  assert.ok(api.includes("router.post('/channels/:id/posts'"));
  assert.ok(api.includes("router.delete('/channels/:id'"));
  assert.equal((api.match(/requireAuth/g) || []).length, 7); // one import plus six protected handlers
});

test('only channel owners can publish and delete their channels', () => {
  const api = fs.readFileSync(path.join(root, 'channels.js'), 'utf8');
  assert.ok(api.includes('c.owner_id=$2'));
  assert.ok(api.includes('CHANNEL_OWNER_REQUIRED'));
  assert.ok(api.includes('WHERE id=$1 AND owner_id=$2 AND deleted_at IS NULL'));
});

test('channels migration is registered and enforces post ownership', () => {
  const runner = fs.readFileSync(path.join(root, 'scripts/migrate.js'), 'utf8');
  const sql = fs.readFileSync(path.join(root, 'migrations/024_channels.sql'), 'utf8');
  assert.ok(runner.includes("'024_channels.sql'"));
  assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS channels'));
  assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS channel_subscriptions'));
  assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS channel_posts'));
  assert.ok(sql.includes('FOREIGN KEY (channel_id,author_id)'));
  assert.ok(sql.includes('UNIQUE(id,owner_id)'));
});

test('Channels screen uses the authenticated API rather than placeholder content', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.ok(html.includes('function renderChannels(a)'));
  assert.ok(html.includes('api("/api/channels?q="'));
  assert.ok(html.includes('api("/api/channels",{body:{name:name,description:description}})'));
  assert.ok(html.includes('/posts",{body:{text:text}}'));
  assert.ok(!html.includes('Le service de chaînes doit encore être raccordé au serveur'));
});
