'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');

test('manual payment routes are mounted and authenticated for customers', () => {
  const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  const routes = fs.readFileSync(path.join(root, 'payments.js'), 'utf8');
  assert.ok(app.includes("app.use('/api/pay', paymentRoutes)"));
  assert.ok(routes.includes("router.post('/request', requireAuth"));
  assert.ok(routes.includes("router.get('/mine', requireAuth"));
  assert.ok(routes.includes("router.get('/info', requireAuth"));
  assert.ok(routes.includes("router.post('/admin/review'"));
  assert.ok(routes.includes('timingSafeEqual'));
});

test('payment migration stores fixed-price requests and subscription expiry', () => {
  const sql = fs.readFileSync(path.join(root, 'migrations', '008_manual_payments.sql'), 'utf8');
  assert.ok(sql.includes('ADD COLUMN IF NOT EXISTS premium_until'));
  assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS payment_requests'));
  assert.ok(sql.includes("CHECK (amount_xaf = 3000)"));
  assert.ok(sql.includes("CHECK (status IN ('pending', 'approved', 'refused'))"));
  assert.doesNotMatch(sql, /DROP TABLE|TRUNCATE|DELETE FROM/i);
  const runner = fs.readFileSync(path.join(root, 'scripts', 'migrate.js'), 'utf8');
  assert.ok(runner.includes("'008_manual_payments.sql'"));
});

test('login and refresh sessions return the actual subscription state', () => {
  const auth = fs.readFileSync(path.join(root, 'auth.js'), 'utf8');
  assert.ok(auth.includes('SELECT premium_until FROM accounts WHERE id=$1'));
  assert.ok(auth.includes("plan: activePremium ? 'premium' : 'free'"));
});
