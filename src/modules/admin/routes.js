const express = require('express');
const path = require('node:path');
const locations = require('../locations/service');
const { authRequired, verifyPassword, signToken, normalizePhone, rateLimit } = require('../auth/security');

function mountAdmin(app, pool, options = {}) {
  const router = express.Router();
  router.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  const allowed = () => (process.env.ADMIN_USER_IDS || '').split(',').map((id) => id.trim()).filter(Boolean);
  const isAdmin = (user) => allowed().includes(String(user.id));
  router.post('/login', rateLimit({ windowMs: 15 * 60 * 1000, max: options.authRateMax ?? 10 }), async (req, res) => {
    const { phone, password } = req.body || {};
    if (!normalizePhone(phone) || typeof password !== 'string') return res.status(400).json({ error: 'invalid credentials' });
    const { rows } = await pool.query('SELECT * FROM users WHERE phone = $1', [normalizePhone(phone)]);
    const user = rows[0];
    if (!user || !isAdmin(user) || !verifyPassword(password, user.password_hash)) return res.status(401).json({ error: 'invalid credentials' });
    res.json({ token: signToken(user.id, user.token_version), name: user.name });
  });
  router.use(authRequired(pool), (req, res, next) => {
    if (!isAdmin(req.user)) return res.status(403).json({ error: 'admin access required' });
    res.set('Cache-Control', 'no-store');
    next();
  });
  router.get('/me', (req, res) => res.json({ name: req.user.name }));
  router.get('/stats', async (req, res) => {
    const queries = [
      ['users', 'SELECT count(*) AS n FROM users'],
      ['open', "SELECT count(*) AS n FROM posts WHERE type = 'blood_request' AND status = 'open' AND (deadline IS NULL OR deadline > $1)", [new Date()]],
      ['fulfilled', "SELECT count(*) AS n FROM posts WHERE type = 'blood_request' AND status = 'fulfilled'"],
      ['posts', "SELECT count(*) AS n FROM posts WHERE type = 'normal'"],
    ];
    const result = await Promise.all(queries.map(async ([key, sql, params]) => [key, Number((await pool.query(sql, params)).rows[0].n)]));
    res.json(Object.fromEntries(result));
  });
  for (const kind of ['users', 'requests', 'posts']) {
    router.get('/' + kind, async (req, res) => {
      const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
      const before = req.query.before;
      const status = req.query.status ?? 'all';
      if (kind === 'requests' && !['all', 'open', 'fulfilled', 'cancelled', 'expired'].includes(status)) return res.status(400).json({ error: 'invalid status' });
      if (search.length > 100 || (before !== undefined && !/^[1-9]\d{0,9}$/.test(String(before)))) return res.status(400).json({ error: 'invalid query' });
      const params = [];
      let sql;
      if (kind === 'users') {
        sql = 'SELECT id, name, phone, blood_type, governorate_id, district_id, is_available, donations_count, created_at FROM users WHERE 1=1';
        if (search) { params.push('%' + search + '%'); sql += ' AND (name ILIKE $1 OR phone ILIKE $1)'; }
        if (before) { params.push(before); sql += ' AND id < $' + params.length; }
        sql += ' ORDER BY id DESC LIMIT 26';
      } else {
        params.push(kind === 'requests' ? 'blood_request' : 'normal');
        sql = 'SELECT p.*, u.name AS author_name FROM posts p JOIN users u ON u.id = p.author_id WHERE p.type = $1';
        if (search) { params.push('%' + search + '%'); sql += kind === 'requests' ? ' AND (p.hospital_name ILIKE $2 OR u.name ILIKE $2)' : ' AND (p.text ILIKE $2 OR u.name ILIKE $2)'; }
        if (kind === 'requests' && status !== 'all') {
          if (status === 'open' || status === 'expired') {
            params.push(new Date());
            sql += status === 'open'
              ? " AND p.status = 'open' AND (p.deadline IS NULL OR p.deadline > $" + params.length + ')'
              : " AND p.status = 'open' AND p.deadline IS NOT NULL AND p.deadline <= $" + params.length;
          } else {
            params.push(status);
            sql += ' AND p.status = $' + params.length;
          }
        }
        if (before) { params.push(before); sql += ' AND p.id < $' + params.length; }
        sql += ' ORDER BY p.id DESC LIMIT 26';
      }
      const { rows } = await pool.query(sql, params);
      const items = rows.slice(0, 25).map((row) => {
        const { governorate, district } = locations.describe(row.governorate_id, row.district_id);
        return { ...row, governorate_name: governorate?.ar || null, district_name: district?.ar || null };
      });
      res.json({ items, nextBefore: rows.length > 25 ? items[24].id : null });
    });
  }
  app.use('/admin/api', router);
  app.use('/admin', (req, res, next) => {
    res.set('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'self'");
    res.set('X-Content-Type-Options', 'nosniff');
    next();
  }, express.static(path.join(__dirname, '../../../admin-ui')));
}

module.exports = { mountAdmin };
