'use strict';

const router = require('express').Router();
const { z } = require('zod');
const { pool, isDatabaseAvailable } = require('./database');
const { requireAuth } = require('./require-auth');

const phoneSchema = z.string().regex(/^\+[1-9][0-9]{7,14}$/);

router.get('/', requireAuth, async (req, res, next) => {
  const parsed = phoneSchema.safeParse(req.query.phone);
  if (!parsed.success) return res.status(400).json({ error: 'INVALID_PHONE' });
  if (!isDatabaseAvailable()) return res.status(503).json({ error: 'DATABASE_UNAVAILABLE' });

  try {
    const result = await pool.query(
      `SELECT other.id
       FROM conversation_members mine_member
       JOIN accounts mine ON mine.id=mine_member.user_id AND mine.active_profile_id=mine_member.profile_id
       JOIN conversations c ON c.id = mine_member.conversation_id AND c.kind = 'direct'
       JOIN conversation_members other_member
         ON other_member.conversation_id = c.id AND other_member.user_id <> mine_member.user_id
       JOIN accounts other ON other.id = other_member.user_id
         AND other.status = 'active' AND other.active_profile_id=other_member.profile_id
       WHERE mine_member.user_id = $1 AND other.phone_e164 = $2
       LIMIT 1`,
      [req.user.id, parsed.data]
    );
    if (!result.rowCount) return res.status(404).json({ error: 'CONTACT_NOT_FOUND' });

    const privacy = await pool.query('SELECT hide_presence FROM account_preferences WHERE account_id=$1', [result.rows[0].id]);
    const hidden = privacy.rowCount && privacy.rows[0].hide_presence;
    const realtime = req.app.get('realtime');
    const room = 'user:' + result.rows[0].id;
    const sockets = realtime && realtime.sockets && realtime.sockets.adapter.rooms.get(room);
    res.json({ online: !hidden && !!(sockets && sockets.size > 0) });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
