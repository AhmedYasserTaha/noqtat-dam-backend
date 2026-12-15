import express from 'express';
process.env.JWT_SECRET = 'test-secret';
process.env.NODE_ENV = 'test';

import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { newDb } from 'pg-mem';
import { Pool } from 'pg';
import type { AddressInfo } from 'node:net';
import type { PushSender, PushMessage } from '../../src/services/push';
import type { AppOptions } from '../../src/app';
import { createApp } from '../../src/app';
import { migrate } from '../../src/db/migrate';
import { importHospitals } from '../../src/db/import-hospitals';
import { sendSms } from '../../src/services/sms';
import { normalizePhone, rateLimit } from '../../src/modules/auth/security';

// TEST_DATABASE_URL=postgres://... بيشغّل نفس الاختبارات على PostgreSQL حقيقي (بيمسح الـ schema public
// في القاعدة دي، فاستخدم قاعدة تجارب فاضية). من غيرها بيشتغل على pg-mem.
async function makePool(): Promise<Pool> {
  const schema = fs.readFileSync(
    path.join(__dirname, '../../schema.sql'),
    'utf8'
  );
  if (process.env.TEST_DATABASE_URL) {
    const pool = new Pool({
      connectionString: process.env.TEST_DATABASE_URL,
      max: 4
    });
    await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    await pool.query(schema);
    return pool;
  }
  const db = newDb();
  db.public.none(schema);
  const { Pool: MemoryPool } = db.adapters.createPg();
  return new MemoryPool();
}

async function start(options: AppOptions = {}) {
  const pool = await makePool();
  await migrate(pool, () => {});
  const app = createApp(pool, { authRateMax: 1000, push: null, ...options });
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const base = 'http://127.0.0.1:' + (server.address() as AddressInfo).port;
  const call =
    (method: string) => (p: string, body?: unknown, token?: string) =>
      fetch(base + p, {
        method,
        headers: {
          'content-type': 'application/json',
          ...(token ? { authorization: 'Bearer ' + token } : {})
        },
        body: body === undefined ? undefined : JSON.stringify(body)
      });
  return {
    server,
    pool,
    app,
    close: async () => {
      server.close();
      if (process.env.TEST_DATABASE_URL) await pool.end();
    },
    get: call('GET'),
    post: call('POST'),
    patch: call('PATCH'),
    put: call('PUT'),
    del: call('DELETE')
  };
}

const MANSOURA = { governorateId: 'EG13', districtId: null };

type Api = Awaited<ReturnType<typeof start>>;
test('multiple request districts: validation, legacy compatibility, targeting and edits', async (t) => {
  const api = await start();
  t.after(() => api.close());
  const ds = await (await api.get('/locations/governorates/EG13/districts')).json();
  const d1 = ds[0].id as string, d2 = ds[1].id as string, d3 = ds[2].id as string;
  const author = await makeUser(api, '01012345678');
  const donors = [];
  for (const [index, districtId] of [d1, d2, d3].entries()) {
    donors.push(await makeUser(api, ['01112345678', '01212345678', '01512345678'][index]!, { bloodType: 'B-', governorateId: 'EG13', districtId }));
  }
  const base = requestBody(d1);
  const response = await api.post('/requests', { ...base, districtId: undefined, districtIds: [d1, d2, d1] }, author.token);
  assert.equal(response.status, 201);
  const created = await response.json();
  assert.deepEqual(created.districtIds, [d1, d2]);
  assert.equal(created.districts.length, 2);
  await api.app.locals.settle();
  for (const [i, donor] of donors.entries()) {
    const inbox = await (await api.get('/notifications', undefined, donor.token)).json();
    assert.equal(inbox.items.length, i < 2 ? 1 : 0);
  }
  const path = '/requests/' + created.id;
  const preserved = await (await api.patch(path, { notes: 'edited' }, author.token)).json();
  assert.deepEqual(preserved.districtIds, [d1, d2]);
  const changed = await (await api.patch(path, { districtIds: [d3] }, author.token)).json();
  assert.deepEqual(changed.districtIds, [d3]);
  assert.equal(changed.districtId, created.districtId);
  assert.equal(changed.hospitalId, created.hospitalId);
  for (const districtIds of [null, []]) {
    const cleared = await (await api.patch(path, { districtIds }, author.token)).json();
    assert.equal(cleared.districtIds, null);
  }
  assert.equal((await api.post('/requests', { ...base, districtIds: [d1, d2] }, author.token)).status, 400);
  assert.equal((await api.patch(path, { districtIds: ['unknown'] }, author.token)).status, 400);
  const foreign = await firstDistrict(api, 'EG01');
  assert.equal((await api.patch(path, { districtIds: [foreign] }, author.token)).status, 400);
  assert.equal((await api.patch(path, { districtIds: 'invalid' }, author.token)).status, 400);
  const legacy = await (await api.post('/requests', base, author.token)).json();
  assert.deepEqual(legacy.districtIds, [d1]);
  assert.equal(legacy.districtId, d1);
  await api.app.locals.settle();
  const thirdInbox = await (await api.get('/notifications', undefined, donors[2].token)).json();
  assert.equal(thirdInbox.items.length, 0);
});
test('my pledges: filters, pagination, closed requests and current contact permissions', async (t) => {
  const api = await start();
  t.after(() => api.close());
  const district = await firstDistrict(api, 'EG13');
  const author = await makeUser(api, '01012345678');
  const donor = await makeUser(api, '01112345678');
  const other = await makeUser(api, '01212345678');
  const ids: number[] = [];
  for (const status of ['on_the_way', 'donated', 'cancelled']) {
    const request = await (await api.post('/requests', requestBody(district), author.token)).json();
    ids.push(request.id);
    await api.post('/requests/' + request.id + '/pledge', {}, donor.token);
    if (status !== 'on_the_way') {
      await api.patch('/requests/' + request.id + '/pledge', { status }, donor.token);
    }
  }
  await api.pool.query("UPDATE posts SET status='fulfilled' WHERE id=$1", [ids[1]]);
  await api.pool.query("UPDATE posts SET deadline=$1 WHERE id=$2", [new Date('2020-01-01'), ids[0]]);
  assert.equal((await api.get('/pledges/mine')).status, 401);
  for (const query of ['status=unknown', 'limit=abc', 'cursor=invalid']) {
    assert.equal((await api.get('/pledges/mine?' + query, undefined, donor.token)).status, 400);
  }
  const first = await (await api.get('/pledges/mine?status=all&limit=2', undefined, donor.token)).json();
  assert.equal(first.items.length, 2);
  assert.equal(first.hasMore, true);
  const last = await (await api.get('/pledges/mine?limit=2&cursor=' + first.nextCursor, undefined, donor.token)).json();
  assert.equal(last.items.length, 1);
  assert.equal(last.nextCursor, null);
  assert.equal(last.hasMore, false);
  const items = [...first.items, ...last.items];
  assert.deepEqual(items.map((item) => item.request.id), [...ids].reverse());
  for (const item of items) {
    assert.ok(item.createdAt);
    assert.ok(item.updatedAt);
    const detail = await (await api.get('/requests/' + item.request.id, undefined, donor.token)).json();
    assert.deepEqual(item.request, detail);
    assert.equal(item.request.contactPhone, item.status === 'cancelled' ? null : '01099998888');
  }
  assert.equal(items.find((item) => item.status === 'on_the_way').request.status, 'expired');
  assert.equal(items.find((item) => item.status === 'donated').request.status, 'fulfilled');
  for (const status of ['on_the_way', 'donated', 'cancelled']) {
    const filtered = await (await api.get('/pledges/mine?status=' + status, undefined, donor.token)).json();
    assert.equal(filtered.items.length, 1);
    assert.equal(filtered.items[0].status, status);
  }
  const empty = await (await api.get('/pledges/mine', undefined, other.token)).json();
  assert.deepEqual(empty, {
    items: [],
    nextCursor: null,
    hasMore: false,
    pagination: { page: 1, limit: 20, total: 0, pages: 1 }
  });
});
test('FCM token endpoint requires authentication and validates register/clear payloads', async () => {
  const api = await start();
  try {
    const user = await makeUser(api, '01012345678');
    assert.equal((await api.patch('/fcm-token', { fcmToken: 'device' })).status, 401);
    for (const body of [{}, { fcmToken: '' }, { fcmToken: '   ' }, { fcmToken: 123 }]) {
      assert.equal((await api.patch('/fcm-token', body, user.token)).status, 400);
    }
    for (const fcmToken of ['device', null]) {
      const response = await api.patch('/fcm-token', { fcmToken }, user.token);
      assert.equal(response.status, 200);
      assert.equal((await response.json()).id, user.user.id);
      const result = await api.pool.query('SELECT fcm_token FROM users WHERE id=$1', [user.user.id]);
      assert.equal(result.rows[0].fcm_token, fcmToken);
    }
    assert.equal((await api.patch('/profile', { fcmToken: 'device' }, user.token)).status, 400);
  } finally {
    await api.close();
  }
});
async function firstDistrict(api: Api, gov: string) {
  const r = await api.get('/locations/governorates/' + gov + '/districts');
  return (await r.json())[0].id;
}

async function makeUser(
  api: Api,
  phone: string,
  extra: Record<string, unknown> = {}
) {
  const res = await api.post('/auth/register', {
    name: 'Ahmed',
    phone,
    password: 'secret123',
    bloodType: 'O+',
    ...extra
  });
  assert.equal(res.status, 201);
  return res.json();
}

function requestBody(districtId: string, over: Record<string, unknown> = {}) {
  return {
    bloodType: 'B-',
    bagsNeeded: 2,
    hospitalName: 'مستشفى الجامعة',
    governorateId: 'EG13',
    districtId,
    urgency: 'critical',
    contactPhone: '010 9999 8888',
    notes: 'محتاجين بسرعة',
    ...over
  };
}

test('phone normalization', () => {
  assert.equal(normalizePhone('010 1234 5678'), '01012345678');
  assert.equal(normalizePhone('+20 10 1234 5678'), '01012345678');
  assert.equal(normalizePhone('٠١٠١٢٣٤٥٦٧٨'), '01012345678');
  assert.equal(normalizePhone('0131234567'), null);
  assert.equal(normalizePhone('abc'), null);
});

test('auth: register with phone, login, duplicate, validation', async (t) => {
  const api = await start();
  t.after(() => api.close());
  const { token, user } = await makeUser(api, '010 1234 5678');
  assert.ok(token);
  assert.equal(user.phone, '01012345678');
  assert.equal(user.password_hash, undefined);

  assert.equal(
    (
      await api.post('/auth/register', {
        name: 'X',
        phone: '01012345678',
        password: 'secret123',
        bloodType: 'A+'
      })
    ).status,
    409
  );
  assert.equal(
    (
      await api.post('/auth/register', {
        name: 'X',
        phone: '123',
        password: 'secret123',
        bloodType: 'A+'
      })
    ).status,
    400
  );
  assert.equal(
    (
      await api.post('/auth/register', {
        name: 'X',
        phone: '01112345678',
        password: 'short',
        bloodType: 'A+'
      })
    ).status,
    400
  );
  assert.equal(
    (
      await api.post('/auth/register', {
        name: 'X',
        phone: '01112345678',
        password: 'secret123',
        bloodType: 'Z'
      })
    ).status,
    400
  );

  const login = await api.post('/auth/login', {
    phone: '+201012345678',
    password: 'secret123'
  });
  assert.equal(login.status, 200);
  assert.equal(
    (
      await api.post('/auth/login', {
        phone: '01012345678',
        password: 'nope-nope'
      })
    ).status,
    401
  );
  assert.equal((await api.get('/profile')).status, 401);
  assert.equal((await api.get('/profile', undefined, token)).status, 200);
});

test('forgot/reset password', async (t) => {
  const api = await start();
  t.after(() => api.close());
  await makeUser(api, '01012345678');
  const unknown = await (
    await api.post('/auth/forgot-password', { phone: '01199999999' })
  ).json();
  assert.deepEqual(unknown, { ok: true });
  const { devCode } = await (
    await api.post('/auth/forgot-password', { phone: '01012345678' })
  ).json();
  assert.match(devCode, /^\d{6}$/);
  const wrong = devCode === '000000' ? '111111' : '000000';
  assert.equal(
    (
      await api.post('/auth/reset-password', {
        phone: '01012345678',
        code: wrong,
        newPassword: 'newsecret1'
      })
    ).status,
    400
  );
  assert.equal(
    (
      await api.post('/auth/reset-password', {
        phone: '01012345678',
        code: devCode,
        newPassword: 'newsecret1'
      })
    ).status,
    200
  );
  assert.equal(
    (
      await api.post('/auth/reset-password', {
        phone: '01012345678',
        code: devCode,
        newPassword: 'another123'
      })
    ).status,
    400
  );
  assert.equal(
    (
      await api.post('/auth/login', {
        phone: '01012345678',
        password: 'newsecret1'
      })
    ).status,
    200
  );
  assert.equal(
    (
      await api.post('/auth/login', {
        phone: '01012345678',
        password: 'secret123'
      })
    ).status,
    401
  );
});

test('locations and profile (complete profile, toggles)', async (t) => {
  const api = await start();
  t.after(() => api.close());
  const govs = await (await api.get('/locations/governorates')).json();
  assert.equal(govs.length, 27);
  const d = await firstDistrict(api, 'EG13');
  const { token } = await makeUser(api, '01012345678');

  const bad = await api.patch(
    '/profile',
    { governorateId: 'EG02', districtId: d },
    token
  );
  assert.equal(bad.status, 400);
  const ok = await api.patch(
    '/profile',
    {
      governorateId: 'EG13',
      districtId: d,
      isAvailable: false,
      notificationsEnabled: false,
      name: 'أحمد',
      phone: '011 2222 3333'
    },
    token
  );
  assert.equal(ok.status, 200);
  const me = await ok.json();
  assert.equal(me.name, 'أحمد');
  assert.equal(me.phone, '01122223333');
  assert.equal(me.isAvailable, false);
  assert.equal(me.governorate.en, 'Sharkia');
  assert.equal((await api.patch('/profile', {}, token)).status, 400);
  assert.equal(
    (
      await api.patch(
        '/profile',
        { lastDonationAt: new Date(Date.now() + 86400000).toISOString() },
        token
      )
    ).status,
    400
  );
  const withLast = await (
    await api.patch('/profile', { lastDonationAt: '2026-08-01T00:00:00Z' }, token)
  ).json();
  assert.equal(withLast.nextEligibleAt, undefined); // مفيش حكم على أهلية التبرع
  assert.equal(
    (await api.patch('/profile', { donationsCount: -1 }, token)).status,
    400
  );
  assert.equal(
    (await (await api.patch('/profile', { donationsCount: 3 }, token)).json())
      .donationsCount,
    3
  );

  assert.equal(
    (
      await api.post(
        '/profile/change-password',
        { currentPassword: 'bad', newPassword: 'newsecret1' },
        token
      )
    ).status,
    401
  );
  assert.equal(
    (
      await api.post(
        '/profile/change-password',
        { currentPassword: 'secret123', newPassword: 'newsecret1' },
        token
      )
    ).status,
    200
  );
});

test('blood requests: create, validation, feed filters, contact privacy', async (t) => {
  const api = await start();
  t.after(() => api.close());
  const d = await firstDistrict(api, 'EG13');
  const a = await makeUser(api, '01012345678');
  const b = await makeUser(api, '01112345678', {
    bloodType: 'O-',
    governorateId: 'EG13',
    districtId: d
  });

  assert.equal(
    (await api.post('/requests', requestBody(d, { bagsNeeded: 0 }), a.token))
      .status,
    400
  );
  assert.equal(
    (await api.post('/requests', requestBody(d, { urgency: 'x' }), a.token))
      .status,
    400
  );
  assert.equal(
    (
      await api.post(
        '/requests',
        requestBody(d, { urgency: 'scheduled' }),
        a.token
      )
    ).status,
    400
  );
  assert.equal(
    (
      await api.post(
        '/requests',
        requestBody(d, { contactPhone: '12' }),
        a.token
      )
    ).status,
    400
  );
  assert.equal(
    (
      await api.post(
        '/requests',
        requestBody(d, { deadline: '2020-01-01T00:00:00Z' }),
        a.token
      )
    ).status,
    400
  );
  assert.equal(
    (await api.post('/requests', requestBody('EG0299'), a.token)).status,
    400
  );

  const created = await api.post('/requests', requestBody(d), a.token);
  assert.equal(created.status, 201);
  const req1 = await created.json();
  assert.equal(req1.status, 'open');
  assert.equal(req1.isMine, true);
  assert.equal(req1.contactPhone, '01099998888');
  const later = new Date(Date.now() + 86400000 * 2).toISOString();
  await api.post(
    '/requests',
    requestBody(d, { bloodType: 'A+', urgency: 'scheduled', deadline: later }),
    a.token
  );

  // b (O-) يشوف الاتنين كلهم، والرقم مخفي
  const feed = await (await api.get('/requests', undefined, b.token)).json();
  assert.equal(feed.items.length, 2);
  assert.equal(feed.items[0].urgency, 'critical');
  assert.equal(feed.items[0].contactPhone, null);
  assert.equal(feed.items[0].contactVisible, false);

  const urgent = await (
    await api.get('/requests?filter=urgent', undefined, b.token)
  ).json();
  assert.equal(urgent.items.length, 1);
  const nearby = await (
    await api.get('/requests?filter=nearby', undefined, b.token)
  ).json();
  assert.equal(nearby.items.length, 2);
  assert.equal(
    (await api.get('/requests?filter=nearby', undefined, a.token)).status,
    400
  );
  // فلتر فصيلتي = نفس الفصيلة بالظبط (b فصيلته O-، a فصيلته O+، والطلبات B- و A+)
  assert.equal(
    (
      await (
        await api.get('/requests?filter=my_blood', undefined, a.token)
      ).json()
    ).items.length,
    0
  );
  assert.equal(
    (
      await (
        await api.get('/requests?filter=my_blood', undefined, b.token)
      ).json()
    ).items.length,
    0
  );
  const exact = await (
    await api.get(
      '/requests?filter=my_blood',
      undefined,
      (await makeUser(api, '01512345678', { bloodType: 'A+' })).token
    )
  ).json();
  assert.equal(exact.items.length, 1);
  assert.equal(exact.items[0].bloodType, 'A+');
  const byType = await (
    await api.get('/requests?bloodType=A%2B', undefined, b.token)
  ).json();
  assert.equal(byType.items.length, 1);

  const home = await (await api.get('/home', undefined, b.token)).json();
  assert.equal('requests' in home, false);
});

test('pledge flow: contact privacy, self-reported donation, author-controlled bags', async (t) => {
  const api = await start();
  t.after(() => api.close());
  const d = await firstDistrict(api, 'EG13');
  const author = await makeUser(api, '01012345678');
  const d1 = await makeUser(api, '01112345678', { bloodType: 'O-' });
  const d2 = await makeUser(api, '01212345678', { bloodType: 'B-' });
  const r = await (
    await api.post('/requests', requestBody(d, { bagsNeeded: 2 }), author.token)
  ).json();

  assert.equal(
    (await api.post('/requests/' + r.id + '/pledge', {}, author.token)).status,
    403
  );
  const p1 = await api.post('/requests/' + r.id + '/pledge', {}, d1.token);
  assert.equal(p1.status, 201);
  const view = await p1.json();
  assert.equal(view.contactPhone, '01099998888');
  assert.equal(view.myPledgeStatus, 'on_the_way');
  assert.equal(view.onTheWayCount, 1);
  assert.equal(
    (await api.post('/requests/' + r.id + '/pledge', {}, d1.token)).status,
    409
  );

  // d1 يلغي ويرجع
  assert.equal(
    (
      await api.patch(
        '/requests/' + r.id + '/pledge',
        { status: 'cancelled' },
        d1.token
      )
    ).status,
    200
  );
  const afterCancel = await (
    await api.get('/requests/' + r.id, undefined, d1.token)
  ).json();
  assert.equal(afterCancel.contactPhone, null); // الرقم بيتقفل تاني بعد الإلغاء
  assert.equal(
    (await api.post('/requests/' + r.id + '/pledge', {}, d1.token)).status,
    201
  );
  assert.equal(
    (await api.post('/requests/' + r.id + '/pledge', {}, d2.token)).status,
    201
  );

  const list = await (
    await api.get('/requests/' + r.id + '/pledges', undefined, author.token)
  ).json();
  assert.equal(list.length, 2);
  assert.equal(list.find((p: { donorId: number }) => p.donorId === d1.user.id).donorPhone, '01112345678');
  assert.equal(list.find((p: { donorId: number }) => p.donorId === d2.user.id).donorPhone, '01212345678');
  assert.equal((await api.get('/requests/' + r.id + '/pledges')).status, 401);
  assert.equal(
    (await api.get('/requests/' + r.id + '/pledges', undefined, d1.token))
      .status,
    403
  );

  // "تم التبرع" إقرار من المتبرع: مبيغيرش الأكياس ولا حالة الطلب ولا بروفايله
  const done1 = await (
    await api.patch(
      '/requests/' + r.id + '/pledge',
      { status: 'donated' },
      d1.token
    )
  ).json();
  assert.equal(done1.myPledgeStatus, 'donated');
  assert.equal(done1.bagsCollected, 0);
  assert.equal(done1.status, 'open');
  assert.equal(done1.contactPhone, '01099998888');
  assert.equal(
    (
      await api.patch(
        '/requests/' + r.id + '/pledge',
        { status: 'donated' },
        d1.token
      )
    ).status,
    409
  );
  const me = await (await api.get('/profile', undefined, d1.token)).json();
  assert.equal(me.donationsCount, 0);
  assert.equal(me.lastDonationAt, null);
  const hist = await (
    await api.get('/profile/donations', undefined, d1.token)
  ).json();
  assert.equal(hist.length, 1);
  assert.equal(hist[0].selfReported, true);

  // الأكياس يحدّدها صاحب الطلب بس
  assert.equal(
    (await api.patch('/requests/' + r.id, { bagsCollected: 1 }, d1.token))
      .status,
    403
  );
  assert.equal(
    (await api.patch('/requests/' + r.id, { bagsCollected: 3 }, author.token))
      .status,
    400
  );
  assert.equal(
    (await api.patch('/requests/' + r.id, { bagsCollected: -1 }, author.token))
      .status,
    400
  );
  const one = await (
    await api.patch('/requests/' + r.id, { bagsCollected: 1 }, author.token)
  ).json();
  assert.equal(one.bagsCollected, 1);
  assert.equal(
    (await api.patch('/requests/' + r.id, { bagsNeeded: 1 }, author.token))
      .status,
    200
  );
  assert.equal(
    (
      await api.patch(
        '/requests/' + r.id,
        { bagsNeeded: 1, bagsCollected: 2 },
        author.token
      )
    ).status,
    400
  );
  const full = await (
    await api.patch(
      '/requests/' + r.id,
      { bagsCollected: 1, status: 'fulfilled' },
      author.token
    )
  ).json();
  assert.equal(full.status, 'fulfilled');

  const tabs = await Promise.all(
    ['active', 'completed', 'cancelled'].map(
      async (tab) =>
        (
          await (
            await api.get('/requests/mine?tab=' + tab, undefined, author.token)
          ).json()
        ).items.length
    )
  );
  assert.deepEqual(tabs, [0, 1, 0]);
  assert.equal(
    (await api.post('/requests/' + r.id + '/pledge', {}, d1.token)).status,
    409
  );
});

test('author: edit, cancel, delete; others blocked', async (t) => {
  const api = await start();
  t.after(() => api.close());
  const d = await firstDistrict(api, 'EG13');
  const a = await makeUser(api, '01012345678');
  const b = await makeUser(api, '01112345678');
  const r = await (await api.post('/requests', requestBody(d), a.token)).json();

  assert.equal(
    (await api.patch('/requests/' + r.id, { notes: 'x' }, b.token)).status,
    403
  );
  const edited = await (
    await api.patch(
      '/requests/' + r.id,
      { bagsNeeded: 4, notes: 'تعديل' },
      a.token
    )
  ).json();
  assert.equal(edited.bagsNeeded, 4);
  assert.equal(edited.notes, 'تعديل');
  await api.post('/requests/' + r.id + '/pledge', {}, b.token);
  const cancelled = await (
    await api.patch('/requests/' + r.id, { status: 'cancelled' }, a.token)
  ).json();
  assert.equal(cancelled.status, 'cancelled');
  assert.equal(
    (await api.patch('/requests/' + r.id, { notes: 'y' }, a.token)).status,
    409
  );
  const cancelTab = await (
    await api.get('/requests/mine?tab=cancelled', undefined, a.token)
  ).json();
  assert.equal(cancelTab.items.length, 1);
  assert.equal(
    (
      await api.patch(
        '/requests/' + r.id + '/pledge',
        { status: 'donated' },
        b.token
      )
    ).status,
    409
  );
  assert.equal(
    (await api.del('/requests/' + r.id, undefined, b.token)).status,
    403
  );
  assert.equal(
    (await api.del('/requests/' + r.id, undefined, a.token)).status,
    200
  );
  assert.equal(
    (await api.get('/requests/' + r.id, undefined, a.token)).status,
    404
  );
  assert.equal(
    (await api.get('/requests/abc', undefined, a.token)).status,
    404
  );
});

test('community posts and account deletion', async (t) => {
  const api = await start();
  t.after(() => api.close());
  const d = await firstDistrict(api, 'EG13');
  const a = await makeUser(api, '01012345678');
  const b = await makeUser(api, '01112345678');
  assert.equal((await api.post('/posts', { text: '' }, a.token)).status, 400);
  const p = await (
    await api.post('/posts', { text: 'تبرعت النهارده والحمد لله' }, a.token)
  ).json();
  assert.equal(p.authorName, 'Ahmed');
  const list = await (await api.get('/posts', undefined, b.token)).json();
  assert.equal(list.items.length, 1);
  assert.equal(
    (await api.del('/posts/' + p.id, undefined, b.token)).status,
    403
  );

  const r = await (await api.post('/requests', requestBody(d), a.token)).json();
  await api.post('/requests/' + r.id + '/pledge', {}, b.token);
  assert.equal((await api.del('/profile', undefined, a.token)).status, 200);
  assert.equal((await api.get('/profile', undefined, a.token)).status, 401);
  assert.equal(
    (await (await api.get('/requests', undefined, b.token)).json()).items
      .length,
    0
  );
  assert.equal(
    (await (await api.get('/posts', undefined, b.token)).json()).items.length,
    0
  );
});

test('password changes and resets revoke existing sessions', async (t) => {
  const api = await start();
  t.after(() => api.server.close());
  const user = await makeUser(api, '01012345678');
  assert.equal(
    (
      await api.post(
        '/profile/change-password',
        { currentPassword: 'secret123', newPassword: 'newsecret1' },
        user.token
      )
    ).status,
    200
  );
  assert.equal((await api.get('/profile', undefined, user.token)).status, 401);
  const login = await (
    await api.post('/auth/login', {
      phone: '01012345678',
      password: 'newsecret1'
    })
  ).json();
  assert.equal((await api.get('/profile', undefined, login.token)).status, 200);
  const { devCode } = await (
    await api.post('/auth/forgot-password', { phone: '01012345678' })
  ).json();
  assert.equal(
    (
      await api.post('/auth/reset-password', {
        phone: '01012345678',
        code: devCode,
        newPassword: 'thirdsecret1'
      })
    ).status,
    200
  );
  assert.equal((await api.get('/profile', undefined, login.token)).status, 401);
});

test('request pagination crosses urgency groups without omissions or duplicates', async (t) => {
  const api = await start();
  t.after(() => api.server.close());
  const { token } = await makeUser(api, '01012345678');
  const district = await firstDistrict(api, 'EG13');
  const ids = [];
  for (const urgency of [
    'within_24h',
    'critical',
    'within_24h',
    'critical',
    'within_24h'
  ]) {
    const response = await api.post(
      '/requests',
      requestBody(district, { urgency }),
      token
    );
    assert.equal(response.status, 201);
    ids.push((await response.json()).id);
  }
  const seen = [];
  let before;
  do {
    const response = await api.get(
      '/requests?limit=2' + (before ? '&before=' + before : ''),
      undefined,
      token
    );
    assert.equal(response.status, 200);
    const page = await response.json();
    seen.push(...page.items.map((item: { id: number }) => item.id));
    before = page.nextBefore;
    assert.ok(seen.length <= ids.length);
  } while (before);
  assert.deepEqual(seen, [ids[3], ids[1], ids[4], ids[2], ids[0]]);
});

test('rate limit cannot be bypassed by changing phone formatting or number', async (t) => {
  const app = express();
  app.post(
    '/limit',
    express.json(),
    rateLimit({ windowMs: 60000, max: 2 }),
    (_req, res) => {
      res.sendStatus(204);
    }
  );
  const server = app.listen(0);
  t.after(() => server.close());
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const url =
    'http://127.0.0.1:' + (server.address() as AddressInfo).port + '/limit';
  const statuses: number[] = [];
  for (const phone of ['01012345678', '+201012345678', '01112345678']) {
    statuses.push(
      (
        await fetch(url, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ phone })
        })
      ).status
    );
  }
  assert.deepEqual(statuses, [204, 204, 429]);
});

test('admin access, search, stats and private user fields', async (t) => {
  const previous = process.env.ADMIN_USER_IDS;
  const api = await start();
  t.after(() => {
    api.server.close();
    if (previous === undefined) delete process.env.ADMIN_USER_IDS;
    else process.env.ADMIN_USER_IDS = previous;
  });
  const owner = await makeUser(api, '01012345678');
  const member = await makeUser(api, '01112345678');
  process.env.ADMIN_USER_IDS = String(owner.user.id);
  const contentPath = '/admin/api/content/about';
  assert.equal((await api.get(contentPath)).status, 401);
  assert.equal((await api.get(contentPath, undefined, member.token)).status, 403);
  const originalContent = await (await api.get(contentPath, undefined, owner.token)).json();
  const updatedContent = { ...originalContent.document, title: { ar: 'عنوان جديد', en: 'Updated title' } };
  assert.equal((await api.put(contentPath, updatedContent, member.token)).status, 403);
  assert.equal((await api.put(contentPath, { ...updatedContent, sections: [] }, owner.token)).status, 400);
  assert.equal((await api.put(contentPath, updatedContent, owner.token)).status, 200);
  const published = await (await api.get('/content/about?lang=en')).json();
  assert.equal(published.title, 'Updated title');
  assert.equal((await (await api.get('/content/about?lang=ar')).json()).title, 'عنوان جديد');
  assert.equal((await (await api.get(contentPath, undefined, owner.token)).json()).document.title.en, 'Updated title');
  assert.equal((await api.get('/content/faq')).status, 200);
  assert.equal((await api.put('/admin/api/content/missing', updatedContent, owner.token)).status, 404);
  await migrate(api.pool, () => {});
  assert.equal((await (await api.get('/content/about?lang=en')).json()).title, 'Updated title');
  assert.equal((await api.get('/admin/api/users')).status, 401);
  assert.equal(
    (await api.get('/admin/api/users', undefined, member.token)).status,
    403
  );
  assert.equal(
    (
      await api.post('/admin/api/login', {
        phone: member.user.phone,
        password: 'secret123'
      })
    ).status,
    401
  );
  const login = await api.post('/admin/api/login', {
    phone: owner.user.phone,
    password: 'secret123'
  });
  assert.equal(login.status, 200);
  const { token } = await login.json();
  const users = await (
    await api.get('/admin/api/users?search=011', undefined, token)
  ).json();
  assert.equal(users.items.length, 1);
  assert.equal(users.items[0].phone, member.user.phone);
  assert.equal(users.items[0].password_hash, undefined);
  assert.equal(users.items[0].fcm_token, undefined);
  assert.equal(
    (await api.get('/admin/api/users?before=invalid', undefined, token)).status,
    400
  );
  const stats = await (
    await api.get('/admin/api/stats', undefined, token)
  ).json();
  assert.deepEqual(stats, { users: 2, open: 0, fulfilled: 0, posts: 0 });
  const d = await firstDistrict(api, 'EG13');
  await api.post('/requests', requestBody(d), member.token);
  const requests = await (
    await api.get('/admin/api/requests', undefined, token)
  ).json();
  assert.equal(requests.items.length, 1);
  const active = requests.items[0];
  const expired = await (
    await api.post('/requests', requestBody(d), member.token)
  ).json();
  await api.pool.query('UPDATE posts SET deadline = $1 WHERE id = $2', [
    new Date(Date.now() - 60000),
    expired.id
  ]);
  const completed = await (
    await api.post('/requests', requestBody(d), member.token)
  ).json();
  await api.patch(
    '/requests/' + completed.id,
    { status: 'fulfilled' },
    member.token
  );
  const cancelled = await (
    await api.post('/requests', requestBody(d), member.token)
  ).json();
  await api.patch(
    '/requests/' + cancelled.id,
    { status: 'cancelled' },
    member.token
  );
  for (const [status, expected] of [
    ['open', active.id],
    ['expired', expired.id],
    ['fulfilled', completed.id],
    ['cancelled', cancelled.id]
  ]) {
    const filtered = await (
      await api.get(
        '/admin/api/requests?status=' + status + '&search=Ahmed',
        undefined,
        token
      )
    ).json();
    assert.deepEqual(
      filtered.items.map((row: { id: number }) => row.id),
      [expected]
    );
  }
  assert.equal(
    (
      await (
        await api.get('/admin/api/requests?status=all', undefined, token)
      ).json()
    ).items.length,
    4
  );
  assert.equal(
    (await api.get('/admin/api/requests?status=invalid', undefined, token))
      .status,
    400
  );
  await api.post('/posts', { text: 'community-test' }, member.token);
  const posts = await (
    await api.get('/admin/api/posts?search=community', undefined, token)
  ).json();
  assert.equal(posts.items.length, 1);
  // Revoking admin access takes effect even for an existing signed token.
  process.env.ADMIN_USER_IDS = '';
  assert.equal(
    (await api.get('/admin/api/users', undefined, token)).status,
    403
  );
  const page = await api.get('/admin/');
  assert.equal(page.status, 200);
  assert.ok(
    page.headers
      .get('content-security-policy')!
      .includes("frame-ancestors 'none'")
  );
});

test('migrations are additive and safe to run again on a database that already has data', async (t) => {
  const pool = await makePool();
  t.after(() => process.env.TEST_DATABASE_URL && pool.end());
  await pool.query(
    "INSERT INTO users (name, phone, password_hash, blood_type) VALUES ('قديم', '01012345678', 'x:y', 'A+')"
  );
  const first = await migrate(pool, () => {});
  assert.deepEqual(first, [
    '001_reactions_reports_notifications.sql',
    '001_token_version.sql',
    '002_hospitals.sql',
    '003_followups.sql',
    '004_notification_params.sql',
    '005_content_documents.sql',
    '006_request_districts.sql',
    '007_donation_cases.sql',
    '008_donation_transfer_type.sql',
    '010_donation_receipts.sql',
    '011_app_config.sql',
    '012_app_config_platforms.sql',
    '013_locations.sql',
    '014_ticker_privacy.sql',
    '015_ticker_settings.sql',
    '016_ticker_posts_source.sql',
    '017_contact_messages.sql',
    '018_user_avatar.sql',
    '019_contact_read_status.sql'
  ]);
  assert.deepEqual(await migrate(pool, () => {}), []);
  assert.equal(
    (await pool.query('SELECT count(*) AS n FROM users')).rows[0]!.n,
    1
  );
});

test('normal posts: like, dislike, switch, clear, only on normal posts', async (t) => {
  const api = await start();
  t.after(() => api.close());
  const d = await firstDistrict(api, 'EG13');
  const a = await makeUser(api, '01012345678');
  const b = await makeUser(api, '01112345678');
  const c = await makeUser(api, '01212345678');
  const p = await (
    await api.post('/posts', { text: 'مين يعرف مكان تبرع قريب؟' }, a.token)
  ).json();
  assert.deepEqual(
    [p.likes, p.dislikes, p.myReaction, p.isMine],
    [0, 0, null, true]
  );

  let r = await (
    await api.put('/posts/' + p.id + '/reaction', { reaction: 'like' }, b.token)
  ).json();
  assert.deepEqual([r.likes, r.dislikes, r.myReaction], [1, 0, 'like']);
  r = await (
    await api.put(
      '/posts/' + p.id + '/reaction',
      { reaction: 'dislike' },
      c.token
    )
  ).json();
  assert.deepEqual([r.likes, r.dislikes, r.myReaction], [1, 1, 'dislike']);
  r = await (
    await api.put(
      '/posts/' + p.id + '/reaction',
      { reaction: 'dislike' },
      b.token
    )
  ).json();
  assert.deepEqual([r.likes, r.dislikes, r.myReaction], [0, 2, 'dislike']);
  r = await (
    await api.put('/posts/' + p.id + '/reaction', { reaction: null }, b.token)
  ).json();
  assert.deepEqual([r.likes, r.dislikes, r.myReaction], [0, 1, null]);

  const list = await (await api.get('/posts', undefined, c.token)).json();
  assert.deepEqual(
    [list.items[0].dislikes, list.items[0].myReaction, list.items[0].isMine],
    [1, 'dislike', false]
  );
  assert.equal(
    (
      await api.put(
        '/posts/' + p.id + '/reaction',
        { reaction: 'love' },
        b.token
      )
    ).status,
    400
  );
  assert.equal(
    (await api.put('/posts/' + p.id + '/reaction', { reaction: 'like' }))
      .status,
    401
  );
  assert.equal(
    (await api.put('/posts/999/reaction', { reaction: 'like' }, b.token))
      .status,
    404
  );
  const req = await (
    await api.post('/requests', requestBody(d), a.token)
  ).json();
  assert.equal(
    (
      await api.put(
        '/posts/' + req.id + '/reaction',
        { reaction: 'like' },
        b.token
      )
    ).status,
    404
  );
  // الحذف بيمسح التفاعلات
  assert.equal(
    (await api.del('/posts/' + p.id, undefined, a.token)).status,
    200
  );
  assert.equal(
    (await api.pool.query('SELECT count(*) AS n FROM post_reactions')).rows[0]!
      .n,
    0
  );
});

test('reports: hide for the reporter, no self-report, one per user, valid reason', async (t) => {
  const api = await start();
  t.after(() => api.close());
  const d = await firstDistrict(api, 'EG13');
  const a = await makeUser(api, '01012345678');
  const b = await makeUser(api, '01112345678');
  const c = await makeUser(api, '01212345678');
  const req = await (
    await api.post('/requests', requestBody(d), a.token)
  ).json();
  const post = await (
    await api.post('/posts', { text: 'منشور مخالف' }, a.token)
  ).json();

  assert.equal(
    (
      await api.post(
        '/requests/' + req.id + '/report',
        { reason: 'fake' },
        a.token
      )
    ).status,
    400
  );
  assert.equal(
    (
      await api.post(
        '/requests/' + req.id + '/report',
        { reason: 'nope' },
        b.token
      )
    ).status,
    400
  );
  assert.equal(
    (
      await api.post(
        '/requests/' + req.id + '/report',
        { reason: 'fake', details: 'x'.repeat(501) },
        b.token
      )
    ).status,
    400
  );
  assert.equal(
    (
      await api.post(
        '/requests/' + req.id + '/report',
        { reason: 'fake', details: 'رقم المستشفى غلط' },
        b.token
      )
    ).status,
    201
  );
  assert.equal(
    (
      await api.post(
        '/requests/' + req.id + '/report',
        { reason: 'spam' },
        b.token
      )
    ).status,
    200
  );
  assert.equal(
    (
      await api.post(
        '/posts/' + post.id + '/report',
        { reason: 'abusive' },
        b.token
      )
    ).status,
    201
  );
  assert.equal(
    (await api.post('/posts/999/report', { reason: 'spam' }, b.token)).status,
    404
  );
  assert.equal(
    (await api.pool.query('SELECT count(*) AS n FROM reports')).rows[0]!.n,
    2
  );

  assert.equal(
    (await (await api.get('/requests', undefined, b.token)).json()).items
      .length,
    0
  );
  assert.equal(
    (await (await api.get('/posts', undefined, b.token)).json()).items.length,
    0
  );
  // باقي الناس لسه بيشوفوه، وصاحبه كمان
  assert.equal(
    (await (await api.get('/requests', undefined, c.token)).json()).items
      .length,
    1
  );
  assert.equal(
    (await (await api.get('/posts', undefined, c.token)).json()).items.length,
    1
  );
  assert.equal(
    (await (await api.get('/requests/mine', undefined, a.token)).json()).items
      .length,
    1
  );
});

test('notifications: new request in my governorate, pledge, status; inbox; FCM mock; dead token cleared', async (t) => {
  const sent: { tokens: string[]; msg: PushMessage }[] = [];
  const push: PushSender = {
    send: async (tokens, msg) => {
      sent.push({ tokens, msg });
      return tokens.filter((x) => x === 'dead-token');
    }
  };
  const api = await start({ push });
  t.after(() => api.close());
  const d = await firstDistrict(api, 'EG13');
  const author = await makeUser(api, '01012345678', { name: 'صاحب الطلب' });
  const near = await makeUser(api, '01112345678', {
    name: 'قريب',
    bloodType: 'B-',
    governorateId: 'EG13',
    districtId: d
  });
  const wrongType = await makeUser(api, '01012345679', {
    name: 'فصيلة تانية',
    bloodType: 'A+',
    governorateId: 'EG13',
    districtId: d
  });
  const far = await makeUser(api, '01212345678', {
    name: 'بعيد',
    bloodType: 'B-',
    governorateId: 'EG01',
    districtId: await firstDistrict(api, 'EG01')
  });
  const off = await makeUser(api, '01512345678', {
    name: 'مش متاح',
    bloodType: 'B-',
    governorateId: 'EG13',
    districtId: d
  });
  const dead = await makeUser(api, '01099999999', {
    name: 'توكن ميت',
    bloodType: 'B-',
    governorateId: 'EG13',
    districtId: d
  });
  await api.patch('/fcm-token', { fcmToken: 'token-near' }, near.token);
  await api.patch('/fcm-token', { fcmToken: 'token-far' }, far.token);
  await api.patch('/fcm-token', { fcmToken: 'dead-token' }, dead.token);
  await api.patch(
    '/profile',
    { isAvailable: false, fcmToken: 'token-off' },
    off.token
  );
  await api.patch('/fcm-token', { fcmToken: 'token-author' }, author.token);

  const r = await (
    await api.post('/requests', requestBody(d), author.token)
  ).json();
  await api.app.locals.settle();
  const inbox = async (u: { token: string }) =>
    (await api.get('/notifications', undefined, u.token)).json();
  const n = await inbox(near);
  assert.equal(n.items.length, 1);
  assert.equal(n.items[0].type, 'new_request');
  assert.equal(n.items[0].postId, r.id);
  assert.equal(n.unreadCount, 1);
  assert.equal((await inbox(far)).items.length, 0);
  assert.equal((await inbox(wrongType)).items.length, 0);
  assert.equal((await inbox(off)).items.length, 0);
  assert.equal((await inbox(author)).items.length, 0);
  assert.deepEqual(sent[0]!.tokens.sort(), ['dead-token', 'token-near']);
  assert.ok(sent[0]!.msg.title.includes('B-'));
  assert.equal(
    (
      await api.pool.query(
        "SELECT fcm_token FROM users WHERE phone = '01099999999'"
      )
    ).rows[0]!.fcm_token,
    null
  );

  // الباك مبيبعتش رقم التواصل في الإشعار
  assert.ok(!JSON.stringify(sent).includes('01099998888'));

  await api.post('/requests/' + r.id + '/pledge', {}, near.token);
  await api.app.locals.settle();
  const a1 = await inbox(author);
  assert.equal(a1.items[0].type, 'pledge');
  assert.ok(a1.items[0].body.includes('قريب'));
  assert.deepEqual(sent.at(-1)!.tokens, ['token-author']);

  await api.patch(
    '/requests/' + r.id + '/pledge',
    { status: 'donated' },
    near.token
  );
  await api.patch('/requests/' + r.id, { status: 'fulfilled' }, author.token);
  await api.app.locals.settle();
  assert.equal((await inbox(author)).items[0].type, 'pledge_update');
  // اللي سجّل إنه تبرع مبقاش "في الطريق" فمفيش إشعار قفل ليه
  assert.equal(
    (await inbox(near)).items.filter(
      (x: { type: string }) => x.type === 'request_status'
    ).length,
    0
  );

  const r2 = await (
    await api.post(
      '/requests',
      requestBody(d, { urgency: 'within_24h' }),
      author.token
    )
  ).json();
  await api.post('/requests/' + r2.id + '/pledge', {}, near.token);
  await api.patch('/requests/' + r2.id, { status: 'cancelled' }, author.token);
  await api.app.locals.settle();
  const n2 = await inbox(near);
  assert.equal(n2.items[0].type, 'request_status');
  assert.equal(n2.items[0].postId, r2.id);

  // قراءة
  assert.equal(
    (await api.post('/notifications/read', {}, near.token)).status,
    400
  );
  assert.equal(
    (
      await api.post(
        '/notifications/read',
        { ids: [n2.items[0].id] },
        near.token
      )
    ).status,
    200
  );
  assert.equal((await inbox(near)).unreadCount, n2.unreadCount - 1);
  await api.post('/notifications/read', { all: true }, near.token);
  assert.equal((await inbox(near)).unreadCount, 0);
  assert.equal((await inbox(far)).unreadCount, 0);
  assert.equal(
    (await (await api.get('/profile', undefined, author.token)).json())
      .unreadNotifications > 0,
    true
  );

  // نفس الجهاز مينفعش يفضل مربوط بحسابين
  await api.patch('/fcm-token', { fcmToken: 'token-near' }, far.token);
  assert.equal(
    (
      await api.pool.query(
        "SELECT fcm_token FROM users WHERE phone = '01112345678'"
      )
    ).rows[0]!.fcm_token,
    null
  );
});

test('notification failures never fail the request', async (t) => {
  const push = {
    send: async () => {
      throw new Error('fcm down');
    }
  };
  const api = await start({ push });
  t.after(() => api.close());
  const d = await firstDistrict(api, 'EG13');
  const a = await makeUser(api, '01012345678');
  const b = await makeUser(api, '01112345678', {
    bloodType: 'B-',
    governorateId: 'EG13',
    districtId: d
  });
  await api.patch('/fcm-token', { fcmToken: 't' }, b.token);
  assert.equal(
    (await api.post('/requests', requestBody(d), a.token)).status,
    201
  );
  await api.app.locals.settle();
  assert.equal(
    (await (await api.get('/notifications', undefined, b.token)).json())
      .items.length,
    1
  );
});

test('feed pagination: critical first, cursor never skips or repeats', async (t) => {
  const api = await start();
  t.after(() => api.close());
  const d = await firstDistrict(api, 'EG13');
  const a = await makeUser(api, '01012345678');
  const b = await makeUser(api, '01112345678');
  const made = [];
  for (let i = 0; i < 9; i++) {
    const urgency = i % 3 === 0 ? 'critical' : 'within_24h';
    made.push(
      (
        await (
          await api.post('/requests', requestBody(d, { urgency }), a.token)
        ).json()
      ).id
    );
  }
  const seen = [];
  let cursor;
  let pages = 0;
  do {
    const res = await (
      await api.get(
        '/requests?limit=2' + (cursor ? '&cursor=' + cursor : ''),
        undefined,
        b.token
      )
    ).json();
    seen.push(...res.items.map((x: { id: number }) => x.id));
    cursor = res.nextCursor;
    pages++;
  } while (cursor && pages < 10);
  assert.equal(new Set(seen).size, 9);
  assert.deepEqual(
    [...seen].sort((x, y) => x - y),
    made
  );
  const all = await (await api.get('/requests', undefined, b.token)).json();
  assert.deepEqual(
    seen,
    all.items.map((x: { id: number }) => x.id)
  );
  assert.equal(all.nextCursor, null);
  assert.equal(
    (await api.get('/requests?cursor=abc', undefined, b.token)).status,
    400
  );
});

test('password reset: capped per phone per hour (SMS costs money and can be abused)', async (t) => {
  const api = await start();
  t.after(() => api.close());
  await makeUser(api, '01012345678');
  for (let i = 0; i < 5; i++)
    await api.post('/auth/forgot-password', { phone: '01012345678' });
  assert.equal(
    (await api.pool.query('SELECT count(*) AS n FROM password_resets')).rows[0]!
      .n,
    3
  );
});

test('sms provider: twilio request shape, unknown provider and missing config fail', async () => {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetchImpl: typeof fetch = async (url, init) => {
    calls.push({ url: String(url), init: init || {} });
    return new Response(null, { status: 201 });
  };
  const env = {
    SMS_PROVIDER: 'twilio',
    TWILIO_ACCOUNT_SID: 'AC1',
    TWILIO_AUTH_TOKEN: 'tok',
    TWILIO_FROM: 'Noqtat'
  };
  await sendSms('01012345678', 'كود 123456', env, fetchImpl);
  assert.equal(
    calls[0]!.url,
    'https://api.twilio.com/2010-04-01/Accounts/AC1/Messages.json'
  );
  const form = new URLSearchParams(String(calls[0]!.init.body));
  assert.equal(form.get('To'), '+201012345678');
  assert.equal(form.get('From'), 'Noqtat');
  assert.equal(form.get('Body'), 'كود 123456');
  assert.ok(
    new Headers(calls[0]!.init.headers)
      .get('authorization')!
      .startsWith('Basic ')
  );
  await assert.rejects(() =>
    sendSms('01012345678', 'x', { SMS_PROVIDER: 'twilio' }, fetchImpl)
  );
  await assert.rejects(() =>
    sendSms('01012345678', 'x', { SMS_PROVIDER: 'nope' }, fetchImpl)
  );
  await assert.rejects(() =>
    sendSms('01012345678', 'x', { NODE_ENV: 'production' }, fetchImpl)
  );
  await assert.rejects(() =>
    sendSms(
      '01012345678',
      'x',
      env,
      async () => new Response(null, { status: 401 })
    )
  );
});

test('account deletion also clears reactions, reports and notifications', async (t) => {
  const api = await start();
  t.after(() => api.close());
  const d = await firstDistrict(api, 'EG13');
  const a = await makeUser(api, '01012345678');
  const b = await makeUser(api, '01112345678', {
    governorateId: 'EG13',
    districtId: d
  });
  const p = await (await api.post('/posts', { text: 'x' }, a.token)).json();
  await api.put('/posts/' + p.id + '/reaction', { reaction: 'like' }, b.token);
  await api.post('/posts/' + p.id + '/report', { reason: 'spam' }, b.token);
  await api.post('/requests', requestBody(d), a.token);
  await api.app.locals.settle();
  assert.equal((await api.del('/profile', undefined, a.token)).status, 200);
  for (const table of ['post_reactions', 'reports', 'notifications']) {
    assert.equal(
      (await api.pool.query('SELECT count(*) AS n FROM ' + table)).rows[0]!.n,
      0,
      table
    );
  }
  assert.equal((await api.get('/profile', undefined, b.token)).status, 200);
  assert.equal((await api.del('/profile', undefined, b.token)).status, 200);
});

test('my requests: all includes every status and only the authenticated author', async (t) => {
  const api = await start();
  t.after(() => api.close());
  const district = await firstDistrict(api, 'EG13');
  const owner = await makeUser(api, '01012345678');
  const other = await makeUser(api, '01112345678');
  const ids: number[] = [];
  for (const status of ['open', 'fulfilled', 'cancelled', 'expired']) {
    const response = await api.post(
      '/requests',
      requestBody(district),
      owner.token
    );
    assert.equal(response.status, 201);
    const row = await response.json();
    ids.push(row.id);
    if (status === 'expired')
      await api.pool.query('UPDATE posts SET deadline = $1 WHERE id = $2', [
        new Date(Date.now() - 60000),
        row.id
      ]);
    else if (status !== 'open')
      assert.equal(
        (await api.patch('/requests/' + row.id, { status }, owner.token))
          .status,
        200
      );
  }
  await api.post('/requests', requestBody(district), other.token);
  const response = await api.get(
    '/requests/mine?tab=all',
    undefined,
    owner.token
  );
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.deepEqual(
    data.items.map((row: { id: number }) => row.id),
    [...ids].reverse()
  );
  assert.deepEqual(
    data.items.map((row: { status: string }) => row.status),
    ['expired', 'cancelled', 'fulfilled', 'open']
  );
  const active = await (
    await api.get('/requests/mine', undefined, owner.token)
  ).json();
  assert.deepEqual(
    active.items.map((row: { id: number }) => row.id),
    [ids[0]]
  );
  assert.equal(
    (await api.get('/requests/mine?tab=unknown', undefined, owner.token))
      .status,
    400
  );
});

test('post editing: owner only, validated text, reactions preserved', async (t) => {
  const api = await start();
  t.after(() => api.close());
  const owner = await makeUser(api, '01012345678');
  const other = await makeUser(api, '01112345678');
  const post = await (
    await api.post('/posts', { text: 'original' }, owner.token)
  ).json();
  await api.put(
    '/posts/' + post.id + '/reaction',
    { reaction: 'like' },
    other.token
  );
  assert.equal(
    (await api.patch('/posts/' + post.id, { text: 'blocked' }, other.token))
      .status,
    403
  );
  assert.equal(
    (await api.patch('/posts/' + post.id, { text: 'blocked' })).status,
    401
  );
  for (const body of [
    {},
    { text: '' },
    { text: '  ' },
    { text: 'x'.repeat(1001) },
    { text: 12 }
  ]) {
    assert.equal(
      (await api.patch('/posts/' + post.id, body, owner.token)).status,
      400
    );
  }
  const response = await api.patch(
    '/posts/' + post.id,
    { text: '  edited  ', authorId: other.user.id },
    owner.token
  );
  assert.equal(response.status, 200);
  const edited = await response.json();
  assert.equal(edited.text, 'edited');
  assert.equal(edited.authorId, owner.user.id);
  assert.equal(edited.likes, 1);
  assert.equal(edited.createdAt, post.createdAt);
  assert.deepEqual(Object.keys(edited).sort(), Object.keys(post).sort());
  assert.equal(
    (await (await api.get('/posts/' + post.id, undefined, other.token)).json())
      .myReaction,
    'like'
  );
  assert.equal(
    (await api.patch('/posts/invalid', { text: 'edit' }, owner.token)).status,
    404
  );
  assert.equal(
    (await api.patch('/posts/999999', { text: 'edit' }, owner.token)).status,
    404
  );
  const district = await firstDistrict(api, 'EG13');
  const request = await (
    await api.post('/requests', requestBody(district), owner.token)
  ).json();
  assert.equal(
    (await api.patch('/posts/' + request.id, { text: 'edit' }, owner.token))
      .status,
    404
  );
});

test('hospital directory: listing, linking to requests, old requests stay valid', async (t) => {
  const api = await start();
  t.after(() => api.close());
  const { token } = await makeUser(api, '010 1234 5678');
  const district = await firstDistrict(api, 'EG13');
  // الدليل فاضي لحد ما حد يستورد ملف متراجع
  const empty = await api.get(
    '/hospitals?governorateId=EG13',
    undefined,
    token
  );
  assert.equal(empty.status, 200);
  assert.deepEqual(await empty.json(), []);
  assert.equal((await api.get('/hospitals?governorateId=EG13')).status, 401);
  assert.equal(
    (await api.get('/hospitals?governorateId=NOPE', undefined, token)).status,
    400
  );
  assert.equal((await api.get('/hospitals', undefined, token)).status, 400);

  await assert.rejects(
    importHospitals(
      api.pool,
      [
        {
          nameAr: 'خارج مصر',
          governorateId: 'EG13',
          latitude: 10,
          longitude: 10,
          source: 'test'
        }
      ],
      () => {}
    ),
    /outside Egypt/
  );
  await importHospitals(
    api.pool,
    [
      {
        nameAr: 'مستشفى تجريبي',
        governorateId: 'EG13',
        districtId: district,
        latitude: 31.04,
        longitude: 31.38,
        source: 'test',
        sourceRef: 'n1'
      },
      {
        nameAr: 'مستشفى القاهرة',
        governorateId: 'EG01',
        latitude: 30.04,
        longitude: 31.23,
        source: 'OpenStreetMap contributors (ODbL) test',
        sourceRef: 'n2',
        verifiedAt: '2026-11-24T00:00:00Z'
      }
    ],
    () => {}
  );
  const list = await (
    await api.get('/hospitals?governorateId=EG13', undefined, token)
  ).json();
  assert.equal(list.length, 1);
  assert.equal(list[0].name, 'مستشفى تجريبي');
  assert.equal(list[0].isVerified, false);
  assert.equal(list[0].dataCredit, null);
  const cairo = await (
    await api.get('/hospitals?governorateId=EG01', undefined, token)
  ).json();
  assert.equal(cairo[0].isVerified, true);
  assert.equal(cairo[0].dataCredit, 'openstreetmap');

  // طلب قديم بالاسم بس
  const old = await api.post('/requests', requestBody(district), token);
  assert.equal(old.status, 201);
  const oldBody = await old.json();
  assert.equal(oldBody.hospitalId, null);
  assert.equal(oldBody.hospitalLocation, null);
  assert.equal(oldBody.hospitalName, 'مستشفى الجامعة');

  // طلب مربوط بالدليل (الاسم يتاخد من الدليل)
  const linked = await api.post(
    '/requests',
    requestBody(district, { hospitalName: undefined, hospitalId: list[0].id }),
    token
  );
  assert.equal(linked.status, 201);
  const linkedBody = await linked.json();
  assert.equal(linkedBody.hospitalId, list[0].id);
  assert.equal(linkedBody.hospitalName, 'مستشفى تجريبي');
  assert.equal(linkedBody.hospitalLocation.latitude, 31.04);
  assert.equal(linkedBody.hospitalLocation.isVerified, false);
  assert.equal(linkedBody.hospitalLocation.dataCredit, null);

  // لازم اسم أو مستشفى
  assert.equal(
    (
      await api.post(
        '/requests',
        requestBody(district, { hospitalName: undefined }),
        token
      )
    ).status,
    400
  );
  // مستشفى مش موجودة، أو في محافظة تانية
  assert.equal(
    (
      await api.post(
        '/requests',
        requestBody(district, { hospitalId: 9999 }),
        token
      )
    ).status,
    400
  );
  assert.equal(
    (
      await api.post(
        '/requests',
        requestBody(district, { hospitalId: cairo[0].id }),
        token
      )
    ).status,
    400
  );
  // تعديل: كتابة اسم تاني تفك الربط
  const edited = await api.patch(
    '/requests/' + linkedBody.id,
    { hospitalName: 'مستشفى تانية' },
    token
  );
  assert.equal(edited.status, 200);
  const editedBody = await edited.json();
  assert.equal(editedBody.hospitalId, null);
  assert.equal(editedBody.hospitalLocation, null);
  assert.equal(editedBody.hospitalName, 'مستشفى تانية');
  // ربط الطلب القديم بمستشفى من الدليل
  const relinked = await api.patch(
    '/requests/' + oldBody.id,
    { hospitalId: list[0].id },
    token
  );
  assert.equal(relinked.status, 200);
  assert.equal((await relinked.json()).hospitalLocation.longitude, 31.38);
});

test('donor alerts: district targeting, governorate fallback, exclusions and unique tokens', async (t) => {
  const sent: { tokens: string[]; message: PushMessage }[] = [];
  const api = await start({ push: { send: async (tokens, message) => {
    sent.push({ tokens, message }); return [];
  } } });
  t.after(() => api.close());
  const districts = (
    await (await api.get('/locations/governorates/EG13/districts')).json()
  ).map((x: { id: string }) => x.id);
  const author = await makeUser(api, '01012345678');
  const sameDistrict = await makeUser(api, '01112345678', {
    bloodType: 'B-',
    governorateId: 'EG13',
    districtId: districts[0]
  });
  const otherDistrict = await makeUser(api, '01212345678', {
    bloodType: 'B-',
    governorateId: 'EG13',
    districtId: districts[1]
  });
  const compatible = await makeUser(api, '01512345678', {
    bloodType: 'O-',
    governorateId: 'EG13',
    districtId: districts[0]
  });
  // نفس الفصيلة لكن آخر تبرع من يومين: مفيش حكم طبي، اليوزر هو اللي بيحدد إنه متاح
  const recent = await makeUser(api, '01012345679', {
    bloodType: 'B-',
    governorateId: 'EG13',
    districtId: districts[0]
  });
  await api.pool.query(
    "UPDATE users SET last_donation_at = now() - interval '2 days' WHERE phone = '01012345679'"
  );
  await api.pool.query("UPDATE users SET fcm_token='shared-token' WHERE id IN ($1,$2)", [sameDistrict.user.id, recent.user.id]);
  await api.pool.query("UPDATE users SET fcm_token='other-token' WHERE id=$1", [otherDistrict.user.id]);
  const muted = await makeUser(api, '01112345679', { bloodType: 'B-', governorateId: 'EG13', districtId: districts[0] });
  const unavailable = await makeUser(api, '01212345679', { bloodType: 'B-', governorateId: 'EG13', districtId: districts[0] });
  await api.pool.query("UPDATE users SET notifications_enabled=false, fcm_token='muted' WHERE id=$1", [muted.user.id]);
  await api.pool.query("UPDATE users SET is_available=false, fcm_token='unavailable' WHERE id=$1", [unavailable.user.id]);
  await api.pool.query("UPDATE users SET blood_type='B-', governorate_id='EG13', district_id=$1, fcm_token='author' WHERE id=$2", [districts[0], author.user.id]);
  const created = await api.post('/requests', requestBody(districts[0]), author.token);
  assert.equal(created.status, 201);
  const request = await created.json();
  await api.app.locals.settle();
  const inbox = async (u: { token: string }) =>
    (await api.get('/notifications', undefined, u.token)).json();
  const hit = await inbox(sameDistrict);
  assert.equal(hit.items.length, 1);
  assert.ok(hit.items[0].title.includes('B-'));
  assert.ok(hit.items[0].title.startsWith('عاجل'));
  assert.equal((await inbox(otherDistrict)).items.length, 0);
  assert.equal((await inbox(recent)).items.length, 1);
  assert.equal((await inbox(compatible)).items.length, 0);
  assert.equal((await inbox(author)).items.length, 0);
  assert.equal((await inbox(muted)).items.length, 0);
  assert.equal((await inbox(unavailable)).items.length, 0);
  assert.deepEqual(sent[0]!.tokens, ['shared-token']);
  assert.deepEqual(sent[0]!.message.data, { type: 'new_request', postId: request.id });
  for (const districtId of [null, undefined]) {
    const body: Record<string, unknown> = requestBody(districts[0]);
    if (districtId === undefined) delete body.districtId;
    else body.districtId = districtId;
    assert.equal((await api.post('/requests', body, author.token)).status, 201);
    await api.app.locals.settle();
  }
  assert.equal((await inbox(otherDistrict)).items.length, 2);
  assert.equal(sent.length, 3);
  assert.deepEqual(sent[1]!.tokens.sort(), ['other-token', 'shared-token']);
  assert.deepEqual(sent[2]!.tokens.sort(), ['other-token', 'shared-token']);
});

test('donor reports never change the count; only the requester sets it by hand', async (t) => {
  const api = await start();
  t.after(() => api.close());
  const d = await firstDistrict(api, 'EG13');
  const author = await makeUser(api, '01012345678');
  const stranger = await makeUser(api, '01112345678');
  const d1 = await makeUser(api, '01212345678', { bloodType: 'B-' });
  const d2 = await makeUser(api, '01512345678', { bloodType: 'B-' });
  const r = await (
    await api.post('/requests', requestBody(d, { bagsNeeded: 2 }), author.token)
  ).json();
  const id = r.id;
  const get = async () =>
    (await api.get('/requests/' + id, undefined, author.token)).json();
  await api.post('/requests/' + id + '/pledge', {}, d1.token);
  await api.post('/requests/' + id + '/pledge', {}, d2.token);
  await api.patch(
    '/requests/' + id + '/pledge',
    { status: 'donated' },
    d1.token
  );

  // "هتبرع" و"اتبرعت" إقرارات بس: الرقم مبيتحركش
  let cur = await get();
  assert.equal(cur.onTheWayCount, 1);
  assert.equal(cur.selfReportedDonatedCount, 1);
  assert.equal(cur.confirmedDonatedCount, undefined);
  assert.equal(cur.bagsCollected, 0);

  // مفيش مسار تأكيد لكل متبرع
  assert.equal(
    (
      await api.post(
        '/requests/' + id + '/pledges/' + d1.user.id + '/confirm',
        { countMode: 'add' },
        author.token
      )
    ).status,
    404
  );
  const pledges = await (
    await api.get('/requests/' + id + '/pledges', undefined, author.token)
  ).json();
  assert.equal(pledges.length, 2);
  assert.equal(pledges[0].confirmed, undefined);

  // صاحب الطلب بس هو اللي بيعدّل الرقم، بين 0 والمطلوب
  assert.equal(
    (await api.patch('/requests/' + id, { bagsCollected: 1 }, stranger.token))
      .status,
    403
  );
  assert.equal(
    (await api.patch('/requests/' + id, { bagsCollected: 1 }, author.token))
      .status,
    200
  );
  assert.equal((await get()).bagsCollected, 1);
  assert.equal(
    (await api.patch('/requests/' + id, { bagsCollected: 3 }, author.token))
      .status,
    400
  );
  assert.equal(
    (await api.patch('/requests/' + id, { bagsCollected: -1 }, author.token))
      .status,
    400
  );
  assert.equal((await get()).bagsCollected, 1);
  // متبرع تاني يسجّل إقرار: الرقم لسه 1، والقفل بإيد صاحب الطلب
  await api.patch(
    '/requests/' + id + '/pledge',
    { status: 'donated' },
    d2.token
  );
  cur = await get();
  assert.equal(cur.bagsCollected, 1);
  assert.equal(cur.selfReportedDonatedCount, 2);
  assert.equal(
    (await api.patch('/requests/' + id, { bagsCollected: 2 }, author.token))
      .status,
    200
  );
  cur = await get();
  assert.equal(cur.bagsCollected, 2);
  assert.equal(cur.status, 'open');
  // سجل تبرعات المتبرع إقرار منه بس
  const mine = await (
    await api.get('/profile/donations', undefined, d1.token)
  ).json();
  assert.equal(mine[0].selfReported, true);
});

test('requester follow-up reminders: right trigger, once per day, capped, closed requests skipped', async (t) => {
  const api = await start();
  t.after(() => api.close());
  const run = (at: Date) =>
    (api.app.locals.runFollowups as (n: Date) => Promise<number>)(at);
  const d = await firstDistrict(api, 'EG13');
  const author = await makeUser(api, '01012345678');
  const donor = await makeUser(api, '01112345678', { bloodType: 'B-' });
  const hours = (n: number) => new Date(Date.now() + n * 3600 * 1000);
  const inbox = async () =>
    (await api.get('/notifications', undefined, author.token)).json();
  const r = await (
    await api.post('/requests', requestBody(d, { bagsNeeded: 3 }), author.token)
  ).json();
  await api.app.locals.settle();

  // لسه جديد: مفيش تذكير
  assert.equal(await run(hours(1)), 0);
  // مر يوم من غير تحديث: تذكير واحد
  assert.equal(await run(hours(25)), 1);
  const first = (await inbox()).items[0];
  assert.equal(first.postId, r.id);
  assert.ok(first.body.includes('3'));
  // نفس اليوم: مفيش تكرار
  assert.equal(await run(hours(26)), 0);
  // بعد يوم تاني: تذكير تاني
  assert.equal(await run(hours(50)), 1);
  assert.equal(await run(hours(80)), 1);
  // الحد الأقصى 3
  assert.equal(await run(hours(120)), 0);
  assert.equal(
    (await api.pool.query('SELECT reminder_count FROM request_followups'))
      .rows[0]!.reminder_count,
    3
  );

  // طلب تاني فيه إقرار تبرع من غير تأكيد
  const r2 = await (
    await api.post('/requests', requestBody(d, { bagsNeeded: 2 }), author.token)
  ).json();
  await api.post('/requests/' + r2.id + '/pledge', {}, donor.token);
  await api.patch(
    '/requests/' + r2.id + '/pledge',
    { status: 'donated' },
    donor.token
  );
  await api.app.locals.settle();
  const before = (await inbox()).items.length;
  assert.equal(await run(hours(1)), 0);
  const base = Date.now();
  await api.pool.query(
    "UPDATE pledges SET updated_at = now() - interval '13 hours' WHERE post_id = $1",
    [r2.id]
  );
  // الإقرار جه بعد آخر تحديث للعدد (الطلب اتعمل من يومين ومحدّش عدّل فيه)
  await api.pool.query(
    "UPDATE posts SET created_at = now() - interval '2 days' WHERE id = $1",
    [r2.id]
  );
  assert.equal(await run(new Date(base)), 1);
  const items = (await inbox()).items;
  assert.equal(items.length, before + 1);
  assert.ok(items[0].title.includes('1'));
  assert.equal(items[0].type, 'pledge_update');

  // ميعاد عدّى والطلب لسه مفتوح
  const r3 = await (
    await api.post(
      '/requests',
      requestBody(d, {
        urgency: 'within_24h',
        deadline: hours(2).toISOString()
      }),
      author.token
    )
  ).json();
  await api.app.locals.settle();
  const sent = await run(hours(3));
  assert.equal(sent >= 1, true);
  assert.ok(
    (await inbox()).items.some(
      (n: { postId: number; title: string }) =>
        n.postId === r3.id && n.title === 'طلبك عدّى ميعاده'
    )
  );

  // الطلبات المقفولة مبتتفكّرش
  await api.patch('/requests/' + r.id, { status: 'cancelled' }, author.token);
  await api.patch('/requests/' + r2.id, { status: 'fulfilled' }, author.token);
  await api.patch('/requests/' + r3.id, { status: 'cancelled' }, author.token);
  assert.equal(await run(hours(500)), 0);
});

test('a donor uploads a transfer receipt from the app and the admin sees it', async (t) => {
  const previous = process.env.UPLOAD_DIR;
  const previousAdmin = process.env.ADMIN_USER_IDS;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'noqtat-upload-'));
  process.env.UPLOAD_DIR = dir;
  const api = await start();
  t.after(() => {
    api.close();
    if (previous === undefined) delete process.env.UPLOAD_DIR;
    else process.env.UPLOAD_DIR = previous;
    if (previousAdmin === undefined) delete process.env.ADMIN_USER_IDS;
    else process.env.ADMIN_USER_IDS = previousAdmin;
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const donor = await makeUser(api, '01012345678');
  const owner = await makeUser(api, '01112345678');
  process.env.ADMIN_USER_IDS = String(owner.user.id);
  const donation = await (
    await api.post(
      '/admin/api/donations',
      {
        title: 'حالة اختبار',
        description: 'وصف',
        hospitalName: 'مستشفى',
        goalAmount: 1000,
        transferType: 'instapay'
      },
      owner.token
    )
  ).json();
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==';
  const uploaded = await api.post(
    '/donations/' + donation.id + '/receipt',
    { dataUrl: png },
    donor.token
  );
  assert.equal(uploaded.status, 201);
  const receipt = await uploaded.json();
  assert.match(receipt.imageUrl, /^\/admin\/uploads\/[a-f0-9]+\.png$/);
  const file = await api.get(receipt.imageUrl);
  assert.equal(file.status, 200);
  assert.match(file.headers.get('content-type') || '', /image\/png/);
  const details = await (
    await api.get('/donations/' + donation.id, undefined, donor.token)
  ).json();
  assert.equal(details.myReceipt.id, receipt.id);
  const adminList = await (
    await api.get('/admin/api/donations?limit=100', undefined, owner.token)
  ).json();
  assert.equal(adminList.items[0].receipts.length, 1);
  assert.equal(adminList.items[0].receipts[0].imageUrl, receipt.imageUrl);
  const bad = await api.post(
    '/donations/' + donation.id + '/receipt',
    { dataUrl: 'data:text/plain;base64,eA==' },
    donor.token
  );
  assert.equal(bad.status, 400);
});

test('donation cases paginate with before and nextBefore', async (t) => {
  const previousAdmin = process.env.ADMIN_USER_IDS;
  const api = await start();
  t.after(() => {
    api.close();
    if (previousAdmin === undefined) delete process.env.ADMIN_USER_IDS;
    else process.env.ADMIN_USER_IDS = previousAdmin;
  });
  const owner = await makeUser(api, '01012345678');
  process.env.ADMIN_USER_IDS = String(owner.user.id);
  for (const title of ['أولى', 'ثانية', 'ثالثة']) {
    await api.post(
      '/admin/api/donations',
      {
        title,
        description: 'وصف',
        hospitalName: 'مستشفى',
        goalAmount: 1000
      },
      owner.token
    );
  }
  const first = await (
    await api.get('/donations?limit=2', undefined, owner.token)
  ).json();
  assert.equal(first.items.length, 2);
  assert.equal(first.nextBefore, first.items[1].id);
  const second = await (
    await api.get('/donations?limit=2&before=' + first.nextBefore, undefined, owner.token)
  ).json();
  assert.equal(second.items.length, 1);
  assert.ok(second.items[0].id < first.nextBefore);
  assert.equal(second.nextBefore, null);
});

test('donation cases: admin-only management, public list/details, updates and announcement', async (t) => {
  const previous = process.env.ADMIN_USER_IDS;
  const api = await start();
  t.after(() => {
    api.server.close();
    if (previous === undefined) delete process.env.ADMIN_USER_IDS;
    else process.env.ADMIN_USER_IDS = previous;
  });
  const owner = await makeUser(api, '01012345678');
  const member = await makeUser(api, '01112345678');
  process.env.ADMIN_USER_IDS = String(owner.user.id);
  const body = {
    title: 'عملية قلب مفتوح',
    description: 'مريض محتاج تبرعات لعملية',
    hospitalName: 'مستشفى المنصورة الجامعي',
    governorateId: 'EG12',
    reportImageUrl: 'https://example.com/report.jpg',
    goalAmount: 10000,
    transferLabel: 'حساب المستشفى',
    transferNumber: '1234567890',
    transferType: 'vodafone_cash'
  };
  assert.equal((await api.get('/donations')).status, 401);
  assert.equal((await api.post('/admin/api/donations', body, member.token)).status, 403);
  assert.equal((await api.post('/admin/api/donations', { ...body, goalAmount: 0 }, owner.token)).status, 400);
  assert.equal((await api.post('/admin/api/donations', { ...body, imageUrl: 'http://x.com/a.jpg' }, owner.token)).status, 400);
  assert.equal((await api.post('/admin/api/donations', { ...body, transferType: 'cash' }, owner.token)).status, 400);
  const created = await api.post('/admin/api/donations', body, owner.token);
  assert.equal(created.status, 201);
  const donation = await created.json();
  assert.equal(donation.status, 'active');
  assert.equal(donation.collectedAmount, 0);
  assert.equal(donation.governorateName, 'الدقهلية');
  assert.equal(donation.transferType, 'vodafone_cash');
  await api.app.locals.settle?.();
  const inbox = await (await api.get('/notifications', undefined, member.token)).json();
  assert.equal(inbox.items.length, 1);
  assert.match(inbox.items[0].title, /عملية قلب مفتوح/);
  const path = '/admin/api/donations/' + donation.id;
  const edit = {
    ...body,
    collectedAmount: 3000,
    donorsCount: 12,
    status: 'active'
  };
  assert.equal((await api.put(path, edit, member.token)).status, 403);
  const edited = await (await api.put(path, edit, owner.token)).json();
  assert.equal(edited.collectedAmount, 3000);
  assert.equal(edited.donorsCount, 12);
  assert.equal((await api.post(path + '/updates', { text: '' }, owner.token)).status, 400);
  assert.equal((await api.post(path + '/updates', { text: 'تم تجميع ٣٠٪' }, owner.token)).status, 201);
  const second = await (await api.post('/admin/api/donations', { ...body, title: 'حالة تانية' }, owner.token)).json();
  const done = await (await api.put('/admin/api/donations/' + second.id, { ...body, title: 'حالة تانية', collectedAmount: 10000, donorsCount: 40, status: 'completed' }, owner.token)).json();
  assert.equal(done.status, 'completed');
  assert.ok(done.completedAt);
  const list = await (await api.get('/donations?lang=en', undefined, member.token)).json();
  assert.deepEqual(list.items.map((i: { status: string }) => i.status), ['completed', 'active']);
  assert.equal(list.nextBefore, null);
  assert.equal(list.items[0].governorateName, 'Dakahlia');
  const details = await (await api.get('/donations/' + donation.id, undefined, member.token)).json();
  assert.equal(details.updates.length, 1);
  assert.equal(details.transferNumber, '1234567890');
  assert.equal((await api.get('/donations/999', undefined, member.token)).status, 404);
  assert.equal((await api.get('/donations/abc', undefined, member.token)).status, 400);
  assert.equal((await api.del(path, undefined, owner.token)).status, 200);
  assert.equal((await api.get(path, undefined, owner.token)).status, 404);
  assert.equal((await api.get('/donations/' + donation.id, undefined, member.token)).status, 404);
});
