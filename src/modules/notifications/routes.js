const { iso, bad } = require('../../shared/validation');

module.exports = function mountRoutes(app, { q, auth }) {
  app.get('/me/notifications', auth, async (req, res) => {
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 50);
    const params = [req.user.id];
    let where = '';
    if (req.query.before !== undefined) {
      if (!/^\d+$/.test(String(req.query.before))) return bad(res, 'invalid before');
      params.push(Number(req.query.before));
      where = ' AND id < $2';
    }
    const r = await q('SELECT * FROM notifications WHERE user_id = $1' + where + ' ORDER BY id DESC LIMIT ' + limit, params);
    const unread = await q('SELECT count(*) AS n FROM notifications WHERE user_id = $1 AND read_at IS NULL', [req.user.id]);
    res.json({
      items: r.rows.map((n) => ({
        id: n.id, type: n.type, postId: n.post_id, title: n.title, body: n.body,
        read: n.read_at !== null, createdAt: iso(n.created_at),
      })),
      unreadCount: Number(unread.rows[0].n),
      nextBefore: r.rows.length === limit ? r.rows[r.rows.length - 1].id : null,
    });
  });

  // { all: true } أو { ids: [..] }
  app.post('/me/notifications/read', auth, async (req, res) => {
    const { all, ids } = req.body || {};
    if (all === true) {
      await q('UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL', [req.user.id]);
    } else if (Array.isArray(ids) && ids.length && ids.length <= 100 && ids.every((i) => Number.isInteger(i))) {
      await q(`UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL AND id IN (${ids.join(',')})`, [req.user.id]);
    } else {
      return bad(res, 'send { all: true } or { ids: [...] }');
    }
    res.json({ ok: true });
  });

  // ---------- الرئيسية: كارت الجاهزية + أقرب طلب عاجل + أحدث الطلبات والمنشورات ----------

};
