'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');

test('les statuts sont authentifiés et leurs destinataires doivent être des contacts directs', () => {
  const routes = fs.readFileSync(path.join(root, 'statuses.js'), 'utf8');
  const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  assert.match(app, /app\.use\('\/api\/statuses', statusRoutes\)/);
  assert.ok(app.includes("app.use('/api/status', statusRoutes)"));
  const frontend = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.ok(frontend.includes('api("/api/statuses")'));
  assert.ok(frontend.includes('api("/api/status",'));
  assert.ok(frontend.includes('api("/api/status/delete",'));
  assert.match(routes, /router\.get\('\/', requireAuth/);
  assert.match(routes, /router\.post\('\/', requireAuth/);
  assert.match(routes, /c\.kind = 'direct'/);
  assert.match(routes, /mine_member\.profile_id = \$3/);
  assert.match(routes, /other_member\.profile_id=a\.active_profile_id/);
  assert.match(routes, /author_profile_id/);
  assert.match(routes, /recipient_profile_id/);
  assert.match(routes, /STATUS_RECIPIENT_NOT_ALLOWED/);
  assert.match(routes, /expires_at > now\(\)/);
});

test('un utilisateur ne peut supprimer que ses propres statuts', () => {
  const routes = fs.readFileSync(path.join(root, 'statuses.js'), 'utf8');
  assert.match(routes, /author_user_id = \$2/);
  assert.match(routes, /STATUS_NOT_FOUND/);
});

test('la migration des statuts est additive et limite leur durée à 24 heures par défaut', () => {
  const migration = fs.readFileSync(path.join(root, 'migrations', '006_statuses.sql'), 'utf8');
  assert.match(migration, /CREATE TABLE IF NOT EXISTS statuses/);
  assert.match(migration, /interval '24 hours'/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS status_recipients/);
  assert.doesNotMatch(migration, /DROP TABLE|TRUNCATE|DELETE FROM/i);
});

test('la migration 017 rattache les statuts et destinataires à leurs profils sans supprimer les anciennes données', () => {
  const migration = fs.readFileSync(path.join(root, 'migrations', '017_profile_scoped_statuses.sql'), 'utf8');
  const runner = fs.readFileSync(path.join(root, 'scripts', 'migrate.js'), 'utf8');
  const workflow = fs.readFileSync(path.join(root, '.github', 'workflows', 'tests.yml'), 'utf8');
  assert.match(migration, /ADD COLUMN IF NOT EXISTS author_profile_id UUID/);
  assert.match(migration, /ADD COLUMN IF NOT EXISTS recipient_profile_id UUID/);
  assert.match(migration, /FOREIGN KEY\(author_profile_id,author_user_id\) REFERENCES profiles\(id,account_id\)/);
  assert.match(migration, /FOREIGN KEY\(recipient_profile_id,recipient_user_id\) REFERENCES profiles\(id,account_id\)/);
  assert.match(runner, /017_profile_scoped_statuses\.sql/);
  assert.match(workflow, /migrations\/017_profile_scoped_statuses\.sql/);
  assert.doesNotMatch(migration, /DROP TABLE|TRUNCATE|DELETE FROM/i);
});
