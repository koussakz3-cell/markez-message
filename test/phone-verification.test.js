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

test('l’inscription retrouve le parcours direct d’origine sans dépendre de Twilio', () => {
  const auth = fs.readFileSync(path.join(root, 'auth.js'), 'utf8');
  const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.ok(auth.includes("router.post('/register'"));
  assert.doesNotMatch(auth, /PHONE_NOT_VERIFIED|phone_verification_challenges/);
  assert.doesNotMatch(app, /phoneVerificationRoutes|\/api\/verification/);
  assert.ok(html.includes('api("/api/register"'));
  assert.ok(!html.includes('/api/verification/'));
  assert.ok(!html.includes('smsCode'));
});
