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
  assert.match(routes, /visa/);
  assert.match(routes, /mastercard/);
  assert.match(routes, /amex/);
  assert.match(routes, /paypal/);
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.match(html, /Visa \(vérification manuelle\)/);
  assert.match(html, /Mastercard \(vérification manuelle\)/);
  assert.match(html, /American Express \(vérification manuelle\)/);
  assert.match(html, /PayPal \(vérification manuelle\)/);
  assert.match(html, /aucune donnée de carte ou mot de passe ne doit être saisie ici/);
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

test('payment channel migration allows only explicitly supported manual reference methods', () => {
  const migration = fs.readFileSync(path.join(root, 'migrations', '019_payment_channels.sql'), 'utf8');
  const runner = fs.readFileSync(path.join(root, 'scripts', 'migrate.js'), 'utf8');
  const workflow = fs.readFileSync(path.join(root, '.github', 'workflows', 'tests.yml'), 'utf8');
  assert.match(migration, /CHECK \(method IN \('orange','momo','visa','mastercard','amex','paypal'\)\)/);
  assert.match(runner, /019_payment_channels\.sql/);
  assert.match(workflow, /migrations\/019_payment_channels\.sql/);
  assert.doesNotMatch(migration, /DROP TABLE|TRUNCATE|DELETE FROM/i);
});

test('login and refresh sessions return the actual subscription state', () => {
  const auth = fs.readFileSync(path.join(root, 'auth.js'), 'utf8');
  assert.ok(auth.includes('SELECT premium_until FROM accounts WHERE id=$1'));
  assert.ok(auth.includes("plan: activePremium ? 'premium' : 'free'"));
});

 
test('monthly and annual Premium billing use server-calculated prices and expiry periods', () => {
  const routes = fs.readFileSync(path.join(root, 'payments.js'), 'utf8');
  const migration = fs.readFileSync(path.join(root, 'migrations', '022_subscription_billing_periods.sql'), 'utf8');
  const runner = fs.readFileSync(path.join(root, 'scripts', 'migrate.js'), 'utf8');
  assert.match(routes, /period: z\\.enum\\(\\['monthly', 'annual'\\]\\)/);
  assert.match(routes, /parsed\\.data\\.period === 'annual' \\? 32400 : 3000/);
  assert.match(routes, /interval '12 months'/);
  assert.match(routes, /interval '1 month'/);
  assert.match(migration, /billing_period/);
  assert.match(migration, /32400/);
  assert.match(runner, /022_subscription_billing_periods\\.sql/);
});
