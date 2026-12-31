import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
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
  assert.equal((await call(1, 'POST', '/setup', { token, login_id: 'b-user', password: 'a-long-password', bride_name: 'A', groom_name: 'B' })).status, 200);
  assert.equal((await call(2, 'GET', '/plan')).status, 200);
  assert.equal((await call(0, 'POST', '/setup', { token, login_id: 'x-user', password: 'a-long-password' })).status, 404, 'works once, on every copy');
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

test('links prepared in advance work once, on a new plan', async () => {
  const dir2 = mkdtempSync(join(tmpdir(), 'wedding-new-')), s = await stores(dir2), { createHandler } = await import('../server/netlify.js'), logged = [];
  const firstLinks = ['bride', 'groom'].map((role) => ({ role, hash: createHash('sha256').update('secret-' + role).digest('hex'), expires_at: Date.now() + 6 * 86400e3 }));
  const make2 = () => createHandler({ data: s.data, photoStore: s.data, firstLinks, log: (l) => logged.push(l) }), at = copies.push(make2(), make2()) - 2, saved = cookie;
  cookie = '';
  await call(at, 'GET', '/public');
  for (const role of ['bride', 'groom']) assert.equal((await call(at, 'POST', '/setup', { token: 'secret-' + role, login_id: role + '1', password: 'a-long-password', bride_name: 'A', groom_name: 'B' })).status, 200);
  assert.equal((await call(at + 1, 'POST', '/setup', { token: 'secret-bride', login_id: 'thief', password: 'a-long-password' })).status, 404);
  assert.deepEqual((await call(at + 1, 'GET', '/public')).body.ready.sort(), ['bride', 'groom']);
  assert.equal(logged.length, 0);
  cookie = saved; await s.blobs.stop(); rmSync(dir2, { recursive: true, force: true });
});

test('guest photos sent at the same moment on different copies are all kept, and deleting removes the file', async () => {
  await call(0, 'POST', '/plan/gallery', { on: true }); const t = (await call(1, 'GET', '/plan')).body.wedding.gallery_token;
  const send = (i) => copies[i % 3](new Request(`https://site.test/api/gallery/${t}?name=Guest${i}`, { method: 'POST', headers: { 'x-wedding': '1', 'content-type': 'image/jpeg' }, body: Buffer.concat([Buffer.from('ffd8ff', 'hex'), Buffer.from('photo ' + i)]) }), '1.2.3.4');
  assert.deepEqual((await Promise.all([0, 1, 2, 3, 4, 5].map(send))).map((r) => r.status), Array(6).fill(200));
  const g = (await call(2, 'GET', '/plan')).body.gallery; assert.equal(g.length, 6);
  const file = (c) => copies[c](new Request('https://site.test/api/uploads/' + g[0].id, { headers: { cookie } }), '1.2.3.4'); assert.equal((await file(1)).status, 200);
  assert.equal((await call(0, 'DELETE', '/plan/gallery/' + g[0].id)).status, 200); assert.equal((await file(2)).status, 404);
});

test('the real function uses the newest storage token on every visit, because Netlify tokens expire', async () => {
  const dir3 = mkdtempSync(join(tmpdir(), 'wedding-token-'));
  // Runs in its own process, as the function never closes by itself.
  const script = `
    import { BlobsServer } from '@netlify/blobs/server';
    const blobs = new BlobsServer({ directory: process.env.DIR, token: 'valid' }), { port } = await blobs.start();
    const use = (token) => { globalThis.netlifyBlobsContext = Buffer.from(JSON.stringify({ apiURL: 'http://localhost:' + port, siteID: 'local', token })).toString('base64'); };
    use('expired'); const { default: fn } = await import('./netlify/functions/api.mjs');
    const visit = async () => { const r = await fn(new Request('https://site.test/api/public'), { ip: '1.2.3.4' }); return r.status + (r.headers.get('x-fault') ? ' ' + r.headers.get('x-fault') : ''); };
    const seen = [await visit()]; use('valid'); seen.push(await visit()); use('expired'); seen.push(await visit()); use('valid'); seen.push(await visit());
    console.log('RESULT' + JSON.stringify(seen)); process.exit(0);`;
  const { stdout } = await promisify(execFile)(process.execPath, ['--input-type=module', '-e', script], { env: { ...process.env, DIR: dir3 }, timeout: 30000 });
  const seen = JSON.parse(stdout.split('RESULT')[1]); rmSync(dir3, { recursive: true, force: true });
  assert.deepEqual(seen.map((s) => s.slice(0, 3)), ['503', '200', '503', '200'], seen.join(' | '));
});

test('login limits hold across copies', async () => {
  const saved = cookie; let last;
  for (let i = 0; i < 9; i++) last = await call(i % 3, 'POST', '/login', { role: 'bride', login_id: 'b-user', password: 'nope' });
  assert.equal(last.status, 429); cookie = saved;
});
