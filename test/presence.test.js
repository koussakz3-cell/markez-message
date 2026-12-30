'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');

test('la présence HTTP exige une session et limite les informations aux contacts directs', () => {
  const presence = fs.readFileSync(path.join(root, 'presence.js'), 'utf8');
  const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  assert.match(app, /app\.use\('\/api\/presence', presenceRoutes\)/);
  assert.match(presence, /router\.get\('\/', requireAuth/);
  assert.match(presence, /c\.kind = 'direct'/);
  assert.match(presence, /mine_member\.user_id = \$1 AND other\.phone_e164 = \$2/);
  assert.match(presence, /sockets\.size > 0/);
  assert.doesNotMatch(presence, /last_seen|updated_at/);
});

test('la présence ne révèle pas le statut d’un numéro sans conversation directe', () => {
  const presence = fs.readFileSync(path.join(root, 'presence.js'), 'utf8');
  assert.match(presence, /CONTACT_NOT_FOUND/);
  assert.match(presence, /INVALID_PHONE/);
  assert.match(presence, /DATABASE_UNAVAILABLE/);
});
