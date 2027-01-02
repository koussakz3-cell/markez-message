'use strict';

const router = require('express').Router();
const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');
const { z } = require('zod');
const { pool, isDatabaseAvailable } = require('./database');

const DAY = 24 * 60 * 60 * 1000;
const REFRESH_DAYS = 30;
const phoneSchema = z.string().regex(/^\+[1-9][0-9]{7,14}$/);
const registerSchema = z.object({
  phone: phoneSchema,
  name: z.string().trim().min(1).max(60),
  password: z.string().min(8).max(128)
});
const loginSchema = z.object({
  phone: phoneSchema,
  password: z.string().min(1).max(128)
});
const refreshSchema = z.object({ refreshToken: z.string().min(40).max(200) });

function authConfigReady() {
  if (!process.env.JWT_PRIVATE_KEY || !process.env.JWT_PUBLIC_KEY ||
      !process.env.JWT_ISSUER || !process.env.JWT_AUDIENCE) return false;
  try {
    const privateObject = crypto.createPrivateKey(privateKey());
    const configuredPublicObject = crypto.createPublicKey(publicKey());
    const derivedPublicObject = crypto.createPublicKey(privateObject);
    const configuredDer = configuredPublicObject.export({ type: 'spki', format: 'der' });
    const derivedDer = derivedPublicObject.export({ type: 'spki', format: 'der' });
    return configuredDer.length === derivedDer.length &&
      crypto.timingSafeEqual(configuredDer, derivedDer);
  } catch (_) {
    return false;
  }
}
function privateKey() {
  return process.env.JWT_PRIVATE_KEY.replace(/\\n/g, '\n');
}
function publicKey() {
  return process.env.JWT_PUBLIC_KEY.replace(/\\n/g, '\n');
}
function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (err, key) => {
      if (err) return reject(err);
      resolve(`scrypt$16384$8$1$${salt}$${key.toString('hex')}`);
    });
  });
}
function verifyPassword(password, encoded) {
  return new Promise((resolve, reject) => {
    const parts = String(encoded || '').split('$');
    if (parts.length !== 6 || parts[0] !== 'scrypt' || parts[1] !== '16384' || parts[2] !== '8' || parts[3] !== '1') return resolve(false);
    const expected = Buffer.from(parts[5], 'hex');
    if (expected.length !== 64) return resolve(false);
    crypto.scrypt(password, parts[4], 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (err, actual) => {
      if (err) return reject(err);
      resolve(crypto.timingSafeEqual(expected, actual));
    });
  });
}
function tokenHash(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}
function issueAccessToken(accountId, sessionId) {
  return jwt.sign({ sid: sessionId }, privateKey(), {
    algorithm: 'RS256',
    subject: accountId,
    issuer: process.env.JWT_ISSUER,
    audience: process.env.JWT_AUDIENCE,
    expiresIn: '15m'
  });
}
async function createSession(client, accountId) {
  const refreshToken = crypto.randomBytes(48).toString('base64url');
  const expiresAt = new Date(Date.now() + REFRESH_DAYS * DAY);
  // Serialize logins per account. The row lock ensures that two simultaneous
  // logins cannot leave two valid sessions behind.
  await client.query('SELECT id FROM accounts WHERE id=$1 FOR UPDATE', [accountId]);
  // One active device session for every account, including the Creator account.
  await client.query(
    'UPDATE refresh_sessions SET revoked_at=now() WHERE account_id=$1 AND revoked_at IS NULL',
    [accountId]
  );
  const inserted = await client.query(
    'INSERT INTO refresh_sessions (account_id, refresh_token_hash, expires_at) VALUES ($1, $2, $3) RETURNING id',
    [accountId, tokenHash(refreshToken), expiresAt]
  );
  return { id: inserted.rows[0].id, refreshToken, expiresAt };
}
function disconnectPreviousRealtimeSessions(req, accountId) {
  const realtime = req.app.get('realtime');
  if (realtime) realtime.in('user:' + accountId).disconnectSockets(true);
}
async function buildSessionResponse(client, account, session) {
  // Build and validate the complete response before COMMIT. If JWT signing or
  // the subscription lookup fails, the account/session transaction can roll back.
  const token = issueAccessToken(account.id, session.id);
  const subscription = await client.query('SELECT premium_until FROM accounts WHERE id=$1', [account.id]);
  const premiumUntil = subscription.rows[0] && subscription.rows[0].premium_until;
  const activePremium = Boolean(premiumUntil && new Date(premiumUntil) > new Date());
  // Creator access is bound to the authenticated account ID, never client input.
  const creatorId = String(process.env.CREATOR_ACCOUNT_ID || '').trim().toLowerCase();
  const creatorAccess = Boolean(creatorId && String(account.id).toLowerCase() === creatorId);
  return {
    token,
    refreshToken: session.refreshToken,
    exp: Date.now() + 15 * 60 * 1000,
    phone: account.phone_e164,
    name: account.display_name,
    plan: creatorAccess ? 'creator' : (activePremium ? 'premium' : 'free'),
    creator: creatorAccess,
    until: creatorAccess ? null : (activePremium ? premiumUntil : null),
    phoneVerified: Boolean(account.phone_verified_at)
  };
}
async function rollbackQuietly(client) {
  if (!client) return;
  try { await client.query('ROLLBACK'); } catch (_) {}
}
function unavailable(res) {
  if (!isDatabaseAvailable()) {
    res.status(503).json({ error: 'DATABASE_UNAVAILABLE' });
    return true;
  }
  if (!authConfigReady()) {
    res.status(503).json({ error: 'AUTH_NOT_CONFIGURED' });
    return true;
  }
  return false;
}

router.post('/register', async (req, res, next) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'INVALID_REGISTRATION', message: 'Vérifie le numéro, le nom et utilise un mot de passe de 8 caractères minimum.' });
  if (unavailable(res)) return;
  const { phone, name, password } = parsed.data;
  let client = null;
  try {
    client = await pool.connect();
    await client.query('BEGIN');
    const verifiedPhone = await client.query(
      `SELECT id FROM phone_verification_challenges
       WHERE phone_e164=$1 AND verified_at IS NOT NULL
         AND verified_at > now() - interval '10 minutes'
         AND expires_at > now()
         AND consumed_at IS NULL
       ORDER BY verified_at DESC LIMIT 1 FOR UPDATE`,
      [phone]
    );
    if (!verifiedPhone.rowCount) {
      await client.query('ROLLBACK');
      return res.status(403).json({ error: 'PHONE_NOT_VERIFIED', message: 'Vérifie ce numéro par SMS avant de créer le compte.' });
    }
    const passwordHash = await hashPassword(password);
    const created = await client.query(
      'INSERT INTO accounts (phone_e164, password_hash) VALUES ($1, $2) RETURNING id, phone_e164, phone_verified_at',
      [phone, passwordHash]
    );
    const account = created.rows[0];
    const profile = await client.query(
      'INSERT INTO profiles (account_id, display_name) VALUES ($1, $2) RETURNING id',
      [account.id, name]
    );
    await client.query('UPDATE accounts SET active_profile_id=$1, phone_verified_at=now() WHERE id=$2', [profile.rows[0].id, account.id]);
    await client.query('UPDATE phone_verification_challenges SET consumed_at=now() WHERE id=$1', [verifiedPhone.rows[0].id]);
    const session = await createSession(client, account.id);
    const response = await buildSessionResponse(client, { ...account, display_name: name, phone_verified_at: new Date() }, session);
    await client.query('COMMIT');
    disconnectPreviousRealtimeSessions(req, account.id);
    res.json(response);
  } catch (error) {
    await rollbackQuietly(client);
    if (error.code === '23505') return res.status(409).json({ error: 'ACCOUNT_ALREADY_EXISTS' });
    if (error.message === 'PROFILE_LIMIT_REACHED') return res.status(409).json({ error: 'PROFILE_LIMIT_REACHED' });
    next(error);
  } finally {
    if (client) client.release();
  }
});

router.post('/login', async (req, res, next) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'INVALID_CREDENTIALS' });
  if (unavailable(res)) return;
  try {
    const result = await pool.query(
      `SELECT a.id, a.phone_e164, a.password_hash, a.status, a.phone_verified_at,
              p.display_name
       FROM accounts a LEFT JOIN LATERAL (
         SELECT display_name FROM profiles WHERE account_id = a.id ORDER BY created_at LIMIT 1
       ) p ON true
       WHERE a.phone_e164 = $1 LIMIT 1`,
      [parsed.data.phone]
    );
    const account = result.rows[0];
    const valid = account ? await verifyPassword(parsed.data.password, account.password_hash) : false;
    if (!valid || account.status !== 'active') return res.status(401).json({ error: 'INVALID_CREDENTIALS' });
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const session = await createSession(client, account.id);
      const response = await buildSessionResponse(client, account, session);
      await client.query('COMMIT');
      disconnectPreviousRealtimeSessions(req, account.id);
      res.json(response);
    } catch (error) {
      await rollbackQuietly(client);
      throw error;
    } finally {
      client.release();
    }
  } catch (error) {
    next(error);
  }
});

router.post('/refresh', async (req, res, next) => {
  const parsed = refreshSchema.safeParse(req.body);
  if (!parsed.success) return res.status(401).json({ error: 'INVALID_REFRESH_TOKEN' });
  if (unavailable(res)) return;
  let client = null;
  try {
    client = await pool.connect();
    await client.query('BEGIN');
    const found = await client.query(
      `SELECT s.id AS session_id, s.account_id, s.expires_at, s.revoked_at,
              a.phone_e164, a.status, a.phone_verified_at,
              (SELECT display_name FROM profiles WHERE account_id = a.id ORDER BY created_at LIMIT 1) AS display_name
       FROM refresh_sessions s JOIN accounts a ON a.id = s.account_id
       WHERE s.refresh_token_hash = $1 FOR UPDATE OF s`,
      [tokenHash(parsed.data.refreshToken)]
    );
    const session = found.rows[0];
    if (!session || session.revoked_at || new Date(session.expires_at) <= new Date() || session.status !== 'active') {
      await client.query('ROLLBACK');
      return res.status(401).json({ error: 'INVALID_REFRESH_TOKEN' });
    }
    await client.query('UPDATE refresh_sessions SET revoked_at = now() WHERE id = $1', [session.session_id]);
    const nextSession = await createSession(client, session.account_id);
    const response = await buildSessionResponse(client, {
      id: session.account_id,
      phone_e164: session.phone_e164,
      display_name: session.display_name,
      phone_verified_at: session.phone_verified_at
    }, nextSession);
    await client.query('COMMIT');
    disconnectPreviousRealtimeSessions(req, session.account_id);
    res.json(response);
  } catch (error) {
    await rollbackQuietly(client);
    next(error);
  } finally {
    if (client) client.release();
  }
});

router.post('/logout', async (req, res, next) => {
  const parsed = refreshSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'INVALID_REFRESH_TOKEN' });
  if (!isDatabaseAvailable()) return res.status(503).json({ error: 'DATABASE_UNAVAILABLE' });
  try {
    await pool.query('UPDATE refresh_sessions SET revoked_at = now() WHERE refresh_token_hash = $1 AND revoked_at IS NULL', [tokenHash(parsed.data.refreshToken)]);
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

module.exports = { router, hashPassword, verifyPassword, tokenHash };
