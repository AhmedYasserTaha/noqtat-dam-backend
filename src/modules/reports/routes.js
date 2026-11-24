const { REPORT_REASONS, bad } = require('../../shared/validation');

module.exports = function mountRoutes(app, { q, auth }) {
  async function reportHandler(req, res) {
    if (!/^\d+$/.test(String(req.params.id))) return res.status(404).json({ error: 'post not found' });
    const r = await q('SELECT id, author_id FROM posts WHERE id = $1', [req.params.id]);
    const post = r.rows[0];
    if (!post) return res.status(404).json({ error: 'post not found' });
    if (post.author_id === req.user.id) return bad(res, 'cannot report your own post');
    const { reason, details = null } = req.body || {};
    if (!REPORT_REASONS.includes(reason)) return bad(res, 'invalid reason');
    if (details !== null && (typeof details !== 'string' || details.length > 500)) return bad(res, 'details must be at most 500 characters');
    const dup = await q('SELECT id FROM reports WHERE post_id = $1 AND reporter_id = $2', [post.id, req.user.id]);
    if (!dup.rows[0]) {
      await q('INSERT INTO reports (post_id, reporter_id, reason, details) VALUES ($1,$2,$3,$4)', [
        post.id, req.user.id, reason, details && details.trim() ? details.trim() : null,
      ]);
    }
    // اللي بلّغ مبيشوفش المنشور تاني. مراجعة البلاغات يدوية (شوف README).
    res.status(dup.rows[0] ? 200 : 201).json({ ok: true });
  }
  app.post('/posts/:id/report', auth, reportHandler);
  app.post('/requests/:id/report', auth, reportHandler);

  // ---------- صندوق الإشعارات ----------

};
