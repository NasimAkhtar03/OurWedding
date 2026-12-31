import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb } from '../server/db.js';
import { seed } from '../server/seed.js';
import { createApp, makeLink } from '../server/app.js';
import { warnings, cateringTotals, budgetTotals, inviteContext } from '../public/js/shared/calc.js';

let db, server, base;
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

function client() {
  let cookie = '';
  const call = async (method, path, body, headers = { 'X-Wedding': '1' }) => {
    const raw = Buffer.isBuffer(body);
    const r = await fetch(base + '/api' + path, { method, headers: { ...headers, cookie, ...(body && !raw ? { 'Content-Type': 'application/json' } : {}) }, body: raw ? body : body && JSON.stringify(body) });
    const set = r.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    const type = r.headers.get('content-type') || '';
    return { status: r.status, body: type.includes('json') ? await r.json() : null };
  };
  return call;
}
const bride = client(), groom = client(), guest = client(), nobody = client();
let codes;

before(async () => {
  db = openDb(':memory:');
  seed(db);
  server = createApp(db).listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.closeAllConnections(); server.close(); });

test('accounts can only be created with a one-time link', async () => {
  assert.equal((await nobody('POST', '/setup', { token: 'guess', login_id: 'a-user', password: 'longenough1' })).status, 404);
  const t = makeLink(db, 'bride', 'setup', 1).split('/').pop();
  assert.equal((await bride('POST', '/setup', { token: t, login_id: 'bride', password: 'short' })).status, 400);
  const r = await bride('POST', '/setup', { token: t, login_id: 'bride', password: 'bride-pass-123', bride_name: 'Anya', groom_name: 'Vir' });
  assert.equal(r.status, 200); codes = r.body.codes; assert.equal(codes.length, 6);
  assert.equal((await nobody('POST', '/setup', { token: t, login_id: 'x-user', password: 'longenough1' })).status, 404);
  const g = (await bride('POST', '/plan/partner-link')).body.path.split('/').pop();
  assert.equal((await groom('POST', '/setup', { token: g, login_id: 'groom', password: 'groom-pass-123' })).status, 200);
  assert.equal((await bride('POST', '/plan/partner-link')).status, 400);
});

test('login checks password and role; recovery codes work once', async () => {
  const c = client();
  assert.equal((await c('POST', '/login', { role: 'groom', login_id: 'bride', password: 'bride-pass-123' })).status, 401);
  assert.equal((await c('POST', '/login', { role: 'bride', login_id: 'bride', password: 'wrong' })).status, 401);
  assert.equal((await c('POST', '/recover', { login_id: 'bride', code: codes[0], password: 'bride-pass-456' })).status, 200);
  assert.equal((await c('POST', '/recover', { login_id: 'bride', code: codes[0], password: 'bride-pass-789' })).status, 401);
  assert.equal((await bride('GET', '/plan')).status, 401, 'old sessions end after a reset');
  assert.equal((await bride('POST', '/login', { role: 'bride', login_id: 'BRIDE', password: 'bride-pass-456' })).status, 200);
  assert.equal(db.all('SELECT password FROM users').some((u) => u.password.includes('pass')), false);
});

test('both partners share one plan and are told about changes', async () => {
  const login = await fetch(base + '/api/login', { method: 'POST', headers: { 'X-Wedding': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ role: 'groom', login_id: 'groom', password: 'groom-pass-123' }) });
  const stream = await fetch(base + '/api/stream', { headers: { cookie: login.headers.get('set-cookie').split(';')[0] } });
  const reader = stream.body.getReader();
  const { body: { id } } = await bride('POST', '/plan/tasks', { title: 'Pick a cake' });
  let seen = '';
  while (!seen.includes('data: changed')) seen += new TextDecoder().decode((await reader.read()).value);
  await reader.cancel();
  assert.ok((await groom('GET', '/plan')).body.tasks.some((t) => t.id === id));
  await groom('POST', '/plan/tasks/move', { id, status: 'done' });
  assert.equal((await bride('GET', '/plan')).body.tasks.find((t) => t.id === id).status, 'done');
  assert.equal((await bride('POST', '/plan/tasks', { title: '' })).status, 400);
  assert.equal((await bride('DELETE', '/plan/tasks/' + id)).status, 200);
});

test('guests see only their own invitation', async () => {
  const plan = (await bride('GET', '/plan')).body;
  const [sangeet, wedding] = ['Sangeet', 'Wedding'].map((n) => plan.events.find((e) => e.name === n));
  const { body: { id } } = await bride('POST', '/plan/guests', { name: 'Tara', party_size: 3, side: 'bride', invites: [{ id: sangeet.id, status: 'pending' }] });
  const g = (await bride('GET', '/plan')).body.guests.find((x) => x.id === id);
  assert.equal((await guest('POST', '/guest-login', { code: 'AAAAA-AAAAA' })).status, 401);
  assert.equal((await guest('POST', '/guest-login', { code: g.code.toLowerCase().replace('-', ' ') })).status, 200);

  const me = (await guest('GET', '/guest')).body, text = JSON.stringify(me);
  assert.deepEqual(me.events.map((e) => e.name), ['Sangeet']);
  for (const secret of ['Asha', 'price', 'budget', 'capacity', 'notes', '"code"', 'tasks', '650000']) assert.ok(!text.includes(secret), `guest data must not contain ${secret}`);

  for (const [m, p, b] of [['GET', '/plan'], ['GET', '/plan/warnings'], ['POST', '/plan/tasks', { title: 'x' }], ['PATCH', '/plan/wedding', { city: 'x' }], ['DELETE', '/plan/sample'], ['DELETE', '/plan/guests/1'], ['PUT', '/plan/catering/1', {}], ['POST', '/plan/designs', {}], ['POST', '/plan/share', {}], ['POST', '/uploads', PNG]])
    assert.equal((await guest(m, p, b)).status, 403, `${m} ${p}`);
  assert.equal((await nobody('GET', '/plan')).status, 401);
  assert.equal((await nobody('GET', '/guest')).status, 401);
  assert.equal((await nobody('GET', '/stream')).status, 401);

  const rsvp = (o) => guest('PUT', '/guest/rsvp', { food: 'veg', allergies: 'Nuts', message: 'Yay', events: [{ id: sangeet.id, status: 'accepted', attending: 2, ...o }] });
  assert.equal((await rsvp({ attending: 4 })).status, 400);
  assert.equal((await rsvp({ id: wedding.id })).status, 403);
  const before = cateringTotals((await bride('GET', '/plan')).body).rows.find((r) => r.event.id === sangeet.id).total;
  assert.equal((await rsvp({})).status, 200);
  const next = (await bride('GET', '/plan')).body;
  const saved = next.guests.find((x) => x.id === id);
  assert.equal(saved.invites[0].attending, 2); assert.equal(saved.allergies, 'Nuts');
  assert.equal(cateringTotals(next).rows.find((r) => r.event.id === sangeet.id).total - before, 2 * 950);

  await bride('PATCH', '/plan/guests/' + id, { party_size: 1 });
  assert.equal((await guest('GET', '/guest')).body.events[0].attending, 1);
  await bride('POST', `/plan/guests/${id}/new-code`);
  assert.equal((await guest('GET', '/guest')).status, 401, 'a new code ends old access');
});

test('final venue, date and time flow to guests; clashes and capacity warn', async () => {
  let p = (await bride('GET', '/plan')).body;
  const [a, b] = ['Sangeet', 'Reception'].map((n) => p.events.find((e) => e.name === n).id);
  const g = p.guests.find((x) => x.name === 'Tara');
  await guest('POST', '/guest-login', { code: g.code });
  await bride('PATCH', '/plan/events/' + a, { date: '2027-11-20', start_time: '20:00', end_time: '01:00' });
  await bride('PATCH', '/plan/events/' + b, { date: '2027-11-21', start_time: '00:30', end_time: '03:00' });
  const { body: { id: small } } = await bride('POST', '/plan/venues', { name: 'Tiny Hall', capacity: 5, photos: [] });
  await bride('POST', `/plan/venues/${small}/final`, { on: true });
  const me = (await guest('GET', '/guest')).body;
  assert.equal(me.venues[0].name, 'Tiny Hall'); assert.equal(me.events[0].start_time, '20:00');
  p = (await bride('GET', '/plan')).body;
  const w = warnings(p.events, p.venues, p.guests);
  assert.ok(w.some((x) => x.type === 'clash' && x.text.includes('Tiny Hall')), 'overlap across midnight');
  assert.ok(w.some((x) => x.type === 'capacity'));
  assert.equal((await bride('PATCH', '/plan/events/' + a, { date: '2027-02-30' })).status, 400);
});

test('photos: only images, and guests only see ones meant for them', async () => {
  assert.equal((await bride('POST', '/uploads', Buffer.from('<svg onload=alert(1)>'))).status, 400);
  const { body: { id } } = await bride('POST', '/uploads', PNG);
  assert.equal((await groom('GET', '/uploads/' + id)).status, 200);
  assert.equal((await guest('GET', '/uploads/' + id)).status, 404);
  assert.equal((await nobody('GET', '/uploads/' + id)).status, 401);
  const live = (await bride('GET', '/plan')).body.designs.find((d) => d.is_live);
  live.design.background = { ...live.design.background, type: 'photo', photo: id };
  const save = (v) => bride('PUT', '/plan/designs/' + live.id, { name: live.name, design: live.design, version: v });
  assert.equal((await save(live.version)).status, 200);
  assert.equal((await save(live.version)).status, 409, 'does not overwrite a partner’s newer version');
  assert.equal((await guest('GET', '/uploads/' + id)).status, 200);
  const { body: { token } } = await bride('POST', '/plan/share', { on: true });
  const s = await nobody('GET', '/shared/' + token);
  assert.equal(s.status, 200); assert.ok(!JSON.stringify(s.body).includes('Tara'));
  assert.equal((await nobody('GET', `/shared/${token}/photo/${id}`)).status, 200);
  await bride('POST', '/plan/share', { on: false });
  assert.equal((await nobody('GET', '/shared/' + token)).status, 404);
  assert.equal((await nobody('GET', '/shared/null')).status, 404);
});

test('import is all or nothing, and forged requests are refused', async () => {
  const n = (await bride('GET', '/plan')).body.guests.length;
  assert.equal((await bride('POST', '/plan/guests/import', { rows: [{ name: 'Ok' }, { name: 'Bad', phone: 'abc' }] })).status, 400);
  assert.equal((await bride('GET', '/plan')).body.guests.length, n);
  assert.equal((await bride('POST', '/plan/guests/import', { rows: [{ name: 'Ok' }, { name: 'Fine', party_size: 2 }] })).body.count, 2);
  assert.equal((await bride('POST', '/plan/tasks', { title: 'x' }, {})).status, 403);
});

test('sample data goes in one step; your own data stays', async () => {
  let p = (await bride('GET', '/plan')).body;
  assert.ok(p.has_sample);
  const asha = p.guests.find((g) => g.name === 'Asha Sample');
  await bride('PATCH', '/plan/guests/' + asha.id, { name: 'Asha Real' });
  assert.equal((await groom('DELETE', '/plan/sample')).status, 200);
  p = (await bride('GET', '/plan')).body;
  assert.equal(p.has_sample, false);
  assert.ok(!JSON.stringify(p).includes(' Sample"'));
  assert.ok(p.guests.some((g) => g.name === 'Asha Real') && p.guests.some((g) => g.name === 'Tara'));
  assert.equal(p.events.length, 5); assert.ok(p.tasks.length >= 22);
  assert.equal(budgetTotals(p).actual, 0); assert.equal(cateringTotals(p).total, 0);
});

test('login IDs are checked, and older email accounts still work', async () => {
  const t = makeLink(db, 'groom', 'reset', 1).split('/').pop();
  for (const login_id of ['', 'ab', 'has space', 'bride']) assert.equal((await nobody('POST', '/setup', { token: t, login_id, password: 'longenough1' })).status, 400, login_id);
  const dir = mkdtempSync(join(tmpdir(), 'wedding-old-')), file = join(dir, 'old.db'), old = new DatabaseSync(file);
  old.exec(`"CREATE TABLE users (id INTEGER PRIMARY KEY, role TEXT NOT NULL UNIQUE, email TEXT NOT NULL UNIQUE, password TEXT NOT NULL); INSERT INTO users VALUES (1,'bride','old@example.com','x')"`.slice(1, -1)); old.close();
  for (let i = 0; i < 2; i++) { const d = openDb(file); assert.equal(d.get('SELECT login_id FROM users').login_id, 'old@example.com'); d.raw.close(); }
  rmSync(dir, { recursive: true, force: true });
});

test('jain and vegan are no longer guest choices; earlier answers are kept as a note', async () => {
  assert.equal((await bride('POST', '/plan/guests', { name: 'X', food: 'jain' })).status, 400);
  const dir = mkdtempSync(join(tmpdir(), 'wedding-food-')), file = join(dir, 'f.db'); let d = openDb(file);
  d.insert('guests', { name: 'A', code: 'a', food: 'jain', allergies: 'Nuts' }); d.insert('guests', { name: 'B', code: 'b', food: 'vegan' }); d.insert('guests', { name: 'C', code: 'c', food: 'jain', sample: 1 }); d.insert('guests', { name: 'D', code: 'd', food: 'non-veg' }); d.raw.close();
  for (let i = 0; i < 2; i++) { d = openDb(file); assert.deepEqual(d.all('SELECT food, allergies FROM guests ORDER BY id').map((g) => g.food + '|' + g.allergies), ['veg|Jain food; Nuts', 'veg|Vegan food', 'veg|', 'non-veg|']); d.raw.close(); }
  rmSync(dir, { recursive: true, force: true });
});

test('the invitation knows where the venue is on the map', () => {
  const at = (v) => inviteContext({ wedding: {}, events: [{ id: 1, name: 'Wedding', is_main: 1, venue_id: null }], venues: v ? [{ id: 1, is_final: 1, ...v }] : [] }).map_url;
  assert.equal(at({ name: 'Haveli', address: '7 Temple Street', map_url: 'https://maps.app.goo.gl/abc' }), 'https://maps.app.goo.gl/abc');
  assert.equal(at({ name: 'Haveli', address: '7 Temple Street', map_url: '' }), 'https://www.google.com/maps/search/?api=1&query=Haveli%2C%207%20Temple%20Street');
  assert.ok(at({ name: 'Haveli', map_url: 'javascript:alert(1)' }).startsWith('https://www.google.com/maps/'));
  assert.equal(at(null), '');
});

test('the Quran text is exactly as published', () => {
  const src = readFileSync(new URL('../public/js/verse.js', import.meta.url), 'utf8'), sha = (n) => createHash('sha256').update(src.match(new RegExp(`${n} = '([^']+)'`))[1]).digest('hex');
  assert.equal(sha('BISMILLAH'), 'ac1e6f8f64c2e83d0b5087625a5e1eb0067b99d4a8962d3ad30528709dcf3dd6');
  assert.equal(sha('AR_RUM_21'), '3159759f3ad3edba4cb35ae91223c8718f8e5ac2d71a079c058256af135dce57');
});

test('repeated wrong logins are slowed down', async () => {
  const c = client(); let last;
  for (let i = 0; i < 9; i++) last = await c('POST', '/login', { role: 'groom', login_id: 'groom', password: 'nope' });
  assert.equal(last.status, 429);
});
