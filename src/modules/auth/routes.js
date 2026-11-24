const { BLOOD_TYPES, SMS_PER_PHONE_PER_HOUR, isStr, bad } = require('../../shared/validation');
const { publicUser } = require('../../shared/serializers');
const locations = require('../locations/service');
const { hashPassword, verifyPassword, signToken, normalizePhone } = require('../auth/security');
const crypto = require('node:crypto');
const { sendSms } = require('../../services/sms');

module.exports = function mountRoutes(app, { q, authLimit, transaction }) {
  app.post('/auth/register', authLimit, async (req, res) => {
    const { name, phone, password, bloodType, governorateId = null, districtId = null } = req.body || {};
    const normalized = normalizePhone(phone);
    if (!isStr(name)) return bad(res, 'name is required');
    if (!normalized) return bad(res, 'invalid phone number');
    if (typeof password !== 'string' || password.length < 8) return bad(res, 'password must be at least 8 characters');
    if (!BLOOD_TYPES.includes(bloodType)) return bad(res, 'invalid bloodType');
    const locError = locations.validate(governorateId, districtId);
    if (locError) return bad(res, locError);
    try {
      const r = await q(
        'INSERT INTO users (name, phone, password_hash, blood_type, governorate_id, district_id) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *',
        [name.trim(), normalized, hashPassword(password), bloodType, governorateId, districtId]
      );
      res.status(201).json({ token: signToken(r.rows[0].id, r.rows[0].token_version), user: publicUser(r.rows[0]) });
    } catch (err) {
      if (err.code === '23505') return res.status(409).json({ error: 'phone already registered' });
      throw err;
    }
  });

  app.post('/auth/login', authLimit, async (req, res) => {
    const { phone, password } = req.body || {};
    const normalized = normalizePhone(phone);
    if (!normalized || typeof password !== 'string') return bad(res, 'phone and password are required');
    const r = await q('SELECT * FROM users WHERE phone = $1', [normalized]);
    const user = r.rows[0];
    if (!user || !verifyPassword(password, user.password_hash)) {
      return res.status(401).json({ error: 'wrong phone or password' });
    }
    res.json({ token: signToken(user.id, user.token_version), user: publicUser(user) });
  });

  const hashCode = (code) =>
    crypto.createHmac('sha256', process.env.JWT_SECRET).update(String(code)).digest('hex');

  // دايمًا نفس الرد، عشان محدش يعرف مين مسجّل
  app.post('/auth/forgot-password', authLimit, async (req, res) => {
    const normalized = normalizePhone((req.body || {}).phone);
    if (!normalized) return bad(res, 'invalid phone number');
    const r = await q('SELECT id FROM users WHERE phone = $1', [normalized]);
    if (r.rows[0]) {
      // حد لعدد الرسائل لنفس الرقم (الرسائل بتتكلف فلوس وممكن تتستغل في إزعاج صاحب الرقم)
      const recent = await q('SELECT count(*) AS n FROM password_resets WHERE user_id = $1 AND created_at > $2', [
        r.rows[0].id, new Date(Date.now() - 60 * 60 * 1000),
      ]);
      if (Number(recent.rows[0].n) >= SMS_PER_PHONE_PER_HOUR) return res.json({ ok: true });
      const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
      await q('UPDATE password_resets SET used = true WHERE user_id = $1 AND used = false', [r.rows[0].id]);
      await q('INSERT INTO password_resets (user_id, code_hash, expires_at) VALUES ($1,$2,$3)', [
        r.rows[0].id, hashCode(code), new Date(Date.now() + 10 * 60 * 1000),
      ]);
      try {
        await sendSms(normalized, 'كود استرجاع كلمة السر: ' + code + ' (صالح 10 دقايق)');
      } catch (err) {
        console.error('sms failed', err.message);
      }
      if (process.env.NODE_ENV === 'test') return res.json({ ok: true, devCode: code });
    }
    res.json({ ok: true });
  });

  app.post('/auth/reset-password', authLimit, async (req, res) => {
    const { phone, code, newPassword } = req.body || {};
    const normalized = normalizePhone(phone);
    if (!normalized || !isStr(String(code ?? ''))) return bad(res, 'phone and code are required');
    if (typeof newPassword !== 'string' || newPassword.length < 8) return bad(res, 'password must be at least 8 characters');
    const u = await q('SELECT id FROM users WHERE phone = $1', [normalized]);
    const fail = () => res.status(400).json({ error: 'invalid or expired code' });
    if (!u.rows[0]) return fail();
    const rr = await q(
      'SELECT * FROM password_resets WHERE user_id = $1 AND used = false ORDER BY id DESC LIMIT 1',
      [u.rows[0].id]
    );
    const reset = rr.rows[0];
    if (!reset || new Date(reset.expires_at) <= new Date() || reset.attempts >= 5) return fail();
    const a = Buffer.from(hashCode(code), 'hex');
    const b = Buffer.from(reset.code_hash, 'hex');
    if (!crypto.timingSafeEqual(a, b)) {
      await q('UPDATE password_resets SET attempts = attempts + 1 WHERE id = $1', [reset.id]);
      return fail();
    }
    const passwordHash = hashPassword(newPassword);
    const changed = await transaction(async (query) => {
      const claimed = await query('UPDATE password_resets SET used = true WHERE id = $1 AND used = false AND attempts < 5 AND expires_at > $2 RETURNING id', [reset.id, new Date()]);
      if (!claimed.rows.length) return false;
      await query('UPDATE users SET password_hash = $1, token_version = token_version + 1 WHERE id = $2', [passwordHash, u.rows[0].id]);
      await query('UPDATE password_resets SET used = true WHERE user_id = $1', [u.rows[0].id]);
      return true;
    });
    if (!changed) return fail();
    res.json({ ok: true });
  });

  // ---------- المحافظات (نفس بيانات التطبيق) ----------

};
