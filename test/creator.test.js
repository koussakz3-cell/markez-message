'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.join(__dirname,'..');
const route=fs.readFileSync(path.join(root,'creator.js'),'utf8');
const runner=fs.readFileSync(path.join(root,'scripts','migrate.js'),'utf8');
const app=fs.readFileSync(path.join(root,'app.js'),'utf8');
test('Creator endpoints require authentication and a server-side Creator account allowlist',()=>{
 assert.match(route,/router\.get\('\/dashboard', requireAuth, creatorOnly/);
 assert.match(route,/process\.env\.CREATOR_ACCOUNT_ID/);
 assert.match(route,/CREATOR_ACCESS_DENIED/);
 assert.doesNotMatch(route,/req\.body\.creator|body\.isCreator/);
});
test('Creator analytics accept only bounded event types and store a one-way visitor hash',()=>{
 assert.match(route,/visitorId: z\.string\(\)\.uuid\(\)/);
 assert.match(route,/createHash\('sha256'\)/);
 assert.match(route,/subscription_attempt/);
 assert.doesNotMatch(route,/phone_e164|message\.body|password_hash/);
});
test('Creator dashboard never treats user transfer principal as Creator revenue or enables unverified payouts',()=>{
 assert.match(route,/amountXaf: null/);
 assert.match(route,/payouts: \{ available: false/);
 assert.match(route,/grand livre de commissions vérifié/);
});
test('Creator analytics migration is registered and routes are mounted',()=>{
 assert.match(runner,/'023_creator_analytics\.sql'/);
 assert.match(app,/app\.use\('\/api\/creator', creatorRoutes\)/);
});
