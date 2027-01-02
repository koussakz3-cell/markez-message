'use strict';

const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const { z } = require('zod');
const { pool, isDatabaseAvailable } = require('./database');
const { createCorsOptions } = require('./cors-policy');
const { notifyCallInvitation } = require('./push');

const conversationIdSchema = z.string().uuid();
const callRecipientSchema = z.string().regex(/^\+[1-9][0-9]{7,14}$/);
const sessionDescriptionSchema = z.object({
  type: z.enum(['offer', 'answer']),
  sdp: z.string().min(1).max(32000)
}).passthrough();
const iceCandidateSchema = z.object({
  candidate: z.string().max(4096),
  sdpMid: z.string().nullable().optional(),
  sdpMLineIndex: z.number().int().nonnegative().nullable().optional(),
  usernameFragment: z.string().nullable().optional()
}).passthrough();
const callSignalSchema = z.discriminatedUnion('type', [
  z.object({
    to: callRecipientSchema,
    type: z.literal('offer'),
    data: z.object({ d: sessionDescriptionSchema, vid: z.boolean() }).strict()
  }).strict(),
  z.object({
    to: callRecipientSchema,
    type: z.literal('answer'),
    data: sessionDescriptionSchema
  }).strict(),
  z.object({
    to: callRecipientSchema,
    type: z.literal('ice'),
    data: iceCandidateSchema
  }).strict(),
  z.object({ to: callRecipientSchema, type: z.literal('end') }).strict(),
  z.object({ to: callRecipientSchema, type: z.literal('busy') }).strict()
]);

function verifySocketToken(token) {
  if (typeof token !== 'string' || !token || !process.env.JWT_PUBLIC_KEY ||
      !process.env.JWT_ISSUER || !process.env.JWT_AUDIENCE) {
    throw new Error('AUTH_REQUIRED');
  }

  const payload = jwt.verify(token, process.env.JWT_PUBLIC_KEY.replace(/\\n/g, '\n'), {
    algorithms: ['RS256'],
    issuer: process.env.JWT_ISSUER,
    audience: process.env.JWT_AUDIENCE
  });

  if (typeof payload.sub !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(payload.sub)) {
    throw new Error('INVALID_TOKEN');
  }
  if (typeof payload.sid !== 'string') throw new Error('INVALID_TOKEN');
  return { userId: payload.sub, sessionId: payload.sid };
}

function attachRealtime(httpServer) {
  const io = new Server(httpServer, {
    cors: createCorsOptions(),
    maxHttpBufferSize: 1e6,
    pingInterval: 25000,
    pingTimeout: 20000
  });

  // Authenticate every socket before allowing it to connect.
  // Tokens are sent in Socket.IO auth data, never in the URL query string.
  io.use((socket, next) => {
    try {
      const identity = verifySocketToken(socket.handshake.auth && socket.handshake.auth.token);
      if (!identity.sessionId || !isDatabaseAvailable()) throw new Error('SESSION_CHECK_UNAVAILABLE');
      pool.query(
        'SELECT 1 FROM refresh_sessions WHERE id=$1 AND account_id=$2 AND revoked_at IS NULL AND expires_at>now()',
        [identity.sessionId, identity.userId]
      ).then(active => {
        if (!active.rowCount) throw new Error('SESSION_REVOKED');
        socket.data.userId = identity.userId;
        socket.data.sessionId = identity.sessionId;
        next();
      }).catch(() => {
        const error = new Error('SESSION_REVOKED');
        error.data = { code: 'SESSION_REVOKED' };
        next(error);
      });
      return;
    } catch {
      const error = new Error('AUTH_REQUIRED');
      error.data = { code: 'INVALID_OR_MISSING_TOKEN' };
      next(error);
    }
  });

  io.on('connection', async (socket) => {
    try {
      const active = await pool.query('SELECT active_profile_id FROM accounts WHERE id=$1 AND status=\'active\'', [socket.data.userId]);
      if (!active.rowCount || !active.rows[0].active_profile_id) return socket.disconnect(true);
      socket.data.profileId = active.rows[0].active_profile_id;
      socket.join('user:' + socket.data.userId);
      socket.join('profile:' + socket.data.profileId);
    } catch {
      return socket.disconnect(true);
    }
    socket.emit('server:ready', { service: 'MARKEZ MESSAGE' });

    // Ephemeral typing signal, restricted to an allowed direct conversation.
    socket.on('typing:ping', async (input, acknowledge) => {
      const reply = typeof acknowledge === 'function' ? acknowledge : () => {};
      const parsed = z.object({ to: callRecipientSchema }).strict().safeParse(input);
      if (!parsed.success) return reply({ ok: false, error: 'INVALID_TYPING_TARGET' });
      if (!isDatabaseAvailable()) return reply({ ok: false, error: 'DATABASE_UNAVAILABLE' });
      try {
        const peer = await pool.query(
          `SELECT other.id AS recipient_id, other_member.profile_id AS recipient_profile_id, mine.phone_e164 AS sender_phone
           FROM accounts mine
           JOIN conversation_members mine_member ON mine_member.user_id = mine.id AND mine_member.profile_id = mine.active_profile_id
           JOIN conversations c ON c.id = mine_member.conversation_id AND c.kind = 'direct'
           JOIN conversation_members other_member ON other_member.conversation_id = c.id
             AND other_member.user_id <> mine.id
             AND other_member.profile_id = (SELECT active_profile_id FROM accounts WHERE id=other_member.user_id)
           JOIN accounts other ON other.id = other_member.user_id
           WHERE mine.id = $1 AND other.phone_e164 = $2 AND mine.active_profile_id = $3
             AND mine.status = 'active' AND other.status = 'active'
             AND NOT EXISTS (
               SELECT 1 FROM contact_blocks b
               WHERE (b.blocker_user_id = mine.id AND b.blocked_user_id = other.id)
                  OR (b.blocker_user_id = other.id AND b.blocked_user_id = mine.id)
             )
           LIMIT 1`,
          [socket.data.userId, parsed.data.to, socket.data.profileId]
        );
        if (!peer.rowCount) return reply({ ok: false, error: 'TYPING_NOT_ALLOWED' });
        io.to('profile:' + peer.rows[0].recipient_profile_id).emit('typing:state', {
          from: peer.rows[0].sender_phone,
          until: Date.now() + 5000
        });
        reply({ ok: true });
      } catch {
        reply({ ok: false, error: 'TYPING_UNAVAILABLE' });
      }
    });

    // Relay WebRTC signaling only between members of the same direct chat.
    socket.on('call:signal', async (input, acknowledge) => {
      const reply = typeof acknowledge === 'function' ? acknowledge : () => {};
      const parsed = callSignalSchema.safeParse(input);
      if (!parsed.success) return reply({ ok: false, error: 'INVALID_CALL_SIGNAL' });
      const signal = parsed.data;
      if (Buffer.byteLength(JSON.stringify(signal.data || {}), 'utf8') > 64000) {
        return reply({ ok: false, error: 'CALL_SIGNAL_TOO_LARGE' });
      }
      if (!isDatabaseAvailable()) return reply({ ok: false, error: 'DATABASE_UNAVAILABLE' });

      try {
        const participants = await pool.query(
          `SELECT other.id AS recipient_id,
                  other_member.profile_id AS recipient_profile_id,
                  mine.active_profile_id AS sender_profile_id,
                  c.id AS conversation_id,
                  mine.phone_e164 AS sender_phone,
                  COALESCE(profile.display_name, mine.phone_e164) AS sender_name,
                  CASE WHEN avatar.image_data IS NULL THEN NULL
                       ELSE 'data:' || avatar.content_type || ';base64,' || encode(avatar.image_data,'base64') END AS sender_avatar
           FROM accounts mine
           JOIN conversation_members mine_member ON mine_member.user_id = mine.id AND mine_member.profile_id = mine.active_profile_id
           JOIN conversations c ON c.id = mine_member.conversation_id AND c.kind = 'direct'
           JOIN conversation_members other_member ON other_member.conversation_id = c.id
             AND other_member.user_id <> mine.id
             AND other_member.profile_id = (SELECT active_profile_id FROM accounts WHERE id=other_member.user_id)
           JOIN accounts other ON other.id = other_member.user_id
           LEFT JOIN LATERAL (
             SELECT display_name FROM profiles
             WHERE id = mine.active_profile_id AND account_id = mine.id LIMIT 1
           ) profile ON true
           LEFT JOIN profile_avatars avatar ON avatar.profile_id=mine.active_profile_id
           WHERE mine.id = $1 AND other.phone_e164 = $2 AND mine.active_profile_id = $3
             AND mine.status = 'active' AND other.status = 'active'
             AND NOT EXISTS (
               SELECT 1 FROM contact_blocks b
               WHERE (b.blocker_user_id = mine.id AND b.blocked_user_id = other.id)
                  OR (b.blocker_user_id = other.id AND b.blocked_user_id = mine.id)
             )
           LIMIT 1`,
          [socket.data.userId, signal.to, socket.data.profileId]
        );
        if (!participants.rowCount) return reply({ ok: false, error: 'CALL_NOT_ALLOWED' });
        const event = {
          id: require('node:crypto').randomUUID(),
          from: participants.rows[0].sender_phone,
          name: participants.rows[0].sender_name,
          avatar: participants.rows[0].sender_avatar,
          type: signal.type,
          data: signal.data,
          ts: Date.now()
        };
        if (signal.type === 'offer') {
          await pool.query(
            `INSERT INTO call_invitations
             (id,conversation_id,caller_user_id,caller_profile_id,recipient_user_id,recipient_profile_id,call_data,expires_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,now()+interval '45 seconds')`,
            [event.id, participants.rows[0].conversation_id, socket.data.userId,
              participants.rows[0].sender_profile_id, participants.rows[0].recipient_id,
              participants.rows[0].recipient_profile_id, JSON.stringify(signal.data)]
          );
          notifyCallInvitation(participants.rows[0].recipient_id).catch(() => {});
        } else if (signal.type === 'answer' || signal.type === 'end' || signal.type === 'busy') {
          const nextStatus = signal.type === 'answer'
            ? 'accepted'
            : signal.type === 'busy' ? 'declined' : 'cancelled';
          await pool.query(
            `UPDATE call_invitations SET status=$1,updated_at=now()
             WHERE status='pending' AND expires_at>now()
               AND (
                 (caller_user_id=$2 AND recipient_user_id=$3
                   AND caller_profile_id=$4 AND recipient_profile_id=$5)
                 OR
                 (caller_user_id=$3 AND recipient_user_id=$2
                   AND caller_profile_id=$5 AND recipient_profile_id=$4)
               )`,
            [nextStatus, socket.data.userId, participants.rows[0].recipient_id,
              socket.data.profileId, participants.rows[0].recipient_profile_id]
          );
        }
        io.to('profile:' + participants.rows[0].recipient_profile_id).emit('call:signal', event);
        reply({ ok: true });
      } catch {
        reply({ ok: false, error: 'CALL_SIGNAL_UNAVAILABLE' });
      }
    });

    // A room can be joined only after PostgreSQL confirms current membership.
    socket.on('conversation:join', async (input, acknowledge) => {
      const reply = typeof acknowledge === 'function' ? acknowledge : () => {};
      const parsed = conversationIdSchema.safeParse(input && input.conversationId);
      if (!parsed.success) return reply({ ok: false, error: 'INVALID_CONVERSATION_ID' });
      if (!isDatabaseAvailable()) return reply({ ok: false, error: 'DATABASE_UNAVAILABLE' });

      try {
        const membership = await pool.query(
          'SELECT cm.profile_id FROM conversation_members cm JOIN accounts a ON a.id=cm.user_id AND a.active_profile_id=cm.profile_id WHERE cm.conversation_id=$1 AND cm.user_id=$2 AND a.active_profile_id=$3 LIMIT 1',
          [parsed.data, socket.data.userId, socket.data.profileId]
        );
        if (!membership.rowCount) return reply({ ok: false, error: 'NOT_CONVERSATION_MEMBER' });
        socket.data.profileId = membership.rows[0].profile_id;
        await socket.join('conversation:' + parsed.data + ':profile:' + socket.data.profileId);
        reply({ ok: true });
      } catch {
        reply({ ok: false, error: 'REALTIME_UNAVAILABLE' });
      }
    });

    socket.on('conversation:leave', (input, acknowledge) => {
      const reply = typeof acknowledge === 'function' ? acknowledge : () => {};
      const parsed = conversationIdSchema.safeParse(input && input.conversationId);
      if (!parsed.success) return reply({ ok: false, error: 'INVALID_CONVERSATION_ID' });
      socket.leave('conversation:' + parsed.data + ':profile:' + socket.data.profileId);
      reply({ ok: true });
    });
  });
  return io;
}

module.exports = { attachRealtime, verifySocketToken, callSignalSchema };
