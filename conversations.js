'use strict';

const router = require('express').Router();
const { z } = require('zod');
const { pool, isDatabaseAvailable } = require('./database');
const { requireAuth } = require('./require-auth');

const phone = z.string().regex(/^\\+[1-9][0-9]{7,14}$/);
const directSchema = z.object({ phone });
const groupSchema = z.object({
  name: z.string().trim().min(1).max(80),
  members: z.array(phone).min(1).max(99)
}).refine((value) => new Set(value.members).size === value.members.length, {
  message: 'DUPLICATE_GROUP_MEMBERS'
});
const uuidSchema = z.string().uuid();

function unavailable(res) {
  if (isDatabaseAvailable()) return false;
  res.status(503).json({ error: 'DATABASE_UNAVAILABLE' });
  return true;
}

router.get('/', requireAuth, async (req, res, next) => {
  if (unavailable(res)) return;
  try {
    const result = await pool.query(
      `SELECT c.id, c.kind, c.title, c.created_at, c.updated_at,
              CASE WHEN c.kind = 'group' THEN NULL ELSE other.phone_e164 END AS other_phone,
              CASE WHEN c.kind = 'group' THEN NULL ELSE other.display_name END AS other_name,
              CASE WHEN c.kind = 'group' THEN NULL ELSE other.avatar END AS other_avatar,
              latest.body AS last_message, latest.created_at AS last_message_at,
              (SELECT count(*)::int FROM conversation_members cm2 WHERE cm2.conversation_id = c.id) AS member_count
       FROM accounts current_account
       JOIN conversation_members mine
         ON mine.user_id = current_account.id
        AND mine.profile_id = current_account.active_profile_id
       JOIN conversations c ON c.id = mine.conversation_id
       LEFT JOIN LATERAL (
         SELECT a.phone_e164, p.display_name,
                CASE WHEN av.image_data IS NULL THEN NULL
                     ELSE 'data:' || av.content_type || ';base64,' || encode(av.image_data,'base64') END AS avatar
         FROM conversation_members cm
         JOIN accounts a ON a.id = cm.user_id
         JOIN profiles p ON p.id = cm.profile_id
         LEFT JOIN profile_avatars av ON av.profile_id=p.id
         WHERE cm.conversation_id = c.id AND cm.user_id <> $1
         ORDER BY cm.joined_at LIMIT 1
       ) other ON c.kind = 'direct'
       LEFT JOIN LATERAL (
         SELECT body, created_at FROM messages
         WHERE conversation_id = c.id ORDER BY created_at DESC LIMIT 1
       ) latest ON true
       WHERE current_account.id = $1
       ORDER BY COALESCE(latest.created_at, c.updated_at) DESC
       LIMIT 200`,
      [req.user.id]
    );
    res.json({ list: result.rows });
  } catch (error) { next(error); }
});

router.post('/direct', requireAuth, async (req, res, next) => {
  const parsed = directSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'INVALID_PHONE' });
  if (unavailable(res)) return;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const current = await client.query('SELECT active_profile_id FROM accounts WHERE id=$1 FOR UPDATE', [req.user.id]);
    const ownProfileId = current.rows[0] && current.rows[0].active_profile_id;
    if (!ownProfileId) { await client.query('ROLLBACK'); return res.status(409).json({ error: 'ACTIVE_PROFILE_REQUIRED' }); }
    const found = await client.query(
      'SELECT id, active_profile_id FROM accounts WHERE phone_e164 = $1 AND status = $2',
      [parsed.data.phone, 'active']
    );
    if (!found.rowCount || !found.rows[0].active_profile_id) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'ACCOUNT_OR_ACTIVE_PROFILE_NOT_FOUND' });
    }
    const otherId = found.rows[0].id;
    const otherProfileId = found.rows[0].active_profile_id;
    if (otherId === req.user.id) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'CANNOT_CHAT_WITH_SELF' });
    }
    const participants = [[req.user.id, ownProfileId], [otherId, otherProfileId]]
      .sort((left, right) => left[0].localeCompare(right[0]));
    const directLockKey = participants.map(([accountId, profileId]) => accountId + ':' + profileId).join(':');
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [directLockKey]);
    const existing = await client.query(
      `SELECT c.id FROM conversations c
       JOIN conversation_members a ON a.conversation_id=c.id AND a.user_id=$1 AND a.profile_id=$3
       JOIN conversation_members b ON b.conversation_id=c.id AND b.user_id=$2 AND b.profile_id=$4
       WHERE c.kind='direct'
         AND (SELECT count(*) FROM conversation_members x WHERE x.conversation_id=c.id)=2
       LIMIT 1`,
      [req.user.id, otherId, ownProfileId, otherProfileId]
    );
    let conversationId;
    let created = false;
    if (existing.rowCount) conversationId = existing.rows[0].id;
    else {
      const inserted = await client.query("INSERT INTO conversations (kind, created_by) VALUES ('direct', $1) RETURNING id", [req.user.id]);
      conversationId = inserted.rows[0].id;
      await client.query(
        'INSERT INTO conversation_members (conversation_id,user_id,profile_id) VALUES ($1,$2,$3),($1,$4,$5)',
        [conversationId, req.user.id, ownProfileId, otherId, otherProfileId]
      );
      created = true;
    }
    await client.query('COMMIT');
    res.status(created ? 201 : 200).json({ id: conversationId, kind: 'direct', created });
  } catch (error) {
    await client.query('ROLLBACK');
    next(error);
  } finally { client.release(); }
});

router.post('/group', requireAuth, async (req, res, next) => {
  const parsed = groupSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'INVALID_GROUP' });
  if (unavailable(res)) return;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const own = await client.query('SELECT active_profile_id FROM accounts WHERE id=$1 FOR UPDATE', [req.user.id]);
    const ownProfileId = own.rows[0] && own.rows[0].active_profile_id;
    if (!ownProfileId) { await client.query('ROLLBACK'); return res.status(409).json({ error: 'ACTIVE_PROFILE_REQUIRED' }); }
    const accounts = await client.query(
      'SELECT id, phone_e164, active_profile_id FROM accounts WHERE phone_e164 = ANY($1::text[]) AND status = $2',
      [parsed.data.members, 'active']
    );
    if (accounts.rowCount !== parsed.data.members.length || accounts.rows.some(a => !a.active_profile_id)) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'ONE_OR_MORE_MEMBERS_NOT_FOUND' });
    }
    if (accounts.rows.some(account => account.id === req.user.id)) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'OWNER_ALREADY_IN_MEMBERS' });
    }
    const created = await client.query("INSERT INTO conversations (kind,title,created_by) VALUES ('group',$1,$2) RETURNING id", [parsed.data.name, req.user.id]);
    const conversationId = created.rows[0].id;
    await client.query(
      'INSERT INTO conversation_members (conversation_id,user_id,profile_id,role) VALUES ($1,$2,$3,\'admin\')',
      [conversationId, req.user.id, ownProfileId]
    );
    for (const account of accounts.rows) {
      await client.query(
        'INSERT INTO conversation_members (conversation_id,user_id,profile_id,role) VALUES ($1,$2,$3,\'member\')',
        [conversationId, account.id, account.active_profile_id]
      );
    }
    await client.query('COMMIT');
    res.status(201).json({ id: conversationId, kind: 'group', title: parsed.data.name, memberCount: accounts.rows.length + 1 });
  } catch (error) {
    await client.query('ROLLBACK');
    next(error);
  } finally { client.release(); }
});

router.get('/:id/messages', requireAuth, async (req, res, next) => {
  if (!uuidSchema.safeParse(req.params.id).success) return res.status(400).json({ error: 'INVALID_CONVERSATION_ID' });
  const before = req.query.before ? new Date(req.query.before) : null;
  if (before && Number.isNaN(before.getTime())) return res.status(400).json({ error: 'INVALID_CURSOR' });
  if (unavailable(res)) return;
  try {
    const membership = await pool.query(
      `SELECT 1 FROM conversation_members cm
       JOIN accounts a ON a.id=cm.user_id AND a.active_profile_id=cm.profile_id
       WHERE cm.conversation_id=$1 AND cm.user_id=$2`,
      [req.params.id, req.user.id]
    );
    if (!membership.rowCount) return res.status(403).json({ error: 'NOT_CONVERSATION_MEMBER' });
    const result = await pool.query(
      `SELECT m.id,m.sender_user_id,m.profile_id,m.client_message_id,
              CASE WHEN m.deleted_at IS NULL THEN m.body ELSE '' END AS body,
              (m.deleted_at IS NOT NULL) AS deleted,m.status,m.created_at,
              COALESCE((SELECT json_object_agg(r.user_id::text,r.emoji) FROM message_reactions r WHERE r.message_id=m.id),'{}'::json) AS reactions,
              CASE WHEN m.attachment_data IS NULL THEN NULL
                   ELSE json_build_object('id',m.id,'name',m.attachment_name,'type',m.attachment_type,'size',m.attachment_size) END AS file
       FROM messages m WHERE m.conversation_id=$1
         AND ($2::timestamptz IS NULL OR m.created_at<$2)
       ORDER BY m.created_at DESC LIMIT 50`,
      [req.params.id, before]
    );
    res.json({ list: result.rows.reverse(), hasMore: result.rowCount === 50 });
  } catch (error) { next(error); }
});

module.exports = router;
