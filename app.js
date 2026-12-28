'use strict';

const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const healthRoutes = require('./health');
const messageRoutes = require('./messages');
const authRoutes = require('./auth').router;
const conversationRoutes = require('./conversations');
const { createCorsOptions } = require('./cors-policy');

const app = express();

app.disable('x-powered-by');
app.use(helmet());
app.use(cors(createCorsOptions()));
app.use(express.json({ limit: '256kb' }));
app.use(rateLimit({
  windowMs: 60_000,
  limit: 120,
  standardHeaders: 'draft-7',
  legacyHeaders: false
}));

app.use('/api/health', healthRoutes);
const authLimiter = rateLimit({ windowMs: 15 * 60_000, limit: 10, standardHeaders: 'draft-7', legacyHeaders: false });
app.use('/api/register', authLimiter);
app.use('/api/login', authLimiter);
app.use('/api', authRoutes);
app.use('/api/messages', messageRoutes);
app.use('/api/conversations', conversationRoutes);

app.use((req, res) => {
  res.status(404).json({ error: 'NOT_FOUND' });
});

app.use((err, req, res, next) => {
  if (err.message === 'ORIGIN_NOT_ALLOWED') {
    return res.status(403).json({ error: 'CORS_ORIGIN_FORBIDDEN' });
  }

  console.error(err);
  res.status(err.status || 500).json({
    error: process.env.NODE_ENV === 'production'
      ? 'INTERNAL_ERROR'
      : err.message
  });
});

module.exports = app;
