'use strict';

const crypto = require('node:crypto');
const router = require('express').Router();
const { requireAuth } = require('./require-auth');

const DEFAULT_STUN_URLS = [
  'stun:stun.l.google.com:19302',
  'stun:stun.cloudflare.com:3478'
];

function configuredStunUrls() {
  const configured = String(process.env.STUN_URLS || '')
    .split(',')
    .map(value => value.trim())
    .filter(value => /^stuns?:[a-z0-9.-]+(?::[0-9]{1,5})?$/i.test(value));
  return [...new Set(configured.length ? configured : DEFAULT_STUN_URLS)];
}

function configuredTurnServers(userId, nowSeconds = Math.floor(Date.now() / 1000)) {
  const urls = String(process.env.TURN_URLS || '')
    .split(',')
    .map(value => value.trim())
    .filter(value => /^(turn|turns):/i.test(value));
  const secret = process.env.TURN_SHARED_SECRET;

  // coturn REST authentication requires a strong shared secret. Never expose it.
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
  const iceServers = configuredStunUrls().map(urls => ({ urls }));
  iceServers.push(...turn);

  res.set('Cache-Control', 'private, no-store');
  res.json({ iceServers, turnAvailable: turn.length > 0 });
});

module.exports = router;
module.exports.configuredStunUrls = configuredStunUrls;
module.exports.configuredTurnServers = configuredTurnServers;
