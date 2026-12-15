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

async function start() {
  const schema = fs.readFileSync(path.join(__dirname, '../../schema.sql'), 'utf8');
  const db = newDb();
  db.public.none(schema);
  const { Pool } = db.adapters.createPg();
  const pool = new Pool();
  await migrate(pool, () => {});
  const app = createApp(pool, { authRateMax: 1000, push: null });
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const base = 'http://127.0.0.1:' + (server.address() as AddressInfo).port;
  const call = (method: string) => (p: string, body?: unknown, token?: string) =>
    fetch(base + p, {
      method,
      headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
  return { pool, get: call('GET'), post: call('POST'), patch: call('PATCH'), close: async () => server.close() };
}

async function user(api: Awaited<ReturnType<typeof start>>, phone: string) {
  const res = await api.post('/auth/register', { name: 'Ahmed', phone, password: 'secret123', bloodType: 'O+' });
  assert.equal(res.status, 201);
  return res.json();
}

test('contact: user submit with optional image, mine, admin list/reply, notification, non-admin 403', async () => {
  const api = await start();
  try {
    const u = await user(api, '01077770001');
    const other = await user(api, '01077770002');
    const img = 'data:image/png;base64,' + Buffer.from('fakepng').toString('base64');

    assert.equal((await api.post('/contact', { name: 'A', message: 'hi' })).status, 401);

    const created = await api.post('/contact', { name: 'Ahmed', email: 'a@b.com', phone: '0101', message: 'مشكلة في التطبيق', imageDataUrl: img }, u.token);
    assert.equal(created.status, 201);
    const msg = await created.json();
    assert.equal(msg.name, 'Ahmed');
    assert.equal(msg.email, 'a@b.com');
    assert.equal(msg.status, 'open');
    assert.ok(String(msg.imageUrl).startsWith('/admin/uploads/'));
    assert.equal(msg.adminReply, null);

    const mine = await (await api.get('/contact/mine', undefined, u.token)).json();
    assert.equal(mine.items.length, 1);
    assert.equal(mine.items[0].message, 'مشكلة في التطبيق');

    const login = await (await api.post('/admin/api/login', { username: 'admin', password: '123456' })).json();
    const adminToken = login.token;

    assert.equal((await api.get('/admin/api/contact', undefined, other.token)).status, 403);

    const list = await (await api.get('/admin/api/contact?status=open&search=مشكلة', undefined, adminToken)).json();
    assert.equal(list.items.length, 1);
    assert.equal(list.items[0].id, msg.id);

    const replyRes = await api.patch('/admin/api/contact/' + msg.id + '/reply', { reply: 'تم حل المشكلة', status: 'replied' }, adminToken);
    assert.equal(replyRes.status, 200);
    const replied = await replyRes.json();
    assert.equal(replied.status, 'replied');
    assert.equal(replied.adminReply, 'تم حل المشكلة');
    assert.ok(replied.repliedAt);

    const mineAfter = await (await api.get('/contact/mine', undefined, u.token)).json();
    assert.equal(mineAfter.items[0].adminReply, 'تم حل المشكلة');

    const notifs = await (await api.get('/notifications', undefined, u.token)).json();
    assert.ok(notifs.items.some((n: any) => n.type === 'contact_reply' && String(n.body || '').includes('تم حل المشكلة')));

    assert.equal((await api.patch('/admin/api/contact/' + msg.id + '/reply', { reply: 'x' }, other.token)).status, 403);
  } finally {
    await api.close();
  }
});
