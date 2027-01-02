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

router.get('/channels', requireAuth, async (req, res, next) => {
  if (!ready(res)) return;
  const q = String(req.query.q || '').trim().slice(0, 50);
  try {
    const result = await pool.query(
      `SELECT c.id, c.name, c.description,
              (SELECT count(*)::int FROM channel_subscriptions s WHERE s.channel_id=c.id) AS followers,
              EXISTS(SELECT 1 FROM channel_subscriptions s WHERE s.channel_id=c.id AND s.user_id=$2) AS followed,
              (c.owner_id=$2) AS mine
       FROM channels c
       WHERE c.deleted_at IS NULL AND ($1='' OR c.name ILIKE '%'||$1||'%' OR c.description ILIKE '%'||$1||'%')
       ORDER BY c.created_at DESC LIMIT 100`,
      [q, req.user.id]
    );
    res.set('Cache-Control', 'private, no-store');
    res.json({ list: result.rows });
  } catch (error) { next(error); }
});

router.post('/channels', requireAuth, async (req, res, next) => {
  const parsed = z.object({
    name: z.string().trim().min(2).max(50),
    description: z.string().trim().max(240).default('')
  }).strict().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ _ok: false, error: 'INVALID_CHANNEL' });
  if (!ready(res)) return;
  try {
    const result = await pool.query(
      'INSERT INTO channels(owner_id,name,description) VALUES($1,$2,$3) RETURNING id,name,description',
      [req.user.id, parsed.data.name, parsed.data.description]
    );
    const channel = result.rows[0];
    await pool.query('INSERT INTO channel_subscriptions(channel_id,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING', [channel.id, req.user.id]);
    res.status(201).json({ _ok: true, channel: { ...channel, followers: 1, followed: true, mine: true } });
  } catch (error) { next(error); }
});

router.post('/channels/:id/follow', requireAuth, async (req, res, next) => {
  const parsed = z.string().uuid().safeParse(req.params.id);
  if (!parsed.success) return res.status(400).json({ _ok: false, error: 'INVALID_CHANNEL' });
  if (!ready(res)) return;
  try {
    const found = await pool.query('SELECT id FROM channels WHERE id=$1 AND deleted_at IS NULL', [parsed.data]);
    if (!found.rowCount) return res.status(404).json({ _ok: false, error: 'CHANNEL_NOT_FOUND' });
    const current = await pool.query('SELECT 1 FROM channel_subscriptions WHERE channel_id=$1 AND user_id=$2', [parsed.data, req.user.id]);
    if (current.rowCount) {
      await pool.query('DELETE FROM channel_subscriptions WHERE channel_id=$1 AND user_id=$2', [parsed.data, req.user.id]);
    } else {
      await pool.query('INSERT INTO channel_subscriptions(channel_id,user_id) VALUES($1,$2)', [parsed.data, req.user.id]);
    }
    const count = await pool.query('SELECT count(*)::int AS n FROM channel_subscriptions WHERE channel_id=$1', [parsed.data]);
    res.json({ _ok: true, followed: !current.rowCount, followers: count.rows[0].n });
  } catch (error) { next(error); }
});

router.get('/channels/:id/posts', requireAuth, async (req, res, next) => {
  const parsed = z.string().uuid().safeParse(req.params.id);
  if (!parsed.success) return res.status(400).json({ _ok: false, error: 'INVALID_CHANNEL' });
  if (!ready(res)) return;
  try {
    const channel = await pool.query(
      'SELECT id,name,description,owner_id,(owner_id=$2) AS mine FROM channels WHERE id=$1 AND deleted_at IS NULL',
      [parsed.data, req.user.id]
    );
    if (!channel.rowCount) return res.status(404).json({ _ok: false, error: 'CHANNEL_NOT_FOUND' });
    const posts = await pool.query(
      `SELECT p.id,p.body,p.created_at,p.author_id
       FROM channel_posts p WHERE p.channel_id=$1 AND p.deleted_at IS NULL
       ORDER BY p.created_at DESC LIMIT 100`,
      [parsed.data]
    );
    res.set('Cache-Control', 'private, no-store');
    res.json({ channel: channel.rows[0], list: posts.rows });
  } catch (error) { next(error); }
});

router.post('/channels/:id/posts', requireAuth, async (req, res, next) => {
  const id = z.string().uuid().safeParse(req.params.id);
  const parsed = z.object({ text: z.string().trim().min(1).max(2000) }).strict().safeParse(req.body);
  if (!id.success || !parsed.success) return res.status(400).json({ _ok: false, error: 'INVALID_CHANNEL_POST' });
  if (!ready(res)) return;
  try {
    const result = await pool.query(
      `INSERT INTO channel_posts(channel_id,author_id,body)
       SELECT c.id,$2,$3 FROM channels c
       WHERE c.id=$1 AND c.owner_id=$2 AND c.deleted_at IS NULL
       RETURNING id,channel_id,author_id,body,created_at`,
      [id.data, req.user.id, parsed.data.text]
    );
    if (!result.rowCount) return res.status(403).json({ _ok: false, error: 'CHANNEL_OWNER_REQUIRED' });
    res.status(201).json({ _ok: true, post: result.rows[0] });
  } catch (error) { next(error); }
});

router.delete('/channels/:id', requireAuth, async (req, res, next) => {
  const id = z.string().uuid().safeParse(req.params.id);
  if (!id.success) return res.status(400).json({ _ok: false, error: 'INVALID_CHANNEL' });
  if (!ready(res)) return;
  try {
    const result = await pool.query(
      'UPDATE channels SET deleted_at=now() WHERE id=$1 AND owner_id=$2 AND deleted_at IS NULL',
      [id.data, req.user.id]
    );
    if (!result.rowCount) return res.status(404).json({ _ok: false, error: 'CHANNEL_NOT_FOUND' });
    res.json({ _ok: true });
  } catch (error) { next(error); }
});

module.exports = router;
