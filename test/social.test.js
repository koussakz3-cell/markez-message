'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.join(__dirname,'..');
test('social feed and community routes are mounted and authenticated',()=>{
 const app=fs.readFileSync(path.join(root,'app.js'),'utf8');
 const social=fs.readFileSync(path.join(root,'social.js'),'utf8');
 assert.ok(app.includes("app.use('/api', socialRoutes)"));
 for(const route of ["'/post'","'/feed'","'/like'","'/comment'","'/post/delete'","'/communities'","'/community'","'/community/join'"]) assert.ok(social.includes(route));
 assert.ok(social.includes('requireAuth'));
 assert.ok(social.includes('social_post_recipients'));
 assert.ok(social.includes('community_members'));
});
test('social migration is registered and idempotently applied in CI',()=>{
 const runner=fs.readFileSync(path.join(root,'scripts/migrate.js'),'utf8');
 const workflow=fs.readFileSync(path.join(root,'.github/workflows/tests.yml'),'utf8');
 const migration=fs.readFileSync(path.join(root,'migrations/010_social_feed_communities.sql'),'utf8');
 assert.ok(runner.includes("'010_social_feed_communities.sql'"));
 assert.ok(workflow.includes('migrations/010_social_feed_communities.sql'));
 assert.ok(migration.includes('CREATE TABLE IF NOT EXISTS social_posts'));
 assert.ok(migration.includes('CREATE TABLE IF NOT EXISTS communities'));
});
