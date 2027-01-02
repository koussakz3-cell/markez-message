'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

test('conserve l’identité de marque MARKEZ MESSAGE', () => {
  assert.match(html, /<title>MARKEZ MESSAGE<\/title>/);
  assert.match(html, /--head:#071B3A/);
  assert.match(html, /--green:#00c896/);
  assert.match(html, /--bg:#071b25/);
  assert.match(html, /MESSAGE • CONNECT • SHARE/);
});

test('applique les quotas de stockage annoncés', () => {
  assert.match(html, /function hasPremiumAccess\(\)/);
  assert.match(html, /S\.acc\.plan===\"creator\"/);
  assert.match(html, /function limitBytes\(\)\{return\(hasPremiumAccess\(\)\?700:250\)\*1048576;\}/);
  assert.match(html, /Limite : 250 Mo en gratuit, 700 Mo en Premium\./);
});

test('les messages vocaux ne sont pas arrêtés par une minuterie de durée', () => {
  const recorderStart = html.indexOf('function recToggle()');
  assert.notEqual(recorderStart, -1, 'fonction recToggle présente');
  const nextFunction = html.indexOf('\nfunction ', recorderStart + 1);
  const recorder = html.slice(recorderStart, nextFunction === -1 ? undefined : nextFunction);
  assert.match(recorder, /new MediaRecorder/);
  assert.match(recorder, /mr\.onstop/);
  assert.doesNotMatch(recorder, /setTimeout|180000|300000|3 minutes maximum|5 minutes maximum/);
  assert.match(recorder, /REC\.stop\(\)/);
  assert.match(html, /function sendAtt\(b,name,text\)[\s\S]*?b\.size>3000000/);
});

test('n’expose plus la fonctionnalité de connexion mémorisée', () => {
  assert.doesNotMatch(html, /connexion mémorisée/i);
});

test('le backend exige une appartenance à la conversation', () => {
  const schema = fs.readFileSync(path.join(root, 'schema.sql'), 'utf8');
  const messages = fs.readFileSync(path.join(root, 'messages.js'), 'utf8');
  assert.match(schema, /CREATE TABLE IF NOT EXISTS conversation_members/);
  assert.match(messages, /FROM conversation_members/);
  assert.match(messages, /NOT_CONVERSATION_MEMBER/);
});

test('le sujet du JWT doit être un UUID', () => {
  const auth = fs.readFileSync(path.join(root, 'require-auth.js'), 'utf8');
  assert.match(auth, /NOT a string|typeof payload\.sub/);
  assert.match(auth, /INVALID_TOKEN/);
});

test('refuse la réutilisation d’un identifiant client avec un contenu différent', () => {
  const messages = fs.readFileSync(path.join(root, 'messages.js'), 'utf8');
  assert.match(messages, /WHERE sender_user_id = \$1 AND client_message_id = \$2 FOR UPDATE/);
  assert.match(messages, /old\.conversation_id !== conversationId \|\| old\.profile_id !== activeProfileId \|\| old\.body !== body \|\| !sameAttachment/);
  assert.match(messages, /CLIENT_MESSAGE_ID_CONFLICT/);
});

test('les instructions d’installation pointent vers les vrais fichiers', () => {
  const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
  assert.ok(fs.existsSync(path.join(root, '.env.example')));
  assert.ok(fs.existsSync(path.join(root, 'schema.sql')));
  assert.match(readme, /\.env\.example/);
  assert.match(readme, /schema\.sql.*situé à la racine/);
  assert.doesNotMatch(readme, /database\/schema\.sql/);
});

test('le modèle de configuration ne contient aucun secret réel', () => {
  const env = fs.readFileSync(path.join(root, '.env.example'), 'utf8');
  assert.match(env, /^JWT_PRIVATE_KEY=$/m);
  assert.match(env, /^JWT_PUBLIC_KEY=$/m);
  assert.match(env, /^JWT_ISSUER=markez-message$/m);
  assert.match(env, /^JWT_AUDIENCE=markez-message-app$/m);
  assert.match(env, /^DATABASE_URL=postgresql:\/\/UTILISATEUR:MOT_DE_PASSE@HOTE:/m);
});

test('la politique CORS autorise les origines configurées et les clients sans Origin', () => {
  const { getAllowedOrigins, isOriginAllowed } = require('../cors-policy');
  assert.deepEqual(getAllowedOrigins('https://app.example, http://localhost:3000 ,'), [
    'https://app.example',
    'http://localhost:3000'
  ]);
  const allowed = getAllowedOrigins('https://app.example,http://localhost:3000');
  assert.equal(isOriginAllowed('https://app.example', allowed), true);
  assert.equal(isOriginAllowed('http://localhost:3000', allowed), true);
  assert.equal(isOriginAllowed(undefined, allowed), true);
  assert.equal(isOriginAllowed('https://untrusted.example', allowed), false);
});

test('HTTP et Socket.IO partagent la même politique CORS', () => {
  const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  const realtime = fs.readFileSync(path.join(root, 'realtime.js'), 'utf8');
  assert.match(app, /cors\(createCorsOptions\(\)\)/);
  assert.match(realtime, /cors: createCorsOptions\(\)/);
});


test('une origine CORS interdite reçoit un refus explicite', () => {
  const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  assert.match(app, /err\.message === 'ORIGIN_NOT_ALLOWED'/);
  assert.match(app, /res\.status\(403\)\.json\(\{ error: 'CORS_ORIGIN_FORBIDDEN' \}\)/);
});


test('documente les incompatibilités actuelles sans simuler une API fonctionnelle', () => {
  const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  const messages = fs.readFileSync(path.join(root, 'messages.js'), 'utf8');
  const audit = fs.readFileSync(path.join(root, 'AUDIT_BACKEND.md'), 'utf8');
  assert.match(app, /app\.use\('\/api\/messages', messageRoutes\)/);
  assert.doesNotMatch(app, /app\.use\('\/api\/send'/);
  assert.match(messages, /conversationId: z\.string\(\)\.uuid\(\)/);
  assert.match(messages, /clientMessageId: z\.string\(\)\.uuid\(\)/);
  assert.match(messages, /body: z\.string\(\)\.trim\(\)\.min\(1\)\.max\(4000\)/);
  assert.match(audit, /incompatibilité confirmée/i);
  assert.match(audit, /POST \/api\/register/);
  assert.match(audit, /POST \/api\/login/);
});


test('le schéma SQL conserve les contraintes de base des messages et des membres', () => {
  const schema = fs.readFileSync(path.join(root, 'schema.sql'), 'utf8');
  assert.match(schema, /CREATE TABLE IF NOT EXISTS messages/);
  assert.match(schema, /UNIQUE \(sender_user_id, client_message_id\)/);
  assert.match(schema, /'accepted_by_server', 'delivered', 'read'/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS conversation_members/);
  assert.match(schema, /PRIMARY KEY \(conversation_id, user_id\)/);
  assert.match(schema, /CHECK \(role IN \('member', 'admin'\)\)/);
  assert.match(schema, /messages_conversation_created_idx/);
});

test('la procédure de migration interdit les opérations destructives improvisées', () => {
  const runbook = fs.readFileSync(path.join(root, 'MIGRATION_RUNBOOK.md'), 'utf8');
  assert.match(runbook, /base jetable/);
  assert.match(runbook, /sauvegarde[\s\S]*restaur/i);
  assert.match(runbook, /aucune commande de migration n'est exécutée/i);
  assert.match(runbook, /validation humaine requise/i);
  assert.match(runbook, /sans supprimer les tables existantes/i);
  assert.match(runbook, /aucune migration versionnée n'a été appliquée/i);
});

test('la conception des comptes ne se présente pas comme une migration exécutée', () => {
  const design = fs.readFileSync(path.join(root, 'ACCOUNT_CONVERSATION_DESIGN.md'), 'utf8');
  assert.match(design, /aucune migration distante/i);
  assert.match(design, /maximum produit de trois profils/);
  assert.match(design, /jetons d'actualisation sont aléatoires, stockés uniquement sous forme de hachage/i);
  assert.match(design, /Aucune migration distante/i);
});

test('le schéma définit les fondations comptes, profils, conversations et sessions', () => {
  const schema = fs.readFileSync(path.join(root, 'schema.sql'), 'utf8');
  assert.match(schema, /CREATE TABLE IF NOT EXISTS accounts/);
  assert.match(schema, /phone_e164 TEXT NOT NULL UNIQUE/);
  assert.match(schema, /password_hash TEXT NOT NULL/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS profiles/);
  assert.match(schema, /CREATE OR REPLACE FUNCTION enforce_max_three_profiles/);
  assert.match(schema, /CREATE TRIGGER profiles_max_three/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS conversations/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS refresh_sessions/);
  assert.match(schema, /refresh_token_hash TEXT NOT NULL UNIQUE/);
  assert.doesNotMatch(schema, /refresh_token TEXT NOT NULL/i);
});

test('la migration 001 est additive et contient les fondations de comptes', () => {
  const migration = fs.readFileSync(
    path.join(root, 'migrations', '001_core_accounts_conversations.sql'),
    'utf8'
  );
  assert.match(migration, /BEGIN;/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS accounts/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS profiles/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS conversations/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS refresh_sessions/);
  assert.match(migration, /CREATE TRIGGER profiles_max_three/);
  assert.match(migration, /COMMIT;\s*$/);
  assert.doesNotMatch(migration, /DROP TABLE|TRUNCATE|DELETE FROM/i);
});


test('les routes de compte existent et ne stockent pas les jetons de renouvellement en clair', () => {
  const auth = fs.readFileSync(path.join(root, 'auth.js'), 'utf8');
  const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  assert.ok(app.includes("app.use('/api', authRoutes)"));
  assert.ok(auth.includes("router.post('/register'"));
  assert.ok(auth.includes("router.post('/login'"));
  assert.ok(auth.includes("router.post('/refresh'"));
  assert.ok(auth.includes("router.post('/logout'"));
  assert.ok(auth.includes('refresh_token_hash'));
  assert.ok(auth.includes('crypto.randomBytes(48)'));
  assert.ok(auth.includes('scrypt'));
  assert.doesNotMatch(auth, /INSERT INTO refresh_sessions[^;]*refresh_token\s*[,)]/i);
});

test('les sessions frontend conservent et renouvellent le jeton de renouvellement', () => {
  assert.ok(html.includes('refreshTokenMemory=j.refreshToken'));
  assert.ok(html.includes('refreshToken:refreshTokenMemory'));
  assert.ok(html.includes('S.acc.token=j.token;refreshTokenMemory=j.refreshToken'));
  assert.doesNotMatch(html, /S\.acc=\{[^}]*refreshToken/);
  assert.match(html, /Mot de passe : 8 caractères minimum/);
});

test('les mots de passe utilisent scrypt et une comparaison constante', async () => {
  const { hashPassword, verifyPassword } = require('../auth');
  const encoded = await hashPassword('mot-de-passe-test-123');
  assert.ok(encoded.startsWith('scrypt$16384$8$1$'));
  assert.equal(await verifyPassword('mot-de-passe-test-123', encoded), true);
  assert.equal(await verifyPassword('mauvais-mot-de-passe', encoded), false);
});

test('les conversations privées et de groupe sont protégées par authentification', () => {
  const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  const routes = fs.readFileSync(path.join(root, 'conversations.js'), 'utf8');
  const schema = fs.readFileSync(path.join(root, 'schema.sql'), 'utf8');
  const migration = fs.readFileSync(path.join(root, 'migrations', '001_core_accounts_conversations.sql'), 'utf8');
  assert.ok(app.includes("app.use('/api/conversations', conversationRoutes)"));
  assert.ok(routes.includes("router.post('/direct', requireAuth"));
  assert.ok(routes.includes("router.post('/group', requireAuth"));
  assert.ok(routes.includes("router.get('/:id/messages', requireAuth"));
  assert.ok(routes.includes('NOT_CONVERSATION_MEMBER'));
  assert.ok(routes.includes('CANNOT_CHAT_WITH_SELF'));
  assert.ok(routes.includes('ONE_OR_MORE_MEMBERS_NOT_FOUND'));
  assert.match(schema, /title TEXT CHECK/);
  assert.match(migration, /ADD COLUMN IF NOT EXISTS title TEXT/);
});


test('le frontend utilise les routes authentifiées de conversation sans jeton dans une URL', () => {
  assert.match(html, /api\(['"]\/api\/conversations\/direct['"]/);
  assert.match(html, /api\(['"]\/api\/messages['"]/);
  assert.match(html, /api\(['"]\/api\/conversations\/group['"]/);
  assert.doesNotMatch(html, /api\(['"]\/api\/group['"]/);
  assert.match(html, /api\(['"]\/api\/conversations\/['"]/);
  assert.match(html, /clientMessageId:m\.clientMessageId/);
  assert.match(html, /m\.st='accepted'/);
  assert.doesNotMatch(html, /new EventSource\(['"]\/api\/events\?token=/);
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  assert.ok(scripts.length);
  for (const script of scripts) new vm.Script(script[1]);
});


test('les accusés sont individuels, authentifiés et réservés aux destinataires', () => {
  const messages = fs.readFileSync(path.join(root, 'messages.js'), 'utf8');
  const schema = fs.readFileSync(path.join(root, 'schema.sql'), 'utf8');
  const migration = fs.readFileSync(path.join(root, 'migrations', '002_message_receipts.sql'), 'utf8');
  assert.match(messages, /router\.post\('\/:id\/receipt', requireAuth/);
  assert.match(messages, /m\.sender_user_id <> \$2/);
  assert.match(messages, /JOIN conversation_members cm/);
  assert.match(messages, /INVALID_RECEIPT_STATUS/);
  assert.match(messages, /NOT EXISTS/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS message_receipts/);
  assert.match(schema, /PRIMARY KEY \(message_id, recipient_user_id\)/);
  assert.match(migration, /BEGIN;[\s\S]*CREATE TABLE IF NOT EXISTS message_receipts[\s\S]*COMMIT;/);
  assert.doesNotMatch(migration, /DROP TABLE|TRUNCATE|DELETE FROM/i);
});


test('le frontend envoie les accusés authentifiés et actualise les états depuis le serveur', () => {
  assert.match(html, /function sendMessageReceipt\(m,status\)/);
  assert.ok(html.includes("api('/api/messages/'+encodeURIComponent(m.serverId)+'/receipt'"));
  assert.match(html, /status==='read'\?'rd':x\.status==='delivered'\?'dl':'accepted'/);
  assert.match(html, /sendMessageReceipt\(incoming,'delivered'\)/);
  assert.match(html, /sendMessageReceipt\(incoming,'read'\)/);
  assert.match(html, /function readNow\(c\)[\s\S]*?receiptReadSent/);
});


test('la suppression pour tous est authentifiée, limitée à un message direct de son auteur et non destructive', () => {
  const messages = fs.readFileSync(path.join(root, 'messages.js'), 'utf8');
  const schema = fs.readFileSync(path.join(root, 'schema.sql'), 'utf8');
  const migration = fs.readFileSync(path.join(root, 'migrations', '003_message_soft_delete.sql'), 'utf8');
  const conversations = fs.readFileSync(path.join(root, 'conversations.js'), 'utf8');
  assert.match(messages, /router\.post\('\/:id\/delete', requireAuth/);
  assert.match(messages, /c\.kind = 'direct'/);
  assert.match(messages, /m\.sender_user_id = \$2/);
  assert.match(messages, /interval '1 hour'/);
  assert.match(messages, /SET deleted_at = COALESCE/);
  assert.match(schema, /deleted_at TIMESTAMPTZ/);
  assert.match(migration, /ALTER TABLE messages ADD COLUMN IF NOT EXISTS deleted_at/);
  assert.doesNotMatch(migration, /DROP TABLE|TRUNCATE|DELETE FROM/i);
  assert.match(conversations, /AS deleted,m\.status,m\.created_at/);
});

test('le menu de message utilise la suppression authentifiée et synchronise le marqueur supprimé', () => {
  assert.match(html, /\/api\/messages\/.*\/delete/);
  assert.match(html, /m\.serverId&&!m\.del/);
  assert.match(html, /if\(x\.deleted\)\{local\.del=true;local\.text='';\}/);
  assert.match(html, /del:\!\!x\.deleted/);
});


test('les réactions sont authentifiées, limitées aux six emojis de l’interface et stockées par utilisateur', () => {
  const messages = fs.readFileSync(path.join(root, 'messages.js'), 'utf8');
  const schema = fs.readFileSync(path.join(root, 'schema.sql'), 'utf8');
  const migration = fs.readFileSync(path.join(root, 'migrations', '004_message_reactions.sql'), 'utf8');
  assert.match(messages, /router\.post\('\/react', requireAuth/);
  assert.match(messages, /INVALID_REACTION/);
  assert.match(messages, /JOIN conversation_members cm/);
  assert.match(messages, /message_reactions/);
  assert.match(messages, /ON CONFLICT \(message_id, user_id\)/);
  assert.match(messages, /res\.json\(\{ messageId: sid, rx \}\)/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS message_reactions/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS message_reactions/);
  assert.match(migration, /PRIMARY KEY \(message_id, user_id\)/);
  assert.doesNotMatch(migration, /DROP TABLE|TRUNCATE|DELETE FROM/i);
});


test('l’historique des conversations renvoie les réactions enregistrées pour chaque message', () => {
  const conversations = fs.readFileSync(path.join(root, 'conversations.js'), 'utf8');
  assert.match(conversations, /json_object_agg\(r\.user_id::text,r\.emoji\)/);
  assert.match(conversations, /FROM message_reactions r/);
  assert.match(conversations, /AS reactions/);
  assert.match(conversations, /WHERE r\.message_id=m\.id/);
});


test('le frontend restaure les réactions depuis chaque synchronisation de conversation', () => {
  assert.match(html, /if\(x\.reactions\)local\.rx=x\.reactions/);
  assert.match(html, /rx:x\.reactions\|\|\{\}/);
  assert.match(html, /function rxHtml\(m\)/);
});


test('sert uniquement les fichiers publics de l’application web sans exposer le dossier du dépôt', () => {
  const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  assert.match(app, /app\.get\('\/', \(req, res\) => res\.sendFile\(path\.join\(__dirname, 'index\.html'\)\)\)/);
  assert.match(app, /app\.get\('\/manifest\.webmanifest'/);
  assert.match(app, /app\.get\('\/sw\.js'/);
  assert.match(app, /Service-Worker-Allowed/);
  assert.match(app, /icon-192\.png/);
  assert.match(app, /icon-512\.png/);
  assert.doesNotMatch(app, /express\.static\(__dirname/);
});


test('le mode Internet est affiché quand le serveur répond, même avant la connexion temps réel', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.match(html, /function modeName\(\)\{return !netOff\(\)&&\(LIVE\|\|\(navigator\.onLine&&SERVER_STATE==="online"\)\)/);
});

test('le serveur recontrôle périodiquement PostgreSQL et arrête ce contrôle à l’extinction', () => {
  const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
  assert.match(server, /const refreshDatabaseStatus = async \(\) => \{/);\n  assert.match(server, /setInterval\(refreshDatabaseStatus, 30000\)/);
  assert.match(server, /PostgreSQL connected and required schema verified/);
  assert.match(server, /database unavailable or schema not ready/);
  assert.match(server, /clearInterval\(databaseMonitor\)/);
  assert.match(server, /databaseMonitor\.unref\(\)/);
});


test('les demandes de renouvellement de session ont une limite dédiée', () => {
  const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  assert.match(app, /const refreshLimiter = rateLimit\(\{ windowMs: 15 \* 60_000, limit: 30/);
  assert.match(app, /app\.use\('\/api\/refresh', refreshLimiter\)/);
});


test('le contrat produit ne réintroduit pas de préférence de session persistante et ne limite pas la durée des appels connectés', () => {
  const audit = fs.readFileSync(path.join(root, 'AUDIT_BACKEND.md'), 'utf8');
  const forbiddenSessionPreference = new RegExp('connexion' + ' ' + 'mémorisée|connexion' + ' ' + 'memorisee', 'i');
  assert.doesNotMatch(html + audit, forbiddenSessionPreference);
  assert.match(html, /if\(CALL&&!CALL\.ok\)/);
  assert.doesNotMatch(html, /if\(CALL\)\s*\{[^}]*setTimeout\([^}]*endCall/s);
});

test('les nouveaux messages sont diffusés uniquement dans le salon autorisé et le client écoute le temps réel', () => {
  const messages = fs.readFileSync(path.join(root, 'messages.js'), 'utf8');
  const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
  assert.match(messages, /req\.app\.get\('realtime'\)/);
  assert.match(messages, /realtime\.to\('conversation:' \+ conversationId \+ ':profile:' \+ member\.profile_id\)\.emit\('message:new'/);
  assert.match(server, /app\.set\('realtime', realtime\)/);
  assert.match(html, /socket\.io\/socket\.io\.js/);
  assert.match(html, /window\.io\(\{auth:\{token:S\.acc\.token\}/);
  assert.match(html, /ES\.on\('message:new'/);
  assert.match(html, /ES\.emit\('conversation:join'/);
});

test('Socket.IO exige un JWT RS256 valide et refuse les salles sans appartenance', () => {
  const crypto = require('node:crypto');
  const jwt = require('jsonwebtoken');
  const realtime = fs.readFileSync(path.join(root, 'realtime.js'), 'utf8');
  const { verifySocketToken } = require('../realtime');
  const keys = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
  });
  const previous = {
    publicKey: process.env.JWT_PUBLIC_KEY,
    issuer: process.env.JWT_ISSUER,
    audience: process.env.JWT_AUDIENCE
  };
  try {
    process.env.JWT_PUBLIC_KEY = keys.publicKey;
    process.env.JWT_ISSUER = 'markez-message-test';
    process.env.JWT_AUDIENCE = 'markez-message-app-test';
    const userId = '123e4567-e89b-42d3-a456-426614174000';
    const token = jwt.sign({ sid: '123e4567-e89b-42d3-a456-426614174001' }, keys.privateKey, {
      algorithm: 'RS256',
      subject: userId,
      issuer: process.env.JWT_ISSUER,
      audience: process.env.JWT_AUDIENCE,
      expiresIn: '1m'
    });
    assert.deepEqual(verifySocketToken(token), { userId, sessionId: '123e4567-e89b-42d3-a456-426614174001' });
    assert.throws(() => verifySocketToken('not-a-token'));
  } finally {
    if (previous.publicKey === undefined) delete process.env.JWT_PUBLIC_KEY;
    else process.env.JWT_PUBLIC_KEY = previous.publicKey;
    if (previous.issuer === undefined) delete process.env.JWT_ISSUER;
    else process.env.JWT_ISSUER = previous.issuer;
    if (previous.audience === undefined) delete process.env.JWT_AUDIENCE;
    else process.env.JWT_AUDIENCE = previous.audience;
  }
  assert.match(realtime, /io\.use\(\(socket, next\)/);
  assert.match(realtime, /socket\.handshake\.auth/);
  assert.match(realtime, /cm\.conversation_id=\$1 AND cm\.user_id=\$2 AND a\.active_profile_id=\$3/);
  assert.match(realtime, /NOT_CONVERSATION_MEMBER/);
  assert.doesNotMatch(realtime, /handshake\.query/);
});


test('la connexion depuis Réglages conserve le jeton de renouvellement', () => {
  assert.match(html, /refreshTokenMemory=j\.refreshToken/);
  assert.match(html, /S\.acc=\{phone:j\.phone,token:j\.token/);
});


test('la signalisation WebRTC Socket.IO est authentifiée, limitée aux conversations directes et validée', () => {
  const realtime = fs.readFileSync(path.join(root, 'realtime.js'), 'utf8');
  const { callSignalSchema } = require('../realtime');
  assert.equal(callSignalSchema.safeParse({ to: '+237699000000', type: 'end' }).success, true);
  assert.equal(callSignalSchema.safeParse({ to: '+237699000000', type: 'offer', data: { d: { type: 'offer', sdp: 'v=0' }, vid: false } }).success, true);
  assert.equal(callSignalSchema.safeParse({ to: '+237699000000', type: 'admin', data: {} }).success, false);
  assert.equal(callSignalSchema.safeParse({ to: '+237699000000', type: 'answer', data: { type: 'answer', sdp: 'v=0' } }).success, true);
  assert.equal(callSignalSchema.safeParse({ to: '+237699000000', type: 'ice', data: { candidate: 'candidate:1', sdpMid: '0', sdpMLineIndex: 0 } }).success, true);
  assert.equal(callSignalSchema.safeParse({ to: '+237699000000', type: 'offer', data: { d: {}, vid: false } }).success, false);
  assert.equal(callSignalSchema.safeParse({ to: '+237699000000', type: 'ice', data: { candidate: '' } }).success, true);
  assert.equal(callSignalSchema.safeParse({ to: '+237699000000', type: 'ice', data: { candidate: 42 } }).success, false);
  assert.equal(callSignalSchema.safeParse({ to: '699000000', type: 'end' }).success, false);
  assert.match(realtime, /socket\.on\('call:signal'/);
  assert.match(realtime, /c\.kind = 'direct'/);
  assert.match(realtime, /other\.phone_e164 = \$2/);
  assert.match(realtime, /io\.to\('profile:' \+ participants\.rows\[0\]\.recipient_profile_id\)\.emit\('call:signal'/);
  assert.match(realtime, /CALL_NOT_ALLOWED/);
  assert.match(realtime, /CALL_SIGNAL_TOO_LARGE/);
  assert.match(realtime, /socket\.join\('user:' \+ socket\.data\.userId\)/);
  assert.match(html, /ES\.on\('call:signal'/);
  assert.match(html, /ES\.emit\("call:signal"/);
  assert.doesNotMatch(html, /\/api\/callpoll|\/api\/call"/);
});


test('un appel sortant crée ou retrouve la conversation directe avant la signalisation', () => {
  assert.match(html, /api\("\/api\/conversations\/direct",\{body:\{phone:c\.phone\}\}\)/);
  assert.match(html, /function flushCallIce\(\)/);
  assert.match(html, /signalingReady:false,pendingIce:\[\]/);
  assert.match(html, /CALL\.signalingReady=true/);
  assert.match(html, /api\("\/api\/ice"\)/);
  assert.doesNotMatch(html, /\/api\/callpoll|\/api\/call\"/);
});


test('les pièces jointes sont transmises, stockées et récupérées avec autorisation', () => {
  const messages = fs.readFileSync(path.join(root, 'messages.js'), 'utf8');
  const conversations = fs.readFileSync(path.join(root, 'conversations.js'), 'utf8');
  const schema = fs.readFileSync(path.join(root, 'schema.sql'), 'utf8');
  const migration = fs.readFileSync(path.join(root, 'migrations', '005_message_attachments.sql'), 'utf8');
  const runner = fs.readFileSync(path.join(root, 'scripts', 'migrate.js'), 'utf8');
  const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  assert.match(schema, /attachment_data BYTEA/);
  assert.match(schema, /attachment_size INTEGER CHECK/);
  assert.match(migration, /ALTER TABLE messages ADD COLUMN IF NOT EXISTS attachment_data BYTEA/);
  assert.doesNotMatch(migration, /DROP TABLE|TRUNCATE|DELETE FROM/i);
  assert.match(runner, /005_message_attachments\.sql/);
  assert.match(app, /express\.json\(\{ limit: '5mb' \}\)/);
  assert.match(messages, /const MAX_ATTACHMENT_BYTES = 3000000/);
  assert.match(messages, /FREE_ATTACHMENT_QUOTA_BYTES = 250 \* 1024 \* 1024/);
  assert.match(messages, /ATTACHMENT_QUOTA_EXCEEDED/);
  assert.match(messages, /router\.get\('\/:id\/file', requireAuth/);
  assert.match(messages, /JOIN conversation_members cm/);
  assert.match(messages, /attachment_data = NULL/);
  assert.match(conversations, /AS file/);
  assert.match(html, /function upl\(m\)/);
  assert.match(html, /attachment:attachment/);
  assert.match(html, /\/api\/messages\/.*\/file/);
  assert.doesNotMatch(html, /\/api\/upload|\/api\/file\//);
});


test('les indicateurs de saisie passent par Socket.IO authentifié et vérifient la conversation directe', () => {
  const realtime = fs.readFileSync(path.join(root, 'realtime.js'), 'utf8');
  assert.match(realtime, /socket\.on\('typing:ping'/);
  assert.match(realtime, /emit\('typing:state'/);
  assert.match(realtime, /c\.kind = 'direct'/);
  assert.match(realtime, /contact_blocks/);
  assert.match(html, /ES\.emit\('typing:ping'/);
  assert.match(html, /ES\.on\('typing:state'/);
  assert.doesNotMatch(html, /api\("\/api\/typing"/);
});


test('les quotas de pièces jointes appliquent 700 Mo aux comptes Premium et Créateur, 250 Mo au gratuit', () => {
  const messages = fs.readFileSync(path.join(root, 'messages.js'), 'utf8');
  assert.ok(messages.includes('const attachmentQuotaBytes = creatorAccess || premiumAccess ? 700 * 1024 * 1024 : FREE_ATTACHMENT_QUOTA_BYTES;'));
  assert.match(messages, /process\.env\.CREATOR_ACCOUNT_ID/);
  assert.match(messages, /req\.user\.id === process\.env\.CREATOR_ACCOUNT_ID/);
  assert.match(messages, /premium_until/);
  assert.match(messages, /creatorAccess \|\| premiumAccess/);
  assert.match(messages, /maxBytes: attachmentQuotaBytes/);
});

test('le compte Créateur affiche explicitement son accès à vie sans date d’expiration', () => {
  assert.match(html, /CRÉATEUR À VIE/);
  assert.match(html, /Accès gratuit à vie à toutes les fonctionnalités, sans abonnement ni expiration/);
  assert.match(html, /if\(S\.acc&&S\.acc\.plan===\"creator\"\)\{view=\"sub\";return render\(\);\}/);
  assert.match(html, /Tous les avantages Premium sont inclus à vie/);
  assert.match(html, /if\(!creator\)\$\(\"psub\"\)\.onclick/);
});
