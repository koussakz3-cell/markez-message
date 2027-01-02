'use strict';

const router = require('express').Router();
const { getDatabaseStatus } = require('./database');

router.get('/', (req, res) => {
  const db = getDatabaseStatus();
  const database = db.available ? 'connected' : 'unavailable';
  const authConfigured = Boolean(process.env.JWT_PRIVATE_KEY && process.env.JWT_PUBLIC_KEY && process.env.JWT_ISSUER && process.env.JWT_AUDIENCE);
  const smsProviderConfigured = Boolean(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_VERIFY_SERVICE_SID);
  res.json({
    service: 'MARKEZ MESSAGE',
    status: 'ok',
    database,
    databaseConfigured: db.configured,
    databaseErrorCode: db.errorCode,
    missingSchemaObjects: db.missingSchemaObjects,
    authConfigured,
    smsProviderConfigured,
    registrationReady: db.available && authConfigured && smsProviderConfigured,
    mode: database === 'connected' && authConfigured ? 'full' : 'limited',
    timestamp: new Date().toISOString()
  });
});

router.get('/ready', (req, res) => {
  const db = getDatabaseStatus();
  const authConfigured = Boolean(process.env.JWT_PRIVATE_KEY && process.env.JWT_PUBLIC_KEY && process.env.JWT_ISSUER && process.env.JWT_AUDIENCE);
  const smsProviderConfigured = Boolean(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_VERIFY_SERVICE_SID);
  if (!db.available || !authConfigured) {
    return res.status(503).json({
      service: 'MARKEZ MESSAGE',
      status: 'not_ready',
      database: db.available ? 'connected' : 'unavailable',
      databaseConfigured: db.configured,
      databaseErrorCode: db.errorCode,
      missingSchemaObjects: db.missingSchemaObjects,
      authConfigured,
      smsProviderConfigured,
      registrationReady: false,
      authErrorCode: authConfigured ? null : 'AUTH_NOT_CONFIGURED',
      mode: 'limited'
    });
  }
  return res.json({
    service: 'MARKEZ MESSAGE',
    status: 'ready',
    database: 'connected',
    databaseConfigured: true,
    databaseErrorCode: null,
    missingSchemaObjects: [],
    authConfigured: true,
    smsProviderConfigured,
    registrationReady: smsProviderConfigured,
    authErrorCode: null,
    mode: 'full'
  });
});

module.exports = router;
