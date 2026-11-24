const { BLOOD_TYPES, URGENCIES, MAX_BAGS, MAX_NOTIFY_RECIPIENTS, iso, isStr, bad } = require('../../shared/validation');
const { effectiveStatus } = require('../../shared/serializers');
const locations = require('../locations/service');
const { normalizePhone } = require('../auth/security');

module.exports = function mountRoutes(app, { q, auth, background, notify, decorate, REQ_SELECT, loadRequest, notReported }) {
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

};
