'use strict';

const router = require('express').Router();
const { z } = require('zod');
const { pool, isDatabaseAvailable } = require('./database');
const { requireAuth } = require('./require-auth');

function ready(res) {
  if (isDatabaseAvailable()) return true;
  res.status(503).json({ _ok: false, error: 'DATABASE_UNAVAILABLE' });
  return false;
}
async function visiblePost(client, postId, userId) {
  const r = await client.query(
    `SELECT p.id FROM social_posts p
     WHERE p.id=$1 AND p.deleted_at IS NULL AND
       (p.author_id=$2 OR EXISTS (
         SELECT 1 FROM social_post_recipients pr
         JOIN accounts a ON a.phone_e164=pr.phone_e164
         WHERE pr.post_id=p.id AND a.id=$2
       ))`,
    [postId,userId]
  );
  return r.rowCount > 0;
}

router.post('/post', requireAuth, async (req,res,next) => {
  const parsed=z.object({text:z.string().trim().min(1).max(500),to:z.array(z.string().regex(/^\+[1-9][0-9]{7,14}$/)).min(1).max(200).refine(v=>new Set(v).size===v.length)}).strict().safeParse(req.body);
  if(!parsed.success)return res.status(400).json({_ok:false,error:'INVALID_POST'});
  if(!ready(res))return;
  const client=await pool.connect();
  try {
    await client.query('BEGIN');
    const targets=await client.query('SELECT phone_e164 FROM accounts WHERE phone_e164=ANY($1::text[]) AND status=\'active\'', [parsed.data.to]);
    if(targets.rowCount!==new Set(parsed.data.to).size){await client.query('ROLLBACK');return res.status(400).json({_ok:false,error:'INVALID_AUDIENCE'});}
    const inserted=await client.query('INSERT INTO social_posts(author_id,body) VALUES($1,$2) RETURNING id',[req.user.id,parsed.data.text]);
    const id=inserted.rows[0].id;
    await client.query('INSERT INTO social_post_recipients(post_id,phone_e164) SELECT $1, unnest($2::text[])',[id,parsed.data.to]);
    await client.query('COMMIT');
    res.status(201).json({_ok:true,id});
  } catch(e){try{await client.query('ROLLBACK')}catch{} next(e)}
  finally{client.release()}
});

router.get('/feed', requireAuth, async(req,res,next)=>{
  if(!ready(res))return;
  try{
    const rows=await pool.query(
      `SELECT p.id,p.body AS text,p.created_at AS ts,p.author_id=a.id,
              a.phone_e164 AS from,COALESCE(pr.display_name,a.phone_e164) AS name,
              (p.author_id=$1) AS mine,
              EXISTS(SELECT 1 FROM social_post_likes l WHERE l.post_id=p.id AND l.user_id=$1) AS liked,
              (SELECT count(*)::int FROM social_post_likes l WHERE l.post_id=p.id) AS likes
       FROM social_posts p JOIN accounts a ON a.id=p.author_id
       LEFT JOIN LATERAL (SELECT display_name FROM profiles WHERE account_id=a.id ORDER BY created_at LIMIT 1) pr ON true
       WHERE p.deleted_at IS NULL AND (p.author_id=$1 OR EXISTS(
         SELECT 1 FROM social_post_recipients r JOIN accounts me ON me.phone_e164=r.phone_e164
         WHERE r.post_id=p.id AND me.id=$1))
       ORDER BY p.created_at DESC LIMIT 100`,[req.user.id]);
    const ids=rows.rows.map(x=>x.id);
    const comments=ids.length?await pool.query(
      `SELECT c.post_id,c.body AS text,c.user_id,COALESCE(p.display_name,a.phone_e164) AS name,(c.user_id=$2) AS mine
       FROM social_post_comments c JOIN accounts a ON a.id=c.user_id
       LEFT JOIN LATERAL (SELECT display_name FROM profiles WHERE account_id=a.id ORDER BY created_at LIMIT 1) p ON true
       WHERE c.post_id=ANY($1::uuid[]) ORDER BY c.created_at ASC`,[ids,req.user.id]):{rows:[]};
    const by=new Map();
    for(const c of comments.rows){if(!by.has(c.post_id))by.set(c.post_id,[]);by.get(c.post_id).push({text:c.text,name:c.name,mine:c.mine});}
    res.set('Cache-Control','private, no-store');
    res.json({list:rows.rows.map(p=>({id:p.id,text:p.text,ts:p.ts,from:p.from,name:p.name,mine:p.mine,liked:p.liked,likes:p.likes,comments:by.get(p.id)||[]}))});
  }catch(e){next(e)}
});

router.post('/like',requireAuth,async(req,res,next)=>{
  const parsed=z.object({id:z.string().uuid()}).strict().safeParse(req.body);
  if(!parsed.success)return res.status(400).json({_ok:false,error:'INVALID_POST'});
  if(!ready(res))return;
  try{
    if(!await visiblePost(pool,parsed.data.id,req.user.id))return res.status(404).json({_ok:false,error:'POST_NOT_FOUND'});
    const current=await pool.query('SELECT 1 FROM social_post_likes WHERE post_id=$1 AND user_id=$2',[parsed.data.id,req.user.id]);
    if(current.rowCount)await pool.query('DELETE FROM social_post_likes WHERE post_id=$1 AND user_id=$2',[parsed.data.id,req.user.id]);
    else await pool.query('INSERT INTO social_post_likes(post_id,user_id) VALUES($1,$2)',[parsed.data.id,req.user.id]);
    res.json({_ok:true});
  }catch(e){next(e)}
});
router.post('/comment',requireAuth,async(req,res,next)=>{
  const parsed=z.object({id:z.string().uuid(),text:z.string().trim().min(1).max(300)}).strict().safeParse(req.body);
  if(!parsed.success)return res.status(400).json({_ok:false,error:'INVALID_COMMENT'});
  if(!ready(res))return;
  try{
    if(!await visiblePost(pool,parsed.data.id,req.user.id))return res.status(404).json({_ok:false,error:'POST_NOT_FOUND'});
    await pool.query('INSERT INTO social_post_comments(post_id,user_id,body) VALUES($1,$2,$3)',[parsed.data.id,req.user.id,parsed.data.text]);
    res.status(201).json({_ok:true});
  }catch(e){next(e)}
});
router.post('/post/delete',requireAuth,async(req,res,next)=>{
  const parsed=z.object({id:z.string().uuid()}).strict().safeParse(req.body);
  if(!parsed.success)return res.status(400).json({_ok:false,error:'INVALID_POST'});
  if(!ready(res))return;
  try{
    const r=await pool.query('UPDATE social_posts SET deleted_at=COALESCE(deleted_at,now()) WHERE id=$1 AND author_id=$2 AND deleted_at IS NULL',[parsed.data.id,req.user.id]);
    if(!r.rowCount)return res.status(404).json({_ok:false,error:'POST_NOT_FOUND'});
    res.json({_ok:true});
  }catch(e){next(e)}
});

router.get('/communities',requireAuth,async(req,res,next)=>{
  const q=String(req.query.q||'').trim().slice(0,40);
  if(!ready(res))return;
  try{
    const r=await pool.query(
      `SELECT c.id AS gid,c.name,c.description AS desc,
        (SELECT count(*)::int FROM community_members m WHERE m.community_id=c.id) AS n,
        EXISTS(SELECT 1 FROM community_members m WHERE m.community_id=c.id AND m.user_id=$2) AS joined
       FROM communities c WHERE $1='' OR c.name ILIKE '%'||$1||'%' ORDER BY c.created_at DESC LIMIT 50`,[q,req.user.id]);
    res.json({list:r.rows});
  }catch(e){next(e)}
});
router.post('/community',requireAuth,async(req,res,next)=>{
  const parsed=z.object({name:z.string().trim().min(1).max(40),desc:z.string().trim().max(140).default('')}).strict().safeParse(req.body);
  if(!parsed.success)return res.status(400).json({_ok:false,error:'INVALID_COMMUNITY'});
  if(!ready(res))return;
  const client=await pool.connect();
  try{
    await client.query('BEGIN');
    const c=await client.query("INSERT INTO conversations(kind,title,created_by) VALUES('group',$1,$2) RETURNING id",[parsed.data.name,req.user.id]);
    const gid=c.rows[0].id;
    const community=await client.query('INSERT INTO communities(conversation_id,owner_id,name,description) VALUES($1,$2,$3,$4) RETURNING id',[gid,req.user.id,parsed.data.name,parsed.data.desc]);
    await client.query('INSERT INTO community_members(community_id,user_id) VALUES($1,$2)',[community.rows[0].id,req.user.id]);
    await client.query(
      "INSERT INTO conversation_members(conversation_id,user_id,profile_id,role) SELECT $1,a.id,a.active_profile_id,'admin' FROM accounts a WHERE a.id=$2 AND a.active_profile_id IS NOT NULL",
      [gid,req.user.id]
    );
    await client.query('COMMIT');
    res.status(201).json({gid,name:parsed.data.name,n:1});
  }catch(e){try{await client.query('ROLLBACK')}catch{}next(e)}
  finally{client.release()}
});
router.post('/community/join',requireAuth,async(req,res,next)=>{
  const parsed=z.object({gid:z.string().uuid()}).strict().safeParse(req.body);
  if(!parsed.success)return res.status(400).json({_ok:false,error:'INVALID_COMMUNITY'});
  if(!ready(res))return;
  const client=await pool.connect();
  try{
    await client.query('BEGIN');
    const found=await client.query('SELECT id,conversation_id,name FROM communities WHERE id=$1 FOR UPDATE',[parsed.data.gid]);
    if(!found.rowCount){await client.query('ROLLBACK');return res.status(404).json({_ok:false,error:'COMMUNITY_NOT_FOUND'});}
    const c=found.rows[0];
    const count=await client.query('SELECT count(*)::int AS n FROM community_members WHERE community_id=$1',[c.id]);
    const already=await client.query('SELECT 1 FROM community_members WHERE community_id=$1 AND user_id=$2',[c.id,req.user.id]);
    if(!already.rowCount&&count.rows[0].n>=100){await client.query('ROLLBACK');return res.status(409).json({_ok:false,error:'COMMUNITY_FULL'});}
    await client.query('INSERT INTO community_members(community_id,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[c.id,req.user.id]);
    await client.query('DELETE FROM conversation_members WHERE conversation_id=$1 AND user_id=$2',[c.conversation_id,req.user.id]);
    await client.query(
      'INSERT INTO conversation_members(conversation_id,user_id,profile_id) SELECT $1,a.id,a.active_profile_id FROM accounts a WHERE a.id=$2 AND a.active_profile_id IS NOT NULL',
      [c.conversation_id,req.user.id]
    );
    await client.query('COMMIT');
    res.json({gid:c.conversation_id,name:c.name,n:count.rows[0].n+(already.rowCount?0:1)});
  }catch(e){try{await client.query('ROLLBACK')}catch{}next(e)}
  finally{client.release()}
});
module.exports=router;
