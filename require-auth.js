'use strict';
const jwt = require('jsonwebtoken');

function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'AUTH_REQUIRED' });
  if (!process.env.JWT_PUBLIC_KEY) return res.status(503).json({ error: 'AUTH_NOT_CONFIGURED' });

  try {
    const payload = jwt.verify(token, process.env.JWT_PUBLIC_KEY, {
      algorithms: ['RS256'],
      issuer: process.env.JWT_ISSUER,
      audience: process.env.JWT_AUDIENCE
    });
    if (!payload.sub) return res.status(401).json({ error: 'INVALID_TOKEN' });
    req.user = { id: payload.sub };
    next();
  } catch {
    return res.status(401).json({ error: 'INVALID_TOKEN' });
  }
}
module.exports = { requireAuth };
