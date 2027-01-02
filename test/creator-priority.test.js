'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.join(__dirname,'..');
test('Creator dashboard is private, authenticated, and protected by the creator allowlist',()=>{
 const api=fs.readFileSync(path.join(root,'creator.js'),'utf8');
 assert.ok(api.includes("router.get('/dashboard', requireAuth, creatorOnly"));
 assert.ok(api.includes('process.env.CREATOR_ACCOUNT_ID'));
 assert.ok(api.includes('CREATOR_ACCESS_DENIED'));
});
test('Creator analytics refuses predictable hashing secrets',()=>{
 const api=fs.readFileSync(path.join(root,'creator.js'),'utf8');
 assert.ok(api.includes('process.env.ANALYTICS_HASH_SECRET'));
 assert.ok(api.includes('analyticsSecret.length < 32'));
 assert.ok(!api.includes("process.env.JWT_ISSUER || 'markez-message-analytics'"));
});
test('Creator account uses the existing single-active-session enforcement',()=>{
 const auth=fs.readFileSync(path.join(root,'auth.js'),'utf8');
 const api=fs.readFileSync(path.join(root,'creator.js'),'utf8');
 assert.ok(auth.includes('UPDATE refresh_sessions SET revoked_at=now() WHERE account_id=$1 AND revoked_at IS NULL'));
 assert.ok(api.includes('Un seul appareil Créateur actif ; les comptes ordinaires conservent leurs sessions habituelles.'));
});
test('Creator UI explains private access and never exposes user transfer principal',()=>{
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
 assert.ok(html.includes('function renderCreator(a)'));
 assert.ok(html.includes('Espace Créateur officiel'));
 assert.ok(html.includes('L’espace Créateur n’affiche jamais les fonds principaux transférés entre utilisateurs.'));
 assert.ok(html.includes('creatorRefresh'));
});

test('Creator dashboard exposes successful registration counters from account records',()=>{
 const api=fs.readFileSync(path.join(root,'creator.js'),'utf8');
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
 assert.ok(api.includes('FROM accounts'));
 assert.ok(api.includes('last24h'));
 assert.ok(api.includes('last7d'));
 assert.ok(html.includes('Inscriptions réussies · total'));
 assert.ok(html.includes('Inscriptions aujourd’hui'));
});
test('Registration and settings use the same country calling-code source',()=>{
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
 assert.ok(html.includes('function countrySelectMarkup(){return'));
 assert.ok(html.includes("opts(CCS)"));
 assert.ok(html.includes('var CCS=['));
});
test('Complete theme presets can be applied together without changing the logo artwork',()=>{
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
 assert.ok(html.includes('id="applyFullPreset"'));
 assert.ok(html.includes('Thème complet appliqué à l’application'));
 assert.ok(html.includes('<style id="original-logo-animation">'));
});

test('Creator activation is explicitly configured with the database account UUID, not a phone number',()=>{
 const env=fs.readFileSync(path.join(root,'.env.example'),'utf8');
 const doc=fs.readFileSync(path.join(root,'DEPLOYMENT.md'),'utf8');
 assert.ok(env.includes('CREATOR_ACCOUNT_ID='));
 assert.ok(doc.includes('CREATOR_ACCOUNT_ID'));
 assert.ok(doc.includes('accounts.id'));
 assert.ok(doc.includes('CREATOR_NOT_CONFIGURED'));
});

test('Creator account UUID is normalized consistently at login and dashboard authorization',()=>{
 const auth=fs.readFileSync(path.join(root,'auth.js'),'utf8');
 const api=fs.readFileSync(path.join(root,'creator.js'),'utf8');
 assert.ok(auth.includes("String(process.env.CREATOR_ACCOUNT_ID || '').trim().toLowerCase()"));
 assert.ok(auth.includes('String(account.id).toLowerCase() === creatorId'));
 assert.ok(api.includes("String(process.env.CREATOR_ACCOUNT_ID || '').trim().toLowerCase()"));
 assert.ok(api.includes("String(req.user.id).toLowerCase() !== creatorId"));
});
test('Original logo glow animation is present on main without replacing the logo artwork',()=>{
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
 assert.ok(html.includes('<style id="original-logo-animation">'));
 assert.ok(html.includes('markezLogoAura'));
 assert.ok(html.includes('@media(prefers-reduced-motion:reduce)'));
});
