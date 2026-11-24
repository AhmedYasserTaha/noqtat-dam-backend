const { publicUser } = require('../../shared/serializers');

module.exports = function mountRoutes(app, { q, auth, notReported, REQ_SELECT, POST_SELECT, decorate, decoratePosts }) {
  app.get('/home', auth, async (req, res) => {
    const u = req.user;
    const now = new Date();
    const openCond = " AND p.status = 'open' AND (p.deadline IS NULL OR p.deadline > $1)" + notReported('$2');
    const urgent = await q(
      REQ_SELECT + openCond + " AND p.urgency = 'critical'" +
        (u.governorate_id ? ' AND p.governorate_id = $3' : '') + ' ORDER BY p.id DESC LIMIT 1',
      u.governorate_id ? [now, u.id, u.governorate_id] : [now, u.id]
    );
    const recent = await q(REQ_SELECT + openCond + ' ORDER BY p.id DESC LIMIT 10', [now, u.id]);
    const posts = await q(POST_SELECT + notReported('$1') + ' ORDER BY p.id DESC LIMIT 10', [u.id]);
    const unread = await q('SELECT count(*) AS n FROM notifications WHERE user_id = $1 AND read_at IS NULL', [u.id]);
    const me = publicUser(u);
    res.json({
      // بيانات بيسجلها المستخدم بنفسه. التطبيق مبيحكمش على أهلية التبرع طبيًا.
      readiness: {
        isAvailable: me.isAvailable,
        lastDonationAt: me.lastDonationAt,
        donationsCount: me.donationsCount,
        selfReported: true,
      },
      closestUrgentRequest: urgent.rows[0] ? (await decorate(urgent.rows, u.id))[0] : null,
      requests: await decorate(recent.rows, u.id),
      posts: await decoratePosts(posts.rows, u.id),
      unreadNotifications: Number(unread.rows[0].n),
    });
  });

};
