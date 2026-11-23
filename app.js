const express = require('express');
const { hashPassword, verifyPassword, signToken, authRequired } = require('./auth');

const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

function publicUser(u) {
  return { id: u.id, name: u.name, email: u.email, blood_group: u.blood_group, city: u.city };
}

function createApp(pool) {
  const app = express();
  app.use(express.json());
  const auth = authRequired(pool);

  app.post('/auth/register', async (req, res) => {
    const { name, email, password, blood_group, city } = req.body || {};
    if (!name || !email || !password || !blood_group) {
      return res.status(400).json({ error: 'missing fields' });
    }
    if (typeof password !== 'string' || password.length < 8) {
      return res.status(400).json({ error: 'password too short' });
    }
    if (!BLOOD_GROUPS.includes(blood_group)) {
      return res.status(400).json({ error: 'invalid blood group' });
    }
    try {
      const result = await pool.query(
        'INSERT INTO users (name, email, password_hash, blood_group, city) VALUES ($1, $2, $3, $4, $5) RETURNING id, name, email, blood_group, city',
        [name, String(email).toLowerCase(), hashPassword(password), blood_group, city || null]
      );
      const user = result.rows[0];
      res.status(201).json({ token: signToken(user.id), user: publicUser(user) });
    } catch (err) {
      if (err.code === '23505') {
        return res.status(409).json({ error: 'email already registered' });
      }
      throw err;
    }
  });

  app.post('/auth/login', async (req, res) => {
    const { email, password } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ error: 'missing fields' });
    }
    const result = await pool.query('SELECT * FROM users WHERE email = $1', [String(email).toLowerCase()]);
    const user = result.rows[0];
    if (!user || !verifyPassword(password, user.password_hash)) {
      return res.status(401).json({ error: 'wrong email or password' });
    }
    res.json({ token: signToken(user.id), user: publicUser(user) });
  });

  app.get('/me', auth, (req, res) => {
    res.json(publicUser(req.user));
  });

  app.put('/me', auth, async (req, res) => {
    const { name, city, blood_group } = req.body || {};
    if (blood_group !== undefined && !BLOOD_GROUPS.includes(blood_group)) {
      return res.status(400).json({ error: 'invalid blood group' });
    }
    const result = await pool.query(
      'UPDATE users SET name = COALESCE($1, name), city = COALESCE($2, city), blood_group = COALESCE($3, blood_group) WHERE id = $4 RETURNING id, name, email, blood_group, city',
      [name ?? null, city ?? null, blood_group ?? null, req.user.id]
    );
    res.json(publicUser(result.rows[0]));
  });

  app.post('/requests', auth, async (req, res) => {
    const { blood_group_needed, city, notes } = req.body || {};
    if (!BLOOD_GROUPS.includes(blood_group_needed) || !city) {
      return res.status(400).json({ error: 'invalid request' });
    }
    const result = await pool.query(
      'INSERT INTO donation_requests (user_id, blood_group_needed, city, notes) VALUES ($1, $2, $3, $4) RETURNING *',
      [req.user.id, blood_group_needed, city, notes || null]
    );
    res.status(201).json(result.rows[0]);
  });

  app.get('/requests', auth, async (req, res) => {
    const { blood_group } = req.query;
    const result = blood_group
      ? await pool.query(
          'SELECT r.id, r.blood_group_needed, r.city, r.notes, r.created_at, u.name AS posted_by, u.city AS poster_city FROM donation_requests r JOIN users u ON u.id = r.user_id WHERE r.blood_group_needed = $1 ORDER BY r.created_at DESC',
          [blood_group]
        )
      : await pool.query(
          'SELECT r.id, r.blood_group_needed, r.city, r.notes, r.created_at, u.name AS posted_by, u.city AS poster_city FROM donation_requests r JOIN users u ON u.id = r.user_id ORDER BY r.created_at DESC'
        );
    res.json(result.rows);
  });

  app.post('/posts', auth, async (req, res) => {
    const { title, body } = req.body || {};
    if (!title || !body) {
      return res.status(400).json({ error: 'missing fields' });
    }
    const result = await pool.query(
      'INSERT INTO advice_posts (user_id, title, body) VALUES ($1, $2, $3) RETURNING *',
      [req.user.id, title, body]
    );
    res.status(201).json(result.rows[0]);
  });

  app.get('/posts', auth, async (req, res) => {
    const result = await pool.query(
      'SELECT p.id, p.title, p.body, p.created_at, u.name AS posted_by FROM advice_posts p JOIN users u ON u.id = p.user_id ORDER BY p.created_at DESC'
    );
    res.json(result.rows);
  });

  app.get('/home', auth, async (req, res) => {
    const [requests, posts] = await Promise.all([
      pool.query(
        'SELECT r.id, r.blood_group_needed, r.city, r.notes, r.created_at, u.name AS posted_by FROM donation_requests r JOIN users u ON u.id = r.user_id ORDER BY r.created_at DESC LIMIT 20'
      ),
      pool.query(
        'SELECT p.id, p.title, p.body, p.created_at, u.name AS posted_by FROM advice_posts p JOIN users u ON u.id = p.user_id ORDER BY p.created_at DESC LIMIT 20'
      ),
    ]);
    res.json({ requests: requests.rows, posts: posts.rows });
  });

  app.use((err, req, res, next) => {
    console.error(err);
    res.status(500).json({ error: 'server error' });
  });

  return app;
}

module.exports = { createApp };
