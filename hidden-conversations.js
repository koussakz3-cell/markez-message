'use strict';
const router = require('express').Router();
const { z } = require('zod');
const { pool, isDatabaseAvailable } = require('./database');
const { requireAuth } = require('./require-auth');
function unavailable(res) { if (isDatabaseAvailable()) return false; res.status(503).json({ error: 'DATABASE_UNAVAILABLE' }); return true; }
router.get('/', requireAuth, async (req, res, next) => {
 if (unavailable(res)) return;
 try { const result = await pool.query('SELECT conversation_id FROM hidden_conversations WHERE user_id = $1 ORDER BY hidden_at DESC', [req.user.id]); res.json({ ids: result.rows.map(row => row.conversation_id) }); }
 catch (error) { next(error); }
});
router.put('/:id', requireAuth, async (req, res, next) => {
 if (!z.string().uuid().safeParse(req.params.id).success) return res.status(400).json({ error: 'INVALID_CONVERSATION_ID' });
 const parsed = z.object({ hidden: z.boolean() }).strict().safeParse(req.body);
 if (!parsed.success) return res.status(400).json({ error: 'INVALID_HIDDEN_STATE' });
 if (unavailable(res)) return;
 try {
  const membership = await pool.query('SELECT 1 FROM conversation_members WHERE conversation_id = $1 AND user_id = $2', [req.params.id, req.user.id]);
  if (!membership.rowCount) return res.status(403).json({ error: 'NOT_CONVERSATION_MEMBER' });
  if (parsed.data.hidden) await pool.query('INSERT INTO hidden_conversations (user_id, conversation_id) VALUES ($1, $2) ON CONFLICT (user_id, conversation_id) DO UPDATE SET hidden_at = now()', [req.user.id, req.params.id]);
  else await pool.query('DELETE FROM hidden_conversations WHERE user_id = $1 AND conversation_id = $2', [req.user.id, req.params.id]);
  res.json({ id: req.params.id, hidden: parsed.data.hidden });
 } catch (error) { next(error); }
});
module.exports = router;