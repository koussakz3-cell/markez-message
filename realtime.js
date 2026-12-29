'use strict';

const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const { z } = require('zod');
const { pool, isDatabaseAvailable } = require('./database');
const { createCorsOptions } = require('./cors-policy');

const conversationIdSchema = z.string().uuid();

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
  return payload.sub;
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
      socket.data.userId = verifySocketToken(socket.handshake.auth && socket.handshake.auth.token);
      next();
    } catch {
      const error = new Error('AUTH_REQUIRED');
      error.data = { code: 'INVALID_OR_MISSING_TOKEN' };
      next(error);
    }
  });

  io.on('connection', (socket) => {
    socket.emit('server:ready', { service: 'MARKEZ MESSAGE' });

    // A room can be joined only after PostgreSQL confirms current membership.
    socket.on('conversation:join', async (input, acknowledge) => {
      const reply = typeof acknowledge === 'function' ? acknowledge : () => {};
      const parsed = conversationIdSchema.safeParse(input && input.conversationId);
      if (!parsed.success) return reply({ ok: false, error: 'INVALID_CONVERSATION_ID' });
      if (!isDatabaseAvailable()) return reply({ ok: false, error: 'DATABASE_UNAVAILABLE' });

      try {
        const membership = await pool.query(
          'SELECT 1 FROM conversation_members WHERE conversation_id = $1 AND user_id = $2 LIMIT 1',
          [parsed.data, socket.data.userId]
        );
        if (!membership.rowCount) return reply({ ok: false, error: 'NOT_CONVERSATION_MEMBER' });
        await socket.join('conversation:' + parsed.data);
        reply({ ok: true });
      } catch {
        reply({ ok: false, error: 'REALTIME_UNAVAILABLE' });
      }
    });

    socket.on('conversation:leave', (input, acknowledge) => {
      const reply = typeof acknowledge === 'function' ? acknowledge : () => {};
      const parsed = conversationIdSchema.safeParse(input && input.conversationId);
      if (!parsed.success) return reply({ ok: false, error: 'INVALID_CONVERSATION_ID' });
      socket.leave('conversation:' + parsed.data);
      reply({ ok: true });
    });
  });
  return io;
}

module.exports = { attachRealtime, verifySocketToken };
