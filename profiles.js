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
    res.json({ profiles: result.rows.map(row => ({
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
    res.status(201).json({ profile: { id: row.id, name: row.display_name, createdAt: row.created_at, avatar: null } });
  } catch (error) {
    if (error.message === 'PROFILE_LIMIT_REACHED') return res.status(409).json({ error: 'PROFILE_LIMIT_REACHED', message: 'Trois profils maximum.' });
    next(error);
  }
});
router.patch('/:id', requireAuth, async (req, res, next) => {
  const parsed = z.object({
    name: nameSchema.optional(),
    avatar: avatarSchema.nullable().optional()
  }).strict().refine(value => value.name !== undefined || value.avatar !== undefined).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'INVALID_PROFILE_UPDATE' });
  if (unavailable(res)) return;
  try {
    const owned = await ownedProfile(req, req.params.id);
    if (!owned.rowCount) return res.status(404).json({ error: 'PROFILE_NOT_FOUND' });
    if (parsed.data.name !== undefined) {
      await pool.query('UPDATE profiles SET display_name=$1, updated_at=now() WHERE id=$2 AND account_id=$3', [parsed.data.name, req.params.id, req.user.id]);
    }
    if (parsed.data.avatar !== undefined) {
      if (parsed.data.avatar === null) {
        await pool.query('DELETE FROM profile_avatars WHERE profile_id=$1', [req.params.id]);
      } else {
        const raw = parsed.data.avatar.data;
        if (!/^[A-Za-z0-9+/]+={0,2}$/.test(raw) || raw.length % 4 === 1) return res.status(400).json({ error: 'INVALID_AVATAR_DATA' });
        const data = Buffer.from(raw, 'base64');
        if (!data.length || data.length > 300000 || data.toString('base64').replace(/=+$/, '') !== raw.replace(/=+$/, '')) return res.status(400).json({ error: 'AVATAR_TOO_LARGE_OR_INVALID' });
        const isJpeg = data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff;
        const isPng = data.length >= 8 && data.subarray(0, 8).equals(Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]));
        const isWebp = data.length >= 12 && data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WEBP';
        if ((parsed.data.avatar.contentType === 'image/jpeg' && !isJpeg) || (parsed.data.avatar.contentType === 'image/png' && !isPng) || (parsed.data.avatar.contentType === 'image/webp' && !isWebp)) return res.status(400).json({ error: 'AVATAR_CONTENT_TYPE_MISMATCH' });
        await pool.query(
          `INSERT INTO profile_avatars (profile_id, content_type, image_data)
           SELECT p.id, $2, $3 FROM profiles p WHERE p.id=$1 AND p.account_id=$4
           ON CONFLICT (profile_id) DO UPDATE SET content_type=EXCLUDED.content_type, image_data=EXCLUDED.image_data, updated_at=now()`,
          [req.params.id, parsed.data.avatar.contentType, data, req.user.id]
        );
      }
    }
    const result = await pool.query(
      `SELECT p.id, p.display_name, p.created_at, a.content_type,
              CASE WHEN a.image_data IS NULL THEN NULL ELSE encode(a.image_data,'base64') END AS avatar_data
       FROM profiles p LEFT JOIN profile_avatars a ON a.profile_id=p.id
       WHERE p.id=$1 AND p.account_id=$2`,
      [req.params.id, req.user.id]
    );
    const row = result.rows[0];
    res.json({ profile: { id: row.id, name: row.display_name, createdAt: row.created_at,
      avatar: row.avatar_data ? 'data:' + row.content_type + ';base64,' + row.avatar_data : null } });
  } catch (error) { next(error); }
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
    await client.query('DELETE FROM profiles WHERE id=$1 AND account_id=$2', [req.params.id, req.user.id]);
    await client.query('COMMIT');
    res.json({ deleted: true });
  } catch (error) { await client.query('ROLLBACK'); next(error); }
  finally { client.release(); }
});
module.exports = router;
