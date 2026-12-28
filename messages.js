'use strict';
const router = require('express').Router();
const { z } = require('zod');
const { pool } = require('../config/database');
const { requireAuth } = require('../security/require-auth');

const messageSchema = z.object({
  conversationId: z.string().uuid(),
  clientMessageId: z.string().uuid(),
  body: z.string().trim().min(1).max(4000)
});

router.post('/', requireAuth, async (req, res, next) => {
  try {
    const parsed = messageSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'INVALID_MESSAGE' });

    // The authenticated user ID must come from verified authentication, never the request body.
    const { conversationId, clientMessageId, body } = parsed.data;
    const result = await pool.query(
      `INSERT INTO messages
       (conversation_id, sender_user_id, client_message_id, body, status)
       VALUES ($1, $2, $3, $4, 'accepted_by_server')
       ON CONFLICT (sender_user_id, client_message_id)
       DO UPDATE SET client_message_id = EXCLUDED.client_message_id
       RETURNING id, status, created_at`,
      [conversationId, req.user.id, clientMessageId, body]
    );
    res.status(201).json({
      message: result.rows[0],
      // UI meaning: two red arrows = accepted by server, not yet confirmed delivered.
      statusMeaning: 'accepted_by_server'
    });
  } catch (error) { next(error); }
});

module.exports = router;
