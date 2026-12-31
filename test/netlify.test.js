import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stores } from './netlify-local.mjs';

const dir = mkdtempSync(join(tmpdir(), 'wedding-blobs-'));
const { blobs, make, data } = await stores(dir);
const log = [], copies = [make((l) => log.push(l)), make((l) => log.push(l)), make((l) => log.push(l))];
after(async () => { copies.forEach((c) => c.close()); await blobs.stop(); rmSync(dir, { recursive: true, force: true }); });

let cookie = '';
const call = async (copy, method, path, body) => {
  const r = await copies[copy](new Request('https://site.test/api' + path, { method, headers: { 'x-wedding': '1', cookie, 'content-type': 'application/json' }, body: body && JSON.stringify(body) }), '1.2.3.4');
  const set = r.headers.getSetCookie()[0];
  if (set) { assert.match(set, /Secure/); cookie = set.split(';')[0]; }
  return { status: r.status, body: await r.json().catch(() => null) };
};

test('setup link is written to the private log and works on any copy', async () => {
  assert.equal((await call(0, 'GET', '/plan')).status, 401);
  const pub = await call(0, 'GET', '/public');
  assert.ok(!JSON.stringify(pub.body).includes('setup'));
  await call(1, 'GET', '/public');
  assert.equal(log.length, 2, 'one link per role, not one per visit');
  const token = log[0].split('/').pop();
  assert.equal((await call(1, 'POST', '/setup', { token, email: 'b@example.com', password: 'a-long-password', bride_name: 'A', groom_name: 'B' })).status, 200);
  assert.equal((await call(2, 'GET', '/plan')).status, 200);
  assert.equal((await call(0, 'POST', '/setup', { token, email: 'x@example.com', password: 'a-long-password' })).status, 404, 'works once, on every copy');
});

test('changes made at the same moment on different copies are all kept', async () => {
  const before = (await call(0, 'GET', '/plan')).body.tasks.length;
  const r = await Promise.all(Array.from({ length: 12 }, (_, i) => call(i % 3, 'POST', '/plan/tasks', { title: 'Task ' + i })));
  const ok = r.filter((x) => x.status === 200).length;
  assert.equal(ok, 12);
  const titles = (await call(1, 'GET', '/plan')).body.tasks.map((t) => t.title);
  assert.equal(titles.length, before + 12); assert.equal(new Set(titles.filter((t) => /^Task \d/.test(t))).size, 12);
});

test('other copies notice changes; reading saves nothing; daily backup exists', async () => {
  const v = async (c) => (await call(c, 'GET', '/version')).body.v;
  const a = await v(0); assert.equal(await v(2), a); await call(1, 'GET', '/plan'); assert.equal(await v(0), a);
  await call(1, 'PATCH', '/plan/wedding', { city: 'Jaipur' }); assert.notEqual(await v(0), a);
  assert.ok(await data.get('backup/' + new Date().toISOString().slice(0, 10)));
});

test('a save whose answer was lost is not repeated', async () => {
  const real = data.set; let first = true;
  const flaky = { ...data, set: async (...a) => { const r = await real(...a); if (first && a[0] === 'wedding.db') { first = false; return { modified: false }; } return r; } };
  const { createHandler } = await import('../server/netlify.js'), copy = createHandler({ data: flaky, photoStore: data }); copies.push(copy);
  assert.equal((await call(3, 'POST', '/plan/tasks', { title: 'Only once' })).status, 200);
  assert.equal((await call(0, 'GET', '/plan')).body.tasks.filter((t) => t.title === 'Only once').length, 1);
});

test('login limits hold across copies', async () => {
  const saved = cookie; let last;
  for (let i = 0; i < 9; i++) last = await call(i % 3, 'POST', '/login', { role: 'bride', email: 'b@example.com', password: 'nope' });
  assert.equal(last.status, 429); cookie = saved;
});
