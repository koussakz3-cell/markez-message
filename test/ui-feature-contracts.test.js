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

test('the reference navigation is the only primary navigation and is placed after main content',()=>{
 const shell=html.slice(html.indexOf('function shell('),html.indexOf('function mainMenu('));
 assert.match(shell,/referenceQuickNav\(tab\)/);
 assert.match(shell,/!showHiddenChats\?referenceQuickNav\(tab\)/);
 assert.doesNotMatch(shell,/<nav class="nv"/);
 assert.doesNotMatch(shell,/querySelectorAll\("\.nv button"\)/);
 assert.match(html,/\.reference-quick-nav\{flex:none;display:flex/);
});
test('account registration and login validate input and expose server errors',()=>{
 const start=html.indexOf('function renderAcct');
 const end=html.indexOf('function limitBytes',start);
 const account=html.slice(start,end);
 assert.match(account,/isRegister&&password\.length<8/);
 assert.match(account,/apiMessage\(j\.error\)/);
 assert.match(account,/Compte créé et connecté/);
 assert.match(account,/finally\(function\(\)/);
});
test('first-run account creation validates input, prevents duplicate submits and reports server errors',()=>{
 const start=html.indexOf('if(first&&$("okc"))');
 const end=html.indexOf('$("file").onchange',start);
 const firstRun=html.slice(start,end);
 assert.match(firstRun,/button\.disabled=true/);
 assert.match(firstRun,/apiMessage\(j\.error\)/);
 assert.match(firstRun,/ACCOUNT_ALREADY_EXISTS/);
});
test('WebRTC ICE configuration uses STUN only and contains no TURN configuration',()=>{
 const ice=fs.readFileSync(path.join(__dirname,'..','ice.js'),'utf8');
 assert.match(ice,/stun:stun\.l\.google\.com:19302/);
 assert.doesNotMatch(ice,/TURN_URLS|TURN_SHARED_SECRET|turns?:/i);
});
