const { postOut } = require('../../shared/serializers');
function createPostRepository(q) {
  async function decoratePosts(rows, viewerId) {
    const ids = rows.map((r) => r.id);
    const counts = {};
    const mine = {};
    if (ids.length) {
      const list = ids.map(Number).join(',');
      const c = await q(`SELECT post_id, value, count(*) AS n FROM post_reactions WHERE post_id IN (${list}) GROUP BY post_id, value`);
      for (const r of c.rows) (counts[r.post_id] ||= {})[Number(r.value) === 1 ? 'like' : 'dislike'] = Number(r.n);
      const m = await q(`SELECT post_id, value FROM post_reactions WHERE user_id = $1 AND post_id IN (${list})`, [viewerId]);
      for (const r of m.rows) mine[r.post_id] = Number(r.value) === 1 ? 'like' : 'dislike';
    }
    return rows.map((p) => postOut(p, { viewerId, counts, mine }));
  }

  const POST_SELECT =
    "SELECT p.*, u.name AS author_name FROM posts p JOIN users u ON u.id = p.author_id WHERE p.type = 'normal'";

  async function loadPost(id) {
    if (!/^\d+$/.test(String(id))) return null;
    const r = await q(POST_SELECT + ' AND p.id = $1', [id]);
    return r.rows[0] || null;
  }

  return { decoratePosts, POST_SELECT, loadPost };
}
module.exports = { createPostRepository };
