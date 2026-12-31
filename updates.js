'use strict';

const router = require('express').Router();
const { pool, isDatabaseAvailable } = require('./database');
const { requireAuth } = require('./require-auth');

router.get('/', requireAuth, async (req, res, next) => {
  const raw = req.query.t === undefined ? '0' : String(req.query.t);
  if (!/^[0-9]{1,16}$/.test(raw)) {
    return res.status(400).json({ error: 'INVALID_UPDATE_CURSOR' });
  }
  const cursor = Number(raw);
  if (!Number.isSafeInteger(cursor) || cursor < 0) {
    return res.status(400).json({ error: 'INVALID_UPDATE_CURSOR' });
  }
  if (!isDatabaseAvailable()) {
    return res.status(503).json({ error: 'DATABASE_UNAVAILABLE' });
  }

  try {
    const result = await pool.query(
      `SELECT m.id::text AS id,
              COALESCE(receipts.read_at IS NOT NULL, false) AS rd,
              COALESCE(receipts.delivered_at IS NOT NULL, false) AS dl,
              COALESCE(reactions.rx, '{}'::json) AS rx,
              (m.deleted_at IS NOT NULL) AS del
       FROM messages m
       JOIN conversation_members mine
         ON mine.conversation_id = m.conversation_id AND mine.user_id = $1
       JOIN accounts current_account
         ON current_account.id = mine.user_id AND current_account.active_profile_id = mine.profile_id
       LEFT JOIN LATERAL (
         SELECT bool_or(mr.read_at IS NOT NULL) AS read_at,
                bool_or(mr.delivered_at IS NOT NULL) AS delivered_at,
                max(GREATEST(mr.delivered_at, COALESCE(mr.read_at, mr.delivered_at))) AS changed_at
         FROM message_receipts mr
         WHERE m.sender_user_id = $1 AND mr.message_id = m.id
       ) receipts ON true
       LEFT JOIN LATERAL (
         SELECT json_object_agg(r.user_id::text, r.emoji) AS rx,
                max(r.updated_at) AS changed_at
         FROM message_reactions r
         WHERE r.message_id = m.id
       ) reactions ON true
       WHERE (m.deleted_at IS NOT NULL AND m.deleted_at > to_timestamp($2 / 1000.0))
          OR receipts.changed_at > to_timestamp($2 / 1000.0)
          OR reactions.changed_at > to_timestamp($2 / 1000.0)
       ORDER BY GREATEST(
         COALESCE(m.deleted_at, '-infinity'::timestamptz),
         COALESCE(receipts.changed_at, '-infinity'::timestamptz),
         COALESCE(reactions.changed_at, '-infinity'::timestamptz)
       ) ASC
       LIMIT 500`,
      [req.user.id, cursor]
    );
    res.set('Cache-Control', 'private, no-store');
    res.json({
      list: result.rows.map(row => ({
        id: row.id,
        rd: row.rd,
        dl: row.dl,
        rx: row.rx || {},
        del: row.del
      })),
      now: Date.now()
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
