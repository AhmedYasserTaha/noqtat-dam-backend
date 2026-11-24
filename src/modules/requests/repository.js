const { requestOut } = require('../../shared/serializers');
function createRequestRepository(q) {
  async function decorate(rows, viewerId) {
    const ids = rows.map((r) => r.id);
    const counts = {};
    const mine = {};
    if (ids.length) {
      const list = ids.join(','); // أرقام صحيحة جاية من قاعدة البيانات نفسها
      const c = await q(
        `SELECT post_id, status, count(*) AS n FROM pledges WHERE post_id IN (${list}) GROUP BY post_id, status`
      );
      for (const r of c.rows) (counts[r.post_id] ||= {})[r.status] = Number(r.n);
      const m = await q(`SELECT post_id, status FROM pledges WHERE donor_id = $1 AND post_id IN (${list})`, [viewerId]);
      for (const r of m.rows) mine[r.post_id] = r.status;
    }
    return rows.map((p) => requestOut(p, { viewerId, counts, myPledge: mine[p.id] }));
  }

  const REQ_SELECT =
    "SELECT p.*, u.name AS author_name FROM posts p JOIN users u ON u.id = p.author_id WHERE p.type = 'blood_request'";

  async function loadRequest(id) {
    if (!/^\d+$/.test(String(id))) return null;
    const r = await q(REQ_SELECT + ' AND p.id = $1', [id]);
    return r.rows[0] || null;
  }

  return { decorate, REQ_SELECT, loadRequest };
}
module.exports = { createRequestRepository };
