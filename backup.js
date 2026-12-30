'use strict';

const router = require('express').Router();
const { z } = require('zod');
const { pool, isDatabaseAvailable } = require('./database');
const { requireAuth } = require('./require-auth');

const backupSchema = z.object({
  data: z.string().min(20).max(2 * 1024 * 1024)
}).strict();

function unavailable(res) {
  if (isDatabaseAvailable()) return false;
  res.status(503).json({ _ok: false, error: 'DATABASE_UNAVAILABLE' });
  return true;
}

router.get('/', requireAuth, async (req, res, next) => {
  if (unavailable(res)) return;
  try {
    const result = await pool.query(
      'SELECT encrypted_data, updated_at FROM cloud_backups WHERE account_id=$1',
      [req.user.id]
    );
    if (!result.rowCount) return res.status(404).json({ _ok: false, error: 'BACKUP_NOT_FOUND' });
    res.set('Cache-Control', 'private, no-store');
    res.json({ _ok: true, data: result.rows[0].encrypted_data, updatedAt: result.rows[0].updated_at });
  } catch (error) { next(error); }
});

router.post('/', requireAuth, async (req, res, next) => {
  const parsed = backupSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ _ok: false, error: 'INVALID_BACKUP' });
  if (unavailable(res)) return;
  try {
    const result = await pool.query(
      `INSERT INTO cloud_backups (account_id, encrypted_data, updated_at)
       VALUES ($1,$2,now())
       ON CONFLICT (account_id) DO UPDATE
       SET encrypted_data=EXCLUDED.encrypted_data, updated_at=now()
       RETURNING updated_at`,
      [req.user.id, parsed.data.data]
    );
    res.set('Cache-Control', 'private, no-store');
    res.status(201).json({ _ok: true, updatedAt: result.rows[0].updated_at });
  } catch (error) { next(error); }
});

module.exports = router;
