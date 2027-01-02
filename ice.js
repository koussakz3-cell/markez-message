'use strict';

const crypto = require('node:crypto');
const router = require('express').Router();
const { requireAuth } = require('./require-auth');

const DEFAULT_STUN = 'stun:stun.l.google.com:19302';

router.get('/', requireAuth, (req, res) => {
  const urls = String(process.env.TURN_URLS || '')
    .split(',')
    .map(value => value.trim())
    .filter(value => /^(turn|turns):/i.test(value));
  const iceServers = [{ urls: DEFAULT_STUN }];

  // TURN is optional, but when configured it uses short-lived per-account
  // credentials. The shared secret never leaves the server.
  if (urls.length && process.env.TURN_SHARED_SECRET) {
    const configuredTtl = Number(process.env.TURN_CREDENTIAL_TTL || 3600);
    const ttl = Number.isFinite(configuredTtl) && configuredTtl > 0
      ? Math.min(86400, Math.max(300, configuredTtl))
      : 3600;
    const expires = Math.floor(Date.now() / 1000) + ttl;
    const username = expires + ':' + req.user.id;
    const credential = crypto
      .createHmac('sha1', process.env.TURN_SHARED_SECRET)
      .update(username)
      .digest('base64');
    iceServers.push({ urls, username, credential });
  }

  res.set('Cache-Control', 'private, no-store');
  res.json({ iceServers });
});

module.exports = router;
