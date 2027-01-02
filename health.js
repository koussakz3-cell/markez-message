'use strict';
const router = require('express').Router();
const { getDatabaseStatus } = require('./database');

router.get('/', (req, res) => {
  const db = getDatabaseStatus();
  const database = db.available ? 'connected' : 'unavailable';
  const authConfigured = Boolean(process.env.JWT_PRIVATE_KEY && process.env.JWT_PUBLIC_KEY && process.env.JWT_ISSUER && process.env.JWT_AUDIENCE);
  const smsProviderConfigured = Boolean(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_VERIFY_SERVICE_SID);
  res.json({
    service: 'MARKEZ MESSAGE', status: 'ok', database,
    databaseConfigured: db.configured, databaseErrorCode: db.errorCode,
    missingSchemaObjects: db.missingSchemaObjects, authConfigured, smsProviderConfigured,
    registrationReady: db.available && authConfigured && smsProviderConfigured,
    mode: database === 'connected' && authConfigured ? 'full' : 'limited',
    timestamp: new Date().toISOString()
  });
});

// Hosting probes check HTTP availability. Missing dependencies remain visible
// as degraded mode and do not get misreported as full application readiness.
router.get('/ready', (req, res) => {
  const db = getDatabaseStatus();
  const authConfigured = Boolean(process.env.JWT_PRIVATE_KEY && process.env.JWT_PUBLIC_KEY && process.env.JWT_ISSUER && process.env.JWT_AUDIENCE);
  const smsProviderConfigured = Boolean(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_VERIFY_SERVICE_SID);
  const fullReady = db.available && authConfigured;
  return res.status(200).json({
    service: 'MARKEZ MESSAGE', status: fullReady ? 'ready' : 'degraded',
    httpService: 'ready', database: db.available ? 'connected' : 'unavailable',
    databaseConfigured: db.configured, databaseErrorCode: db.errorCode,
    missingSchemaObjects: db.missingSchemaObjects, authConfigured, smsProviderConfigured,
    registrationReady: db.available && authConfigured && smsProviderConfigured,
    authErrorCode: authConfigured ? null : 'AUTH_NOT_CONFIGURED',
    mode: fullReady ? 'full' : 'limited'
  });
});
module.exports = router;
