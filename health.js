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

module.exports = router;
