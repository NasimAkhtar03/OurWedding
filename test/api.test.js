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
import { warnings, cateringTotals, budgetTotals, inviteContext, suggestTimeline, timelineOf } from '../public/js/shared/calc.js';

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

test('timeline: suggested around the event, in order past midnight, couple only', async () => {
  const p = (await bride('GET', '/plan')).body, sangeet = p.events.find((e) => e.name === 'Sangeet').id, haldi = p.events.find((e) => e.name === 'Haldi').id;
  assert.equal((await bride('POST', '/plan/timeline/suggest', { event_id: haldi })).status, 400, 'needs a start time');
  assert.equal((await bride('POST', '/plan/timeline/suggest', { event_id: sangeet })).status, 200); // 20:00 to 01:00
  assert.equal((await bride('POST', '/plan/timeline/suggest', { event_id: sangeet })).status, 400, 'never added twice');
  const items = timelineOf((await groom('GET', '/plan')).body.timeline, sangeet);
  assert.equal(items[0].time, '16:00'); assert.deepEqual([items.at(-1).time, items.at(-1).next_day], ['02:00', 1]); assert.ok(items.some((i) => i.title === 'Sangeet begins' && i.time === '20:00'));
  assert.equal((await bride('POST', '/plan/timeline', { event_id: sangeet, title: 'No time' })).status, 400);
  assert.equal((await bride('POST', '/plan/timeline', { title: 'No event', time: '10:00' })).status, 400);
  assert.equal((await bride('PATCH', '/plan/timeline/' + items[0].id, { owner: 'Ravi', done: true })).status, 200);
  assert.ok(suggestTimeline({ name: 'Early', start_time: '01:00', end_time: '' }).every((i) => !i.next_day && i.time >= '00:00'));
  assert.ok(!JSON.stringify((await guest('GET', '/guest')).body).includes('Ravi'));
});

test('travel: guests change only their own plans, never the hotel or driver', async () => {
  const p = (await bride('GET', '/plan')).body, tara = p.guests.find((g) => g.name === 'Tara').id, asha = p.guests.find((g) => g.name === 'Asha Real').id;
  assert.equal((await guest('PUT', '/guest/travel', { arrive_date: '2027-11-19', arrive_time: '14:30', arrive_by: 'flight', needs_pickup: true, needs_room: true, hotel: 'Palace', guest_id: asha })).status, 200);
  assert.equal((await guest('PUT', '/guest/travel', { arrive_by: 'rocket' })).status, 400);
  let t = (await bride('GET', '/plan')).body.travel; assert.equal(t.length, 1); assert.equal(t[0].guest_id, tara); assert.equal(t[0].hotel, ''); assert.equal(t[0].needs_pickup, 1);
  await groom('PUT', '/plan/travel/' + tara, { hotel: 'Lake Hotel', room: '204', pickup_by: 'Imran' }); await groom('PUT', '/plan/travel/' + asha, { hotel: 'Secret Inn' });
  await guest('PUT', '/guest/travel', { arrive_time: '15:00' });
  const mine = (await guest('GET', '/guest')).body; assert.deepEqual([mine.travel.hotel, mine.travel.arrive_time, mine.travel.arrive_date], ['Lake Hotel', '15:00', '2027-11-19']); assert.ok(!JSON.stringify(mine).includes('Secret Inn'));
  assert.equal((await guest('PUT', '/plan/travel/' + tara, { hotel: 'x' })).status, 403); assert.equal((await nobody('PUT', '/guest/travel', {})).status, 401); assert.equal((await bride('PUT', '/plan/travel/9999', {})).status, 404);
});

test('songs: only Sangeet guests can ask, up to ten, and remove only their own', async () => {
  const p = (await bride('GET', '/plan')).body, wedding = p.events.find((e) => e.name === 'Wedding').id;
  assert.equal((await guest('GET', '/guest')).body.song_event, 'Sangeet');
  for (let i = 0; i < 10; i++) assert.equal((await guest('POST', '/guest/songs', { title: 'Song ' + i, status: 'yes' })).status, 200);
  assert.equal((await guest('POST', '/guest/songs', { title: 'Too many' })).status, 400); assert.equal((await guest('POST', '/guest/songs', { title: ' ' })).status, 400);
  const songs = (await bride('GET', '/plan')).body.songs; assert.ok(songs.every((s) => s.status === 'asked'), 'guests cannot approve their own');
  const { body: { id } } = await bride('POST', '/plan/guests', { name: 'Wedding Only', invites: [{ id: wedding, status: 'accepted', attending: 1 }] }), other = client();
  await other('POST', '/guest-login', { code: (await bride('GET', '/plan')).body.guests.find((g) => g.id === id).code });
  assert.equal((await other('GET', '/guest')).body.song_event, null); assert.equal((await other('POST', '/guest/songs', { title: 'X' })).status, 403);
  await other('DELETE', '/guest/songs/' + songs[0].id); assert.equal((await bride('GET', '/plan')).body.songs.length, 10);
  await guest('DELETE', '/guest/songs/' + songs[0].id); assert.equal((await bride('GET', '/plan')).body.songs.length, 9);
  assert.equal((await bride('PATCH', '/plan/songs/' + songs[1].id, { status: 'yes' })).status, 200);
});

test('guest photos stay hidden until approved, and the link can be cancelled', async () => {
  assert.equal((await nobody('GET', '/gallery/null')).status, 404); assert.equal((await guest('POST', '/plan/gallery', { on: true })).status, 403);
  await bride('POST', '/plan/gallery', { on: true }); const t = (await bride('GET', '/plan')).body.wedding.gallery_token, at = '/gallery/' + t;
  assert.equal((await nobody('POST', at, Buffer.from('<svg onload=alert(1)>'))).status, 400); assert.equal((await nobody('POST', '/gallery/wrong', PNG)).status, 404);
  for (let i = 0; i < 2; i++) assert.equal((await nobody('POST', at + '?name=Uncle%20Raj', PNG)).status, 200);
  let g = (await bride('GET', '/plan')).body.gallery; assert.equal(g.length, 1, 'the same photo is kept once'); assert.equal(g[0].name, 'Uncle Raj'); const { id } = g[0], see = () => nobody('GET', at + '/photo/' + id);
  assert.equal((await nobody('GET', at)).body.photos.length, 0); assert.equal((await see()).status, 404); assert.equal((await guest('GET', '/uploads/' + id)).status, 404); assert.equal((await groom('GET', '/uploads/' + id)).status, 200);
  assert.equal((await nobody('POST', '/plan/gallery/approve', { ids: [id], approved: true })).status, 401);
  await groom('POST', '/plan/gallery/approve', { ids: [id], approved: true }); assert.deepEqual((await nobody('GET', at)).body.photos, [{ id, name: 'Uncle Raj' }]); assert.equal((await see()).status, 200);
  await groom('POST', '/plan/gallery/approve', { ids: [id], approved: false }); assert.equal((await see()).status, 404);
  assert.equal((await bride('DELETE', '/plan/gallery/' + id)).status, 200); assert.equal((await bride('GET', '/uploads/' + id)).status, 404, 'the file is gone too');
  await bride('POST', '/plan/gallery', { on: false }); assert.equal((await nobody('GET', at)).status, 404); assert.equal((await nobody('POST', at, PNG)).status, 404);
});

test('mood board keeps photos, colors and choices', async () => {
  const { body: { id: photo } } = await bride('POST', '/uploads', PNG);
  const { body: { id } } = await bride('POST', '/plan/ideas', { title: 'Arch', category: 'flowers', event_id: '', photo, colors: ['#ffffff', '#b8791f'] });
  await groom('PATCH', '/plan/ideas/' + id, { chosen: true }); const i = (await bride('GET', '/plan')).body.ideas[0]; assert.deepEqual([i.colors, i.chosen, i.photo, i.event_id], [['#ffffff', '#b8791f'], 1, photo, null]);
  for (const bad of [{ colors: ['red'] }, { colors: Array(7).fill('#ffffff') }, { photo: '../x' }, { category: 'x' }, { event_id: 9999 }]) assert.equal((await bride('POST', '/plan/ideas', { title: 'Bad', ...bad })).status, 400, JSON.stringify(bad));
  assert.equal((await bride('POST', '/plan/ideas/batch', { rows: [{ title: 'Ok' }, { title: '' }] })).status, 400); assert.equal((await bride('GET', '/plan')).body.ideas.length, 1, 'all or nothing');
  assert.equal((await guest('POST', '/plan/ideas', { title: 'x' })).status, 403);
});

test('a plan made before these features opens with its data intact', () => {
  const dir = mkdtempSync(join(tmpdir(), 'wedding-prev-')), file = join(dir, 'p.db'); let d = openDb(file); seed(d);
  for (const t of ['timeline', 'travel', 'songs', 'gallery', 'ideas']) d.raw.exec('DROP TABLE ' + t); d.raw.exec('ALTER TABLE wedding DROP COLUMN gallery_token'); d.raw.close();
  for (let i = 0; i < 2; i++) { d = openDb(file); assert.equal(d.get('SELECT gallery_token g FROM wedding').g, null); assert.equal(d.get('SELECT COUNT(*) n FROM guests').n, 6); assert.equal(d.get('SELECT COUNT(*) n FROM travel').n, 0); d.raw.close(); }
  rmSync(dir, { recursive: true, force: true });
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
