'use strict';

const crypto = require('node:crypto');
const router = require('express').Router();
const { requireAuth } = require('./require-auth');

// STUN remains available as a fallback. TURN credentials use coturn's
// REST-secret mechanism and are short-lived; the shared secret never leaves
// the server.
const DEFAULT_STUN = 'stun:stun.l.google.com:19302';

function configuredTurnServers(userId, nowSeconds = Math.floor(Date.now() / 1000)) {
  const urls = String(process.env.TURN_URLS || '')
    .split(',')
    .map(value => value.trim())
    .filter(Boolean);
  const secret = process.env.TURN_SHARED_SECRET;
  if (!urls.length || typeof secret !== 'string' || secret.length < 32) return [];

  const ttlValue = Number(process.env.TURN_CREDENTIAL_TTL || 3600);
  const ttl = Number.isInteger(ttlValue) && ttlValue >= 300 && ttlValue <= 86400
    ? ttlValue
    : 3600;
  const username = String(nowSeconds + ttl) + ':' + userId;
  const credential = crypto.createHmac('sha1', secret).update(username).digest('base64');

  return [{ urls, username, credential }];
}

router.get('/', requireAuth, (req, res) => {
  const turn = configuredTurnServers(req.user.id);
  res.set('Cache-Control', 'private, no-store');
  res.json({
    iceServers: [{ urls: DEFAULT_STUN }, ...turn],
    turnAvailable: turn.length > 0
  });
});

module.exports = router;
module.exports.configuredTurnServers = configuredTurnServers;
