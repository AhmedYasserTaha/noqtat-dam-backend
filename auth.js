const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return salt + ':' + hash;
}

function verifyPassword(password, stored) {
  const [salt, hash] = String(stored).split(':');
  if (!salt || !hash) return false;
  const candidate = crypto.scryptSync(password, salt, 64);
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), candidate);
}

function signToken(userId, version = 0) {
  return jwt.sign({ sub: String(userId), ver: version }, process.env.JWT_SECRET, { expiresIn: '30d' });
}

// رقم موبايل مصري: 010 1234 5678 / +20 10 1234 5678 / 0020...  -> 01012345678
function normalizePhone(input) {
  let p = String(input ?? '').replace(/[\s\-().]/g, '');
  // أرقام هندية-عربية
  p = p.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  if (p.startsWith('+20')) p = '0' + p.slice(3);
  else if (p.startsWith('0020')) p = '0' + p.slice(4);
  else if (/^20\d{10}$/.test(p)) p = '0' + p.slice(2);
  return /^01[0125]\d{8}$/.test(p) ? p : null;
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
      const result = await pool.query('SELECT * FROM users WHERE id = $1', [payload.sub]);
      const user = result.rows[0];
      if (!user) return res.status(401).json({ error: 'unknown user' });
      if (payload.ver !== user.token_version) return res.status(401).json({ error: 'session expired' });
      req.user = user;
      next();
    } catch (err) {
      next(err);
    }
  };
}

// حد بسيط للمحاولات في الذاكرة (سيرفر واحد). لو شغّلت أكتر من نسخة استخدم Redis أو بروكسي.
function rateLimit({ windowMs, max }) {
  const hits = new Map();
  return (req, res, next) => {
    const now = Date.now();
    for (const [key, times] of hits) if (now - times[times.length - 1] >= windowMs) hits.delete(key);
    const key = req.ip;
    const recent = (hits.get(key) || []).filter((t) => now - t < windowMs);
    if (recent.length >= max) return res.status(429).json({ error: 'too many attempts, try later' });
    recent.push(now);
    hits.set(key, recent);
    next();
  };
}

module.exports = { hashPassword, verifyPassword, signToken, normalizePhone, authRequired, rateLimit };
