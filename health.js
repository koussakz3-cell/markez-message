'use strict';

const router = require('express').Router();
const { isDatabaseAvailable } = require('./database');

router.get('/', (req, res) => {
  const database = isDatabaseAvailable() ? 'connected' : 'unavailable';
  res.json({
    service: 'MARKEZ MESSAGE',
    status: 'ok',
    database,
    mode: database === 'connected' ? 'full' : 'limited',
    timestamp: new Date().toISOString()
  });
});

// A separate readiness endpoint lets a host wait for PostgreSQL without
// treating a live Node.js process as a fully ready messaging service.
router.get('/ready', (req, res) => {
  if (!isDatabaseAvailable()) {
    return res.status(503).json({
      service: 'MARKEZ MESSAGE',
      status: 'not_ready',
      database: 'unavailable',
      mode: 'limited'
    });
  }
  return res.json({
    service: 'MARKEZ MESSAGE',
    status: 'ready',
    database: 'connected',
    mode: 'full'
  });
});

module.exports = router;
