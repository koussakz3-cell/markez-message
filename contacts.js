'use strict';

const router = require('express').Router();
const { z } = require('zod');
const { pool, isDatabaseAvailable } = require('./database');
const { requireAuth } = require('./require-auth');
const phone = z.string().regex(/^\+[1-9][0-9]{7,14}$/);

function unavailable(res) {
  if (isDatabaseAvailable()) return false;
  res.status(503).json({ error: 'DATABASE_UNAVAILABLE' });
  return true;
}

router.get('/lookup', requireAuth, async (req, res, next) => {
  const parsed = phone.safeParse(req.query.phone);
  if (!parsed.success) return res.status(400).json({ _ok: false, error: 'INVALID_PHONE' });
  if (unavailable(res)) return;
  try {
    const result = await pool.query(
      `SELECT a.phone_e164 AS phone, COALESCE(p.display_name, a.phone_e164) AS name,
              CASE WHEN av.image_data IS NULL THEN NULL
                   ELSE 'data:' || av.content_type || ';base64,' || encode(av.image_data, 'base64') END AS photo
       FROM accounts a
       LEFT JOIN LATERAL (SELECT display_name FROM profiles WHERE id=a.active_profile_id AND account_id=a.id LIMIT 1) p ON true
       LEFT JOIN LATERAL (SELECT content_type, image_data FROM profile_avatars WHERE profile_id=a.active_profile_id LIMIT 1) av ON true
       LEFT JOIN account_preferences ap ON ap.account_id=a.id
       WHERE a.phone_e164=$1 AND a.status='active'
         AND (COALESCE(ap.discoverable, true) OR EXISTS (
           SELECT 1 FROM conversation_members mine
           JOIN conversation_members other ON other.conversation_id=mine.conversation_id
           JOIN conversations c ON c.id=mine.conversation_id AND c.kind='direct'
           WHERE mine.user_id=$2
             AND mine.profile_id=(SELECT active_profile_id FROM accounts WHERE id=$2)
             AND other.user_id=a.id
             AND other.profile_id=a.active_profile_id
         )) LIMIT 1`,
      [parsed.data, req.user.id]
    );
    res.json({ _ok: true, exists: Boolean(result.rowCount), ...(result.rows[0] || {}) });
  } catch (error) { next(error); }
});

router.get('/suggest', requireAuth, async (req, res, next) => {
  const q = String(req.query.q || '').replace(/\D/g, '').slice(0, 15);
  if (q.length < 5) return res.json({ list: [] });
  if (unavailable(res)) return;
  try {
    const result = await pool.query(
      `SELECT a.phone_e164 AS phone, COALESCE(p.display_name, a.phone_e164) AS name,
              CASE WHEN av.image_data IS NULL THEN NULL
                   ELSE 'data:' || av.content_type || ';base64,' || encode(av.image_data, 'base64') END AS photo
       FROM accounts a
       LEFT JOIN LATERAL (SELECT display_name FROM profiles WHERE id=a.active_profile_id AND account_id=a.id LIMIT 1) p ON true
       LEFT JOIN LATERAL (SELECT content_type, image_data FROM profile_avatars WHERE profile_id=a.active_profile_id LIMIT 1) av ON true
       LEFT JOIN account_preferences ap ON ap.account_id=a.id
       WHERE a.status='active' AND COALESCE(ap.discoverable,true)
         AND regexp_replace(a.phone_e164, '\\D', '', 'g') LIKE '%' || $1 || '%'
         AND a.id <> $2
       ORDER BY p.display_name NULLS LAST LIMIT 12`,
      [q, req.user.id]
    );
    res.json({ list: result.rows });
  } catch (error) { next(error); }
});

router.get('/discover', requireAuth, async (req, res, next) => {
  if (unavailable(res)) return;
  try {
    const result = await pool.query(
      `SELECT a.phone_e164 AS phone, COALESCE(p.display_name, a.phone_e164) AS name,
              CASE WHEN av.image_data IS NULL THEN NULL
                   ELSE 'data:' || av.content_type || ';base64,' || encode(av.image_data, 'base64') END AS photo
       FROM accounts a
       LEFT JOIN LATERAL (SELECT display_name FROM profiles WHERE id=a.active_profile_id AND account_id=a.id LIMIT 1) p ON true
       LEFT JOIN LATERAL (SELECT content_type, image_data FROM profile_avatars WHERE profile_id=a.active_profile_id LIMIT 1) av ON true
       LEFT JOIN account_preferences ap ON ap.account_id=a.id
       WHERE a.status='active' AND COALESCE(ap.discoverable,true) AND a.id<>$1
         AND NOT EXISTS (SELECT 1 FROM conversation_members cm
                         WHERE cm.user_id=$1
                           AND cm.profile_id=(SELECT active_profile_id FROM accounts WHERE id=$1)
                           AND cm.conversation_id IN (
                             SELECT conversation_id FROM conversation_members other
                             WHERE other.user_id=a.id AND other.profile_id=a.active_profile_id
                           ))
       ORDER BY a.created_at DESC LIMIT 20`,
      [req.user.id]
    );
    res.json({ list: result.rows });
  } catch (error) { next(error); }
});

router.post('/visible', requireAuth, async (req, res, next) => {
  const parsed = z.object({ v: z.boolean() }).strict().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ _ok: false, error: 'INVALID_PREFERENCE' });
  if (unavailable(res)) return;
  try {
    await pool.query(
      'INSERT INTO account_preferences (account_id, discoverable) VALUES ($1,$2) ON CONFLICT (account_id) DO UPDATE SET discoverable=EXCLUDED.discoverable, updated_at=now()',
      [req.user.id, parsed.data.v]
    );
    res.json({ _ok: true });
  } catch (error) { next(error); }
});

router.post('/prefs', requireAuth, async (req, res, next) => {
  const parsed = z.object({ hide: z.boolean() }).strict().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ _ok: false, error: 'INVALID_PREFERENCE' });
  if (unavailable(res)) return;
  try {
    await pool.query(
      'INSERT INTO account_preferences (account_id, hide_presence) VALUES ($1,$2) ON CONFLICT (account_id) DO UPDATE SET hide_presence=EXCLUDED.hide_presence, updated_at=now()',
      [req.user.id, parsed.data.hide]
    );
    res.json({ _ok: true });
  } catch (error) { next(error); }
});

router.post('/block', requireAuth, async (req, res, next) => {
  const parsed = z.object({ phone, on: z.boolean() }).strict().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ _ok: false, error: 'INVALID_BLOCK_REQUEST' });
  if (unavailable(res)) return;
  try {
    const target = await pool.query('SELECT id FROM accounts WHERE phone_e164=$1 AND status=\'active\'', [parsed.data.phone]);
    if (!target.rowCount) return res.status(404).json({ _ok: false, error: 'ACCOUNT_NOT_FOUND' });
    const id = target.rows[0].id;
    if (id === req.user.id) return res.status(400).json({ _ok: false, error: 'CANNOT_BLOCK_SELF' });
    if (parsed.data.on) {
      await pool.query('INSERT INTO contact_blocks (blocker_user_id, blocked_user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [req.user.id,id]);
    } else {
      await pool.query('DELETE FROM contact_blocks WHERE blocker_user_id=$1 AND blocked_user_id=$2', [req.user.id,id]);
    }
    res.json({ _ok: true, blocked: parsed.data.on });
  } catch (error) { next(error); }
});

router.post('/report', requireAuth, async (req, res, next) => {
  const parsed = z.object({
    phone,
    reason: z.string().trim().min(1).max(80),
    msgs: z.array(z.string().max(500)).max(5).default([])
  }).strict().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ _ok: false, error: 'INVALID_REPORT' });
  if (unavailable(res)) return;
  try {
    const target = await pool.query('SELECT id FROM accounts WHERE phone_e164=$1 AND status=\'active\'', [parsed.data.phone]);
    if (!target.rowCount) return res.status(404).json({ _ok: false, error: 'ACCOUNT_NOT_FOUND' });
    if (target.rows[0].id === req.user.id) return res.status(400).json({ _ok: false, error: 'CANNOT_REPORT_SELF' });
    await pool.query(
      'INSERT INTO abuse_reports (reporter_user_id, reported_user_id, reason, message_excerpt) VALUES ($1,$2,$3,$4::jsonb)',
      [req.user.id, target.rows[0].id, parsed.data.reason, JSON.stringify(parsed.data.msgs)]
    );
    res.status(201).json({ _ok: true });
  } catch (error) { next(error); }
});

module.exports = router;
