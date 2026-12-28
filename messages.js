'use strict';

const router = require('express').Router();
const { z } = require('zod');
const { pool, isDatabaseAvailable } = require('./database');
const { requireAuth } = require('./require-auth');

const messageSchema = z.object({
  conversationId: z.string().uuid(),
  clientMessageId: z.string().uuid(),
  body: z.string().trim().min(1).max(4000)
});

router.post('/', requireAuth, async (req, res, next) => {
  try {
    const parsed = messageSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'INVALID_MESSAGE' });

    if (!isDatabaseAvailable()) {
      return res.status(503).json({
        error: 'DATABASE_UNAVAILABLE',
        message: 'Le serveur est en ligne, mais l’enregistrement des messages est indisponible tant que la base de données n’est pas connectée.'
      });
    }

    const { conversationId, clientMessageId, body } = parsed.data;

    // Never accept a message solely because the sender has a valid token.
    // The sender must be an explicitly registered member of this conversation.
    const membership = await pool.query(
      `SELECT 1 FROM conversation_members
       WHERE conversation_id = $1 AND user_id = $2
       LIMIT 1`,
      [conversationId, req.user.id]
    );
    if (membership.rowCount === 0) {
      return res.status(403).json({ error: 'NOT_CONVERSATION_MEMBER' });
    }

    const result = await pool.query(
      `INSERT INTO messages
       (conversation_id, sender_user_id, client_message_id, body, status)
       VALUES ($1, $2, $3, $4, 'accepted_by_server')
       ON CONFLICT (sender_user_id, client_message_id)
       DO UPDATE SET client_message_id = EXCLUDED.client_message_id
       WHERE messages.conversation_id = EXCLUDED.conversation_id
         AND messages.body = EXCLUDED.body
       RETURNING id, status, created_at`,
      [conversationId, req.user.id, clientMessageId, body]
    );

    if (result.rowCount === 0) {
      return res.status(409).json({ error: 'CLIENT_MESSAGE_ID_CONFLICT' });
    }

    res.status(201).json({ message: result.rows[0], statusMeaning: 'accepted_by_server' });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
