'use strict';
const router = require('express').Router();
const { z } = require('zod');
const { pool, isDatabaseAvailable } = require('./database');
const { requireAuth } = require('./require-auth');

const nameSchema = z.string().trim().min(1).max(60);
const avatarSchema = z.object({
  contentType: z.enum(['image/jpeg','image/png','image/webp']),
  data: z.string().min(1).max(400000)
}).strict();
function unavailable(res) {
  if (isDatabaseAvailable()) return false;
  res.status(503).json({ error: 'DATABASE_UNAVAILABLE' });
  return true;
}
function ownedProfile(req, profileId) {
  return pool.query('SELECT id, display_name FROM profiles WHERE id=$1 AND account_id=$2', [profileId, req.user.id]);
}
router.get('/', requireAuth, async (req, res, next) => {
  if (unavailable(res)) return;
  try {
    const result = await pool.query(
      `SELECT p.id, p.display_name, p.created_at, a.content_type,
              CASE WHEN a.image_data IS NULL THEN NULL
                   ELSE encode(a.image_data, 'base64') END AS avatar_data
       FROM profiles p LEFT JOIN profile_avatars a ON a.profile_id=p.id
       WHERE p.account_id=$1 ORDER BY p.created_at, p.id`,
      [req.user.id]
    );
    const active = await pool.query('SELECT active_profile_id FROM accounts WHERE id=$1', [req.user.id]);
    res.json({ activeProfileId: active.rows[0] && active.rows[0].active_profile_id || null,
      profiles: result.rows.map(row => ({
        id: row.id, name: row.display_name, createdAt: row.created_at,
        avatar: row.avatar_data ? 'data:' + row.content_type + ';base64,' + row.avatar_data : null
      })) });
  } catch (error) { next(error); }
});
router.post('/', requireAuth, async (req, res, next) => {
  const parsed = z.object({ name: nameSchema }).strict().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'INVALID_PROFILE' });
  if (unavailable(res)) return;
  try {
    const result = await pool.query(
      'INSERT INTO profiles (account_id, display_name) VALUES ($1,$2) RETURNING id, display_name, created_at',
      [req.user.id, parsed.data.name]
    );
    const row = result.rows[0];
    await pool.query('UPDATE accounts SET active_profile_id=$1 WHERE id=$2 AND active_profile_id IS NULL', [row.id, req.user.id]);
    res.status(201).json({ profile: { id: row.id, name: row.display_name, createdAt: row.created_at, avatar: null } });
  } catch (error) {
    if (error.message === 'PROFILE_LIMIT_REACHED') return res.status(409).json({ error: 'PROFILE_LIMIT_REACHED', message: 'Trois profils maximum.' });
    next(error);
  }
});
router.post('/active', requireAuth, async (req, res, next) => {
  const parsed = z.object({ profileId: z.string().uuid() }).strict().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'INVALID_PROFILE' });
  if (unavailable(res)) return;
  try {
    const result = await pool.query(
      `UPDATE accounts a SET active_profile_id=p.id, updated_at=now()
       FROM profiles p
       WHERE a.id=$1 AND p.id=$2 AND p.account_id=a.id
       RETURNING p.id, p.display_name`,
      [req.user.id, parsed.data.profileId]
    );
    if (!result.rowCount) return res.status(404).json({ error: 'PROFILE_NOT_FOUND' });
    const realtime = req.app.get('realtime');
    if (realtime) realtime.to('user:' + req.user.id).emit('profile:changed');
    res.json({ activeProfileId: result.rows[0].id, name: result.rows[0].display_name });
  } catch (error) { next(error); }
});
router.patch('/:id', requireAuth, async (req, res, next) => {
  const parsed = z.object({
    name: nameSchema.optional(),
    avatar: avatarSchema.nullable().optional()
  }).strict().refine(value => value.name !== undefined || value.avatar !== undefined).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'INVALID_PROFILE_UPDATE' });
  if (unavailable(res)) return;

  let avatarBytes = null;
  if (parsed.data.avatar && parsed.data.avatar !== null) {
    const raw = parsed.data.avatar.data;
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(raw) || raw.length % 4 === 1) {
      return res.status(400).json({ error: 'INVALID_AVATAR_DATA' });
    }
    avatarBytes = Buffer.from(raw, 'base64');
    if (!avatarBytes.length || avatarBytes.length > 300000 ||
        avatarBytes.toString('base64').replace(/=+$/, '') !== raw.replace(/=+$/, '')) {
      return res.status(400).json({ error: 'AVATAR_TOO_LARGE_OR_INVALID' });
    }
    const isJpeg = avatarBytes.length >= 3 && avatarBytes[0] === 0xff && avatarBytes[1] === 0xd8 && avatarBytes[2] === 0xff;
    const isPng = avatarBytes.length >= 8 && avatarBytes.subarray(0, 8).equals(Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]));
    const isWebp = avatarBytes.length >= 12 && avatarBytes.toString('ascii', 0, 4) === 'RIFF' && avatarBytes.toString('ascii', 8, 12) === 'WEBP';
    if ((parsed.data.avatar.contentType === 'image/jpeg' && !isJpeg) ||
        (parsed.data.avatar.contentType === 'image/png' && !isPng) ||
        (parsed.data.avatar.contentType === 'image/webp' && !isWebp)) {
      return res.status(400).json({ error: 'AVATAR_CONTENT_TYPE_MISMATCH' });
    }
  }

  let client;
  let transactionStarted = false;
  try {
    client = await pool.connect();
    await client.query('BEGIN');
    transactionStarted = true;

    const owned = await client.query(
      'SELECT id FROM profiles WHERE id=$1 AND account_id=$2 FOR UPDATE',
      [req.params.id, req.user.id]
    );
    if (!owned.rowCount) {
      await client.query('ROLLBACK');
      transactionStarted = false;
      return res.status(404).json({ error: 'PROFILE_NOT_FOUND' });
    }

    if (parsed.data.name !== undefined) {
      await client.query(
        'UPDATE profiles SET display_name=$1, updated_at=now() WHERE id=$2 AND account_id=$3',
        [parsed.data.name, req.params.id, req.user.id]
      );
    }

    if (parsed.data.avatar !== undefined) {
      if (parsed.data.avatar === null) {
        await client.query('DELETE FROM profile_avatars WHERE profile_id=$1', [req.params.id]);
      } else {
        await client.query(
          `INSERT INTO profile_avatars (profile_id, content_type, image_data)
           VALUES ($1, $2, $3)
           ON CONFLICT (profile_id) DO UPDATE
           SET content_type=EXCLUDED.content_type, image_data=EXCLUDED.image_data, updated_at=now()`,
          [req.params.id, parsed.data.avatar.contentType, avatarBytes]
        );
      }
    }

    const result = await client.query(
      `SELECT p.id, p.display_name, p.created_at, a.content_type,
              CASE WHEN a.image_data IS NULL THEN NULL ELSE encode(a.image_data,'base64') END AS avatar_data
       FROM profiles p LEFT JOIN profile_avatars a ON a.profile_id=p.id
       WHERE p.id=$1 AND p.account_id=$2`,
      [req.params.id, req.user.id]
    );
    const peers = await client.query(
      `SELECT DISTINCT peer.active_profile_id AS profile_id
       FROM conversation_members mine
       JOIN conversation_members cm ON cm.conversation_id=mine.conversation_id
       JOIN accounts peer ON peer.id=cm.user_id AND peer.status='active'
       WHERE mine.profile_id=$1 AND mine.user_id=$2 AND cm.user_id<>$2
         AND peer.active_profile_id IS NOT NULL`,
      [req.params.id, req.user.id]
    );

    await client.query('COMMIT');
    transactionStarted = false;

    const realtime = req.app.get('realtime');
    if (realtime) peers.rows.forEach(peer => realtime.to('profile:' + peer.profile_id).emit('profile:updated'));

    const row = result.rows[0];
    res.json({ profile: { id: row.id, name: row.display_name, createdAt: row.created_at,
      avatar: row.avatar_data ? 'data:' + row.content_type + ';base64,' + row.avatar_data : null } });
  } catch (error) {
    if (client && transactionStarted) {
      try { await client.query('ROLLBACK'); } catch {}
    }
    next(error);
  } finally {
    if (client) client.release();
  }
});
router.delete('/:id', requireAuth, async (req, res, next) => {
  if (unavailable(res)) return;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Serialize profile deletions and creations for this account before counting.
    // The profile-limit trigger also locks this account row, so both operations
    // follow the same lock order and cannot race the last-profile invariant.
    const account = await client.query('SELECT id FROM accounts WHERE id=$1 FOR UPDATE', [req.user.id]);
    if (!account.rowCount) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'ACCOUNT_NOT_FOUND' }); }
    const owned = await client.query('SELECT id FROM profiles WHERE id=$1 AND account_id=$2 FOR UPDATE', [req.params.id, req.user.id]);
    if (!owned.rowCount) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'PROFILE_NOT_FOUND' }); }
    const count = await client.query('SELECT count(*)::int AS total FROM profiles WHERE account_id=$1', [req.user.id]);
    if (count.rows[0].total <= 1) { await client.query('ROLLBACK'); return res.status(409).json({ error: 'LAST_PROFILE_REQUIRED' }); }
    const profileUsage = await client.query(
      'SELECT 1 FROM messages WHERE profile_id=$1 UNION ALL SELECT 1 FROM conversation_members WHERE profile_id=$1 LIMIT 1',
      [req.params.id]
    );
    if (profileUsage.rowCount) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'PROFILE_IN_USE', message: 'Ce profil est associé à des conversations ou messages et ne peut pas encore être supprimé.' });
    }
    await client.query(
      `UPDATE accounts SET active_profile_id=(
         SELECT id FROM profiles WHERE account_id=$1 AND id<>$2
         ORDER BY created_at, id LIMIT 1
       ), updated_at=now()
       WHERE id=$1 AND active_profile_id=$2`,
      [req.user.id, req.params.id]
    );
    await client.query('DELETE FROM profiles WHERE id=$1 AND account_id=$2', [req.params.id, req.user.id]);
    await client.query('COMMIT');
    res.json({ deleted: true });
  } catch (error) { await client.query('ROLLBACK'); next(error); }
  finally { client.release(); }
});
module.exports = router;
