'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.join(__dirname,'..');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');

test('splash remains the original logo artwork and is displayed for three seconds',()=>{
 assert.match(html,/setTimeout\\(function\\(\\)\\{var s=\\$\\("splash"\\)/);
 assert.match(html,/\\},3000\\);/);
 assert.match(html,/id="markez-theme-sync"/);
 assert.match(html,/markezSplashGlow/);
});
test('theme accent is persisted and synchronized with the lock screen while preserving the brand logo',()=>{
 assert.match(html,/c\\.accent=this\\.value;save\\(\\);applyCfg\\(\\)/);
 assert.match(html,/\\.hidden-screen\\{background:/);
 assert.match(html,/\\.logo-icon\\{background:#00c896!important/);
});
test('self messages are stored in a profile-specific local conversation',()=>{
 assert.match(html,/function openSelfChat\\(\\)/);
 assert.match(html,/var id="self-profile-"\\+String\\(pid\\)/);
 assert.match(html,/localOnly:true/);
 assert.match(html,/Messages à moi-même/);
});
test('Creator analytics records visits, Premium views and subscription intent',()=>{
 assert.match(html,/trackCreatorEvent\\("visit"\\)/);
 assert.match(html,/trackCreatorEvent\\("premium_view"\\)/);
 assert.match(html,/trackCreatorEvent\\("subscription_attempt"\\)/);
});
test('the reference navigation is the only main navigation and sits after the content',()=>{
 assert.doesNotMatch(html,/<nav class="nv">/);
 assert.ok(html.includes('+(extra||"")+(!showHiddenChats&&["list","status","comm","calls"].indexOf(tab)>=0?referenceQuickNav(tab):"");'));
 assert.equal((html.match(/bindReferenceQuickNav\\(\\);/g)||[]).length,1);
});
test('registration keeps account creation and existing-account sign-in paths',()=>{
 assert.ok(html.includes('api("/api/register"'));
 assert.ok(html.includes('api("/api/login"'));
 assert.ok(html.includes('ACCOUNT_ALREADY_EXISTS'));
});
test('ICE configuration is STUN-only and registration database failures are handled safely',()=>{
 const ice=fs.readFileSync(path.join(root,'ice.js'),'utf8');
 const auth=fs.readFileSync(path.join(root,'auth.js'),'utf8');
 assert.ok(ice.includes('stun:stun.l.google.com:19302'));
 assert.ok(ice.includes('iceServers: [{ urls: DEFAULT_STUN }]'));
 assert.doesNotMatch(ice,/TURN_URLS|TURN_SHARED_SECRET|turns?:/i);
 assert.ok(auth.includes('async function rollbackQuietly(client)'));
 assert.ok(auth.includes('client = await pool.connect()'));
});
