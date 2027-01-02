'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
test('application palettes update shared full-app design tokens while preserving the original logo',()=>{
 assert.ok(html.includes('id="cfp"'));
 assert.ok(html.includes('violet:["#21163f"'));
 assert.ok(html.includes('emerald:["#07382f"'));
 assert.ok(html.includes('slate:["#263746"'));
 assert.ok(html.includes('ocean:["#082b4a"'));
 assert.ok(html.includes('setProperty(k,pal[i])'));
 assert.ok(html.includes('.logo-icon{background:#00c896!important'));
 assert.ok(html.includes('id="original-logo-animation"'));
});
