'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const dockerfile = fs.readFileSync(path.join(root, 'Dockerfile'), 'utf8');
const entry = fs.readFileSync(path.join(root, 'scripts', 'start.js'), 'utf8');
const runner = fs.readFileSync(path.join(root, 'scripts', 'migrate.js'), 'utf8');
const database = fs.readFileSync(path.join(root, 'database.js'), 'utf8');
const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
const profiles = fs.readFileSync(path.join(root, 'profiles.js'), 'utf8');

test('SnapDeploy Docker startup uses guarded migrations and can start HTTP in limited mode', () => {
  assert.match(dockerfile, /CMD \["node", "scripts\/start\.js"\]/);
  assert.match(entry, /if \(process\.env\.DATABASE_URL\)/);
  assert.match(entry, /migration\.on\('exit', \(code, signal\)/);
  assert.match(entry, /code === 0/);
  assert.match(entry, /DATABASE_URL is not configured; starting MARKEZ MESSAGE in limited mode/);
  assert.match(entry, /require\('\.\.\/server'\)/);
  assert.match(server, /database connection lost or schema not ready; DB-backed features remain unavailable/);
  assert.match(server, /server\.listen\(PORT, HOST/);
  assert.doesNotMatch(server, /refusing limited-mode production startup/);
  assert.match(runner, /DATABASE_URL/);
});

test('database readiness checks both connectivity and registration-critical schema', () => {
  for (const table of ['accounts', 'profiles', 'refresh_sessions', 'app_schema_migrations']) {
    assert.ok(database.includes("'" + table + "'"), 'missing required table check: ' + table);
  }
  assert.match(database, /to_regclass/);
  assert.match(database, /information_schema\.columns/);
  assert.match(database, /DATABASE_SCHEMA_NOT_READY/);
  assert.doesNotMatch(database, /phone_verification_challenges/);
});

test('migration runner records checksums and applies each schema change transactionally', () => {
  assert.match(runner, /app_schema_migrations/);
  assert.match(runner, /createHash\('sha256'\)/);
  assert.match(runner, /pg_advisory_lock/);
  assert.match(runner, /SELECT checksum FROM app_schema_migrations/);
  assert.match(runner, /INSERT INTO app_schema_migrations/);
  assert.match(runner, /await client\.query\('BEGIN'\)/);
  assert.match(runner, /await client\.query\('COMMIT'\)/);
  assert.match(runner, /await client\.query\('ROLLBACK'\)/);
  assert.ok(runner.includes("'025_phone_verification.sql'"));
  assert.match(runner, /stripOuterTransaction/);
});

test('profile name and avatar changes share one locked database transaction', () => {
  const start = profiles.indexOf("router.patch('/:id', requireAuth");
  const end = profiles.indexOf("router.delete('/:id', requireAuth", start);
  assert.ok(start >= 0 && end > start, 'profile PATCH route must exist');
  const patch = profiles.slice(start, end);
  assert.match(patch, /SELECT id FROM profiles WHERE id=\$1 AND account_id=\$2 FOR UPDATE/);
  assert.match(patch, /await client\.query\('BEGIN'\)/);
  assert.match(patch, /await client\.query\('COMMIT'\)/);
  assert.match(patch, /await client\.query\('ROLLBACK'\)/);
  assert.match(patch, /INSERT INTO profile_avatars/);
  assert.match(patch, /UPDATE profiles SET display_name/);
  assert.ok(patch.indexOf("await client.query('COMMIT')") < patch.indexOf("emit('profile:updated')"),
    'realtime updates must be emitted only after commit');
});
