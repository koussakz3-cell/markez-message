'use strict';
const router = require('express').Router();
router.get('/', (req, res) => res.json({
  service: 'MARKEZ MESSAGE',
  status: 'ok',
  timestamp: new Date().toISOString()
}));
module.exports = router;
