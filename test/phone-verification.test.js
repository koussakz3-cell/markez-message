'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');

test('les numéros sont validés au format E.164 et les codes SMS sont numériques', () => {
  const { phoneSchema, checkSchema } = require('../phone-verification');
  assert.equal(phoneSchema.safeParse('+237699123456').success, true);
  assert.equal(phoneSchema.safeParse('699123456').success, false);
  assert.equal(checkSchema.safeParse({ phone: '+237699123456', code: '123456' }).success, true);
  assert.equal(checkSchema.safeParse({ phone: '+237699123456', code: 'ABC123' }).success, false);
});

test('la configuration Twilio exige les trois secrets de serveur', () => {
  const { twilioConfig } = require('../phone-verification');
  const previous = {
    TWILIO_ACCOUNT_SID: process.env.TWILIO_ACCOUNT_SID,
    TWILIO_AUTH_TOKEN: process.env.TWILIO_AUTH_TOKEN,
    TWILIO_VERIFY_SERVICE_SID: process.env.TWILIO_VERIFY_SERVICE_SID
  };
  try {
    delete process.env.TWILIO_ACCOUNT_SID;
    delete process.env.TWILIO_AUTH_TOKEN;
    delete process.env.TWILIO_VERIFY_SERVICE_SID;
    assert.equal(twilioConfig(), null);
    process.env.TWILIO_ACCOUNT_SID = 'AC_test';
    process.env.TWILIO_AUTH_TOKEN = 'test-token';
    process.env.TWILIO_VERIFY_SERVICE_SID = 'VA_test';
    assert.deepEqual(twilioConfig(), { account: 'AC_test', token: 'test-token', service: 'VA_test' });
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test('le client Twilio appelle Verify avec authentification serveur et formulaire SMS', async () => {
  const { twilioRequest } = require('../phone-verification');
  const originalFetch = global.fetch;
  let request;
  global.fetch = async (url, options) => {
    request = { url, options };
    return { ok: true, json: async () => ({ status: 'pending' }) };
  };
  try {
    const result = await twilioRequest(
      { account: 'AC_test', token: 'secret', service: 'VA_test' },
      'Verifications',
      { To: '+237699123456', Channel: 'sms' }
    );
    assert.equal(result.status, 'pending');
    assert.match(request.url, /Services\/VA_test\/Verifications$/);
    assert.equal(request.options.method, 'POST');
    assert.equal(request.options.headers.Authorization, 'Basic ' + Buffer.from('AC_test:secret').toString('base64'));
    assert.equal(String(request.options.body), 'To=%2B237699123456&Channel=sms');
  } finally {
    global.fetch = originalFetch;
  }
});

test('aucune inscription ne peut créer un compte sans vérification SMS consommable', () => {
  const auth = fs.readFileSync(path.join(root, 'auth.js'), 'utf8');
  const migration = fs.readFileSync(path.join(root, 'migrations', '025_phone_verification.sql'), 'utf8');
  const runner = fs.readFileSync(path.join(root, 'scripts', 'migrate.js'), 'utf8');
  assert.match(auth, /PHONE_NOT_VERIFIED/);
  assert.match(auth, /expires_at > now\(\)/);
  assert.match(auth, /consumed_at=now\(\)/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS phone_verification_challenges/);
  assert.match(runner, /025_phone_verification\.sql/);
});

test('l’écran de création demande le code SMS avant la création du compte', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.ok(html.includes('/api/verification/send'));
  assert.ok(html.includes('/api/verification/check'));
  assert.ok(html.indexOf('/api/verification/check') < html.indexOf('/api/register'));
  assert.ok(html.includes('if(!/^\\d{4,10}$/.test(code))'), 'the SMS code input must accept numeric codes');
});


test('l’inscription utilise un formulaire SMS intégré et accessible sans fenêtre prompt bloquante', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.ok(html.includes('id="smsCode"'));
  assert.ok(html.includes('id="smsStep" class="form" style="display:none"'));
  assert.ok(html.includes('smsStep.style.display="flex"'));
  assert.ok(html.includes('autocomplete="one-time-code"'));
  assert.ok(html.includes('inputmode="numeric"'));
  assert.ok(html.includes('aria-live="polite"'));
  assert.ok(html.includes('id="smsResend"'));
  assert.ok(!html.includes('window.prompt("Un code de vérification'));
});
