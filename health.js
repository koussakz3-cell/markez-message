'use strict';

const router = require('express').Router();
const { getDatabaseStatus } = require('./database');

router.get('/', (req, res) => {
  const db = getDatabaseStatus();
  const database = db.available ? 'connected' : 'unavailable';
  res.json({
    service: 'MARKEZ MESSAGE',
    status: 'ok',
    database,
    databaseConfigured: db.configured,
    databaseErrorCode: db.errorCode,
    mode: database === 'connected' ? 'full' : 'limited',
    timestamp: new Date().toISOString()
  });
});

router.get('/ready', (req, res) => {
  const db = getDatabaseStatus();
  if (!db.available) {
    return res.status(503).json({
      service: 'MARKEZ MESSAGE',
      status: 'not_ready',
      database: 'unavailable',
      databaseConfigured: db.configured,
      databaseErrorCode: db.errorCode,
      mode: 'limited'
    });
  }
  return res.json({
    service: 'MARKEZ MESSAGE',
    status: 'ready',
    database: 'connected',
    databaseConfigured: true,
    databaseErrorCode: null,
    mode: 'full'
  });
});

module.exports = router;
