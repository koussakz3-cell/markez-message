'use strict';

const router = require('express').Router();
const webpush = require('web-push');
const { z } = require('zod');
const { pool, isDatabaseAvailable } = require('./database');
const { requireAuth } = require('./require-auth');

const subscriptionSchema = z.object({
  endpoint: z.string().url().max(2048).refine(value => value.startsWith('https://')),
  keys: z.object({
    p256dh: z.string().min(20).max(256),
    auth: z.string().min(8).max(128)
  }).strict()
}).strict();

function vapidReady() {
  return Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY && process.env.VAPID_SUBJECT);
}

function configure() {
  if (vapidReady()) webpush.setVapidDetails(
    process.env.VAPID_SUBJECT,
    process.env.VAPID_PUBLIC_KEY,
    process.env.VAPID_PRIVATE_KEY
  );
}

router.get('/key', requireAuth, (req, res) => {
  res.set('Cache-Control', 'private, no-store');
  if (!vapidReady()) return res.status(503).json({ error: 'PUSH_NOT_CONFIGURED' });
  res.json({ publicKey: process.env.VAPID_PUBLIC_KEY });
});

router.post('/subscription', requireAuth, async (req, res, next) => {
  const parsed = subscriptionSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'INVALID_SUBSCRIPTION' });
  if (!isDatabaseAvailable()) return res.status(503).json({ error: 'DATABASE_UNAVAILABLE' });
  try {
    await pool.query(
      `INSERT INTO push_subscriptions (account_id, endpoint, subscription)
       VALUES ($1, $2, $3::jsonb)
       ON CONFLICT (endpoint) DO UPDATE
       SET account_id = EXCLUDED.account_id, subscription = EXCLUDED.subscription, updated_at = now()`,
      [req.user.id, parsed.data.endpoint, JSON.stringify(parsed.data)]
    );
    res.status(201).json({ ok: true });
  } catch (error) { next(error); }
});

router.delete('/subscription', requireAuth, async (req, res, next) => {
  const endpoint = z.string().url().max(2048).safeParse(req.body && req.body.endpoint);
  if (!endpoint.success) return res.status(400).json({ error: 'INVALID_ENDPOINT' });
  if (!isDatabaseAvailable()) return res.status(503).json({ error: 'DATABASE_UNAVAILABLE' });
  try {
    await pool.query('DELETE FROM push_subscriptions WHERE account_id = $1 AND endpoint = $2', [req.user.id, endpoint.data]);
    res.json({ ok: true });
  } catch (error) { next(error); }
});

async function notifyConversationMembers(conversationId, senderId, body) {
  if (!vapidReady() || !isDatabaseAvailable()) return;
  configure();
  const result = await pool.query(
    `SELECT DISTINCT ps.endpoint, ps.subscription
     FROM push_subscriptions ps
     JOIN conversation_members cm ON cm.user_id = ps.account_id
       AND cm.profile_id = (SELECT active_profile_id FROM accounts WHERE id=ps.account_id)
     WHERE cm.conversation_id = $1 AND ps.account_id <> $2`,
    [conversationId, senderId]
  );
  const payload = JSON.stringify({
    title: 'Nouveau message · MARKEZ MESSAGE',
    body: 'Vous avez reçu un nouveau message.',
    url: '/'
  });
  await Promise.allSettled(result.rows.map(async row => {
    try {
      await webpush.sendNotification(row.subscription, payload, { TTL: 60 });
    } catch (error) {
      if (error.statusCode === 404 || error.statusCode === 410) {
        await pool.query('DELETE FROM push_subscriptions WHERE endpoint = $1', [row.endpoint]);
      }
    }
  }));
}


async function notifyCallInvitation(recipientId) {
  if (!vapidReady() || !isDatabaseAvailable()) return;
  configure();
  const result = await pool.query(
    `SELECT endpoint, subscription FROM push_subscriptions WHERE account_id=$1`,
    [recipientId]
  );
  const payload = JSON.stringify({
    title: 'Appel entrant · MARKEZ MESSAGE',
    body: 'Vous recevez un appel. Ouvrez MARKEZ MESSAGE pour répondre.',
    url: '/',
    tag: 'markez-incoming-call'
  });
  await Promise.allSettled(result.rows.map(async row => {
    try {
      await webpush.sendNotification(row.subscription, payload, { TTL: 45 });
    } catch (error) {
      if (error.statusCode === 404 || error.statusCode === 410) {
        await pool.query('DELETE FROM push_subscriptions WHERE endpoint=$1', [row.endpoint]);
      }
    }
  }));
}

module.exports = { router, notifyConversationMembers, notifyCallInvitation };
