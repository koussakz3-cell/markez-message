'use strict';
const jwt = require('jsonwebtoken');
const { pool, isDatabaseAvailable } = require('./database');

async function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'AUTH_REQUIRED' });
  if (!process.env.JWT_PUBLIC_KEY) return res.status(503).json({ error: 'AUTH_NOT_CONFIGURED' });

  try {
    const payload = jwt.verify(token, process.env.JWT_PUBLIC_KEY.replace(/\\\\n/g, '\\n'), {
      algorithms: ['RS256'],
      issuer: process.env.JWT_ISSUER,
      audience: process.env.JWT_AUDIENCE
    });
    if (typeof payload.sub !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(payload.sub)) {
      return res.status(401).json({ error: 'INVALID_TOKEN' });
    }

    // Creator access tokens are checked against the active refresh-session row.
    // This makes a new Creator login invalidate older devices immediately.
    if (process.env.CREATOR_ACCOUNT_ID && payload.sub === process.env.CREATOR_ACCOUNT_ID) {
      if (typeof payload.sid !== 'string' || !isDatabaseAvailable()) {
        return res.status(503).json({ error: 'CREATOR_SESSION_CHECK_UNAVAILABLE' });
      }
      const active = await pool.query(
        'SELECT 1 FROM refresh_sessions WHERE id=$1 AND account_id=$2 AND revoked_at IS NULL AND expires_at>now()',
        [payload.sid, payload.sub]
      );
      if (!active.rowCount) return res.status(401).json({ error: 'CREATOR_SESSION_REVOKED' });
    }

    req.user = { id: payload.sub };
    next();
  } catch (error) {
    if (error && error.code && !['ERR_JWS_INVALID','ERR_JWT_EXPIRED','ERR_JWS_SIGNATURE_VERIFICATION_FAILED','ERR_JWT_CLAIM_VALIDATION_FAILED'].includes(error.code)) {
      return res.status(503).json({ error: 'AUTH_CHECK_UNAVAILABLE' });
    }
    return res.status(401).json({ error: 'INVALID_TOKEN' });
  }
}
module.exports = { requireAuth };
