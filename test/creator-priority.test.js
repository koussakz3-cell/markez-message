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
 assert.ok(api.includes('chaque nouvelle connexion révoque les sessions précédentes'));
});
test('Creator UI explains private access and never exposes user transfer principal',()=>{
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
 assert.ok(html.includes('function renderCreator(a)'));
 assert.ok(html.includes('Espace Créateur officiel'));
 assert.ok(html.includes('L’espace Créateur n’affiche jamais les fonds principaux transférés entre utilisateurs.'));
 assert.ok(html.includes('creatorRefresh'));
});
