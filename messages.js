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

    const savedMessage = result.rows[0];
    const realtime = req.app.get('realtime');
    if (realtime) {
      realtime.to('conversation:' + conversationId).emit('message:new', {
        conversationId,
        message: {
          id: savedMessage.id,
          sender_user_id: req.user.id,
          client_message_id: clientMessageId,
          body,
          status: savedMessage.status,
          created_at: savedMessage.created_at
        }
      });
    }
    res.status(201).json({ message: savedMessage, statusMeaning: 'accepted_by_server' });
  } catch (error) {
    next(error);
  }
});



const reactionSchema = z.object({
  sid: z.string().uuid(),
  e: z.enum(['👍', '❤️', '😂', '😮', '😢', '🙏'])
});

router.post('/react', requireAuth, async (req, res, next) => {
  try {
    const parsed = reactionSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'INVALID_REACTION' });
    if (!isDatabaseAvailable()) return res.status(503).json({ error: 'DATABASE_UNAVAILABLE' });

    const { sid, e } = parsed.data;
    const membership = await pool.query(
      `SELECT m.id
       FROM messages m
       JOIN conversation_members cm
         ON cm.conversation_id = m.conversation_id
        AND cm.user_id = $2
       WHERE m.id = $1 AND m.deleted_at IS NULL`,
      [sid, req.user.id]
    );
    if (!membership.rowCount) return res.status(404).json({ error: 'MESSAGE_NOT_AVAILABLE' });

    // Une personne ne possède qu'une réaction par message.
    // Retaper la même réaction la retire ; en choisir une autre la remplace.
    const current = await pool.query(
      'SELECT emoji FROM message_reactions WHERE message_id = $1 AND user_id = $2',
      [sid, req.user.id]
    );
    if (current.rowCount && current.rows[0].emoji === e) {
      await pool.query(
        'DELETE FROM message_reactions WHERE message_id = $1 AND user_id = $2',
        [sid, req.user.id]
      );
    } else {
      await pool.query(
        `INSERT INTO message_reactions (message_id, user_id, emoji)
         VALUES ($1, $2, $3)
         ON CONFLICT (message_id, user_id)
         DO UPDATE SET emoji = EXCLUDED.emoji, updated_at = now()`,
        [sid, req.user.id, e]
      );
    }

    const reactions = await pool.query(
      'SELECT user_id, emoji FROM message_reactions WHERE message_id = $1 ORDER BY created_at',
      [sid]
    );
    const rx = {};
    reactions.rows.forEach(row => { rx[row.user_id] = row.emoji; });
    res.json({ messageId: sid, rx });
  } catch (error) {
    next(error);
  }
});

router.post('/:id/delete', requireAuth, async (req, res, next) => {
  try {
    if (!z.string().uuid().safeParse(req.params.id).success) {
      return res.status(400).json({ error: 'INVALID_MESSAGE_ID' });
    }
    if (!isDatabaseAvailable()) {
      return res.status(503).json({ error: 'DATABASE_UNAVAILABLE' });
    }

    // Preserve the existing product rule: only the sender may delete for
    // everyone, in a direct conversation, within one hour of sending.
    const result = await pool.query(
      `UPDATE messages m
       SET deleted_at = COALESCE(m.deleted_at, now()), body = ''
       FROM conversations c
       WHERE m.id = $1
         AND c.id = m.conversation_id
         AND c.kind = 'direct'
         AND m.sender_user_id = $2
         AND m.created_at >= now() - interval '1 hour'
       RETURNING m.id, m.deleted_at`,
      [req.params.id, req.user.id]
    );
    if (!result.rowCount) {
      return res.status(404).json({ error: 'MESSAGE_NOT_DELETABLE' });
    }
    res.json({ messageId: result.rows[0].id, deleted: true, deletedAt: result.rows[0].deleted_at });
  } catch (error) {
    next(error);
  }
});


const receiptSchema = z.object({
  status: z.enum(['delivered', 'read'])
});

router.post('/:id/receipt', requireAuth, async (req, res, next) => {
  try {
    if (!z.string().uuid().safeParse(req.params.id).success) {
      return res.status(400).json({ error: 'INVALID_MESSAGE_ID' });
    }
    const parsed = receiptSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'INVALID_RECEIPT_STATUS' });
    if (!isDatabaseAvailable()) {
      return res.status(503).json({ error: 'DATABASE_UNAVAILABLE' });
    }

    // A recipient can acknowledge only a message in one of their conversations.
    // The sender cannot acknowledge their own message as delivered/read.
    const receipt = await pool.query(
      `INSERT INTO message_receipts
         (message_id, recipient_user_id, delivered_at, read_at)
       SELECT m.id, $2, now(),
              CASE WHEN $3 = 'read' THEN now() ELSE NULL END
       FROM messages m
       JOIN conversation_members cm
         ON cm.conversation_id = m.conversation_id
        AND cm.user_id = $2
       WHERE m.id = $1 AND m.sender_user_id <> $2
       ON CONFLICT (message_id, recipient_user_id)
       DO UPDATE SET
         delivered_at = COALESCE(message_receipts.delivered_at, EXCLUDED.delivered_at),
         read_at = COALESCE(message_receipts.read_at, EXCLUDED.read_at)
       RETURNING message_id, delivered_at, read_at`,
      [req.params.id, req.user.id, parsed.data.status]
    );
    if (!receipt.rowCount) return res.status(404).json({ error: 'MESSAGE_NOT_AVAILABLE' });

    // For group conversations, advance the message status only when every
    // other current member has provided the corresponding receipt.
    const updated = await pool.query(
      `UPDATE messages m
       SET status = CASE
         WHEN EXISTS (
           SELECT 1 FROM conversation_members cm
           WHERE cm.conversation_id = m.conversation_id
             AND cm.user_id <> m.sender_user_id
         ) AND NOT EXISTS (
           SELECT 1 FROM conversation_members cm
           LEFT JOIN message_receipts mr
             ON mr.message_id = m.id AND mr.recipient_user_id = cm.user_id
           WHERE cm.conversation_id = m.conversation_id
             AND cm.user_id <> m.sender_user_id
             AND mr.read_at IS NULL
         ) THEN 'read'
         WHEN EXISTS (
           SELECT 1 FROM conversation_members cm
           WHERE cm.conversation_id = m.conversation_id
             AND cm.user_id <> m.sender_user_id
         ) AND NOT EXISTS (
           SELECT 1 FROM conversation_members cm
           LEFT JOIN message_receipts mr
             ON mr.message_id = m.id AND mr.recipient_user_id = cm.user_id
           WHERE cm.conversation_id = m.conversation_id
             AND cm.user_id <> m.sender_user_id
             AND mr.delivered_at IS NULL
         ) THEN 'delivered'
         ELSE 'accepted_by_server'
       END
       WHERE m.id = $1
       RETURNING status`,
      [req.params.id]
    );

    res.json({
      messageId: req.params.id,
      receipt: receipt.rows[0],
      status: updated.rows[0].status
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
