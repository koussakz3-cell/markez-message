'use strict';

const router = require('express').Router();
const crypto = require('node:crypto');
const { z } = require('zod');
const { pool, isDatabaseAvailable } = require('./database');
const { requireAuth } = require('./require-auth');
const { quoteTransferFee } = require('./transfer-fees');
const { notifyAccount } = require('./push');

const requestSchema = z.object({
  method: z.enum(['orange', 'momo', 'visa', 'mastercard', 'amex', 'paypal']),
  ref: z.string().trim().min(6).max(40).regex(/^[A-Za-z0-9._-]+$/),
  period: z.enum(['monthly', 'annual']).default('monthly')
}).strict();

function unavailable(res) {
  if (isDatabaseAvailable()) return false;
  res.status(503).json({ _ok: false, error: 'DATABASE_UNAVAILABLE' });
  return true;
}
function adminAuthorized(req) {
  const expected = process.env.ADMIN_PAYMENT_KEY || '';
  const supplied = String(req.get('x-admin-payment-key') || '');
  if (expected.length < 32 || supplied.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(supplied), Buffer.from(expected));
}

function notifyPayment(accountId, status) {
  const messages = {
    pending: 'Ta demande de paiement a été reçue et attend une vérification.',
    approved: 'Ton paiement a été validé. Ton accès Premium est activé.',
    refused: 'Ta demande de paiement a été refusée. Consulte les informations de paiement.'
  };
  return notifyAccount(accountId, 'MARKEZ MESSAGE · Paiement', messages[status] || 'Le statut de ton paiement a changé.', 'markez-payment-' + status, 300)
    .catch(error => { console.error('Payment notification failed:', error.message); });
}

const transferFeeQuoteSchema = z.object({
  recipientAccountId: z.string().uuid(),
  amountXaf: z.number().int().min(1).max(100000000)
}).strict();

router.post('/transfer-fee/quote', requireAuth, async (req, res, next) => {
  const parsed = transferFeeQuoteSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ _ok: false, error: 'INVALID_TRANSFER_FEE_REQUEST' });
  if (parsed.data.recipientAccountId === req.user.id) {
    return res.status(400).json({ _ok: false, error: 'TRANSFER_TO_SELF_NOT_ALLOWED' });
  }
  if (unavailable(res)) return;
  try {
    const result = await pool.query(
      'SELECT id, phone_e164, premium_until FROM accounts WHERE id = ANY($1::uuid[]) AND status=$2',
      [[req.user.id, parsed.data.recipientAccountId], 'active']
    );
    const sender = result.rows.find(account => account.id === req.user.id);
    const recipient = result.rows.find(account => account.id === parsed.data.recipientAccountId);
    if (!sender || !recipient) {
      return res.status(404).json({ _ok: false, error: 'TRANSFER_ACCOUNT_NOT_FOUND' });
    }
    const creatorId = String(process.env.CREATOR_ACCOUNT_ID || '').trim().toLowerCase();
    const isCreator = Boolean(creatorId && String(sender.id).toLowerCase() === creatorId);
    const hasPremium = Boolean(sender.premium_until && new Date(sender.premium_until) > new Date());
    const quote = quoteTransferFee({
      amountXaf: parsed.data.amountXaf,
      senderPhone: sender.phone_e164,
      recipientPhone: recipient.phone_e164,
      premium: isCreator || hasPremium
    });
    return res.json({ _ok: true, quote });
  } catch (error) {
    if (['INVALID_PHONE', 'COUNTRY_NOT_SUPPORTED', 'COUNTRY_PREFIX_AMBIGUOUS', 'INVALID_TRANSFER_AMOUNT'].includes(error.code)) {
      return res.status(422).json({ _ok: false, error: error.code });
    }
    return next(error);
  }
});

router.get('/transfer/info', requireAuth, (req, res) => {
  res.json({
    _ok: true,
    userTransfersEnabled: false,
    feeQuotesEnabled: true,
    fundsMoved: false,
    message: 'Cette version calcule uniquement les frais estimés. Aucun argent ne circule entre utilisateurs dans MARKEZ MESSAGE. Un transfert réel nécessitera un prestataire agréé, une intégration sécurisée et des vérifications réglementaires.'
  });
});

router.get('/info', requireAuth, (req, res) => {
  const info = process.env.PAYMENT_INSTRUCTIONS || '';
  res.json({ _ok: true, automaticPayments: false, info: info || 'Le paiement automatique n’est pas encore relié à un prestataire vérifié. Aucun transfert ne doit être effectué avant la publication des coordonnées officielles.' });
});

router.post('/request', requireAuth, async (req, res, next) => {
  const parsed = requestSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ _ok: false, error: 'INVALID_PAYMENT_REFERENCE' });
  if (unavailable(res)) return;
  try {
    const result = await pool.query(
      `INSERT INTO payment_requests (account_id, method, reference, billing_period, amount_xaf)
       VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (method, reference) DO NOTHING
       RETURNING id, method, reference, billing_period, amount_xaf, status, created_at AS ts`,
      [req.user.id, parsed.data.method, parsed.data.ref, parsed.data.period, parsed.data.period === 'annual' ? 32400 : 3000]
    );
    if (!result.rowCount) return res.status(409).json({ _ok: false, error: 'REFERENCE_ALREADY_SUBMITTED' });
    // The pending state is deliberately not treated as a successful payment.
    await notifyPayment(req.user.id, 'pending');
    res.status(201).json({ _ok: true, request: result.rows[0], paymentState: 'pending' });
  } catch (error) { next(error); }
});

router.get('/mine', requireAuth, async (req, res, next) => {
  if (unavailable(res)) return;
  try {
    const result = await pool.query(
      `SELECT method, reference AS ref, billing_period, amount_xaf, status, created_at AS ts
       FROM payment_requests WHERE account_id=$1 ORDER BY created_at DESC LIMIT 30`,
      [req.user.id]
    );
    res.json({ _ok: true, list: result.rows });
  } catch (error) { next(error); }
});

// This endpoint is for a trusted adult operator only. Keep the key server-side.
router.post('/admin/review', async (req, res, next) => {
  if (!adminAuthorized(req)) return res.status(403).json({ _ok: false, error: 'ADMIN_FORBIDDEN' });
  const parsed = z.object({ id: z.string().uuid(), decision: z.enum(['approved', 'refused']) }).strict().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ _ok: false, error: 'INVALID_REVIEW' });
  if (unavailable(res)) return;
  const client = await pool.connect();
  let accountId;
  try {
    await client.query('BEGIN');
    const found = await client.query(
      'SELECT id, account_id, status FROM payment_requests WHERE id=$1 FOR UPDATE',
      [parsed.data.id]
    );
    const payment = found.rows[0];
    if (!payment) { await client.query('ROLLBACK'); return res.status(404).json({ _ok: false, error: 'PAYMENT_NOT_FOUND' }); }
    if (payment.status !== 'pending') { await client.query('ROLLBACK'); return res.status(409).json({ _ok: false, error: 'PAYMENT_ALREADY_REVIEWED' }); }
    accountId = payment.account_id;
    await client.query(
      'UPDATE payment_requests SET status=$2, reviewed_at=now() WHERE id=$1',
      [payment.id, parsed.data.decision]
    );
    if (parsed.data.decision === 'approved') {
      await client.query(
        `UPDATE accounts
         SET premium_until = GREATEST(COALESCE(premium_until, now()), now()) +
           CASE WHEN (SELECT billing_period FROM payment_requests WHERE id=$2)='annual'
             THEN interval '12 months' ELSE interval '1 month' END
         WHERE id=$1`,
        [payment.account_id, payment.id]
      );
    }
    await client.query('COMMIT');
    await notifyPayment(accountId, parsed.data.decision);
    res.json({ _ok: true, status: parsed.data.decision });
  } catch (error) {
    await client.query('ROLLBACK');
    next(error);
  } finally { client.release(); }
});

module.exports = router;
