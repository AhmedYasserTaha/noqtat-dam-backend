const crypto = require('node:crypto');
const express = require('express');
const {
  hashPassword, verifyPassword, signToken, normalizePhone, authRequired, rateLimit,
} = require('./auth');
const locations = require('./locations');
const { sendSms } = require('./sms');
const { createPush } = require('./push');

const BLOOD_TYPES = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
const URGENCIES = ['critical', 'within_24h', 'scheduled'];
const MAX_BAGS = 20;
const REPORT_REASONS = ['spam', 'fake', 'abusive', 'sensitive_info', 'other'];
const MAX_NOTIFY_RECIPIENTS = 1000;
const SMS_PER_PHONE_PER_HOUR = 3;

const iso = (d) => (d ? new Date(d).toISOString() : null);
const isStr = (v) => typeof v === 'string' && v.trim().length > 0;
const bad = (res, msg) => res.status(400).json({ error: msg });

function publicUser(u) {
  return {
    id: u.id,
    name: u.name,
    phone: u.phone,
    bloodType: u.blood_type,
    governorateId: u.governorate_id,
    districtId: u.district_id,
    ...locations.describe(u.governorate_id, u.district_id),
    isAvailable: u.is_available,
    notificationsEnabled: u.notifications_enabled,
    lastDonationAt: iso(u.last_donation_at),
    donationsCount: u.donations_count,
    createdAt: iso(u.created_at),
  };
}

// open + عدّى الميعاد = expired (بتتحسب وقت القراءة، مش مخزّنة)
function effectiveStatus(p, now = new Date()) {
  if (p.status === 'open' && p.deadline && new Date(p.deadline) <= now) return 'expired';
  return p.status;
}

function requestOut(p, ctx) {
  const { viewerId, counts, myPledge } = ctx;
  const isAuthor = p.author_id === viewerId;
  const contactVisible = isAuthor || (myPledge && ['on_the_way', 'donated'].includes(myPledge));
  const c = counts[p.id] || {};
  return {
    id: p.id,
    authorId: p.author_id,
    authorName: p.author_name,
    isMine: isAuthor,
    bloodType: p.blood_type,
    bagsNeeded: p.bags_needed,
    bagsCollected: p.bags_collected,
    onTheWayCount: c.on_the_way || 0,
    hospitalName: p.hospital_name,
    governorateId: p.governorate_id,
    districtId: p.district_id,
    ...locations.describe(p.governorate_id, p.district_id),
    urgency: p.urgency,
    deadline: iso(p.deadline),
    notes: p.notes,
    status: effectiveStatus(p),
    isVerified: p.is_verified,
    contactVisible: Boolean(contactVisible),
    contactPhone: contactVisible ? p.contact_phone : null,
    myPledgeStatus: myPledge || null,
    createdAt: iso(p.created_at),
  };
}

function postOut(p, ctx = {}) {
  const { viewerId, counts = {}, mine = {} } = ctx;
  const c = counts[p.id] || {};
  return {
    id: p.id,
    authorId: p.author_id,
    authorName: p.author_name,
    isMine: viewerId !== undefined && p.author_id === viewerId,
    text: p.text,
    likes: c.like || 0,
    dislikes: c.dislike || 0,
    myReaction: mine[p.id] || null,
    createdAt: iso(p.created_at),
  };
}

function createApp(pool, options = {}) {
  const app = express();
  app.use(express.json({ limit: '50kb' }));
  const auth = authRequired(pool);
  const authLimit = rateLimit({ windowMs: 15 * 60 * 1000, max: options.authRateMax ?? 10 });
  const q = (sql, params) => pool.query(sql, params);
  require('./admin').mountAdmin(app, pool, options);

  async function transaction(work) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await work((sql, params) => client.query(sql, params));
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }
  const push = options.push !== undefined ? options.push : createPush();

  // شغل في الخلفية (الإشعارات). app.locals.settle() بيستنّاها في الاختبارات.
  const pending = new Set();
  const background = (promise) => {
    const p = promise.catch((err) => console.error('background task failed', err.message)).finally(() => pending.delete(p));
    pending.add(p);
  };
  app.locals.settle = async () => { while (pending.size) await Promise.all([...pending]); };

  // يخزّن إشعار لكل مستخدم في userIds وبعدين يبعت FCM لو متفعّل. أخطاء الإرسال مبتوقفش الطلب.
  async function notify(userIds, { type, postId = null, title, body }) {
    if (!userIds.length) return;
    for (const id of userIds) {
      await q('INSERT INTO notifications (user_id, type, post_id, title, body) VALUES ($1,$2,$3,$4,$5)', [id, type, postId, title, body]);
    }
    if (!push) return;
    const list = userIds.map(Number).filter(Number.isInteger).join(',');
    const t = await q(`SELECT fcm_token FROM users WHERE id IN (${list}) AND notifications_enabled = true AND fcm_token IS NOT NULL`);
    const tokens = [...new Set(t.rows.map((r) => r.fcm_token))];
    if (!tokens.length) return;
    const dead = await push.send(tokens, { title, body, data: { type, postId: postId ?? '' } });
    for (const token of dead || []) await q('UPDATE users SET fcm_token = NULL WHERE fcm_token = $1', [token]);
  }

  // مخفي عن المستخدم اللي بلّغ عنه (مش بنخفيه عن الباقي: البلاغ بيتراجع يدويًا)
  const notReported = (viewerParam) =>
    ` AND p.id NOT IN (SELECT post_id FROM reports WHERE reporter_id = ${viewerParam})`;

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

  // ---------- Auth ----------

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

  app.get('/locations/governorates', (req, res) => res.json(locations.governorates));
  app.get('/locations/governorates/:id/districts', (req, res) => {
    res.json(locations.districts.filter((d) => d.governorateId === req.params.id));
  });

  // ---------- الملف الشخصي ----------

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

  function parseRequestBody(b, { partial, current } = {}) {
    const out = {};
    const has = (k) => b[k] !== undefined;
    if (!partial || has('bloodType')) {
      if (!BLOOD_TYPES.includes(b.bloodType)) return { error: 'invalid bloodType' };
      out.blood_type = b.bloodType;
    }
    if (!partial || has('bagsNeeded')) {
      if (!Number.isInteger(b.bagsNeeded) || b.bagsNeeded < 1 || b.bagsNeeded > MAX_BAGS) return { error: 'bagsNeeded must be 1-' + MAX_BAGS };
      if (current && b.bagsNeeded < current.bags_collected) return { error: 'bagsNeeded is below bags already collected' };
      out.bags_needed = b.bagsNeeded;
    }
    if (has('bagsCollected')) {
      if (!partial) return { error: 'bagsCollected cannot be set on create' };
      const needed = out.bags_needed !== undefined ? out.bags_needed : current.bags_needed;
      if (!Number.isInteger(b.bagsCollected) || b.bagsCollected < 0 || b.bagsCollected > needed) return { error: 'bagsCollected must be between 0 and bagsNeeded' };
      out.bags_collected = b.bagsCollected;
    }
    if (!partial || has('hospitalName')) {
      if (!isStr(b.hospitalName)) return { error: 'hospitalName is required' };
      out.hospital_name = b.hospitalName.trim();
    }
    if (!partial || has('governorateId') || has('districtId')) {
      const g = has('governorateId') ? b.governorateId : current && current.governorate_id;
      const d = has('districtId') ? b.districtId : (has('governorateId') ? null : current && current.district_id);
      if (!g) return { error: 'governorateId is required' };
      if (!d) return { error: 'districtId is required' };
      const e = locations.validate(g, d);
      if (e) return { error: e };
      out.governorate_id = g;
      out.district_id = d;
    }
    if (!partial || has('urgency')) {
      if (!URGENCIES.includes(b.urgency)) return { error: 'invalid urgency' };
      out.urgency = b.urgency;
    }
    if (has('deadline')) {
      if (b.deadline !== null && Number.isNaN(Date.parse(b.deadline))) return { error: 'invalid deadline' };
      out.deadline = b.deadline === null ? null : new Date(b.deadline);
    }
    const urgency = out.urgency || (current && current.urgency);
    const deadline = has('deadline') ? out.deadline : (current ? current.deadline : null);
    if (urgency === 'scheduled' && !deadline) return { error: 'deadline is required when urgency is scheduled' };
    if (!partial && out.deadline && out.deadline.getTime() < Date.now() - 5 * 60000) return { error: 'deadline is in the past' };
    if (!partial || has('contactPhone')) {
      const p = normalizePhone(b.contactPhone);
      if (!p) return { error: 'invalid contactPhone' };
      out.contact_phone = p;
    }
    if (has('notes')) {
      if (b.notes !== null && typeof b.notes !== 'string') return { error: 'invalid notes' };
      out.notes = b.notes ? b.notes.trim() || null : null;
    }
    return { out };
  }

  app.post('/requests', auth, async (req, res) => {
    const { out, error } = parseRequestBody(req.body || {}, { partial: false });
    if (error) return bad(res, error);
    const r = await q(
      `INSERT INTO posts (author_id, type, blood_type, bags_needed, hospital_name, governorate_id, district_id, urgency, deadline, contact_phone, notes)
       VALUES ($1,'blood_request',$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
      [req.user.id, out.blood_type, out.bags_needed, out.hospital_name, out.governorate_id, out.district_id,
        out.urgency, out.deadline || null, out.contact_phone, out.notes || null]
    );
    const row = await loadRequest(r.rows[0].id);
    res.status(201).json((await decorate([row], req.user.id))[0]);
    // إشعار لكل المتاحين في نفس المحافظة (من غير أي حساب توافق فصائل)
    background((async () => {
      const u = await q(
        `SELECT id FROM users WHERE governorate_id = $1 AND is_available = true AND notifications_enabled = true AND id <> $2 ORDER BY id LIMIT ${MAX_NOTIFY_RECIPIENTS}`,
        [out.governorate_id, req.user.id]
      );
      await notify(u.rows.map((x) => x.id), {
        type: 'new_request',
        postId: row.id,
        title: 'طلب دم جديد في محافظتك',
        body: out.blood_type + ' · ' + out.bags_needed + ' أكياس · ' + out.hospital_name,
      });
    })());
  });

  // الفيد: filter = all | urgent | my_blood | nearby ، وممكن bloodType/governorateId/districtId
  app.get('/requests', auth, async (req, res) => {
    const { filter = 'all', bloodType, governorateId, districtId, before } = req.query;
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 50);
    if (!['all', 'urgent', 'my_blood', 'nearby'].includes(filter)) return bad(res, 'invalid filter');
    const params = [new Date(), req.user.id];
    let where = " AND p.status = 'open' AND (p.deadline IS NULL OR p.deadline > $1)" + notReported('$2');
    const add = (sql, v) => { params.push(v); where += sql.replace('?', '$' + params.length); };
    const rank = "(CASE WHEN p.urgency = 'critical' THEN 0 ELSE 1 END)";
    if (filter === 'urgent') where += " AND p.urgency = 'critical'";
    if (filter === 'my_blood') add(' AND p.blood_type = ?', req.user.blood_type); // نفس فصيلتي بالظبط
    if (filter === 'nearby') {
      if (!req.user.governorate_id) return bad(res, 'set your governorate in the profile first');
      add(' AND p.governorate_id = ?', req.user.governorate_id);
      if (req.user.district_id && req.query.scope === 'district') add(' AND p.district_id = ?', req.user.district_id);
    }
    if (bloodType !== undefined) {
      if (!BLOOD_TYPES.includes(bloodType)) return bad(res, 'invalid bloodType');
      add(' AND p.blood_type = ?', bloodType);
    }
    if (governorateId !== undefined) add(' AND p.governorate_id = ?', String(governorateId));
    if (districtId !== undefined) add(' AND p.district_id = ?', String(districtId));
    // الترتيب: عاجل جدًا الأول، وبعدين الأحدث. الصفحة اللي بعدها بـ cursor ("rank-id") عشان
    // الترتيب ده ميتلخبطش. before (رقم بس) قديم: بيفلتر بالـ id بس وممكن يفوّت طلبات مع الترتيب ده.
    const { cursor } = req.query;
    if (cursor !== undefined) {
      const m = /^([01])-(\d+)$/.exec(String(cursor));
      if (!m) return bad(res, 'invalid cursor');
      params.push(Number(m[1]), Number(m[2]));
      where += ` AND (${rank} > $${params.length - 1} OR (${rank} = $${params.length - 1} AND p.id < $${params.length}))`;
    } else if (before !== undefined) {
      if (!/^\d+$/.test(String(before))) return bad(res, 'invalid before');
      const cursor = await loadRequest(before);
      if (!cursor) return bad(res, 'invalid before');
      if (cursor.urgency === 'critical') {
        add(" AND (p.urgency <> 'critical' OR p.id < ?)", Number(before));
      } else {
        where += " AND p.urgency <> 'critical'";
        add(' AND p.id < ?', Number(before));
      }
    }
    const r = await q(REQ_SELECT + where + ` ORDER BY ${rank}, p.id DESC LIMIT ` + limit, params);
    const items = await decorate(r.rows, req.user.id);
    const last = r.rows[r.rows.length - 1];
    res.json({
      items,
      nextCursor: r.rows.length === limit ? (last.urgency === 'critical' ? '0-' : '1-') + last.id : null,
      nextBefore: r.rows.length === limit ? last.id : null,
    });
  });

  // شاشة "طلباتي": tab = active | completed | cancelled (المنتهي ميعاده بيظهر في cancelled)
  app.get('/requests/mine', auth, async (req, res) => {
    const tab = req.query.tab || 'active';
    if (!['active', 'completed', 'cancelled'].includes(tab)) return bad(res, 'invalid tab');
    // PostgreSQL الحقيقي بيرفض parameters زيادة مش مستخدمة، فـ $2 بيتبعت للتابات اللي بتستخدمه بس
    const params = tab === 'completed' ? [req.user.id] : [req.user.id, new Date()];
    let cond;
    if (tab === 'active') cond = " AND p.status = 'open' AND (p.deadline IS NULL OR p.deadline > $2)";
    else if (tab === 'completed') cond = " AND p.status = 'fulfilled'";
    else cond = " AND (p.status = 'cancelled' OR (p.status = 'open' AND p.deadline IS NOT NULL AND p.deadline <= $2))";
    const r = await q(REQ_SELECT + ' AND p.author_id = $1' + cond + ' ORDER BY p.id DESC LIMIT 100', params);
    res.json({ items: await decorate(r.rows, req.user.id) });
  });

  app.get('/requests/:id', auth, async (req, res) => {
    const row = await loadRequest(req.params.id);
    if (!row) return res.status(404).json({ error: 'request not found' });
    res.json((await decorate([row], req.user.id))[0]);
  });

  app.patch('/requests/:id', auth, async (req, res) => {
    const row = await loadRequest(req.params.id);
    if (!row) return res.status(404).json({ error: 'request not found' });
    if (row.author_id !== req.user.id) return res.status(403).json({ error: 'not your request' });
    if (row.status !== 'open') return res.status(409).json({ error: 'request is closed' });
    const body = req.body || {};
    if (body.status !== undefined) {
      if (!['cancelled', 'fulfilled'].includes(body.status)) return bad(res, 'status can only be cancelled or fulfilled');
    }
    const { out, error } = parseRequestBody(body, { partial: true, current: row });
    if (error) return bad(res, error);
    if (body.status !== undefined) out.status = body.status;
    const keys = Object.keys(out);
    if (!keys.length) return bad(res, 'nothing to update');
    const params = keys.map((k) => out[k]);
    params.push(row.id);
    await q('UPDATE posts SET ' + keys.map((k, i) => k + ' = $' + (i + 1)).join(', ') + ' WHERE id = $' + params.length, params);
    if (body.status === 'cancelled' || body.status === 'fulfilled') {
      const active = await q("SELECT donor_id FROM pledges WHERE post_id = $1 AND status = 'on_the_way'", [row.id]);
      if (body.status === 'cancelled') {
        await q("UPDATE pledges SET status = 'cancelled', updated_at = now() WHERE post_id = $1 AND status = 'on_the_way'", [row.id]);
      }
      background(notify(active.rows.map((x) => x.donor_id), {
        type: 'request_status',
        postId: row.id,
        title: body.status === 'fulfilled' ? 'الطلب اتقفل' : 'الطلب اتلغى',
        body: body.status === 'fulfilled'
          ? 'صاحب الطلب سجّل إن الطلب (' + row.blood_type + ' · ' + row.hospital_name + ') اتغطى. شكرًا لتعهدك.'
          : 'صاحب الطلب لغى الطلب (' + row.blood_type + ' · ' + row.hospital_name + ').',
      }));
    }
    res.json((await decorate([await loadRequest(row.id)], req.user.id))[0]);
  });

  app.delete('/requests/:id', auth, async (req, res) => {
    const row = await loadRequest(req.params.id);
    if (!row) return res.status(404).json({ error: 'request not found' });
    if (row.author_id !== req.user.id) return res.status(403).json({ error: 'not your request' });
    await q('DELETE FROM pledges WHERE post_id = $1', [row.id]);
    await q('DELETE FROM notifications WHERE post_id = $1', [row.id]);
    await q('DELETE FROM reports WHERE post_id = $1', [row.id]);
    await q('DELETE FROM posts WHERE id = $1', [row.id]);
    res.json({ ok: true });
  });

  // صاحب الطلب يشوف مين ملتزم
  app.get('/requests/:id/pledges', auth, async (req, res) => {
    const row = await loadRequest(req.params.id);
    if (!row) return res.status(404).json({ error: 'request not found' });
    if (row.author_id !== req.user.id) return res.status(403).json({ error: 'not your request' });
    const r = await q(
      `SELECT pl.donor_id, pl.status, pl.created_at, pl.updated_at, u.name, u.blood_type
       FROM pledges pl JOIN users u ON u.id = pl.donor_id WHERE pl.post_id = $1 ORDER BY pl.created_at`,
      [row.id]
    );
    res.json(r.rows.map((x) => ({
      donorId: x.donor_id, donorName: x.name, bloodType: x.blood_type, status: x.status,
      createdAt: iso(x.created_at), updatedAt: iso(x.updated_at),
    })));
  });

  // "هتبرع": بيفتح رقم التواصل للمتبرع
  app.post('/requests/:id/pledge', auth, async (req, res) => {
    const row = await loadRequest(req.params.id);
    if (!row) return res.status(404).json({ error: 'request not found' });
    if (row.author_id === req.user.id) return res.status(403).json({ error: 'cannot pledge to your own request' });
    if (effectiveStatus(row) !== 'open') return res.status(409).json({ error: 'request is not open' });
    const existing = await q('SELECT status FROM pledges WHERE post_id = $1 AND donor_id = $2', [row.id, req.user.id]);
    if (existing.rows[0]) {
      if (existing.rows[0].status !== 'cancelled') return res.status(409).json({ error: 'already pledged' });
      await q("UPDATE pledges SET status = 'on_the_way', updated_at = now() WHERE post_id = $1 AND donor_id = $2", [row.id, req.user.id]);
    } else {
      await q("INSERT INTO pledges (post_id, donor_id, status) VALUES ($1,$2,'on_the_way')", [row.id, req.user.id]);
    }
    res.status(201).json((await decorate([row], req.user.id))[0]);
    background(notify([row.author_id], {
      type: 'pledge',
      postId: row.id,
      title: 'حد هيتبرع لطلبك',
      body: req.user.name + ' ضغط «هتبرع» على طلبك (' + row.blood_type + ' · ' + row.hospital_name + ').',
    }));
  });

  // المتبرع يسجّل "تم التبرع" (إقرار منه، مش تأكيد طبي) أو يلغي
  app.patch('/requests/:id/pledge', auth, async (req, res) => {
    const status = (req.body || {}).status;
    if (!['donated', 'cancelled'].includes(status)) return bad(res, 'status must be donated or cancelled');
    const row = await loadRequest(req.params.id);
    if (!row) return res.status(404).json({ error: 'request not found' });
    if (status === 'donated') {
      // إقرار من المتبرع نفسه. مش بيغيّر عدد الأكياس ولا حالة الطلب ولا بيانات البروفايل.
      const pl = await q(
        "UPDATE pledges SET status = 'donated', updated_at = now() WHERE post_id = $1 AND donor_id = $2 AND status = 'on_the_way' RETURNING donor_id",
        [row.id, req.user.id]
      );
      if (!pl.rows[0]) return res.status(409).json({ error: 'no active pledge' });
      background(notify([row.author_id], {
        type: 'pledge_update',
        postId: row.id,
        title: 'متبرع سجّل إنه تبرّع',
        body: req.user.name + ' سجّل بنفسه إنه تبرّع لطلبك (' + row.blood_type + '). ده إقرار منه ومش متحقق منه.',
      }));
    } else {
      const pl = await q(
        "UPDATE pledges SET status = 'cancelled', updated_at = now() WHERE post_id = $1 AND donor_id = $2 AND status = 'on_the_way' RETURNING donor_id",
        [row.id, req.user.id]
      );
      if (!pl.rows[0]) return res.status(409).json({ error: 'no active pledge' });
    }
    res.json((await decorate([await loadRequest(row.id)], req.user.id))[0]);
  });

  // ---------- منشورات المجتمع (type = 'normal') ----------

  const POST_SELECT =
    "SELECT p.*, u.name AS author_name FROM posts p JOIN users u ON u.id = p.author_id WHERE p.type = 'normal'";

  async function loadPost(id) {
    if (!/^\d+$/.test(String(id))) return null;
    const r = await q(POST_SELECT + ' AND p.id = $1', [id]);
    return r.rows[0] || null;
  }

  app.post('/posts', auth, async (req, res) => {
    const text = (req.body || {}).text;
    if (!isStr(text) || text.length > 1000) return bad(res, 'text is required (max 1000 characters)');
    const r = await q("INSERT INTO posts (author_id, type, text) VALUES ($1,'normal',$2) RETURNING id", [req.user.id, text.trim()]);
    res.status(201).json((await decoratePosts([await loadPost(r.rows[0].id)], req.user.id))[0]);
  });

  app.get('/posts', auth, async (req, res) => {
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 50);
    const params = [req.user.id];
    let where = notReported('$1');
    if (req.query.before !== undefined) {
      if (!/^\d+$/.test(String(req.query.before))) return bad(res, 'invalid before');
      params.push(Number(req.query.before));
      where += ' AND p.id < $2';
    }
    const r = await q(POST_SELECT + where + ' ORDER BY p.id DESC LIMIT ' + limit, params);
    res.json({
      items: await decoratePosts(r.rows, req.user.id),
      nextBefore: r.rows.length === limit ? r.rows[r.rows.length - 1].id : null,
    });
  });

  app.get('/posts/:id', auth, async (req, res) => {
    const row = await loadPost(req.params.id);
    if (!row) return res.status(404).json({ error: 'post not found' });
    res.json((await decoratePosts([row], req.user.id))[0]);
  });

  app.delete('/posts/:id', auth, async (req, res) => {
    const row = await loadPost(req.params.id);
    if (!row) return res.status(404).json({ error: 'post not found' });
    if (row.author_id !== req.user.id) return res.status(403).json({ error: 'not your post' });
    await q('DELETE FROM post_reactions WHERE post_id = $1', [row.id]);
    await q('DELETE FROM reports WHERE post_id = $1', [row.id]);
    await q('DELETE FROM posts WHERE id = $1', [row.id]);
    res.json({ ok: true });
  });

  // لايك / ديسلايك: { reaction: "like" | "dislike" | null }. null بيشيل تفاعلك.
  // الضغط على نفس التفاعل مرتين من التطبيق بيبعت null. ينفع على المنشورات العادية بس.
  app.put('/posts/:id/reaction', auth, async (req, res) => {
    const row = await loadPost(req.params.id);
    if (!row) return res.status(404).json({ error: 'post not found' });
    const reaction = (req.body || {}).reaction;
    if (reaction !== null && reaction !== 'like' && reaction !== 'dislike') return bad(res, 'reaction must be like, dislike or null');
    const existing = await q('SELECT value FROM post_reactions WHERE post_id = $1 AND user_id = $2', [row.id, req.user.id]);
    if (reaction === null) {
      await q('DELETE FROM post_reactions WHERE post_id = $1 AND user_id = $2', [row.id, req.user.id]);
    } else {
      const value = reaction === 'like' ? 1 : -1;
      if (existing.rows[0]) {
        await q('UPDATE post_reactions SET value = $1, updated_at = now() WHERE post_id = $2 AND user_id = $3', [value, row.id, req.user.id]);
      } else {
        await q('INSERT INTO post_reactions (post_id, user_id, value) VALUES ($1,$2,$3)', [row.id, req.user.id, value]);
      }
    }
    res.json((await decoratePosts([row], req.user.id))[0]);
  });

  // ---------- بلاغات (طلب دم أو منشور) ----------

  async function reportHandler(req, res) {
    if (!/^\d+$/.test(String(req.params.id))) return res.status(404).json({ error: 'post not found' });
    const r = await q('SELECT id, author_id FROM posts WHERE id = $1', [req.params.id]);
    const post = r.rows[0];
    if (!post) return res.status(404).json({ error: 'post not found' });
    if (post.author_id === req.user.id) return bad(res, 'cannot report your own post');
    const { reason, details = null } = req.body || {};
    if (!REPORT_REASONS.includes(reason)) return bad(res, 'invalid reason');
    if (details !== null && (typeof details !== 'string' || details.length > 500)) return bad(res, 'details must be at most 500 characters');
    const dup = await q('SELECT id FROM reports WHERE post_id = $1 AND reporter_id = $2', [post.id, req.user.id]);
    if (!dup.rows[0]) {
      await q('INSERT INTO reports (post_id, reporter_id, reason, details) VALUES ($1,$2,$3,$4)', [
        post.id, req.user.id, reason, details && details.trim() ? details.trim() : null,
      ]);
    }
    // اللي بلّغ مبيشوفش المنشور تاني. مراجعة البلاغات يدوية (شوف README).
    res.status(dup.rows[0] ? 200 : 201).json({ ok: true });
  }
  app.post('/posts/:id/report', auth, reportHandler);
  app.post('/requests/:id/report', auth, reportHandler);

  // ---------- صندوق الإشعارات ----------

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

  app.use((err, req, res, next) => {
    if (err && err.type === 'entity.too.large') return res.status(413).json({ error: 'request body too large' });
    if (err && err.type === 'entity.parse.failed') return res.status(400).json({ error: 'invalid JSON' });
    console.error(err);
    res.status(500).json({ error: 'server error' });
  });

  return app;
}

module.exports = { createApp };
