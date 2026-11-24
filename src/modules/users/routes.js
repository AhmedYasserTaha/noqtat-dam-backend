const { BLOOD_TYPES, iso, isStr, bad } = require('../../shared/validation');
const { publicUser } = require('../../shared/serializers');
const locations = require('../locations/service');
const { hashPassword, verifyPassword, normalizePhone } = require('../auth/security');

module.exports = function mountRoutes(app, { q, auth, transaction }) {
  app.get('/me', auth, (req, res) => res.json(publicUser(req.user)));

  // يخدم شاشة "كمّل بياناتك" وتعديل الاسم/الرقم ومفاتيح التوفر والإشعارات
  app.patch('/me', auth, async (req, res) => {
    const b = req.body || {};
    const sets = [];
    const params = [];
    const add = (col, val) => { params.push(val); sets.push(col + ' = $' + params.length); };
    if (b.name !== undefined) { if (!isStr(b.name)) return bad(res, 'invalid name'); add('name', b.name.trim()); }
    if (b.phone !== undefined) {
      const p = normalizePhone(b.phone);
      if (!p) return bad(res, 'invalid phone number');
      add('phone', p);
    }
    if (b.bloodType !== undefined) {
      if (!BLOOD_TYPES.includes(b.bloodType)) return bad(res, 'invalid bloodType');
      add('blood_type', b.bloodType);
    }
    if (b.governorateId !== undefined || b.districtId !== undefined) {
      const g = b.governorateId !== undefined ? b.governorateId : req.user.governorate_id;
      const d = b.districtId !== undefined ? b.districtId : (b.governorateId !== undefined ? null : req.user.district_id);
      const e = locations.validate(g, d);
      if (e) return bad(res, e);
      add('governorate_id', g);
      add('district_id', d);
    }
    for (const [key, col] of [['isAvailable', 'is_available'], ['notificationsEnabled', 'notifications_enabled']]) {
      if (b[key] !== undefined) {
        if (typeof b[key] !== 'boolean') return bad(res, 'invalid ' + key);
        add(col, b[key]);
      }
    }
    if (b.lastDonationAt !== undefined) {
      if (b.lastDonationAt !== null && Number.isNaN(Date.parse(b.lastDonationAt))) return bad(res, 'invalid lastDonationAt');
      if (b.lastDonationAt !== null && Date.parse(b.lastDonationAt) > Date.now()) return bad(res, 'lastDonationAt is in the future');
      add('last_donation_at', b.lastDonationAt);
    }
    if (b.donationsCount !== undefined) {
      if (!Number.isInteger(b.donationsCount) || b.donationsCount < 0 || b.donationsCount > 1000) return bad(res, 'invalid donationsCount');
      add('donations_count', b.donationsCount);
    }
    if (b.fcmToken !== undefined) {
      if (b.fcmToken !== null && !isStr(b.fcmToken)) return bad(res, 'invalid fcmToken');
      add('fcm_token', b.fcmToken);
      // نفس الجهاز مينفعش يبقى مربوط بحسابين (إشعارات حساب لحساب تاني)
      if (b.fcmToken !== null) await q('UPDATE users SET fcm_token = NULL WHERE fcm_token = $1 AND id <> $2', [b.fcmToken, req.user.id]);
    }
    if (!sets.length) return bad(res, 'nothing to update');
    params.push(req.user.id);
    try {
      const r = await q('UPDATE users SET ' + sets.join(', ') + ' WHERE id = $' + params.length + ' RETURNING *', params);
      res.json(publicUser(r.rows[0]));
    } catch (err) {
      if (err.code === '23505') return res.status(409).json({ error: 'phone already registered' });
      throw err;
    }
  });

  app.post('/me/change-password', auth, async (req, res) => {
    const { currentPassword, newPassword } = req.body || {};
    if (!verifyPassword(String(currentPassword ?? ''), req.user.password_hash)) {
      return res.status(401).json({ error: 'wrong current password' });
    }
    if (typeof newPassword !== 'string' || newPassword.length < 8) return bad(res, 'password must be at least 8 characters');
    const changed = await transaction(async (query) => {
      const result = await query('UPDATE users SET password_hash = $1, token_version = token_version + 1 WHERE id = $2 AND token_version = $3 RETURNING id', [hashPassword(newPassword), req.user.id, req.user.token_version]);
      if (!result.rows.length) return false;
      await query('UPDATE password_resets SET used = true WHERE user_id = $1', [req.user.id]);
      return true;
    });
    if (!changed) return res.status(401).json({ error: 'session expired' });
    res.json({ ok: true });
  });

  // سجل التبرعات: اللي المتبرع سجّلها بنفسه، غير متحقق منها
  app.get('/me/donations', auth, async (req, res) => {
    const r = await q(
      `SELECT pl.updated_at AS donated_at, p.id AS request_id, p.blood_type, p.hospital_name, p.governorate_id, p.district_id
       FROM pledges pl JOIN posts p ON p.id = pl.post_id
       WHERE pl.donor_id = $1 AND pl.status = 'donated' ORDER BY pl.updated_at DESC LIMIT 100`,
      [req.user.id]
    );
    res.json(r.rows.map((x) => ({
      requestId: x.request_id,
      selfReported: true,
      donatedAt: iso(x.donated_at),
      bloodType: x.blood_type,
      hospitalName: x.hospital_name,
      ...locations.describe(x.governorate_id, x.district_id),
    })));
  });

  // حذف الحساب: بيمسح بياناتك وطلباتك ومنشوراتك والتزاماتك بالتبرع
  app.delete('/me', auth, async (req, res) => {
    const id = req.user.id;
    await transaction(async (query) => {
    await query('DELETE FROM pledges WHERE donor_id = $1', [id]);
    await query('DELETE FROM pledges WHERE post_id IN (SELECT id FROM posts WHERE author_id = $1)', [id]);
    await query('DELETE FROM post_reactions WHERE user_id = $1', [id]);
    await query('DELETE FROM post_reactions WHERE post_id IN (SELECT id FROM posts WHERE author_id = $1)', [id]);
    await query('DELETE FROM reports WHERE reporter_id = $1', [id]);
    await query('DELETE FROM reports WHERE post_id IN (SELECT id FROM posts WHERE author_id = $1)', [id]);
    await query('DELETE FROM notifications WHERE user_id = $1', [id]);
    await query('DELETE FROM notifications WHERE post_id IN (SELECT id FROM posts WHERE author_id = $1)', [id]);
    await query('DELETE FROM posts WHERE author_id = $1', [id]);
    await query('DELETE FROM password_resets WHERE user_id = $1', [id]);
    await query('DELETE FROM users WHERE id = $1', [id]);
    });
    res.json({ ok: true });
  });

  // ---------- طلبات الدم ----------

};
