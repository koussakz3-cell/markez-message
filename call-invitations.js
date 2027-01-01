'use strict';

const router = require('express').Router();
const { z } = require('zod');
const { pool, isDatabaseAvailable } = require('./database');
const { requireAuth } = require('./require-auth');

router.get('/pending', requireAuth, async (req, res, next) => {
  if (!isDatabaseAvailable()) return res.status(503).json({ error: 'DATABASE_UNAVAILABLE' });
  try {
    const result = await pool.query(
      `UPDATE call_invitations
       SET status='missed', updated_at=now()
       WHERE recipient_user_id=$1
         AND recipient_profile_id=(SELECT active_profile_id FROM accounts WHERE id=$1)
         AND status='pending' AND expires_at <= now()`,
      [req.user.id]
    );
    const pending = await pool.query(
      `SELECT i.id, i.call_data AS data, i.created_at,
              a.phone_e164 AS "from",
              COALESCE(p.display_name,a.phone_e164) AS name,
              CASE WHEN av.image_data IS NULL THEN NULL
                   ELSE 'data:' || av.content_type || ';base64,' || encode(av.image_data,'base64') END AS avatar
       FROM call_invitations i
       JOIN accounts a ON a.id=i.caller_user_id
       LEFT JOIN profiles p ON p.id=i.caller_profile_id AND p.account_id=i.caller_user_id
       LEFT JOIN profile_avatars av ON av.profile_id=i.caller_profile_id
       JOIN accounts me ON me.id=i.recipient_user_id
       WHERE i.recipient_user_id=$1 AND i.recipient_profile_id=me.active_profile_id
         AND i.status='pending' AND i.expires_at>now()
       ORDER BY i.created_at DESC LIMIT 5`,
      [req.user.id]
    );
    res.set('Cache-Control','private, no-store');
    res.json({ invitations: pending.rows.map(row => ({
      id: row.id, from: row.from, name: row.name, avatar: row.avatar, data: row.data,
      ts: new Date(row.created_at).getTime()
    })) });
  } catch (error) { next(error); }
});

router.get('/history', requireAuth, async (req, res, next) => {
  if (!isDatabaseAvailable()) return res.status(503).json({ error: 'DATABASE_UNAVAILABLE' });
  try {
    await pool.query(
      `UPDATE call_invitations SET status='missed',updated_at=now()
       WHERE recipient_user_id=$1
         AND recipient_profile_id=(SELECT active_profile_id FROM accounts WHERE id=$1)
         AND status='pending' AND expires_at<=now()`,
      [req.user.id]
    );
    const result = await pool.query(
      `SELECT i.id,i.status,i.created_at,
              CASE WHEN i.caller_user_id=$1 THEN 'outgoing' ELSE 'incoming' END AS direction,
              a.phone_e164 AS peer_phone,
              COALESCE(p.display_name,a.phone_e164) AS name
       FROM call_invitations i
       JOIN accounts me ON me.id=$1
       JOIN accounts a ON a.id=CASE WHEN i.caller_user_id=$1 THEN i.recipient_user_id ELSE i.caller_user_id END
       LEFT JOIN profiles p ON p.id=CASE WHEN i.caller_user_id=$1 THEN i.recipient_profile_id ELSE i.caller_profile_id END
         AND p.account_id=a.id
       WHERE ((i.recipient_user_id=$1 AND i.recipient_profile_id=me.active_profile_id)
           OR (i.caller_user_id=$1 AND i.caller_profile_id=me.active_profile_id))
         AND i.status IN ('missed','declined','accepted')
       ORDER BY i.created_at DESC LIMIT 30`,
      [req.user.id]
    );
    res.set('Cache-Control','private, no-store');
    res.json({ calls: result.rows.map(row => ({ id:row.id,status:row.status,direction:row.direction,phone:row.peer_phone,name:row.name,ts:new Date(row.created_at).getTime() })) });
  } catch (error) { next(error); }
});

router.patch('/:id', requireAuth, async (req, res, next) => {
  const id = z.string().uuid().safeParse(req.params.id);
  const status = z.enum(['accepted','declined','cancelled']).safeParse(req.body && req.body.status);
  if (!id.success || !status.success) return res.status(400).json({ error: 'INVALID_CALL_INVITATION' });
  if (!isDatabaseAvailable()) return res.status(503).json({ error: 'DATABASE_UNAVAILABLE' });
  try {
    const result = await pool.query(
      `UPDATE call_invitations SET status=$3,updated_at=now()
       WHERE id=$1 AND status='pending' AND expires_at>now()
         AND ((recipient_user_id=$2 AND recipient_profile_id=(SELECT active_profile_id FROM accounts WHERE id=$2) AND $3 IN ('accepted','declined'))
           OR (caller_user_id=$2 AND caller_profile_id=(SELECT active_profile_id FROM accounts WHERE id=$2) AND $3='cancelled'))
       RETURNING id,status`,
      [id.data, req.user.id, status.data]
    );
    if (!result.rowCount) return res.status(404).json({ error: 'CALL_INVITATION_NOT_FOUND' });
    res.json({ ok:true, status:result.rows[0].status });
  } catch (error) { next(error); }
});

module.exports = router;
