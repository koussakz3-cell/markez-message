'use strict';

const router = require('express').Router();
const { z } = require('zod');
const { pool, isDatabaseAvailable } = require('./database');
const { requireAuth } = require('./require-auth');
const { notifyConversationMembers } = require('./push');

const attachmentSchema = z.object({
  name: z.string().trim().min(1).max(120),
  type: z.string().min(1).max(120),
  data: z.string().min(4).max(4000000)
    .regex(/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/)
}).strict();
const messageSchema = z.object({
  conversationId: z.string().uuid(),
  clientMessageId: z.string().uuid(),
  body: z.string().trim().min(1).max(4000),
  attachment: attachmentSchema.optional()
}).strict();

const MAX_ATTACHMENT_BYTES = 3000000;
const FREE_ATTACHMENT_QUOTA_BYTES = 250 * 1024 * 1024;
const PREMIUM_ATTACHMENT_QUOTA_BYTES = 700 * 1024 * 1024;
const SAFE_INLINE_TYPES = new Set([
  'image/jpeg', 'image/png', 'image/webp', 'image/gif',
  'audio/webm', 'audio/ogg', 'audio/mpeg', 'audio/mp4', 'audio/wav',
  'video/mp4', 'video/webm', 'application/pdf', 'text/plain', 'application/zip'
]);

router.post('/', requireAuth, async (req, res, next) => {
  const parsed = messageSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'INVALID_MESSAGE' });
  if (!isDatabaseAvailable()) {
    return res.status(503).json({
      error: 'DATABASE_UNAVAILABLE',
      message: 'Le serveur est en ligne, mais l’enregistrement des messages est indisponible tant que la base de données n’est pas connectée.'
    });
  }

  const { conversationId, clientMessageId, body, attachment } = parsed.data;
  let attachmentData = null;
  let attachmentName = null;
  let attachmentType = null;
  let attachmentSize = null;
  if (attachment) {
    attachmentData = Buffer.from(attachment.data, 'base64');
    if (!attachmentData.length || attachmentData.length > MAX_ATTACHMENT_BYTES) {
      return res.status(413).json({ error: 'ATTACHMENT_TOO_LARGE', maxBytes: MAX_ATTACHMENT_BYTES });
    }
    attachmentName = attachment.name.replace(/[\/\\\x00-\x1f\x7f]/g, '_').trim().slice(0, 120) || 'fichier';
    const requestedType = attachment.type.toLowerCase().split(';')[0].trim();
    attachmentType = SAFE_INLINE_TYPES.has(requestedType) ? requestedType : 'application/octet-stream';
    attachmentSize = attachmentData.length;
  }

  let client;
  let transactionOpen = false;
  try {
    client = await pool.connect();
    await client.query('BEGIN');
    transactionOpen = true;
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [req.user.id]);
    const active = await client.query('SELECT active_profile_id FROM accounts WHERE id=$1 FOR SHARE', [req.user.id]);
    const activeProfileId = active.rows[0] && active.rows[0].active_profile_id;
    if (!activeProfileId) {
      await client.query('ROLLBACK'); transactionOpen = false;
      return res.status(409).json({ error: 'ACTIVE_PROFILE_REQUIRED' });
    }
    const membership = await client.query(
      'SELECT 1 FROM conversation_members WHERE conversation_id=$1 AND user_id=$2 AND profile_id=$3 LIMIT 1',
      [conversationId, req.user.id, activeProfileId]
    );
    if (!membership.rowCount) {
      await client.query('ROLLBACK');
      transactionOpen = false;
      return res.status(403).json({ error: 'NOT_CONVERSATION_MEMBER' });
    }

    const blocked = await client.query(
      `SELECT 1
       FROM conversations c
       JOIN conversation_members peer ON peer.conversation_id=c.id AND peer.user_id<>$2
       JOIN contact_blocks b
         ON (b.blocker_user_id=$2 AND b.blocked_user_id=peer.user_id)
         OR (b.blocker_user_id=peer.user_id AND b.blocked_user_id=$2)
       WHERE c.id=$1 AND c.kind='direct'
       LIMIT 1`,
      [conversationId, req.user.id]
    );
    if (blocked.rowCount) {
      await client.query('ROLLBACK');
      transactionOpen = false;
      return res.status(403).json({ error: 'CONTACT_BLOCKED' });
    }

    const existing = await client.query(
      'SELECT id, conversation_id, profile_id, body, attachment_name, attachment_type, attachment_data, attachment_size, status, created_at FROM messages WHERE sender_user_id = $1 AND client_message_id = $2 FOR UPDATE',
      [req.user.id, clientMessageId]
    );
    let savedMessage;
    let isNewMessage = false;
    if (existing.rowCount) {
      const old = existing.rows[0];
      const sameAttachment = (!attachmentData && !old.attachment_data) ||
        (attachmentData && old.attachment_data &&
         Buffer.from(old.attachment_data).equals(attachmentData) &&
         old.attachment_name === attachmentName && old.attachment_type === attachmentType);
      if (old.conversation_id !== conversationId || old.profile_id !== activeProfileId || old.body !== body || !sameAttachment) {
        await client.query('ROLLBACK');
        transactionOpen = false;
        return res.status(409).json({ error: 'CLIENT_MESSAGE_ID_CONFLICT' });
      }
      savedMessage = old;
    } else {
      if (attachmentSize) {
        const usage = await client.query(
          'SELECT COALESCE(SUM(attachment_size), 0)::bigint AS used FROM messages WHERE sender_user_id = $1 AND attachment_data IS NOT NULL AND deleted_at IS NULL',
          [req.user.id]
        );
        const entitlement = await client.query(
          'SELECT premium_until FROM accounts WHERE id = $1',
          [req.user.id]
        );
        const premiumUntil = entitlement.rows[0] && entitlement.rows[0].premium_until;
        const creatorAccess = Boolean(process.env.CREATOR_ACCOUNT_ID &&
          req.user.id === process.env.CREATOR_ACCOUNT_ID);
        const premiumAccess = Boolean(premiumUntil && new Date(premiumUntil) > new Date());
        const maxQuota = creatorAccess || premiumAccess
          ? PREMIUM_ATTACHMENT_QUOTA_BYTES
          : FREE_ATTACHMENT_QUOTA_BYTES;
        if (Number(usage.rows[0].used) + attachmentSize > maxQuota) {
          await client.query('ROLLBACK');
          transactionOpen = false;
          return res.status(413).json({ error: 'ATTACHMENT_QUOTA_EXCEEDED', maxBytes: maxQuota });
        }
      }
      const inserted = await client.query(
        "INSERT INTO messages (conversation_id, sender_user_id, profile_id, client_message_id, body, attachment_name, attachment_type, attachment_data, attachment_size, status) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'accepted_by_server') RETURNING id, conversation_id, profile_id, body, attachment_name, attachment_type, attachment_size, status, created_at",
        [conversationId, req.user.id, activeProfileId, clientMessageId, body, attachmentName, attachmentType, attachmentData, attachmentSize]
      );
      savedMessage = inserted.rows[0];
      isNewMessage = true;
    }
    await client.query('COMMIT');
    transactionOpen = false;

    const file = savedMessage.attachment_name ? {
      id: savedMessage.id,
      name: savedMessage.attachment_name,
      type: savedMessage.attachment_type,
      size: savedMessage.attachment_size
    } : null;
    if (isNewMessage) notifyConversationMembers(conversationId, req.user.id, body).catch(() => {});
    const realtime = req.app.get('realtime');
    if (realtime) {
      try {
        const activeMembers = await pool.query(
          `SELECT cm.profile_id
           FROM conversation_members cm
           JOIN accounts a ON a.id=cm.user_id AND a.active_profile_id=cm.profile_id
           WHERE cm.conversation_id=$1`,
          [conversationId]
        );
        const event = {
          conversationId,
          message: {
            id: savedMessage.id,
            sender_user_id: req.user.id,
            client_message_id: clientMessageId,
            body,
            file,
            status: savedMessage.status,
            created_at: savedMessage.created_at
          }
        };
        for (const member of activeMembers.rows) {
          realtime.to('conversation:' + conversationId + ':profile:' + member.profile_id).emit('message:new', event);
        }
      } catch {}
    }
    res.status(201).json({
      message: {
        id: savedMessage.id,
        status: savedMessage.status,
        created_at: savedMessage.created_at,
        file
      },
      statusMeaning: 'accepted_by_server'
    });
  } catch (error) {
    if (client && transactionOpen) {
      try { await client.query('ROLLBACK'); } catch {}
    }
    next(error);
  } finally {
    if (client) client.release();
  }
});

router.get('/:id/file', requireAuth, async (req, res, next) => {
  try {
    if (!z.string().uuid().safeParse(req.params.id).success) {
      return res.status(400).json({ error: 'INVALID_MESSAGE_ID' });
    }
    if (!isDatabaseAvailable()) return res.status(503).json({ error: 'DATABASE_UNAVAILABLE' });
    const result = await pool.query(
      'SELECT m.attachment_name, m.attachment_type, m.attachment_data FROM messages m JOIN conversation_members cm ON cm.conversation_id=m.conversation_id AND cm.user_id=$2 JOIN accounts a ON a.id=cm.user_id AND a.active_profile_id=cm.profile_id WHERE m.id=$1 AND m.deleted_at IS NULL AND m.attachment_data IS NOT NULL LIMIT 1',
      [req.params.id, req.user.id]
    );
    if (!result.rowCount) return res.status(404).json({ error: 'FILE_NOT_AVAILABLE' });
    const file = result.rows[0];
    const safeName = file.attachment_name.replace(/[\/\\\x00-\x1f\x7f]/g, '_').slice(0, 120) || 'fichier';
    res.set('Content-Type', file.attachment_type || 'application/octet-stream');
    const asciiName = safeName.replace(/[^\x20-\x7e"]/g, '_').replace(/"/g, '');
    res.set("Content-Disposition", "attachment; filename=\"" + asciiName + "\"; filename*=UTF-8''" + encodeURIComponent(safeName));
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('Cache-Control', 'private, no-store');
    res.send(Buffer.from(file.attachment_data));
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
        AND cm.profile_id = (SELECT active_profile_id FROM accounts WHERE id=$2)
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
       SET deleted_at = COALESCE(m.deleted_at, now()), body = '', attachment_name = NULL, attachment_type = NULL, attachment_data = NULL, attachment_size = NULL
       FROM conversations c
       WHERE m.id = $1
         AND c.id = m.conversation_id
         AND c.kind = 'direct'
         AND m.sender_user_id = $2
         AND m.profile_id = (SELECT active_profile_id FROM accounts WHERE id=$2)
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
        AND cm.profile_id = (SELECT active_profile_id FROM accounts WHERE id=$2)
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
