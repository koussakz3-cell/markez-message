'use strict';

const express = require('express');
const { z } = require('zod');
const { pool, isDatabaseAvailable } = require('./database');

const router = express.Router();
const phoneSchema = z.string().regex(/^\+[1-9][0-9]{7,14}$/);
const sendSchema = z.object({ phone: phoneSchema });
const checkSchema = z.object({ phone: phoneSchema, code: z.string().regex(/^\d{4,10}$/) });

function twilioConfig() {
  const { TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_VERIFY_SERVICE_SID } = process.env;
  return TWILIO_ACCOUNT_SID && TWILIO_AUTH_TOKEN && TWILIO_VERIFY_SERVICE_SID
    ? { account: TWILIO_ACCOUNT_SID, token: TWILIO_AUTH_TOKEN, service: TWILIO_VERIFY_SERVICE_SID }
    : null;
}

async function twilioRequest(config, action, fields) {
  const url = 'https://verify.twilio.com/v2/Services/' + encodeURIComponent(config.service) + '/' + action;
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: 'Basic ' + Buffer.from(config.account + ':' + config.token).toString('base64'),
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    body: new URLSearchParams(fields),
    signal: AbortSignal.timeout(10000)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error('TWILIO_VERIFY_FAILED');
    error.providerStatus = response.status;
    throw error;
  }
  return data;
}

router.post('/send', async (req, res) => {
  const parsed = sendSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'INVALID_PHONE' });
  if (!isDatabaseAvailable()) return res.status(503).json({ error: 'DATABASE_UNAVAILABLE' });
  const config = twilioConfig();
  if (!config) return res.status(503).json({ error: 'SMS_PROVIDER_NOT_CONFIGURED' });
  const phone = parsed.data.phone;
  try {
    const recent = await pool.query(
      `SELECT count(*)::int AS count FROM phone_verification_challenges
       WHERE phone_e164=$1 AND created_at > now() - interval '24 hours'`,
      [phone]
    );
    if (recent.rows[0].count >= 5) return res.status(429).json({ error: 'SMS_DAILY_LIMIT' });
    const last = await pool.query(
      `SELECT created_at FROM phone_verification_challenges
       WHERE phone_e164=$1 ORDER BY created_at DESC LIMIT 1`,
      [phone]
    );
    if (last.rowCount && Date.now() - new Date(last.rows[0].created_at).getTime() < 60000) {
      return res.status(429).json({ error: 'SMS_COOLDOWN' });
    }
    // Persist the challenge before contacting Twilio. If the provider accepts
    // the SMS but the following database write fails, the code would otherwise
    // arrive with no matching challenge and registration could never complete.
    await pool.query(
      `INSERT INTO phone_verification_challenges(phone_e164, expires_at)
       VALUES($1, now() + interval '10 minutes')`,
      [phone]
    );
    await twilioRequest(config, 'Verifications', { To: phone, Channel: 'sms' });
    return res.json({ ok: true, expiresIn: 600 });
  } catch (error) {
    if (error.name === 'TimeoutError' || error.name === 'AbortError') {
      return res.status(502).json({ error: 'SMS_PROVIDER_ERROR' });
    }
    console.error('SMS verification send failed:', error.providerStatus || error.message);
    return res.status(502).json({ error: 'SMS_PROVIDER_ERROR' });
  }
});

router.post('/check', async (req, res) => {
  const parsed = checkSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'INVALID_VERIFICATION_CODE' });
  if (!isDatabaseAvailable()) return res.status(503).json({ error: 'DATABASE_UNAVAILABLE' });
  const config = twilioConfig();
  if (!config) return res.status(503).json({ error: 'SMS_PROVIDER_NOT_CONFIGURED' });
  const { phone, code } = parsed.data;
  try {
    const pending = await pool.query(
      `SELECT id FROM phone_verification_challenges
       WHERE phone_e164=$1 AND verified_at IS NULL AND consumed_at IS NULL
         AND expires_at > now()
       ORDER BY created_at DESC LIMIT 1`,
      [phone]
    );
    if (!pending.rowCount) return res.status(400).json({ error: 'INVALID_VERIFICATION_CODE' });
    const result = await twilioRequest(config, 'VerificationCheck', { To: phone, Code: code });
    if (result.status !== 'approved') {
      return res.status(400).json({ error: 'INVALID_VERIFICATION_CODE' });
    }
    const updated = await pool.query(
      `UPDATE phone_verification_challenges SET verified_at=now()
       WHERE id=$1 AND verified_at IS NULL AND consumed_at IS NULL AND expires_at > now()
       RETURNING id`,
      [pending.rows[0].id]
    );
    if (!updated.rowCount) return res.status(400).json({ error: 'INVALID_VERIFICATION_CODE' });
    return res.json({ ok: true, verified: true });
  } catch (error) {
    console.error('SMS verification check failed:', error.providerStatus || error.message);
    return res.status(502).json({ error: 'SMS_PROVIDER_ERROR' });
  }
});

module.exports = router;
module.exports.twilioConfig = twilioConfig;
module.exports.twilioRequest = twilioRequest;
module.exports.phoneSchema = phoneSchema;
module.exports.checkSchema = checkSchema;
