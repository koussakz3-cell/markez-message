'use strict';

const router = require('express').Router();
const crypto = require('node:crypto');
const { z } = require('zod');
const { pool, isDatabaseAvailable } = require('./database');
const { requireAuth } = require('./require-auth');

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

router.get('/info', requireAuth, (req, res) => {
  const info = process.env.PAYMENT_INSTRUCTIONS || '';
  res.json({ _ok: true, info: info || 'Le paiement manuel n’est pas encore configuré. Aucun transfert ne doit être effectué avant la publication des coordonnées officielles.' });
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
    res.status(201).json({ _ok: true, request: result.rows[0] });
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
  try {
    await client.query('BEGIN');
    const found = await client.query(
      'SELECT id, account_id, status FROM payment_requests WHERE id=$1 FOR UPDATE',
      [parsed.data.id]
    );
    const payment = found.rows[0];
    if (!payment) { await client.query('ROLLBACK'); return res.status(404).json({ _ok: false, error: 'PAYMENT_NOT_FOUND' }); }
    if (payment.status !== 'pending') { await client.query('ROLLBACK'); return res.status(409).json({ _ok: false, error: 'PAYMENT_ALREADY_REVIEWED' }); }
    await client.query(
      'UPDATE payment_requests SET status=$2, reviewed_at=now() WHERE id=$1',
      [payment.id, parsed.data.decision]
    );
    if (parsed.data.decision === 'approved') {
      await client.query(
        \`UPDATE accounts
         SET premium_until = GREATEST(COALESCE(premium_until, now()), now()) +
           CASE WHEN (SELECT billing_period FROM payment_requests WHERE id=$2)='annual'
             THEN interval '12 months' ELSE interval '1 month' END
         WHERE id=$1\`,
        [payment.account_id, payment.id]
      );
    }
    await client.query('COMMIT');
    res.json({ _ok: true, status: parsed.data.decision });
  } catch (error) {
    await client.query('ROLLBACK');
    next(error);
  } finally { client.release(); }
});

module.exports = router;
