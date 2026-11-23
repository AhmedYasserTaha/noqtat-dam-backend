const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return salt + ':' + hash;
}

function verifyPassword(password, stored) {
  const [salt, hash] = stored.split(':');
  if (!salt || !hash) return false;
  const candidate = crypto.scryptSync(password, salt, 64);
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), candidate);
}

function signToken(userId) {
  return jwt.sign({ sub: String(userId) }, process.env.JWT_SECRET, { expiresIn: '7d' });
}

function authRequired(pool) {
  return async (req, res, next) => {
    try {
      const header = req.headers.authorization || '';
      const [scheme, token] = header.split(' ');
      if (scheme !== 'Bearer' || !token) {
        return res.status(401).json({ error: 'missing token' });
      }
      let payload;
      try {
        payload = jwt.verify(token, process.env.JWT_SECRET);
      } catch {
        return res.status(401).json({ error: 'invalid token' });
      }
      const result = await pool.query(
        'SELECT id, name, email, blood_group, city FROM users WHERE id = $1',
        [payload.sub]
      );
      const user = result.rows[0];
      if (!user) {
        return res.status(401).json({ error: 'unknown user' });
      }
      req.user = user;
      next();
    } catch (err) {
      next(err);
    }
  };
}

module.exports = { hashPassword, verifyPassword, signToken, authRequired };
