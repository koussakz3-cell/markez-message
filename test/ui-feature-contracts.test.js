'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.join(__dirname,'..');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');

test('splash remains the original logo artwork and is displayed for three seconds',()=>{
 assert.ok(html.includes('setTimeout(function(){var s=$("splash")'));
 assert.ok(html.includes('},3000);'));
 assert.ok(html.includes('id="markez-theme-sync"'));
 assert.ok(html.includes('markezSplashGlow'));
});
test('theme accent is persisted and synchronized with the lock screen while preserving the brand logo',()=>{
 assert.ok(html.includes('c.accent=this.value;save();applyCfg()'));
 assert.ok(html.includes('.hidden-screen{background:'));
 assert.ok(html.includes('.logo-icon{background:#00c896!important'));
});
test('self messages are stored in a profile-specific local conversation',()=>{
 assert.ok(html.includes('function openSelfChat()'));
 assert.ok(html.includes('var id="self-profile-"+String(pid)'));
 assert.ok(html.includes('localOnly:true'));
 assert.ok(html.includes('Messages à moi-même'));
});
test('Creator analytics records visits, Premium views and subscription intent',()=>{
 assert.ok(html.includes('trackCreatorEvent("visit")'));
 assert.ok(html.includes('trackCreatorEvent("premium_view")'));
 assert.ok(html.includes('trackCreatorEvent("subscription_attempt")'));
});
test('the reference navigation is the only main navigation and sits after the content',()=>{
 assert.ok(!html.includes('<nav class="nv">'));
 assert.ok(html.includes('+(extra||"")+(!showHiddenChats&&["list","status","comm","calls"].indexOf(tab)>=0?referenceQuickNav(tab):"");'));
 assert.equal(html.split('bindReferenceQuickNav();').length-1,1);
});
test('registration keeps account creation and existing-account sign-in paths',()=>{
 assert.ok(html.includes('api("/api/register"'));
 assert.ok(html.includes('api("/api/login"'));
 assert.ok(html.includes('ACCOUNT_ALREADY_EXISTS'));
});
test('ICE configuration supports configurable STUN, optional TURN and safe registration rollback',()=>{
 const ice=fs.readFileSync(path.join(root,'ice.js'),'utf8');
 const auth=fs.readFileSync(path.join(root,'auth.js'),'utf8');
 assert.ok(ice.includes('stun:stun.l.google.com:19302'));
 assert.ok(ice.includes('stun:stun.cloudflare.com:3478'));
 assert.ok(ice.includes('configuredStunUrls().map'));
 assert.ok(ice.includes('STUN_URLS'));
 assert.ok(ice.includes('TURN_URLS'));
 assert.ok(ice.includes('TURN_SHARED_SECRET'));
 assert.ok(ice.includes("createHmac('sha1'"));
 assert.ok(ice.includes('TURN_CREDENTIAL_TTL'));
 assert.ok(auth.includes('async function rollbackQuietly(client)'));
 assert.ok(auth.includes('client = await pool.connect()'));
});


test('the original MARKEZ logo artwork is preserved while its outer glow animates accessibly',()=>{
 const logo=html.slice(html.indexOf('var LOGO='),html.indexOf('var LIVE='));
 assert.ok(logo.includes('<svg viewBox="0 0 40 40" aria-label="Logo MARKEZ MESSAGE">'));
 assert.ok(html.includes('<style id="original-logo-animation">'));
 assert.ok(html.includes('.logo-icon{animation:markezLogoAura 2.8s ease-in-out infinite'));
 assert.ok(html.includes('@keyframes markezLogoAura'));
 assert.ok(html.includes('@media(prefers-reduced-motion:reduce){.logo-icon{animation:none!important}}'));
});
