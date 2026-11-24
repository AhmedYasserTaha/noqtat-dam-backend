const { isStr, bad } = require('../../shared/validation');

module.exports = function mountRoutes(app, { q, auth, decoratePosts, loadPost, POST_SELECT, notReported }) {
  app.post('/posts', auth, async (req, res) => {
    const text = (req.body || {}).text;
    if (!isStr(text) || text.length > 1000) return bad(res, 'text is required (max 1000 characters)');
    const r = await q("INSERT INTO posts (author_id, type, text) VALUES ($1,'normal',$2) RETURNING id", [req.user.id, text.trim()]);
    res.status(201).json((await decoratePosts([await loadPost(r.rows[0].id)], req.user.id))[0]);
  });

  app.get('/posts', auth, async (req, res) => {
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 50);
    const params = [req.user.id];
    let where = notReported('$1');
    if (req.query.before !== undefined) {
      if (!/^\d+$/.test(String(req.query.before))) return bad(res, 'invalid before');
      params.push(Number(req.query.before));
      where += ' AND p.id < $2';
    }
    const r = await q(POST_SELECT + where + ' ORDER BY p.id DESC LIMIT ' + limit, params);
    res.json({
      items: await decoratePosts(r.rows, req.user.id),
      nextBefore: r.rows.length === limit ? r.rows[r.rows.length - 1].id : null,
    });
  });

  app.get('/posts/:id', auth, async (req, res) => {
    const row = await loadPost(req.params.id);
    if (!row) return res.status(404).json({ error: 'post not found' });
    res.json((await decoratePosts([row], req.user.id))[0]);
  });

  app.delete('/posts/:id', auth, async (req, res) => {
    const row = await loadPost(req.params.id);
    if (!row) return res.status(404).json({ error: 'post not found' });
    if (row.author_id !== req.user.id) return res.status(403).json({ error: 'not your post' });
    await q('DELETE FROM post_reactions WHERE post_id = $1', [row.id]);
    await q('DELETE FROM reports WHERE post_id = $1', [row.id]);
    await q('DELETE FROM posts WHERE id = $1', [row.id]);
    res.json({ ok: true });
  });

  // لايك / ديسلايك: { reaction: "like" | "dislike" | null }. null بيشيل تفاعلك.
  // الضغط على نفس التفاعل مرتين من التطبيق بيبعت null. ينفع على المنشورات العادية بس.
  app.put('/posts/:id/reaction', auth, async (req, res) => {
    const row = await loadPost(req.params.id);
    if (!row) return res.status(404).json({ error: 'post not found' });
    const reaction = (req.body || {}).reaction;
    if (reaction !== null && reaction !== 'like' && reaction !== 'dislike') return bad(res, 'reaction must be like, dislike or null');
    const existing = await q('SELECT value FROM post_reactions WHERE post_id = $1 AND user_id = $2', [row.id, req.user.id]);
    if (reaction === null) {
      await q('DELETE FROM post_reactions WHERE post_id = $1 AND user_id = $2', [row.id, req.user.id]);
    } else {
      const value = reaction === 'like' ? 1 : -1;
      if (existing.rows[0]) {
        await q('UPDATE post_reactions SET value = $1, updated_at = now() WHERE post_id = $2 AND user_id = $3', [value, row.id, req.user.id]);
      } else {
        await q('INSERT INTO post_reactions (post_id, user_id, value) VALUES ($1,$2,$3)', [row.id, req.user.id, value]);
      }
    }
    res.json((await decoratePosts([row], req.user.id))[0]);
  });

  // ---------- بلاغات (طلب دم أو منشور) ----------

};
