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
  assert.match(routes, /mine_member\.profile_id=\$3/);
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

test('la migration 021 prépare les métadonnées des statuts photo et vidéo sans stocker les fichiers dans PostgreSQL', () => {
  const migration = fs.readFileSync(path.join(root, 'migrations', '021_status_media_metadata.sql'), 'utf8');
  const runner = fs.readFileSync(path.join(root, 'scripts', 'migrate.js'), 'utf8');
  const workflow = fs.readFileSync(path.join(root, '.github', 'workflows', 'tests.yml'), 'utf8');
  assert.match(migration, /media_kind TEXT/);
  assert.match(migration, /media_mime TEXT/);
  assert.match(migration, /media_size_bytes BIGINT/);
  assert.match(migration, /media_object_key TEXT/);
  assert.match(migration, /media_kind IN \('image', 'video'\)/);
  assert.match(migration, /104857600/);
  assert.match(migration, /CREATE UNIQUE INDEX IF NOT EXISTS statuses_media_object_key_uidx/);
  assert.match(runner, /021_status_media_metadata\.sql/);
  assert.match(workflow, /Apply migration 021 for photo and video status metadata/);
  assert.doesNotMatch(migration, /DROP TABLE|TRUNCATE|DELETE FROM/i);
});

test('les routes médias exigent authentification, stockage configuré et contrôles de destinataires', () => {
  const routes = fs.readFileSync(path.join(root, 'statuses.js'), 'utf8');
  const storage = fs.readFileSync(path.join(root, 'status-media-storage.js'), 'utf8');
  assert.match(routes, /router\.post\('\/media\/upload-url', requireAuth/);
  assert.match(routes, /router\.post\('\/media\/complete', requireAuth/);
  assert.match(routes, /router\.get\('\/:id\/media-url', requireAuth/);
  assert.match(routes, /STATUS_MEDIA_KEY_FORBIDDEN/);
  assert.match(routes, /STATUS_MEDIA_OBJECT_MISMATCH/);
  assert.match(routes, /validateRecipients/);
  assert.match(storage, /expiresIn: 300/);
  assert.match(storage, /expiresIn: 120/);
  assert.match(storage, /MAX_STATUS_MEDIA_BYTES = 100 \* 1024 \* 1024/);
  assert.match(storage, /image\/jpeg/);
  assert.match(storage, /video\/mp4/);
});

test('la purge des statuts expirés ne supprime pas la ligne si la suppression du média échoue', () => {
  const cleanup = fs.readFileSync(path.join(root, 'scripts', 'cleanup-status-media.js'), 'utf8');
  assert.match(cleanup, /WHERE expires_at <= now\(\)/);
  assert.match(cleanup, /catch \(error\)/);
  assert.match(cleanup, /continue;/);
  assert.match(cleanup, /DELETE FROM statuses WHERE id=\$1 AND expires_at <= now\(\)/);
  const setup = fs.readFileSync(path.join(root, 'STATUS_MEDIA_SETUP.md'), 'utf8');
  assert.match(setup, /STATUS_MEDIA_S3_ENDPOINT/);
  assert.match(setup, /npm run cleanup:statuses/);
});

test('les statuts médias exposent le MIME et le client permet de sélectionner, prévisualiser, publier et lire une photo ou vidéo', () => {
  const routes = fs.readFileSync(path.join(root, 'statuses.js'), 'utf8');
  const frontend = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.match(routes, /mime: result\.rows\[0\]\.media_mime/);
  assert.match(routes, /SELECT s\\.media_object_key, s\\.media_mime/);
  assert.match(frontend, /id="statusFile"/);
  assert.match(frontend, /accept="image\/jpeg,image\/png,image\/webp,image\/gif,video\/mp4,video\/webm,video\/quicktime"/);
  assert.match(frontend, /URL\.createObjectURL/);
  assert.match(frontend, /\/api\/statuses\/media\/upload-url/);
  assert.match(frontend, /\/api\/statuses\/media\/complete/);
  assert.match(frontend, /\/api\/statuses\/.*media-url/);
  assert.match(frontend, /el\.controls=true/);
  assert.match(frontend, /100\*1024\*1024/);
});
