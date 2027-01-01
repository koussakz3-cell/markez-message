'use strict';

const router = require('express').Router();
const { z } = require('zod');
const { pool, isDatabaseAvailable } = require('./database');
const { requireAuth } = require('./require-auth');

const phone = z.string().regex(/^\+[1-9][0-9]{7,14}$/);
const publishSchema = z.object({
  text: z.string().trim().min(1).max(200),
  bg: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  to: z.array(phone).min(1).max(200)
}).strict();

const statusMedia = require('./status-media-storage');

function recipientSchema(value) {
  return z.array(phone).min(1).max(200).parse(value);
}

async function validateRecipients(client, userId, profileId, recipients) {
  const allowed = await client.query(
    `SELECT DISTINCT a.id, a.phone_e164
     FROM accounts a
     JOIN conversation_members other_member ON other_member.user_id = a.id AND other_member.profile_id=a.active_profile_id
     JOIN conversations c ON c.id = other_member.conversation_id AND c.kind = 'direct'
     JOIN conversation_members mine_member
       ON mine_member.conversation_id = c.id AND mine_member.user_id = $1 AND mine_member.profile_id=$3
     WHERE a.phone_e164 = ANY($2::text[]) AND a.status = 'active'`,
    [userId, recipients, profileId]
  );
  return allowed.rowCount === recipients.length;
}

function unavailable(res) {
  if (isDatabaseAvailable()) return false;
  res.status(503).json({ error: 'DATABASE_UNAVAILABLE' });
  return true;
}

router.post('/media/upload-url', requireAuth, async (req, res, next) => {
  const schema = z.object({
    kind: z.enum(['image', 'video']),
    mime: z.string().min(3).max(100),
    sizeBytes: z.number().int().positive().max(statusMedia.MAX_STATUS_MEDIA_BYTES),
    to: z.array(phone).min(1).max(200)
  }).strict();
  const parsed = schema.safeParse(req.body);
  if (!parsed.success || !statusMedia.validateMedia(parsed.data?.kind, parsed.data?.mime, parsed.data?.sizeBytes)) {
    return res.status(400).json({ _ok: false, error: 'INVALID_STATUS_MEDIA' });
  }
  if (unavailable(res)) return;
  if (!statusMedia.isConfigured()) return res.status(503).json({ _ok: false, error: 'STATUS_MEDIA_STORAGE_NOT_CONFIGURED' });
  const recipients = [...new Set(parsed.data.to)];
  if (recipients.length !== parsed.data.to.length) return res.status(400).json({ _ok: false, error: 'DUPLICATE_RECIPIENT' });
  const client = await pool.connect();
  try {
    const active = await client.query(
      "SELECT active_profile_id FROM accounts WHERE id=$1 AND status='active'",
      [req.user.id]
    );
    if (!active.rowCount || !active.rows[0].active_profile_id) return res.status(409).json({ _ok: false, error: 'ACTIVE_PROFILE_REQUIRED' });
    const profileId = active.rows[0].active_profile_id;
    if (!await validateRecipients(client, req.user.id, profileId, recipients)) {
      return res.status(403).json({ _ok: false, error: 'STATUS_RECIPIENT_NOT_ALLOWED' });
    }
    const key = statusMedia.makeObjectKey(req.user.id, profileId);
    const uploadUrl = await statusMedia.createUploadUrl(key, parsed.data.mime);
    res.status(201).json({ _ok: true, uploadUrl, key, method: 'PUT', headers: { 'Content-Type': parsed.data.mime }, expiresIn: 300 });
  } catch (error) { next(error); }
  finally { client.release(); }
});

router.post('/media/complete', requireAuth, async (req, res, next) => {
  const schema = z.object({
    key: z.string().min(16).max(512),
    kind: z.enum(['image', 'video']),
    mime: z.string().min(3).max(100),
    sizeBytes: z.number().int().positive().max(statusMedia.MAX_STATUS_MEDIA_BYTES),
    to: z.array(phone).min(1).max(200)
  }).strict();
  const parsed = schema.safeParse(req.body);
  if (!parsed.success || !statusMedia.validateMedia(parsed.data?.kind, parsed.data?.mime, parsed.data?.sizeBytes)) {
    return res.status(400).json({ _ok: false, error: 'INVALID_STATUS_MEDIA' });
  }
  if (unavailable(res)) return;
  if (!statusMedia.isConfigured()) return res.status(503).json({ _ok: false, error: 'STATUS_MEDIA_STORAGE_NOT_CONFIGURED' });
  const recipients = [...new Set(parsed.data.to)];
  if (recipients.length !== parsed.data.to.length) return res.status(400).json({ _ok: false, error: 'DUPLICATE_RECIPIENT' });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const active = await client.query(
      "SELECT active_profile_id FROM accounts WHERE id=$1 AND status='active' FOR SHARE",
      [req.user.id]
    );
    if (!active.rowCount || !active.rows[0].active_profile_id) {
      await client.query('ROLLBACK');
      return res.status(409).json({ _ok: false, error: 'ACTIVE_PROFILE_REQUIRED' });
    }
    const profileId = active.rows[0].active_profile_id;
    const prefix = 'status-media/' + req.user.id + '/' + profileId + '/';
    if (!parsed.data.key.startsWith(prefix) || parsed.data.key.includes('..')) {
      await client.query('ROLLBACK');
      return res.status(403).json({ _ok: false, error: 'STATUS_MEDIA_KEY_FORBIDDEN' });
    }
    if (!await validateRecipients(client, req.user.id, profileId, recipients)) {
      await client.query('ROLLBACK');
      return res.status(403).json({ _ok: false, error: 'STATUS_RECIPIENT_NOT_ALLOWED' });
    }
    const object = await statusMedia.inspectObject(parsed.data.key);
    if (Number(object.ContentLength) !== parsed.data.sizeBytes || object.ContentType !== parsed.data.mime) {
      await client.query('ROLLBACK');
      return res.status(400).json({ _ok: false, error: 'STATUS_MEDIA_OBJECT_MISMATCH' });
    }
    const inserted = await client.query(
      `INSERT INTO statuses
       (author_user_id, author_profile_id, body, background_color, media_kind, media_mime, media_size_bytes, media_object_key)
       VALUES ($1,$2,NULL,'#00c896',$3,$4,$5,$6)
       RETURNING id, created_at, expires_at`,
      [req.user.id, profileId, parsed.data.kind, parsed.data.mime, parsed.data.sizeBytes, parsed.data.key]
    );
    const status = inserted.rows[0];
    await client.query(
      'INSERT INTO status_recipients (status_id, recipient_user_id, recipient_profile_id) SELECT $1, id, active_profile_id FROM accounts WHERE phone_e164 = ANY($2::text[]) AND active_profile_id IS NOT NULL',
      [status.id, recipients]
    );
    await client.query('COMMIT');
    res.status(201).json({ _ok: true, id: status.id, ts: new Date(status.created_at).getTime(), expiresAt: status.expires_at });
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch {}
    next(error);
  } finally { client.release(); }
});

router.get('/:id/media-url', requireAuth, async (req, res, next) => {
  if (unavailable(res)) return;
  if (!statusMedia.isConfigured()) return res.status(503).json({ error: 'STATUS_MEDIA_STORAGE_NOT_CONFIGURED' });
  try {
    const result = await pool.query(
      `SELECT s.media_object_key, s.media_mime
       FROM statuses s
       WHERE s.id=$1 AND s.expires_at > now()
         AND (
           (s.author_user_id=$2 AND s.author_profile_id=(SELECT active_profile_id FROM accounts WHERE id=$2))
           OR EXISTS (SELECT 1 FROM status_recipients sr WHERE sr.status_id=s.id
             AND sr.recipient_user_id=$2
             AND sr.recipient_profile_id=(SELECT active_profile_id FROM accounts WHERE id=$2))
         )`,
      [req.params.id, req.user.id]
    );
    if (!result.rowCount || !result.rows[0].media_object_key) return res.status(404).json({ error: 'STATUS_MEDIA_NOT_FOUND' });
    const url = await statusMedia.createReadUrl(result.rows[0].media_object_key);
    res.json({ _ok: true, url, mime: result.rows[0].media_mime, expiresIn: 120 });
  } catch (error) { next(error); }
});

router.get('/', requireAuth, async (req, res, next) => {
  if (unavailable(res)) return;
  try {
    const result = await pool.query(
      `SELECT s.id, s.body AS text, s.background_color AS bg,
              s.created_at, s.author_user_id, s.media_kind, s.media_mime, s.media_size_bytes,
              a.phone_e164 AS author_phone,
              COALESCE(p.display_name, a.phone_e164) AS author_name,
              (s.author_user_id = $1) AS mine
       FROM statuses s
       JOIN accounts a ON a.id = s.author_user_id
       JOIN profiles p ON p.id=s.author_profile_id AND p.account_id=a.id
       WHERE s.expires_at > now()
         AND (
           (s.author_user_id = $1 AND s.author_profile_id=(SELECT active_profile_id FROM accounts WHERE id=$1))
           OR EXISTS (
             SELECT 1 FROM status_recipients sr
             WHERE sr.status_id = s.id AND sr.recipient_user_id = $1
               AND sr.recipient_profile_id=(SELECT active_profile_id FROM accounts WHERE id=$1)
           )
         )
       ORDER BY s.created_at DESC
       LIMIT 300`,
      [req.user.id]
    );
    res.json({ list: result.rows.map(row => ({
      id: row.id,
      text: row.text,
      bg: row.bg,
      ts: new Date(row.created_at).getTime(),
      from: row.author_phone,
      name: row.author_name,
      mine: row.mine,
      mediaKind: row.media_kind,
      mediaMime: row.media_mime,
      mediaSizeBytes: row.media_size_bytes === null ? null : Number(row.media_size_bytes)
    })) });
  } catch (error) {
    next(error);
  }
});

router.post('/', requireAuth, async (req, res, next) => {
  const parsed = publishSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ _ok: false, error: 'INVALID_STATUS' });
  if (unavailable(res)) return;
  const recipients = [...new Set(parsed.data.to)];
  if (recipients.length !== parsed.data.to.length) {
    return res.status(400).json({ _ok: false, error: 'DUPLICATE_RECIPIENT' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const active = await client.query(
      'SELECT active_profile_id FROM accounts WHERE id=$1 AND status=\'active\' FOR SHARE',
      [req.user.id]
    );
    if (!active.rowCount || !active.rows[0].active_profile_id) {
      await client.query('ROLLBACK');
      return res.status(409).json({ _ok: false, error: 'ACTIVE_PROFILE_REQUIRED' });
    }
    const activeProfileId = active.rows[0].active_profile_id;
    const allowed = await client.query(
      `SELECT DISTINCT a.id, a.phone_e164
       FROM accounts a
       JOIN conversation_members other_member ON other_member.user_id = a.id AND other_member.profile_id=a.active_profile_id
       JOIN conversations c ON c.id = other_member.conversation_id AND c.kind = 'direct'
       JOIN conversation_members mine_member
         ON mine_member.conversation_id = c.id AND mine_member.user_id = $1 AND mine_member.profile_id=$3
       WHERE a.phone_e164 = ANY($2::text[]) AND a.status = 'active'`,
      [req.user.id, recipients, activeProfileId]
    );
    if (allowed.rowCount !== recipients.length) {
      await client.query('ROLLBACK');
      return res.status(403).json({ _ok: false, error: 'STATUS_RECIPIENT_NOT_ALLOWED' });
    }
    const inserted = await client.query(
      'INSERT INTO statuses (author_user_id, author_profile_id, body, background_color) VALUES ($1, $2, $3, $4) RETURNING id, created_at, expires_at',
      [req.user.id, activeProfileId, parsed.data.text, parsed.data.bg]
    );
    const status = inserted.rows[0];
    await client.query(
      'INSERT INTO status_recipients (status_id, recipient_user_id, recipient_profile_id) SELECT $1, id, active_profile_id FROM accounts WHERE phone_e164 = ANY($2::text[]) AND active_profile_id IS NOT NULL',
      [status.id, recipients]
    );
    await client.query('COMMIT');
    res.status(201).json({ _ok: true, id: status.id, ts: new Date(status.created_at).getTime(), expiresAt: status.expires_at });
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch {}
    next(error);
  } finally {
    client.release();
  }
});

router.post('/delete', requireAuth, async (req, res, next) => {
  const parsed = z.object({ id: z.string().uuid() }).strict().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'INVALID_STATUS_ID' });
  if (unavailable(res)) return;
  try {
    const result = await pool.query(
      'DELETE FROM statuses WHERE id = $1 AND author_user_id = $2 AND author_profile_id=(SELECT active_profile_id FROM accounts WHERE id=$2) RETURNING id, media_object_key',
      [parsed.data.id, req.user.id]
    );
    if (!result.rowCount) return res.status(404).json({ error: 'STATUS_NOT_FOUND' });
    if (result.rows[0].media_object_key && statusMedia.isConfigured()) {
      try { await statusMedia.deleteObject(result.rows[0].media_object_key); }
      catch (storageError) { console.error('Status media cleanup failed:', storageError.message); }
    }
    res.json({ _ok: true, id: result.rows[0].id, deleted: true });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
