'use strict';

const router = require('express').Router();
const { requireAuth } = require('./require-auth');

// Connexion directe WebRTC : STUN uniquement, sans dépendance à un relais TURN.
const DEFAULT_STUN = 'stun:stun.l.google.com:19302';

router.get('/', requireAuth, (req, res) => {
  res.set('Cache-Control', 'private, no-store');
  res.json({ iceServers: [{ urls: DEFAULT_STUN }] });
});

module.exports = router;
