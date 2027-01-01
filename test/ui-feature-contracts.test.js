'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
test('splash remains the original logo artwork and is displayed for three seconds',()=>{
 assert.match(html,/setTimeout\(function\(\)\{var s=\$\("splash"\)/);
 assert.match(html,/\},3000\);/);
 assert.match(html,/id="markez-theme-sync"/);
 assert.match(html,/markezSplashGlow/);
});
test('theme accent is persisted and synchronized with the lock screen while preserving the brand logo',()=>{
 assert.match(html,/c\.accent=this\.value;save\(\);applyCfg\(\)/);
 assert.match(html,/\.hidden-screen\{background:/);
 assert.match(html,/\.logo-icon\{background:#00c896!important/);
});
test('self messages are stored in a profile-specific local conversation',()=>{
 assert.match(html,/function openSelfChat\(\)/);
 assert.match(html,/var id="self-profile-"\+String\(pid\)/);
 assert.match(html,/localOnly:true/);
 assert.match(html,/Messages à moi-même/);
});
test('Creator analytics records visits, Premium views and subscription intent',()=>{
 assert.match(html,/trackCreatorEvent\("visit"\)/);
 assert.match(html,/trackCreatorEvent\("premium_view"\)/);
 assert.match(html,/trackCreatorEvent\("subscription_attempt"\)/);
});

test('the reference navigation is the only main navigation and sits after the content',()=>{
 assert.doesNotMatch(html,/<nav class="nv">/);
 assert.match(html,/<main class="ref-main">"\+body\+"<\\/main>"\+\(extra\|\|"\)\+\(!showHiddenChats&&\["list","status","comm","calls"\]/);
 assert.equal((html.match(/bindReferenceQuickNav\(\);/g)||[]).length,1);
});
test('registration keeps account creation and existing-account sign-in paths',()=>{
 assert.match(html,/api\("\/api\/register"/);
 assert.match(html,/api\("\/api\/login"/);
 assert.match(html,/ACCOUNT_ALREADY_EXISTS/);
});

test('the reference navigation is the only main navigation and sits after the content',()=>{
 assert.doesNotMatch(html,/<nav class="nv">/);
 assert.match(html,/<main class="ref-main">"\+body\+"<\\/main>"\+\(extra\|\|"\)\+\(!showHiddenChats&&\["list","status","comm","calls"\]/);
 assert.equal((html.match(/bindReferenceQuickNav\(\);/g)||[]).length,1);
});
test('registration keeps account creation and existing-account sign-in paths',()=>{
 assert.match(html,/api\("\/api\/register"/);
 assert.match(html,/api\("\/api\/login"/);
 assert.match(html,/ACCOUNT_ALREADY_EXISTS/);
});

test('ICE configuration is STUN-only and registration database failures are handled safely',()=>{
 const ice=fs.readFileSync(path.join(__dirname,'..','ice.js'),'utf8');
 const auth=fs.readFileSync(path.join(__dirname,'..','auth.js'),'utf8');
 assert.match(ice,/stun:stun\\.l\\.google\\.com:19302/);
 assert.match(ice,/iceServers: \\[\\{ urls: DEFAULT_STUN \\}\\]/);
 assert.doesNotMatch(ice,/TURN_URLS|TURN_SHARED_SECRET|turns?:/i);
 assert.match(auth,/async function rollbackQuietly\(client\)/);
 assert.match(auth,/client = await pool\.connect\(\)/);
});
