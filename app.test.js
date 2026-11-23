process.env.JWT_SECRET = 'test-secret';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { newDb } = require('pg-mem');
const { createApp } = require('./app');

async function start() {
  const db = newDb();
  db.public.none(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));
  const { Pool } = db.adapters.createPg();
  const pool = new Pool();
  const app = createApp(pool);
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  return { server, base: 'http://127.0.0.1:' + server.address().port };
}

function post(base, path, body, token) {
  return fetch(base + path, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: 'Bearer ' + token } : {}),
    },
    body: JSON.stringify(body),
  });
}

async function makeUser(base) {
  const res = await post(base, '/auth/register', {
    name: 'Ahmed', email: 'ahmed@example.com', password: 'secret123', blood_group: 'O+', city: 'Cairo',
  });
  assert.equal(res.status, 201);
  return res.json();
}

test('auth: register, login, profile', async (t) => {
  const { server, base } = await start();
  t.after(() => server.close());

  const { token, user } = await makeUser(base);
  assert.ok(token);
  assert.equal(user.email, 'ahmed@example.com');
  assert.equal(user.password_hash, undefined);

  const shortPw = await post(base, '/auth/register', { name: 'X', email: 'x@x.com', password: '123', blood_group: 'A+' });
  assert.equal(shortPw.status, 400);

  const badGroup = await post(base, '/auth/register', { name: 'Y', email: 'y@y.com', password: 'secret123', blood_group: 'ZZ' });
  assert.equal(badGroup.status, 400);

  const dup = await post(base, '/auth/register', { name: 'B', email: 'ahmed@example.com', password: 'secret123', blood_group: 'A+' });
  assert.equal(dup.status, 409);

  const badLogin = await post(base, '/auth/login', { email: 'ahmed@example.com', password: 'nope1234' });
  assert.equal(badLogin.status, 401);

  const login = await post(base, '/auth/login', { email: 'ahmed@example.com', password: 'secret123' });
  assert.equal(login.status, 200);
  const loginBody = await login.json();
  assert.ok(loginBody.token);

  const me = await fetch(base + '/me', { headers: { authorization: 'Bearer ' + token } });
  assert.equal(me.status, 200);
  assert.equal((await me.json()).blood_group, 'O+');

  const noToken = await fetch(base + '/me');
  assert.equal(noToken.status, 401);

  const badToken = await fetch(base + '/me', { headers: { authorization: 'Bearer garbage' } });
  assert.equal(badToken.status, 401);

  const upd = await fetch(base + '/me', {
    method: 'PUT',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
    body: JSON.stringify({ city: 'Mansoura' }),
  });
  assert.equal(upd.status, 200);
  const updated = await upd.json();
  assert.equal(updated.city, 'Mansoura');
  assert.equal(updated.blood_group, 'O+');
});

test('requests and posts need auth and use token identity', async (t) => {
  const { server, base } = await start();
  t.after(() => server.close());

  const { token, user } = await makeUser(base);

  const noAuth = await post(base, '/requests', { blood_group_needed: 'A+', city: 'Cairo' });
  assert.equal(noAuth.status, 401);

  // even if the body tries to spoof another user_id, the token wins
  const created = await post(base, '/requests', { user_id: 999, blood_group_needed: 'A+', city: 'Cairo', notes: 'urgent' }, token);
  assert.equal(created.status, 201);
  const createdBody = await created.json();
  assert.equal(createdBody.user_id, user.id);

  const badGroup = await post(base, '/requests', { blood_group_needed: 'XX', city: 'Cairo' }, token);
  assert.equal(badGroup.status, 400);

  const list = await fetch(base + '/requests?blood_group=A%2B', { headers: { authorization: 'Bearer ' + token } });
  const rows = await list.json();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].posted_by, 'Ahmed');

  const other = await fetch(base + '/requests?blood_group=B-', { headers: { authorization: 'Bearer ' + token } });
  assert.equal((await other.json()).length, 0);

  const noAuthList = await fetch(base + '/requests');
  assert.equal(noAuthList.status, 401);

  const p = await post(base, '/posts', { title: 'tip', body: 'drink water before donating' }, token);
  assert.equal(p.status, 201);

  const home = await fetch(base + '/home', { headers: { authorization: 'Bearer ' + token } });
  assert.equal(home.status, 200);
  const homeBody = await home.json();
  assert.equal(homeBody.requests.length, 1);
  assert.equal(homeBody.posts.length, 1);
  assert.equal(homeBody.requests[0].blood_group_needed, 'A+');
  assert.equal(homeBody.posts[0].title, 'tip');
});
