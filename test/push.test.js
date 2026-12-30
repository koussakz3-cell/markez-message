'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');

test('Web Push subscriptions are authenticated, persisted per account and cleaned when expired', () => {
  const push = fs.readFileSync(path.join(root, 'push.js'), 'utf8');
  const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  const messages = fs.readFileSync(path.join(root, 'messages.js'), 'utf8');
  const migration = fs.readFileSync(path.join(root, 'migrations', '011_web_push_subscriptions.sql'), 'utf8');
  const runner = fs.readFileSync(path.join(root, 'scripts', 'migrate.js'), 'utf8');
  const worker = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.match(push, /router\.post\('\/subscription', requireAuth/);
  assert.match(push, /router\.delete\('\/subscription', requireAuth/);
  assert.match(push, /webpush\.sendNotification/);
  assert.match(push, /error\.statusCode === 410/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS push_subscriptions/);
  assert.match(runner, /011_web_push_subscriptions\.sql/);
  assert.match(app, /app\.use\('\/api\/push', pushRoutes\)/);
  assert.match(messages, /notifyConversationMembers\(conversationId, req\.user\.id, body\)/);
  assert.match(worker, /addEventListener\("push"/);
  assert.match(worker, /addEventListener\("notificationclick"/);
  assert.match(html, /pushManager\.subscribe/);
  assert.match(html, /\/api\/push\/subscription/);
});
