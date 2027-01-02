'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  BASE_RATE, MAX_RATE, PREMIUM_DISCOUNT, countryFromPhone, quoteTransferFee
} = require('../transfer-fees');

test('country lookup resolves Cameroon and France from E.164 phone numbers', () => {
  assert.equal(countryFromPhone('+237699000000').code, 'CM');
  assert.equal(countryFromPhone('+33612345678').code, 'FR');
});

test('domestic transfers use the 5 percent base fee', () => {
  const quote = quoteTransferFee({
    amountXaf: 10000,
    senderPhone: '+237699000000',
    recipientPhone: '+237677000000'
  });
  assert.equal(quote.senderCountry, 'CM');
  assert.equal(quote.recipientCountry, 'CM');
  assert.equal(quote.distanceKm, 0);
  assert.equal(quote.baseFeeRate, BASE_RATE);
  assert.equal(quote.feeXaf, 500);
  assert.equal(quote.totalDebitXaf, 10500);
});

test('longer international distance increases the free-plan fee without exceeding the cap', () => {
  const local = quoteTransferFee({
    amountXaf: 10000, senderPhone: '+237699000000', recipientPhone: '+237677000000'
  });
  const international = quoteTransferFee({
    amountXaf: 10000, senderPhone: '+237699000000', recipientPhone: '+33612345678'
  });
  assert.ok(international.distanceKm > local.distanceKm);
  assert.ok(international.baseFeeRate > local.baseFeeRate);
  assert.ok(international.baseFeeRate <= MAX_RATE);
});

test('Premium applies a 25 percent reduction to the calculated fee, not to the transfer amount', () => {
  const input = {
    amountXaf: 10000,
    senderPhone: '+237699000000',
    recipientPhone: '+33612345678'
  };
  const free = quoteTransferFee(input);
  const premium = quoteTransferFee({ ...input, premium: true });
  assert.equal(premium.premiumDiscount, PREMIUM_DISCOUNT);
  assert.equal(free.baseFeeRate, 0.06);
  assert.equal(free.feeXaf, 600);
  assert.equal(premium.feeXaf, 450);
  assert.equal(premium.amountXaf, free.amountXaf);
  assert.ok(premium.feeXaf < free.feeXaf);
});

test('ambiguous international dialing prefixes are rejected rather than guessed', () => {
  assert.throws(
    () => countryFromPhone('+26212345678'),
    error => error.code === 'COUNTRY_PREFIX_AMBIGUOUS'
  );
});

test('invalid numbers and transfer amounts are rejected', () => {
  assert.throws(() => countryFromPhone('237699000000'), error => error.code === 'INVALID_PHONE');
  assert.throws(() => quoteTransferFee({
    amountXaf: 0, senderPhone: '+237699000000', recipientPhone: '+237677000000'
  }), error => error.code === 'INVALID_TRANSFER_AMOUNT');
});

test('fee quote endpoint is authenticated and derives both countries from account phone numbers', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const routes = fs.readFileSync(path.join(__dirname, '..', 'payments.js'), 'utf8');
  assert.match(routes, /router\.post\('\/transfer-fee\/quote', requireAuth/);
  assert.match(routes, /SELECT id, phone_e164, premium_until FROM accounts/);
  assert.match(routes, /quoteTransferFee\(/);
  assert.match(routes, /CREATOR_ACCOUNT_ID/);
  assert.doesNotMatch(routes, /req\.body\.(senderCountry|recipientCountry|feeRate)/);
});

test('Premium fee calculation avoids floating-point overcharging at exact XAF boundaries', () => {
  const quote = quoteTransferFee({
    amountXaf: 10000,
    senderPhone: '+237699000000',
    recipientPhone: '+33612345678',
    premium: true
  });
  assert.equal(quote.feeXaf, 450);
  assert.equal(quote.totalDebitXaf, 10450);
});

test('Premium pricing policy is visible on both Premium and Creator information screens', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /function transferFeePolicyHtml\(\)/);
  assert.match(html, /Compte gratuit :<\/b> frais de base de 5 %/);
  assert.match(html, /réduction de 25 % sur les frais calculés/);
  assert.match(html, /transferFeePolicyHtml\(\)/);
});
