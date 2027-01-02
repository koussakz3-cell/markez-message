'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.join(__dirname,'..');

test('Creator account receives a server-derived lifetime plan with no expiry',()=>{
 const auth=fs.readFileSync(path.join(root,'auth.js'),'utf8');
 assert.ok(auth.includes("String(process.env.CREATOR_ACCOUNT_ID || '').trim().toLowerCase()"));
 assert.ok(auth.includes('String(account.id).toLowerCase() === creatorId'));
 assert.ok(auth.includes("plan: creatorAccess ? 'creator'"));
 assert.ok(auth.includes('creator: creatorAccess'));
 assert.ok(auth.includes('until: creatorAccess ? null'));
});

test('Creator lifetime access unlocks the same client feature gates as Premium',()=>{
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
 assert.ok(html.includes('function hasPremiumAccess(){return Boolean(S.acc&&(S.acc.plan==="premium"||S.acc.plan==="creator"||S.acc.creator===true));}'));
 assert.ok(html.includes('function limitBytes(){return(hasPremiumAccess()?700:250)*1048576;}'));
 assert.ok(html.includes('CRÉATEUR (À VIE)'));
 assert.ok(html.includes('Tous les avantages Premium sont inclus à vie'));
 assert.ok(html.includes('function renderSub(a){var p=hasPremiumAccess(),creator=Boolean(S.acc&&S.acc.plan==="creator")'));
 assert.ok(html.includes('function renderSettings(a){var prem=hasPremiumAccess();'));
});
