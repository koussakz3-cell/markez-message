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
  assert.ok(html.includes('["orange","Orange Money"]'));
  assert.ok(html.includes('["momo","MTN MoMo"]'));
  assert.ok(html.includes('["visa","Visa"]'));
  assert.ok(html.includes('["mastercard","Mastercard"]'));
  assert.ok(html.includes('["amex","American Express"]'));
  assert.ok(html.includes('["paypal","PayPal"]'));
  assert.match(html, /Ne saisis jamais ton numéro de carte, ton code secret ou ton mot de passe ici/);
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
  assert.ok(auth.includes("plan: creatorAccess ? 'creator' : (activePremium ? 'premium' : 'free')"));
  assert.ok(auth.includes("until: creatorAccess ? null"));
});

 
test('monthly and annual Premium billing use server-calculated prices and expiry periods', () => {
  const routes = fs.readFileSync(path.join(root, 'payments.js'), 'utf8');
  const migration = fs.readFileSync(path.join(root, 'migrations', '022_subscription_billing_periods.sql'), 'utf8');
  const runner = fs.readFileSync(path.join(root, 'scripts', 'migrate.js'), 'utf8');
  assert.ok(routes.includes("period: z.enum(['monthly', 'annual'])"));
  assert.ok(routes.includes("parsed.data.period === 'annual' ? 32400 : 3000"));
  assert.ok(routes.includes("interval '12 months'"));
  assert.ok(routes.includes("interval '1 month'"));
  assert.ok(migration.includes('billing_period'));
  assert.ok(migration.includes('32400'));
  assert.ok(runner.includes("'022_subscription_billing_periods.sql'"));
});


test('payment requests and review decisions trigger remote account notifications without auto-approving pending payments', () => {
  const routes = fs.readFileSync(path.join(root, 'payments.js'), 'utf8');
  assert.match(routes, /const \{ notifyAccount \} = require\('\.\/push'\)/);
  assert.match(routes, /pending: 'Ta demande de paiement a été reçue/);
  assert.match(routes, /approved: 'Ton paiement a été validé/);
  assert.match(routes, /refused: 'Ta demande de paiement a été refusée/);
  assert.match(routes, /await notifyPayment\(req\.user\.id, 'pending'\)/);
  assert.match(routes, /await notifyPayment\(accountId, parsed\.data\.decision\)/);
  assert.match(routes, /if \(parsed\.data\.decision === 'approved'\)/);
  assert.match(routes, /automaticPayments: false/);
});

test('user-to-user transfers are explicitly quote-only and never move funds', () => {
  const routes = fs.readFileSync(path.join(root, 'payments.js'), 'utf8');
  assert.match(routes, /router\.get\('\/transfer\/info', requireAuth/);
  assert.match(routes, /userTransfersEnabled: false/);
  assert.match(routes, /feeQuotesEnabled: true/);
  assert.match(routes, /fundsMoved: false/);
  assert.match(routes, /prestataire agréé/);
});
