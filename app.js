'use strict';

const express = require('express');
const path = require('node:path');
const helmet = require('helmet');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const healthRoutes = require('./health');
const messageRoutes = require('./messages');
const authRoutes = require('./auth').router;
const phoneVerificationRoutes = require('./phone-verification');
const conversationRoutes = require('./conversations');
const presenceRoutes = require('./presence');
const statusRoutes = require('./statuses');
const paymentRoutes = require('./payments');
const backupRoutes = require('./backup');
const contactRoutes = require('./contacts');
const updateRoutes = require('./updates');
const socialRoutes = require('./social');
const channelRoutes = require('./channels');
const iceRoutes = require('./ice');
const pushRoutes = require('./push').router;
const hiddenConversationRoutes = require('./hidden-conversations');
const profileRoutes = require('./profiles');
const callInvitationRoutes = require('./call-invitations');
const creatorRoutes = require('./creator');
const { createCorsOptions } = require('./cors-policy');

const app = express();

app.disable('x-powered-by');

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      scriptSrc: ["'self'", "'unsafe-inline'"],
      styleSrc: ["'self'", "'unsafe-inline'"]
    }
  }
}));
app.use(cors(createCorsOptions()));
app.use(express.json({ limit: '5mb' }));
app.use(rateLimit({
  windowMs: 60_000,
  limit: 120,
  standardHeaders: 'draft-7',
  legacyHeaders: false
}));

// SnapDeploy's default HTTP health probe checks the conventional /health path.
app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok', service: 'MARKEZ MESSAGE' });
});

app.use('/api/health', healthRoutes);
const authLimiter = rateLimit({ windowMs: 15 * 60_000, limit: 10, standardHeaders: 'draft-7', legacyHeaders: false });
const refreshLimiter = rateLimit({ windowMs: 15 * 60_000, limit: 30, standardHeaders: 'draft-7', legacyHeaders: false });
app.use('/api/verification', rateLimit({ windowMs: 15 * 60_000, limit: 5, standardHeaders: 'draft-7', legacyHeaders: false }));
app.use('/api/verification', phoneVerificationRoutes);
app.use('/api/register', authLimiter);
app.use('/api/login', authLimiter);
app.use('/api/refresh', refreshLimiter);
app.use('/api', authRoutes);
app.use('/api/messages', messageRoutes);
app.use('/api/conversations', conversationRoutes);
app.use('/api/hidden-conversations', hiddenConversationRoutes);
app.use('/api/profiles', profileRoutes);
app.use('/api/presence', presenceRoutes);
app.use('/api/statuses', statusRoutes);
app.use('/api/status', statusRoutes);
app.use('/api/pay', paymentRoutes);
app.use('/api/backup', backupRoutes);
app.use('/api/updates', updateRoutes);
app.use('/api/ice', iceRoutes);
app.use('/api/call-invitations', callInvitationRoutes);
app.use('/api/creator', creatorRoutes);
app.use('/api/push', pushRoutes);
app.use('/api', socialRoutes);
app.use('/api', channelRoutes);
app.use('/api', contactRoutes);

app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'index.html')));
app.get('/index.html', (req, res) => res.sendFile(path.join(__dirname, 'index.html')));
app.get('/manifest.webmanifest', (req, res) => {
  res.type('application/manifest+json').sendFile(path.join(__dirname, 'manifest.webmanifest'));
});
app.get('/sw.js', (req, res) => {
  res.set('Service-Worker-Allowed', '/');
  res.type('application/javascript').sendFile(path.join(__dirname, 'sw.js'));
});
app.get(['/icon-192.png', '/icon-512.png'], (req, res) => {
  const file = req.path === '/icon-192.png' ? 'icon-192.png' : 'icon-512.png';
  res.type('image/png').sendFile(path.join(__dirname, file));
});

app.use((req, res) => {
  res.status(404).json({ error: 'NOT_FOUND' });
});

app.use((err, req, res, next) => {
  if (err.message === 'ORIGIN_NOT_ALLOWED') {
    return res.status(403).json({ error: 'CORS_ORIGIN_FORBIDDEN' });
  }
  console.error(err);
  res.status(err.status || 500).json({
    error: process.env.NODE_ENV === 'production' ? 'INTERNAL_ERROR' : err.message
  });
});

module.exports = app;
