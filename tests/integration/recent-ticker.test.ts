import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { newDb } from 'pg-mem';
import { Pool } from 'pg';
import type { AddressInfo } from 'node:net';
import { createApp } from '../../src/app';
import { migrate } from '../../src/db/migrate';

process.env.JWT_SECRET = 'ticker-test-secret';

async function start() {
  const db = newDb();
  db.public.none(fs.readFileSync(path.join(__dirname, '../../schema.sql'), 'utf8'));
  const { Pool: MemoryPool } = db.adapters.createPg();
  const pool = new MemoryPool();
  await migrate(pool, () => {});
  const app = createApp(pool, { authRateMax: 1000, push: null });
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const base = 'http://127.0.0.1:' + (server.address() as AddressInfo).port;
  const call = (method: string) => (url: string, body?: unknown, token?: string) =>
    fetch(base + url, {
      method,
      headers: {
        'content-type': 'application/json',
        ...(token ? { authorization: 'Bearer ' + token } : {})
      },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
  return {
    get: call('GET'),
    post: call('POST'),
    patch: call('PATCH'),
    close: () => server.close()
  };
}

async function register(api: Awaited<ReturnType<typeof start>>, phone: string, name: string) {
  const res = await api.post('/auth/register', {
    name,
    phone,
    password: 'secret123',
    bloodType: 'O+',
    governorateId: 'EG13'
  });
  assert.equal(res.status, 201);
  return (await res.json()) as { token: string };
}

async function donate(
  api: Awaited<ReturnType<typeof start>>,
  requestId: number,
  token: string,
  showInTicker?: boolean
) {
  assert.equal((await api.post('/requests/' + requestId + '/pledge', {}, token)).status, 201);
  const res = await api.patch('/requests/' + requestId + '/pledge', {
    status: 'donated',
    ...(showInTicker === undefined ? {} : { showInTicker })
  }, token);
  assert.equal(res.status, 200);
}

test('recent ticker: privacy-safe fields, masking, cache invalidation and opt-out', async (t) => {
  const api = await start();
  t.after(api.close);
  const author = await register(api, '01012345678', 'Author');
  const donor = await register(api, '01112345678', 'Ahmed Mohammed Ali');
  const anonymous = await register(api, '01212345678', 'مجهول');
  const hidden = await register(api, '01512345678', 'Hidden Donor');
  const districts = await (await api.get('/locations/governorates/EG13/districts')).json();
  const request = await (await api.post('/requests', {
    bloodType: 'O+',
    bagsNeeded: 3,
    hospitalName: 'مستشفى الجامعة',
    governorateId: 'EG13',
    districtId: districts[0].id,
    urgency: 'critical',
    contactPhone: '01099998888'
  }, author.token)).json();

  assert.equal((await api.get('/donations/recent-ticker')).status, 401);
  assert.equal((await api.get('/donations/recent-ticker?limit=abc', undefined, donor.token)).status, 400);
  assert.deepEqual((await (await api.get('/donations/recent-ticker', undefined, donor.token)).json()).items, []);

  await donate(api, request.id, donor.token);
  const first = await (await api.get('/donations/recent-ticker', undefined, author.token)).json();
  assert.equal(first.items.length, 1);
  assert.deepEqual(Object.keys(first.items[0]).sort(), [
    'bloodType', 'city', 'donatedAt', 'donorName', 'id', 'kind', 'snippet'
  ]);
  assert.equal(first.items[0].kind, 'blood_donation');
  assert.equal(first.items[0].donorName, 'Ahmed A.');
  assert.equal(first.items[0].bloodType, 'O+');
  assert.ok(first.items[0].city);
  assert.ok(first.items[0].donatedAt);
  await donate(api, request.id, anonymous.token);
  await donate(api, request.id, hidden.token, false);

  const second = await (await api.get('/donations/recent-ticker', undefined, author.token)).json();
  assert.equal(second.items.length, 2);
  assert.equal(second.items[0].donorName, 'متبرع كريم');
  assert.ok(!second.items.some((item: { donorName: string }) => item.donorName.includes('Hidden')));
  const capped = await (await api.get('/donations/recent-ticker?limit=100', undefined, author.token)).json();
  assert.ok(capped.items.length <= 25);
  const en = await (await api.get('/donations/recent-ticker?lang=en', undefined, author.token)).json();
  assert.deepEqual(Object.keys(en.items[0]).sort(), [
    'bloodType', 'city', 'donatedAt', 'donorName', 'id', 'kind', 'snippet'
  ]);
});

test('admin ticker settings control visibility, count limit, and source filter', async (t) => {
  const api = await start();
  t.after(api.close);

  const author = await register(api, '01012345678', 'Author');
  const pledgeDonor = await register(api, '01112345678', 'Omar Hassan');
  const moneyDonor = await register(api, '01212345678', 'Salma Adel');
  const districts = await (await api.get('/locations/governorates/EG13/districts')).json();

  // Non-admin cannot access admin ticker settings.
  assert.equal((await api.get('/admin/api/ticker-settings', undefined, author.token)).status, 403);
  assert.equal((await api.patch('/admin/api/ticker-settings', { enabled: false }, author.token)).status, 403);

  // Admin logs in via default admin credentials.
  const adminLogin = await api.post('/admin/api/login', { username: 'admin', password: process.env.ADMIN_PASSWORD || '123456' });
  assert.equal(adminLogin.status, 200);
  const { token: adminToken } = (await adminLogin.json()) as { token: string };

  // Create one blood request pledge donation.
  const request = await (await api.post('/requests', {
    bloodType: 'A+',
    bagsNeeded: 2,
    hospitalName: 'مستشفى النور',
    governorateId: 'EG13',
    districtId: districts[0].id,
    urgency: 'critical',
    contactPhone: '01099998888'
  }, author.token)).json();
  await donate(api, request.id, pledgeDonor.token);

  // Create one money donation case + donor receipt.
  const donationCase = await (await api.post('/admin/api/donations', {
    title: 'حالة تبرع',
    description: 'وصف الحالة',
    hospitalName: 'مستشفى الشفاء',
    governorateId: 'EG13',
    goalAmount: 1000,
    transferLabel: 'فودافون كاش',
    transferNumber: '01000000000',
    transferType: 'vodafone_cash'
  }, adminToken)).json();
  const receiptRes = await api.post('/donations/' + donationCase.id + '/receipt', {
    dataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
  }, moneyDonor.token);
  assert.equal(receiptRes.status, 201);

  // Create one community post.
  const postRes = await api.post('/posts', { text: 'تجربة تبرع رائعة اليوم في المستشفى' }, author.token);
  assert.equal(postRes.status, 201);

  // Default: enabled=true, source=all => returns pledge + donation + post items.
  const allRes = await (await api.get('/donations/recent-ticker', undefined, author.token)).json();
  assert.equal(allRes.enabled, true);
  assert.equal(allRes.source, 'all');
  assert.equal(allRes.items.length, 3);

  // Source = posts only.
  const postsCfg = await api.patch('/admin/api/ticker-settings', { sources: ['posts'] }, adminToken);
  assert.equal(postsCfg.status, 200);
  const postsOnly = await (await api.get('/donations/recent-ticker', undefined, author.token)).json();
  assert.equal(postsOnly.source, 'posts');
  assert.equal(postsOnly.items.length, 1);
  assert.equal(postsOnly.items[0].kind, 'post');
  assert.ok(postsOnly.items[0].snippet.includes('تجربة تبرع'));

  // Source = pledges only.
  const pledgesCfg = await api.patch('/admin/api/ticker-settings', { source: 'pledges' }, adminToken);
  assert.equal(pledgesCfg.status, 200);
  const pledgesOnly = await (await api.get('/donations/recent-ticker', undefined, author.token)).json();
  assert.equal(pledgesOnly.source, 'pledges');
  assert.equal(pledgesOnly.items.length, 1);
  assert.equal(pledgesOnly.items[0].donorName, 'Omar H.');
  assert.equal(pledgesOnly.items[0].bloodType, 'O+');

  // Source = donations only.
  const donationsCfg = await api.patch('/admin/api/ticker-settings', { source: 'donations' }, adminToken);
  assert.equal(donationsCfg.status, 200);
  const donationsOnly = await (await api.get('/donations/recent-ticker', undefined, author.token)).json();
  assert.equal(donationsOnly.source, 'donations');
  assert.equal(donationsOnly.items.length, 1);
  assert.equal(donationsOnly.items[0].donorName, 'Salma A.');
  assert.equal(donationsOnly.items[0].bloodType, null);

  // Custom limit = 1 with source = all.
  const limitCfg = await api.patch('/admin/api/ticker-settings', { source: 'all', limit: 1 }, adminToken);
  assert.equal(limitCfg.status, 200);
  const limited = await (await api.get('/donations/recent-ticker', undefined, author.token)).json();
  assert.equal(limited.limit, 1);
  assert.equal(limited.items.length, 1);

  // Disabled from dashboard => returns enabled=false and empty items.
  const offCfg = await api.patch('/admin/api/ticker-settings', { enabled: false }, adminToken);
  assert.equal(offCfg.status, 200);
  const disabled = await (await api.get('/donations/recent-ticker', undefined, author.token)).json();
  assert.equal(disabled.enabled, false);
  assert.deepEqual(disabled.items, []);
});
