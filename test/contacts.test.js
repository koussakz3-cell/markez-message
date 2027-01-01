'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');

test('contact discovery endpoints are authenticated and mounted', () => {
  const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  const routes = fs.readFileSync(path.join(root, 'contacts.js'), 'utf8');
  for (const route of ['/lookup', '/suggest', '/discover', '/visible', '/prefs', '/block', '/report']) {
    assert.ok(routes.includes(`router.get('${route}'`) || routes.includes(`router.post('${route}'`), route);
  }
  assert.ok(routes.includes('requireAuth'));
  assert.ok(routes.includes('hide_presence=EXCLUDED.hide_presence'));
  assert.doesNotMatch(routes, /hide_typing/);
  assert.ok(app.includes("app.use('/api', contactRoutes)"));
});

test('contact lookup, suggestions and discovery return the active profile photo', () => {
  const routes = fs.readFileSync(path.join(root, 'contacts.js'), 'utf8');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.equal((routes.match(/AS photo/g) || []).length, 3);
  assert.equal((routes.match(/FROM profile_avatars WHERE profile_id=a.active_profile_id/g) || []).length, 3);
  assert.ok(html.includes('photo:j.photo'));
  assert.ok(html.includes('photo:r.photo'));
  assert.ok(html.includes('photo:x.photo||null'));
  assert.ok(html.includes('avatar({name:x.name,photo:x.photo}'));
});

test('contact privacy migration is additive and idempotent', () => {
  const sql = fs.readFileSync(path.join(root, 'migrations', '007_contacts_privacy.sql'), 'utf8');
  assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS account_preferences'));
  assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS contact_blocks'));
  assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS abuse_reports'));
  assert.doesNotMatch(sql, /DROP TABLE|TRUNCATE|DELETE FROM/i);
  const runner = fs.readFileSync(path.join(root, 'scripts', 'migrate.js'), 'utf8');
  assert.ok(runner.includes("'007_contacts_privacy.sql'"));
});

test('frontend contact endpoints remain compatible', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  for (const endpoint of ['/api/lookup?phone=', '/api/suggest?q=', '/api/discover', '/api/visible', '/api/prefs', '/api/block', '/api/report']) {
    assert.ok(html.includes(endpoint), endpoint);
  }
});
