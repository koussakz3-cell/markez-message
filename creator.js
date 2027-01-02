'use strict';

const router = require('express').Router();
const crypto = require('node:crypto');
const { z } = require('zod');
const { pool, isDatabaseAvailable } = require('./database');
const { requireAuth } = require('./require-auth');

const eventSchema = z.object({
  visitorId: z.string().uuid(),
  event: z.enum(['visit', 'premium_view', 'subscription_attempt'])
}).strict();

function creatorOnly(req, res, next) {
  const creatorId = String(process.env.CREATOR_ACCOUNT_ID || '').trim().toLowerCase();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(creatorId)) {
    return res.status(503).json({ error: 'CREATOR_NOT_CONFIGURED' });
  }
  if (String(req.user.id).toLowerCase() !== creatorId) return res.status(403).json({ error: 'CREATOR_ACCESS_DENIED' });
  next();
}

router.post('/event', async (req, res) => {
  const parsed = eventSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'INVALID_ANALYTICS_EVENT' });
  if (!isDatabaseAvailable()) return res.status(503).json({ error: 'DATABASE_UNAVAILABLE' });
  const analyticsSecret = process.env.ANALYTICS_HASH_SECRET;
  if (!analyticsSecret || analyticsSecret.length < 32) return res.status(503).json({ error: 'ANALYTICS_NOT_CONFIGURED' });
  try {
    const visitorHash = crypto.createHash('sha256')
      .update(analyticsSecret)
      .update(':')
      .update(parsed.data.visitorId)
      .digest('hex');
    await pool.query(
      'INSERT INTO creator_analytics_events(event_type, visitor_hash) VALUES ($1,$2)',
      [parsed.data.event, visitorHash]
    );
    res.status(202).json({ ok: true });
  } catch (error) {
    if (error.code === '42P01') return res.status(503).json({ error: 'CREATOR_ANALYTICS_NOT_MIGRATED' });
    res.status(500).json({ error: 'ANALYTICS_WRITE_FAILED' });
  }
});

router.get('/dashboard', requireAuth, creatorOnly, async (req, res) => {
  if (!isDatabaseAvailable()) return res.status(503).json({ error: 'DATABASE_UNAVAILABLE' });
  try {
    const [visits, payments, subscriptions, registrations] = await Promise.all([
      pool.query(`
        SELECT count(*) FILTER (WHERE event_type='visit')::int AS total_visitors,
               count(DISTINCT visitor_hash)::int AS unique_visitors,
               count(*) FILTER (WHERE event_type='premium_view')::int AS premium_page_views,
               count(*) FILTER (WHERE event_type='subscription_attempt')::int AS subscription_attempts
        FROM creator_analytics_events
      `),
      pool.query(`
        SELECT count(*) FILTER (WHERE status='pending')::int AS pending,
               count(*) FILTER (WHERE status='approved')::int AS approved,
               count(*) FILTER (WHERE status='refused')::int AS refused
        FROM payment_requests
      `),
      pool.query(`
        SELECT count(*) FILTER (WHERE status='approved')::int AS active_subscriptions
        FROM payment_requests
      `),
      pool.query(`
        SELECT count(*)::int AS total,
               count(*) FILTER (WHERE created_at >= date_trunc('day', now()))::int AS today,
               count(*) FILTER (WHERE created_at >= now() - interval '24 hours')::int AS last24h,
               count(*) FILTER (WHERE created_at >= now() - interval '7 days')::int AS last7d,
               count(*) FILTER (WHERE status='active')::int AS active
        FROM accounts
      `)
    ]);
    const v = visits.rows[0], p = payments.rows[0], r = registrations.rows[0];
    const attempts = Number(v.subscription_attempts || 0);
    const approved = Number(p.approved || 0);
    res.json({
      visitors: { total: Number(v.total_visitors || 0), unique: Number(v.unique_visitors || 0) },
      premiumPageViews: Number(v.premium_page_views || 0),
      subscriptionAttempts: attempts,
      payments: { pending: Number(p.pending || 0), approved, refused: Number(p.refused || 0) },
      registrations: {
        total: Number(r.total || 0),
        today: Number(r.today || 0),
        last24h: Number(r.last24h || 0),
        last7d: Number(r.last7d || 0),
        active: Number(r.active || 0)
      },
      conversionRate: attempts ? Number((approved / attempts * 100).toFixed(2)) : 0,
      revenue: { available: false, amountXaf: null, note: 'Les commissions du Créateur doivent provenir du grand livre de commissions vérifié; aucun montant de transfert utilisateur ni paiement brut n’est comptabilisé ici.' },
      payouts: { available: false, note: 'Retraits désactivés tant qu’un prestataire de paiement et ses webhooks ne sont pas intégrés et vérifiés.' },
      sessionPolicy: 'Un seul appareil actif : chaque nouvelle connexion révoque la session précédente côté serveur.'
    });
  } catch (error) {
    if (error.code === '42P01' || error.code === '42703') return res.status(503).json({ error: 'CREATOR_ANALYTICS_NOT_MIGRATED' });
    res.status(500).json({ error: 'CREATOR_DASHBOARD_UNAVAILABLE' });
  }
});

module.exports = router;
'use strict';

const router = require('express').Router();
const crypto = require('node:crypto');
const { z } = require('zod');
const { pool, isDatabaseAvailable } = require('./database');
const { requireAuth } = require('./require-auth');

const eventSchema = z.object({
  visitorId: z.string().uuid(),
  event: z.enum(['visit', 'premium_view', 'subscription_attempt'])
}).strict();

function creatorOnly(req, res, next) {
  const creatorId = process.env.CREATOR_ACCOUNT_ID;
  if (!creatorId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(creatorId)) {
    return res.status(503).json({ error: 'CREATOR_NOT_CONFIGURED' });
  }
  if (req.user.id !== creatorId) return res.status(403).json({ error: 'CREATOR_ACCESS_DENIED' });
  next();
}

router.post('/event', async (req, res) => {
  const parsed = eventSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'INVALID_ANALYTICS_EVENT' });
  if (!isDatabaseAvailable()) return res.status(503).json({ error: 'DATABASE_UNAVAILABLE' });
  const analyticsSecret = process.env.ANALYTICS_HASH_SECRET;
  if (!analyticsSecret || analyticsSecret.length < 32) return res.status(503).json({ error: 'ANALYTICS_NOT_CONFIGURED' });
  try {
    const visitorHash = crypto.createHash('sha256')
      .update(analyticsSecret)
      .update(':')
      .update(parsed.data.visitorId)
      .digest('hex');
    await pool.query(
      'INSERT INTO creator_analytics_events(event_type, visitor_hash) VALUES ($1,$2)',
      [parsed.data.event, visitorHash]
    );
    res.status(202).json({ ok: true });
  } catch (error) {
    if (error.code === '42P01') return res.status(503).json({ error: 'CREATOR_ANALYTICS_NOT_MIGRATED' });
    res.status(500).json({ error: 'ANALYTICS_WRITE_FAILED' });
  }
});

router.get('/dashboard', requireAuth, creatorOnly, async (req, res) => {
  if (!isDatabaseAvailable()) return res.status(503).json({ error: 'DATABASE_UNAVAILABLE' });
  try {
    const [visits, payments, subscriptions] = await Promise.all([
      pool.query(`
        SELECT count(*) FILTER (WHERE event_type='visit')::int AS total_visitors,
               count(DISTINCT visitor_hash)::int AS unique_visitors,
               count(*) FILTER (WHERE event_type='premium_view')::int AS premium_page_views,
               count(*) FILTER (WHERE event_type='subscription_attempt')::int AS subscription_attempts
        FROM creator_analytics_events
      `),
      pool.query(`
        SELECT count(*) FILTER (WHERE status='pending')::int AS pending,
               count(*) FILTER (WHERE status='approved')::int AS approved,
               count(*) FILTER (WHERE status='refused')::int AS refused
        FROM payment_requests
      `),
      pool.query(`
        SELECT count(*) FILTER (WHERE status='approved')::int AS active_subscriptions
        FROM payment_requests
      `)
    ]);
    const v = visits.rows[0], p = payments.rows[0];
    const attempts = Number(v.subscription_attempts || 0);
    const approved = Number(p.approved || 0);
    res.json({
      visitors: { total: Number(v.total_visitors || 0), unique: Number(v.unique_visitors || 0) },
      premiumPageViews: Number(v.premium_page_views || 0),
      subscriptionAttempts: attempts,
      payments: { pending: Number(p.pending || 0), approved, refused: Number(p.refused || 0) },
      conversionRate: attempts ? Number((approved / attempts * 100).toFixed(2)) : 0,
      revenue: { available: false, amountXaf: null, note: 'Les commissions du Créateur doivent provenir du grand livre de commissions vérifié; aucun montant de transfert utilisateur ni paiement brut n’est comptabilisé ici.' },
      payouts: { available: false, note: 'Retraits désactivés tant qu’un prestataire de paiement et ses webhooks ne sont pas intégrés et vérifiés.' },
      sessionPolicy: 'Un seul appareil actif par compte est imposé par le serveur : chaque nouvelle connexion révoque les sessions précédentes, y compris pour le compte Créateur.'
    });
  } catch (error) {
    if (error.code === '42P01' || error.code === '42703') return res.status(503).json({ error: 'CREATOR_ANALYTICS_NOT_MIGRATED' });
    res.status(500).json({ error: 'CREATOR_DASHBOARD_UNAVAILABLE' });
  }
});

module.exports = router;
