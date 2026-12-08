process.env.JWT_SECRET = 'test-secret';
process.env.NODE_ENV = 'test';

import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { newDb } from 'pg-mem';
import type { AddressInfo } from 'node:net';
import { createApp } from '../../src/app';
import { migrate } from '../../src/db/migrate';
import { importHospitals } from '../../src/db/import-hospitals';
import { MESSAGE_KEYS, errorBody } from '../../src/i18n/messages';

async function start() {
  const schema = fs.readFileSync(
    path.join(__dirname, '../../schema.sql'),
    'utf8'
  );
  const db = newDb();
  db.public.none(schema);
  const { Pool } = db.adapters.createPg();
  const pool = new Pool();
  await migrate(pool, () => {});
  const app = createApp(pool, { authRateMax: 1000, push: null });
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const base = 'http://127.0.0.1:' + (server.address() as AddressInfo).port;
  const call =
    (method: string) =>
    (p: string, body?: unknown, token?: string, lang?: string) =>
      fetch(base + p, {
        method,
        headers: {
          'content-type': 'application/json',
          ...(lang ? { 'accept-language': lang } : {}),
          ...(token ? { authorization: 'Bearer ' + token } : {})
        },
        body: body === undefined ? undefined : JSON.stringify(body)
      });
  return {
    pool,
    get: call('GET'),
    post: call('POST'),
    patch: call('PATCH'),
    close: async () => {
      server.close();
    }
  };
}
type Api = Awaited<ReturnType<typeof start>>;

async function user(api: Api, phone: string) {
  const res = await api.post('/auth/register', {
    name: 'Ahmed',
    phone,
    password: 'secret123',
    bloodType: 'O+'
  });
  assert.equal(res.status, 201);
  return res.json();
}
async function district(api: Api) {
  return (await (await api.get('/locations/governorates/EG13/districts')).json())[0].id;
}
const body = (districtId: string) => ({
  bloodType: 'B-',
  bagsNeeded: 2,
  hospitalName: 'مستشفى الجامعة',
  governorateId: 'EG13',
  districtId,
  urgency: 'critical',
  contactPhone: '010 9999 8888'
});

test('errors carry english error, stable code and localized message', async () => {
  const api = await start();
  try {
    const ar = await api.get('/requests/1');
    assert.equal(ar.status, 401);
    assert.deepEqual(await ar.json(), {
      error: 'missing token',
      code: 'missing_token',
      message: 'سجّل دخول الأول'
    });
    const en = await api.get('/requests/1', undefined, undefined, 'en-US,en;q=0.9');
    assert.equal((await en.json()).message, 'Please sign in first');
    const forced = await api.get('/requests/1?lang=en', undefined, undefined, 'ar');
    assert.equal((await forced.json()).message, 'Please sign in first');
    const bad = await api.post('/auth/register', { name: 'x', phone: '1', password: 'secret123', bloodType: 'O+' }, undefined, 'en');
    const b = await bad.json();
    assert.equal(bad.status, 400);
    assert.equal(b.code, 'invalid_phone');
    assert.equal(b.message, 'Invalid phone number');
    const nf = await api.get('/nope', undefined, undefined, 'en');
    assert.equal(nf.status, 404);
    assert.equal((await nf.json()).code, 'route_not_found');
    const unknown = await api.post('/auth/login', { phone: '01012345678', password: 'x' }, undefined, 'en');
    assert.ok((await unknown.json()).message);
  } finally {
    await api.close();
  }
});

test('public content and labels endpoints', async () => {
  const api = await start();
  try {
    const index = await (await api.get('/content?lang=en')).json();
    assert.deepEqual(index.items.map((i: { slug: string }) => i.slug), ['privacy', 'terms', 'faq', 'about']);
    const privacyAr = await (await api.get('/content/privacy')).json();
    assert.equal(privacyAr.lang, 'ar');
    assert.equal(privacyAr.title, 'سياسة الخصوصية');
    assert.equal(privacyAr.isDraft, true);
    assert.ok(privacyAr.notice);
    assert.equal(privacyAr.sections.length, 3);
    const faqEn = await (await api.get('/content/faq', undefined, undefined, 'en')).json();
    assert.equal(faqEn.sections[0].heading, 'How do I create a request?');
    assert.equal(faqEn.isDraft, false);
    const missing = await api.get('/content/unknown', undefined, undefined, 'en');
    assert.equal(missing.status, 404);
    assert.equal((await missing.json()).code, 'content_not_found');
    const labels = await (await api.get('/meta/labels?lang=en')).json();
    assert.equal(labels.labels.requestStatus.fulfilled, 'Fulfilled');
    assert.equal((await (await api.get('/meta/labels')).json()).labels.urgency.critical, 'عاجل جدًا');
    const msgs = await (await api.get('/meta/messages?lang=en')).json();
    assert.ok(msgs.messages.length > 40);
    assert.ok(msgs.messages.every((m: { message: string }) => m.message));
  } finally {
    await api.close();
  }
});

test('list endpoints paginate with cursor and keep the legacy shape without limit', async () => {
  const api = await start();
  try {
    const author = await user(api, '01012345678');
    const donor = await user(api, '01112345678');
    const d = await district(api);
    const ids: number[] = [];
    for (let i = 0; i < 5; i++) {
      const res = await api.post('/requests', body(d), author.token);
      assert.equal(res.status, 201);
      ids.push((await res.json()).id);
    }
    // mine: legacy
    const legacy = await (await api.get('/requests/mine?tab=all', undefined, author.token)).json();
    assert.equal(legacy.items.length, 5);
    assert.equal(legacy.nextCursor, undefined);
    // mine: pages of 2
    const seen: number[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const url: string = '/requests/mine?tab=all&limit=2' + (cursor ? '&cursor=' + cursor : '');
      const page: { items: { id: number }[]; nextCursor: string | null; hasMore: boolean } = await (await api.get(url, undefined, author.token)).json();
      assert.ok(page.items.length <= 2);
      assert.equal(page.hasMore, page.nextCursor !== null);
      seen.push(...page.items.map((i) => i.id));
      cursor = page.nextCursor;
      pages++;
    } while (cursor);
    assert.equal(pages, 3);
    assert.deepEqual(seen, [...ids].reverse());
    // pledges + donations
    for (const id of ids) {
      assert.equal((await api.post('/requests/' + id + '/pledge', {}, donor.token)).status, 201);
      assert.equal((await api.patch('/requests/' + id + '/pledge', { status: 'donated' }, donor.token)).status, 200);
    }
    // pledges: one donor only
    const pl = await (await api.get('/requests/' + ids[0] + '/pledges?limit=1', undefined, author.token)).json();
    assert.equal(pl.items.length, 1);
    assert.equal(pl.hasMore, false);
    assert.ok(Array.isArray(await (await api.get('/requests/' + ids[0] + '/pledges', undefined, author.token)).json()));
    // donations
    assert.equal((await (await api.get('/profile/donations', undefined, donor.token)).json()).length, 5);
    const dp = await (await api.get('/profile/donations?limit=2', undefined, donor.token)).json();
    assert.equal(dp.items.length, 2);
    assert.equal(dp.hasMore, true);
    const dp2 = await (await api.get('/profile/donations?limit=2&cursor=' + dp.nextCursor, undefined, donor.token)).json();
    assert.equal(dp2.items.length, 2);
    const dp3 = await (await api.get('/profile/donations?limit=2&cursor=' + dp2.nextCursor, undefined, donor.token)).json();
    assert.equal(dp3.items.length, 1);
    assert.equal(dp3.nextCursor, null);
    // bad input
    const bad = await api.get('/profile/donations?limit=abc', undefined, donor.token, 'en');
    assert.equal(bad.status, 400);
    assert.equal((await bad.json()).code, 'invalid_limit');
    const badCursor = await api.get('/profile/donations?cursor=zzz', undefined, donor.token, 'en');
    assert.equal((await badCursor.json()).code, 'invalid_cursor');
    // locations
    const gov = await (await api.get('/locations/governorates?limit=5')).json();
    assert.equal(gov.items.length, 5);
    assert.equal(gov.hasMore, true);
    assert.ok((await (await api.get('/locations/governorates')).json()).length > 5);
    const ds = await (await api.get('/locations/governorates/EG13/districts?limit=2')).json();
    assert.equal(ds.items.length, 2);
  } finally {
    await api.close();
  }
});

test('hospitals paginate', async () => {
  const api = await start();
  try {
    const u = await user(api, '01012345678');
    const rows = Array.from({ length: 5 }, (_, i) => ({
      nameAr: 'مستشفى ' + i,
      nameEn: 'Hospital ' + i,
      governorateId: 'EG13',
      districtId: null as string | null,
      latitude: 31.04 + i / 1000,
      longitude: 31.38,
      source: 'test',
      sourceRef: 'n/' + i
    }));
    void importHospitals;
    const d = await district(api);
    for (const r of rows)
      await api.pool.query(
        'INSERT INTO hospitals (name_ar, governorate_id, district_id, latitude, longitude, source, source_ref, is_active) VALUES ($1,$2,$3,$4,$5,$6,$7,true)',
        [r.nameAr, r.governorateId, d, r.latitude, r.longitude, r.source, r.sourceRef]
      );
    const all = await (await api.get('/hospitals?governorateId=EG13', undefined, u.token)).json();
    assert.ok(Array.isArray(all));
    assert.equal(all.length, 5);
    const p1 = await (await api.get('/hospitals?governorateId=EG13&limit=2', undefined, u.token)).json();
    assert.equal(p1.items.length, 2);
    assert.equal(p1.hasMore, true);
    const p3 = await (await api.get('/hospitals?governorateId=EG13&limit=2&cursor=' + (await (await api.get('/hospitals?governorateId=EG13&limit=2&cursor=' + p1.nextCursor, undefined, u.token)).json()).nextCursor, undefined, u.token)).json();
    assert.equal(p3.items.length, 1);
    assert.equal(p3.nextCursor, null);
  } finally {
    await api.close();
  }
});

test('every error string in the source has a catalog entry (AR + EN)', async () => {

  const root = path.join(__dirname, '../../src');
  const files: string[] = [];
  const walk = (d: string) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true }))
      e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.ts') && files.push(path.join(d, e.name));
  };
  walk(root);
  const found = new Set<string>();
  const patterns = [
    /(?:Validation|NotFound|Forbidden|Unauthorized|Conflict)Error\(\s*'([^']+)'/g,
    /error: '([^']+)'/g,
    /json\(\{ error: '([^']+)'/g,
    /\.(?:refine|min|max|int|positive|regex)\([^)]*?,\s*'([^']+)'\)/g,
    /errorBody\('([^']+)'/g
  ];
  for (const f of files) {
    if (f.includes('i18n/messages.ts')) continue;
    const src = fs.readFileSync(f, 'utf8');
    for (const re of patterns) for (const m of src.matchAll(re)) found.add(m[1]!);
    for (const m of src.matchAll(/(?:return|=>)\s*'((?:districtId|governorateId)[^']+)'/g)) found.add(m[1]!);
  }
  const missing = [...found].filter((k) => !MESSAGE_KEYS.includes(k));
  assert.deepEqual(missing, []);
  for (const k of MESSAGE_KEYS) {
    const ar = errorBody(k, 400, 'ar');
    const en = errorBody(k, 400, 'en');
    assert.ok(ar.message && en.message && ar.message !== en.message, k);
  }
});

test('notifications render by language, legacy rows keep stored text, cursor paging is stable', async () => {
  const api = await start();
  try {
    const author = await user(api, '01012345678');
    const donor = await user(api, '01112345678');
    const d = await district(api);
    const created = await (await api.post('/requests', body(d), author.token)).json();
    await api.post('/requests/' + created.id + '/pledge', {}, donor.token);
    await api.patch('/requests/' + created.id + '/pledge', { status: 'donated' }, donor.token);
    // legacy row: no params
    await api.pool.query(
      "INSERT INTO notifications (user_id,type,post_id,title,body) VALUES ($1,'pledge',$2,'عنوان قديم','نص قديم')",
      [author.user.id, created.id]
    );
    const ar = await (await api.get('/notifications', undefined, author.token)).json();
    const en = await (await api.get('/notifications', undefined, author.token, 'en')).json();
    assert.equal(ar.items.length, 3);
    assert.equal(en.items.length, 3);
    const legacyAr = ar.items.find((n: { title: string }) => n.title === 'عنوان قديم');
    const legacyEn = en.items.find((n: { title: string }) => n.title === 'عنوان قديم');
    assert.ok(legacyAr && legacyEn);
    const pledgeEn = en.items.find((n: { type: string; title: string }) => n.title === 'Someone will donate to your request');
    assert.ok(pledgeEn);
    assert.ok(pledgeEn.body.includes('I will donate'));
    assert.ok(ar.items.some((n: { title: string }) => n.title === 'حد هيتبرع لطلبك'));
    assert.ok(en.items.some((n: { title: string }) => n.title === 'A donor reported a donation'));
    // notification for a donor who is still on the way when the author cancels
    const other = await user(api, '01212345678');
    await api.post('/requests/' + created.id + '/pledge', {}, other.token);
    await api.patch('/requests/' + created.id, { status: 'cancelled' }, author.token);
    const donorEn = await (await api.get('/notifications', undefined, other.token, 'en')).json();
    assert.ok(donorEn.items.some((n: { title: string }) => n.title === 'Request cancelled'));
    // stable cursor-style paging via before: no duplicates, no skips
    const seen: number[] = [];
    let before: number | null = null;
    do {
      const page: { items: { id: number }[]; nextBefore: number | null } = await (await api.get('/notifications?limit=1' + (before ? '&before=' + before : ''), undefined, author.token)).json();
      seen.push(...page.items.map((n) => n.id));
      before = page.nextBefore;
    } while (before);
    assert.equal(new Set(seen).size, seen.length);
    assert.equal(seen.length, 4);
    assert.deepEqual(seen, [...seen].sort((a, b) => b - a));
  } finally {
    await api.close();
  }
});

test('paging: no duplicates or skips, deterministic order, limit cap, filters, malformed cursors', async () => {
  const api = await start();
  try {
    const author = await user(api, '01012345678');
    const d = await district(api);
    const ids: number[] = [];
    for (let i = 0; i < 7; i++) {
      const r = await (await api.post('/requests', body(d), author.token)).json();
      ids.push(r.id);
    }
    // cancel two so the filter tab differs
    for (const id of [ids[1]!, ids[4]!]) await api.patch('/requests/' + id, { status: 'cancelled' }, author.token);
    const walk = async (tab: string, limit: number) => {
      const out: number[] = [];
      let cursor: string | null = null;
      for (let guard = 0; guard < 20; guard++) {
        const page: { items: { id: number }[]; nextCursor: string | null } = await (await api.get('/requests/mine?tab=' + tab + '&limit=' + limit + (cursor ? '&cursor=' + cursor : ''), undefined, author.token)).json();
        out.push(...page.items.map((i) => i.id));
        cursor = page.nextCursor;
        if (!cursor) break;
      }
      return out;
    };
    for (const limit of [1, 2, 3, 7, 50]) {
      const all = await walk('all', limit);
      assert.equal(new Set(all).size, 7);
      assert.deepEqual(all, [...ids].reverse());
    }
    assert.deepEqual(await walk('cancelled', 2), [ids[4], ids[1]]);
    assert.equal((await walk('active', 2)).length, 5);
    // cap: huge limit is capped at 50, absurd limit rejected
    const capped = await (await api.get('/requests/mine?tab=all&limit=999', undefined, author.token)).json();
    assert.equal(capped.items.length, 7);
    const zero = await (await api.get('/requests/mine?tab=all&limit=0', undefined, author.token)).json();
    assert.equal(zero.items.length, 1);
    for (const bad of ['limit=-1', 'limit=1.5', 'limit=99999', 'limit=1&cursor=bogus', 'cursor=' + Buffer.from('o:-1').toString('base64url'), 'cursor=' + Buffer.from('x:1').toString('base64url')]) {
      const res = await api.get('/requests/mine?tab=all&' + bad, undefined, author.token);
      assert.equal(res.status, 400, bad);
    }
    // cursor past the end returns an empty last page
    const past = await (await api.get('/requests/mine?tab=all&limit=2&cursor=' + Buffer.from('o:500').toString('base64url'), undefined, author.token)).json();
    assert.deepEqual(past.items, []);
    assert.equal(past.nextCursor, null);
    assert.equal(past.hasMore, false);
  } finally {
    await api.close();
  }
});

test('standardized page & pagination metadata { page, limit, total, pages } across endpoints', async () => {
  const api = await start();
  try {
    const author = await user(api, '01012345678');
    const donor = await user(api, '01112345678');
    const d = await district(api);
    process.env.ADMIN_USER_IDS = String(author.user.id);

    // Create 5 requests and 5 posts
    const reqIds: number[] = [];
    for (let i = 0; i < 5; i++) {
      const r = await (await api.post('/requests', body(d), author.token)).json();
      reqIds.push(r.id);
      await api.post('/posts', { text: 'Post #' + i }, author.token);
    }
    // Donor pledges & donates to 3 requests -> generates notifications for author too
    for (const id of reqIds.slice(0, 3)) {
      await api.post('/requests/' + id + '/pledge', {}, donor.token);
      await api.patch('/requests/' + id + '/pledge', { status: 'donated' }, donor.token);
    }

    // 1) GET /requests?page=2&limit=2
    const rPage2 = await (await api.get('/requests?page=2&limit=2', undefined, author.token)).json();
    assert.equal(rPage2.items.length, 2);
    assert.deepEqual(rPage2.pagination, { page: 2, limit: 2, total: 5, pages: 3 });

    // 2) GET /requests/mine?tab=all&page=3&limit=2
    const mineP3 = await (await api.get('/requests/mine?tab=all&page=3&limit=2', undefined, author.token)).json();
    assert.equal(mineP3.items.length, 1);
    assert.deepEqual(mineP3.pagination, { page: 3, limit: 2, total: 5, pages: 3 });

    // 3) GET /pledges/mine?page=2&limit=2
    const pledgesP2 = await (await api.get('/pledges/mine?page=2&limit=2', undefined, donor.token)).json();
    assert.equal(pledgesP2.items.length, 1);
    assert.deepEqual(pledgesP2.pagination, { page: 2, limit: 2, total: 3, pages: 2 });

    // 4) GET /requests/:id/pledges?page=1&limit=2
    const reqPledges = await (await api.get('/requests/' + reqIds[0] + '/pledges?page=1&limit=2', undefined, author.token)).json();
    assert.equal(reqPledges.items.length, 1);
    assert.deepEqual(reqPledges.pagination, { page: 1, limit: 2, total: 1, pages: 1 });

    // 5) GET /profile/donations?page=2&limit=2
    const profDon = await (await api.get('/profile/donations?page=2&limit=2', undefined, donor.token)).json();
    assert.equal(profDon.items.length, 1);
    assert.deepEqual(profDon.pagination, { page: 2, limit: 2, total: 3, pages: 2 });

    // 6) GET /posts?page=2&limit=2 (and verify report excludes from total)
    const postsP1 = await (await api.get('/posts?page=1&limit=2', undefined, donor.token)).json();
    assert.deepEqual(postsP1.pagination, { page: 1, limit: 2, total: 5, pages: 3 });
    await api.post('/posts/' + postsP1.items[0].id + '/report', { reason: 'spam' }, donor.token);
    const postsAfterReport = await (await api.get('/posts?page=2&limit=2', undefined, donor.token)).json();
    assert.deepEqual(postsAfterReport.pagination, { page: 2, limit: 2, total: 4, pages: 2 });

    // 7) GET /notifications?page=2&limit=2
    const notifP2 = await (await api.get('/notifications?page=2&limit=2', undefined, author.token)).json();
    assert.equal(notifP2.items.length, 2);
    assert.deepEqual(notifP2.pagination, { page: 2, limit: 2, total: 6, pages: 3 });

    // 8) Admin endpoints: /admin/api/users, /admin/api/requests, /admin/api/posts
    const admUsers = await (await api.get('/admin/api/users?page=1&limit=1', undefined, author.token)).json();
    assert.equal(admUsers.items.length, 1);
    assert.deepEqual(admUsers.pagination, { page: 1, limit: 1, total: 2, pages: 2 });
    const admReqs = await (await api.get('/admin/api/requests?page=2&limit=2', undefined, author.token)).json();
    assert.equal(admReqs.items.length, 2);
    assert.deepEqual(admReqs.pagination, { page: 2, limit: 2, total: 5, pages: 3 });
    const admPosts = await (await api.get('/admin/api/posts?page=3&limit=2', undefined, author.token)).json();
    assert.equal(admPosts.items.length, 1);
    assert.deepEqual(admPosts.pagination, { page: 3, limit: 2, total: 5, pages: 3 });

    // 9) Locations: /locations/governorates?page=2&limit=5
    const govP2 = await (await api.get('/locations/governorates?page=2&limit=5')).json();
    assert.equal(govP2.items.length, 5);
    assert.equal(govP2.pagination.page, 2);
    assert.equal(govP2.pagination.limit, 5);
    assert.ok(govP2.pagination.total > 5);
    assert.equal(govP2.pagination.pages, Math.ceil(govP2.pagination.total / 5));

    // 10) Invalid page returns 400
    const badPage = await api.get('/requests?page=0', undefined, author.token);
    assert.equal(badPage.status, 400);
  } finally {
    delete process.env.ADMIN_USER_IDS;
    await api.close();
  }
});

test('admin dashboard login works with default admin / 123456 credentials', async () => {
  const api = await start();
  try {
    const bad = await api.post('/admin/api/login', {
      username: 'admin',
      password: 'wrong'
    });
    assert.equal(bad.status, 401);

    const ok = await api.post('/admin/api/login', {
      username: 'admin',
      password: '123456'
    });
    assert.equal(ok.status, 200);
    const login = await ok.json();
    assert.equal(login.name, 'admin');
    assert.ok(login.token);

    const profile = await api.get('/admin/api/profile', undefined, login.token);
    assert.equal(profile.status, 200);
    assert.deepEqual(await profile.json(), { name: 'admin' });

    const stats = await api.get('/admin/api/stats', undefined, login.token);
    assert.equal(stats.status, 200);
    assert.equal(typeof (await stats.json()).users, 'number');
  } finally {
    await api.close();
  }
});

test('refresh token rotates session, rejects refresh token on protected routes, and revokes on delete account', async () => {
  const api = await start();
  try {
    const reg = await user(api, '01055551111');
    assert.ok(reg.token);
    assert.ok(reg.refreshToken);

    // Refresh token cannot be used as Bearer access token
    const asAccess = await api.get('/profile', undefined, reg.refreshToken);
    assert.equal(asAccess.status, 401);

    // POST /auth/refresh issues new access & refresh tokens
    const refreshed = await api.post('/auth/refresh', {
      refreshToken: reg.refreshToken
    });
    assert.equal(refreshed.status, 200);
    const body = await refreshed.json();
    assert.ok(body.token);
    assert.ok(body.refreshToken);
    assert.equal(body.user.id, reg.user.id);

    // New access token works
    const prof = await api.get('/profile', undefined, body.token);
    assert.equal(prof.status, 200);

    // Deleting account invalidates refresh token
    const del = await fetch(
      (await api.get('/profile', undefined, body.token)).url,
      {
        method: 'DELETE',
        headers: { authorization: 'Bearer ' + body.token }
      }
    );
    assert.equal(del.status, 200);

    const afterDelete = await api.post('/auth/refresh', {
      refreshToken: body.refreshToken
    });
    assert.equal(afterDelete.status, 401);
  } finally {
    await api.close();
  }
});

test('force update app-config endpoint and admin management + admin delete user', async () => {
  const api = await start();
  try {
    const u = await user(api, '01055552222');
    const login = await (
      await api.post('/admin/api/login', {
        username: 'admin',
        password: '123456'
      })
    ).json();

    // Default config: no update required for 1.0.0
    const def = await (
      await api.get('/force-update?version=1.0.0&platform=android')
    ).json();
    assert.equal(def.updateRequired, false);
    assert.equal(def.minVersion, '1.0.0');

    // Admin sets different versions for Android vs iOS
    const updatedRes = await fetch(
      (await api.get('/admin/api/force-update', undefined, login.token)).url,
      {
        method: 'PUT',
        headers: {
          'content-type': 'application/json',
          authorization: 'Bearer ' + login.token
        },
        body: JSON.stringify({
          androidMinVersion: '1.2.0',
          androidLatestVersion: '1.3.0',
          iosMinVersion: '1.0.0',
          iosLatestVersion: '1.0.0',
          forceUpdate: true,
          androidUrl: 'https://play.google.com/store/apps/details?id=com.damy',
          iosUrl: 'https://apps.apple.com/app/id123'
        })
      }
    );
    assert.equal(updatedRes.status, 200);

    const oldAndroid = await (
      await api.get('/force-update?version=1.0.0&platform=android')
    ).json();
    assert.equal(oldAndroid.updateRequired, true);
    assert.equal(oldAndroid.minVersion, '1.2.0');
    assert.equal(
      oldAndroid.storeUrl,
      'https://play.google.com/store/apps/details?id=com.damy'
    );

    // Same version 1.0.0 on iOS does NOT require update because iOS min/latest is 1.0.0
    const okIos = await (
      await api.get('/force-update?version=1.0.0&platform=ios')
    ).json();
    assert.equal(okIos.updateRequired, false);
    assert.equal(okIos.updateAvailable, false);
    assert.equal(okIos.minVersion, '1.0.0');
    assert.equal(okIos.storeUrl, 'https://apps.apple.com/app/id123');

    // Optional update: newer latestVersion with forceUpdate=false -> updateAvailable=true, updateRequired=false
    await fetch(
      (await api.get('/admin/api/force-update', undefined, login.token)).url,
      {
        method: 'PUT',
        headers: {
          'content-type': 'application/json',
          authorization: 'Bearer ' + login.token
        },
        body: JSON.stringify({
          androidMinVersion: '1.0.0',
          androidLatestVersion: '1.5.0',
          forceUpdate: false
        })
      }
    );
    const optionalAndroid = await (
      await api.get('/force-update?version=1.0.0&platform=android')
    ).json();
    assert.equal(optionalAndroid.updateRequired, false);
    assert.equal(optionalAndroid.updateAvailable, true);

    // Admin can delete user account
    const baseUrl = (await api.get('/meta/labels')).url.replace(
      '/meta/labels',
      ''
    );
    const delUser = await fetch(baseUrl + '/admin/api/users/' + u.user.id, {
      method: 'DELETE',
      headers: { authorization: 'Bearer ' + login.token }
    });
    assert.equal(delUser.status, 200);
    const afterDel = await api.get('/profile', undefined, u.token);
    assert.equal(afterDel.status, 401);
  } finally {
    await api.close();
  }
});

test('GET /requests supports search, bloodType, and urgency filters with pagination total', async () => {
  const api = await start();
  try {
    const author = await user(api, '01066661111');
    const d = await district(api);
    await api.post(
      '/requests',
      {
        ...body(d),
        bloodType: 'O+',
        hospitalName: 'مستشفى المنصورة التخصصي',
        urgency: 'critical',
        notes: 'حالة طوارئ'
      },
      author.token
    );
    await api.post(
      '/requests',
      {
        ...body(d),
        bloodType: 'A-',
        hospitalName: 'مستشفى القاهرة الدولي',
        urgency: 'within_24h',
        notes: 'عملية جراحية'
      },
      author.token
    );

    const bySearch = await (
      await api.get(
        '/requests?search=' + encodeURIComponent('المنصورة'),
        undefined,
        author.token
      )
    ).json();
    assert.equal(bySearch.items.length, 1);
    assert.equal(bySearch.pagination.total, 1);
    assert.equal(bySearch.items[0].bloodType, 'O+');

    const byBloodAndUrgency = await (
      await api.get(
        '/requests?bloodType=' + encodeURIComponent('A-') + '&urgency=within_24h',
        undefined,
        author.token
      )
    ).json();
    assert.equal(byBloodAndUrgency.items.length, 1);
    assert.equal(byBloodAndUrgency.pagination.total, 1);
    assert.equal(byBloodAndUrgency.items[0].hospitalName, 'مستشفى القاهرة الدولي');
  } finally {
    await api.close();
  }
});

test('admin can manage governorates and districts from dashboard and public endpoints reflect changes', async () => {
  const api = await start();
  try {
    const login = await (
      await api.post('/admin/api/login', {
        username: 'admin',
        password: '123456'
      })
    ).json();

    // Auto-seeded governorates are returned
    const initial = await (await api.get('/locations/governorates')).json();
    assert.ok(Array.isArray(initial) && initial.length > 20);

    // Admin creates a new governorate + district
    const createdGov = await api.post(
      '/admin/api/locations/governorates',
      { id: 'EG99', ar: 'محافظة جديدة', en: 'New Governorate' },
      login.token
    );
    assert.equal(createdGov.status, 201);

    const createdDist = await api.post(
      '/admin/api/locations/districts',
      { id: 'EG9901', governorateId: 'EG99', ar: 'مركز جديد', en: 'New District' },
      login.token
    );
    assert.equal(createdDist.status, 201);

    // Public endpoints immediately show the new governorate & district
    const dists = await (
      await api.get('/locations/governorates/EG99/districts')
    ).json();
    assert.equal(dists.length, 1);
    assert.equal(dists[0].ar, 'مركز جديد');

    // Admin creates a hospital inside EG99 / EG9901 and reads it back
    const createdHosp = await api.post(
      '/admin/api/hospitals',
      {
        nameAr: 'مستشفى المركز الجديد',
        governorateId: 'EG99',
        districtId: 'EG9901',
        latitude: 31.05,
        longitude: 31.38
      },
      login.token
    );
    assert.equal(createdHosp.status, 201);
    const hosp = await createdHosp.json();
    const hospList = await (
      await api.get(
        '/admin/api/hospitals?governorateId=EG99&districtId=EG9901',
        undefined,
        login.token
      )
    ).json();
    assert.equal(hospList.items.length, 1);
    assert.equal(hospList.items[0].nameAr, 'مستشفى المركز الجديد');

    const baseUrl = (await api.get('/meta/labels')).url.replace(
      '/meta/labels',
      ''
    );
    const delHosp = await fetch(baseUrl + '/admin/api/hospitals/' + hosp.id, {
      method: 'DELETE',
      headers: { authorization: 'Bearer ' + login.token }
    });
    assert.equal(delHosp.status, 200);

    // Delete governorate cascades and removes it from public list
    const delGov = await fetch(baseUrl + '/admin/api/locations/governorates/EG99', {
      method: 'DELETE',
      headers: { authorization: 'Bearer ' + login.token }
    });
    assert.equal(delGov.status, 200);
    const afterDel = await (
      await api.get('/locations/governorates/EG99/districts')
    ).json();
    assert.equal(afterDel.length, 0);
  } finally {
    await api.close();
  }
});
