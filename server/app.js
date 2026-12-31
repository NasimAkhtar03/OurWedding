import express from 'express';
import { join } from 'node:path';
import { token, sha, hashPassword, checkPassword, code, normCode, limiter, photoId } from './security.js';
import { TABLES, WEDDING, TRAVEL, MY_TRAVEL, STATUSES, FOODS, HttpError, bad, clean, cleanDesign, designPhotos, loginId, text, uploadId } from './validate.js';
import { removeSample, SAMPLE_TABLES } from './seed.js';
import { warnings, suggestTimeline } from '../public/js/shared/calc.js';

const DAY = 86400e3;
const COOKIE = 'wedding_session';

export function makeLink(db, role, kind, hours, keepOthers) {
  const t = token();
  db.run('DELETE FROM links WHERE (role=? AND ?) OR expires_at<?', role, keepOthers ? 0 : 1, Date.now());
  db.insert('links', { hash: sha(t), role, kind, expires_at: Date.now() + hours * 3600e3 });
  return `/#/setup/${t}`;
}

// Photos live in the database unless another store is given.
const dbPhotos = (db) => ({
  get: (id) => db.get('SELECT mime, bytes FROM uploads WHERE id=?', id),
  put: (id, mime, bytes) => { db.insert('uploads', { id, mime, bytes, created_at: Date.now() }); },
  remove: (id) => { db.run('DELETE FROM uploads WHERE id=?', id); },
});

// root: project folder, when this server also serves the pages. ipHeader: trusted header holding the visitor's address.
// push: false where long-lived connections are not possible; browsers then check /version instead.
// onSetupLink: called with a new private link while an account is still missing.
export function createApp(db, { root, secure = false, trustProxy = false, ipHeader, push = true, version, photos = dbPhotos(db), onSetupLink } = {}) {
  const app = express();
  app.disable('x-powered-by');
  if (trustProxy) app.set('trust proxy', 1);

  app.use((req, res, next) => {
    res.set({
      'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
      'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY',
      ...(secure ? { 'Strict-Transport-Security': 'max-age=31536000' } : {}),
    });
    next();
  });
  if (root) {
  const fresh = { setHeaders: (res) => res.set('Cache-Control', 'no-cache') };
  app.use('/vendor/fonts', express.static(join(root, 'node_modules/@fontsource'), { maxAge: '30d' }));
  app.get('/vendor/preact.js', (_, res) => res.sendFile(join(root, 'node_modules/htm/preact/standalone.module.js')));
  app.get('/vendor/qr.js', (_, res) => res.type('text/javascript').sendFile(join(root, 'node_modules/qrcode-generator/dist/qrcode.mjs'), { headers: { 'Content-Type': 'text/javascript' } }));
  app.use(express.static(join(root, 'public'), fresh));
  }
  app.get('/healthz', (_, res) => res.send('ok'));

  const api = express.Router();
  app.use('/api', api);
  api.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    // Browsers cannot send this header cross-site without permission, which blocks forged requests.
    if (req.method !== 'GET' && req.get('X-Wedding') !== '1') throw new HttpError(403, 'Request blocked.');
    const raw = (req.headers.cookie || '').split(/;\s*/).find((c) => c.startsWith(COOKIE + '='));
    if (raw) {
      const s = db.get('SELECT * FROM sessions WHERE hash=? AND expires_at>?', sha(raw.slice(COOKIE.length + 1)), Date.now());
      if (s) {
        req.session = s;
        if (s.user_id) req.user = db.get('SELECT id, role, login_id FROM users WHERE id=?', s.user_id);
        else req.guest = db.get('SELECT * FROM guests WHERE id=?', s.guest_id);
      }
    }
    next();
  });

  // ---------- live updates ----------
  const streams = new Set();
  let changes = 0;
  const changed = () => { changes++; for (const s of streams) s.res.write('data: changed\n\n'); };
  const dropStreams = (test) => { for (const s of streams) if (test(s)) { s.res.end(); streams.delete(s); } };
  api.get('/stream', (req, res) => {
    if (!req.session) throw new HttpError(401, 'Please log in.');
    if (!push) return res.status(204).end();
    res.set({ 'Content-Type': 'text/event-stream', 'X-Accel-Buffering': 'no' });
    res.flushHeaders();
    res.write('retry: 3000\n\n');
    const s = { res, hash: req.session.hash, user_id: req.session.user_id, guest_id: req.session.guest_id };
    streams.add(s);
    const ping = setInterval(() => res.write(': ping\n\n'), 25000);
    req.on('close', () => { clearInterval(ping); streams.delete(s); });
  });

  api.get('/version', (req, res) => {
    if (!req.session) throw new HttpError(401, 'Please log in.');
    res.json({ v: version ? version() : String(changes) });
  });

  const json = express.json({ limit: '1mb' });
  api.use((req, res, next) => (req.path === '/uploads' ? next() : json(req, res, next)));

  // ---------- accounts ----------
  const start = (res, ids, days) => {
    const t = token();
    db.run('DELETE FROM sessions WHERE expires_at<?', Date.now());
    db.insert('sessions', { hash: sha(t), expires_at: Date.now() + days * DAY, ...ids });
    res.cookie(COOKIE, t, { httpOnly: true, sameSite: 'lax', secure, maxAge: days * DAY, path: '/' });
  };
  const ipTries = limiter(db, 'ip', 40, 15 * 60e3), accountTries = limiter(db, 'account', 8, 15 * 60e3);
  const ip = (req) => (ipHeader ? req.get(ipHeader) : req.ip) || 'unknown';
  const guard = (...pairs) => {
    if (pairs.some(([l, k]) => l.blocked(k))) throw new HttpError(429, 'Too many attempts. Please wait 15 minutes and try again.');
  };
  const password = (v) => {
    if (typeof v !== 'string' || v.length < 10 || v.length > 200) throw bad('Use a password of at least 10 characters.');
    return v;
  };
  const newRecovery = (user_id) => {
    db.run('DELETE FROM recovery_codes WHERE user_id=?', user_id);
    return Array.from({ length: 6 }, () => { const c = code(15); db.insert('recovery_codes', { user_id, hash: sha(c) }); return c; });
  };
  const signOutEverywhere = (user_id) => { db.run('DELETE FROM sessions WHERE user_id=?', user_id); dropStreams((s) => s.user_id === user_id); };

  api.get('/public', (req, res) => {
    const w = db.get('SELECT bride_name, groom_name, city FROM wedding');
    const e = db.get('SELECT date, start_time FROM events WHERE is_main=1');
    const roles = db.all('SELECT role FROM users').map((u) => u.role);
    if (onSetupLink) for (const role of ['bride', 'groom']) {
      // At most one new link per role every 10 minutes; earlier ones keep working until used or expired.
      if (roles.includes(role) || db.get('SELECT 1 FROM links WHERE role=? AND expires_at>?', role, Date.now() + 72 * 3600e3 - 600e3)) continue;
      onSetupLink(role, makeLink(db, role, 'setup', 72, true));
    }
    res.json({ ...w, date: e?.date || '', start_time: e?.start_time || '', ready: roles, me: req.user ? { role: req.user.role } : req.guest ? { role: 'guest' } : null });
  });

  const findLink = (t) => db.get('SELECT * FROM links WHERE hash=? AND expires_at>?', sha(t), Date.now());
  api.post('/setup/check', (req, res) => {
    const l = findLink(req.body?.token);
    if (!l) throw new HttpError(404, 'This link has expired or has already been used.');
    const w = db.get('SELECT bride_name, groom_name FROM wedding');
    res.json({ role: l.role, kind: l.kind, ...w });
  });
  api.post('/setup', async (req, res) => {
    const b = req.body || {};
    if (!findLink(b.token)) throw new HttpError(404, 'This link has expired or has already been used.');
    const login_id = loginId(b.login_id);
    const pw = await hashPassword(password(b.password));
    const result = db.tx(() => {
      const l = findLink(b.token); // check again now that hashing has finished
      if (!l) throw new HttpError(404, 'This link has expired or has already been used.');
      if (db.get('SELECT 1 FROM users WHERE login_id=? AND role<>?', login_id, l.role)) throw bad('Your partner already uses this user ID. Please use a different one.');
      let u = db.get('SELECT id FROM users WHERE role=?', l.role);
      if (u && l.kind === 'setup') throw bad('This account already exists. Please log in.');
      if (l.kind === 'setup') db.update('wedding', 1, clean({ bride_name: WEDDING.bride_name, groom_name: WEDDING.groom_name }, b, true));
      if (u) db.update('users', u.id, { login_id, password: pw });
      else u = { id: db.insert('users', { role: l.role, login_id, password: pw }) };
      db.run('DELETE FROM links WHERE role=?', l.role);
      return { id: u.id, codes: newRecovery(u.id) };
    });
    signOutEverywhere(result.id);
    start(res, { user_id: result.id }, 30);
    changed();
    res.json({ codes: result.codes });
  });
  api.post('/login', async (req, res) => {
    const login = String(req.body?.login_id || '').trim().toLowerCase().slice(0, 200);
    guard([ipTries, ip(req)], [accountTries, login]);
    const u = db.get('SELECT * FROM users WHERE login_id=? AND role=?', login, String(req.body?.role));
    if (!(await checkPassword(String(req.body?.password || '').slice(0, 200), u?.password))) {
      ipTries.hit(ip(req)); accountTries.hit(login);
      throw new HttpError(401, 'The user ID or password is not right for this account.');
    }
    accountTries.clear(login);
    start(res, { user_id: u.id }, 30);
    res.json({ role: u.role });
  });
  api.post('/recover', async (req, res) => {
    const login = String(req.body?.login_id || '').trim().toLowerCase().slice(0, 200);
    guard([ipTries, ip(req)], [accountTries, 'r:' + login]);
    const pw = password(req.body?.password);
    const c = String(req.body?.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/(.{5})(?=.)/g, '$1-');
    const row = db.get('SELECT r.id, r.user_id, u.role FROM recovery_codes r JOIN users u ON u.id=r.user_id WHERE r.hash=? AND u.login_id=?', sha(c), login);
    if (!row) { ipTries.hit(ip(req)); accountTries.hit('r:' + login); throw new HttpError(401, 'That user ID and reset code do not match.'); }
    // Claim the code before hashing so it can only ever be used once.
    if (!db.run('DELETE FROM recovery_codes WHERE id=?', row.id).changes) throw new HttpError(401, 'That reset code has already been used.');
    db.update('users', row.user_id, { password: await hashPassword(pw) });
    signOutEverywhere(row.user_id);
    start(res, { user_id: row.user_id }, 30);
    res.json({ role: row.role });
  });
  api.post('/guest-login', (req, res) => {
    guard([ipTries, ip(req)]);
    const g = db.get('SELECT id FROM guests WHERE code=?', normCode(req.body?.code));
    if (!g) { ipTries.hit(ip(req)); throw new HttpError(401, 'We could not find that invite code. Please check it and try again.'); }
    start(res, { guest_id: g.id }, 180);
    res.json({ role: 'guest' });
  });
  api.post('/logout', (req, res) => {
    if (req.session) { db.run('DELETE FROM sessions WHERE hash=?', req.session.hash); dropStreams((s) => s.hash === req.session.hash); }
    res.clearCookie(COOKIE, { path: '/' }).json({ ok: true });
  });

  // ---------- photos ----------
  const parse = (r, ...keys) => { for (const k of keys) r[k] = JSON.parse(r[k]); return r; };
  const liveDesign = () => { const d = db.get('SELECT design FROM designs WHERE is_live=1'); return d && JSON.parse(d.design); };
  const imageType = (b) => (b.subarray(0, 3).toString('hex') === 'ffd8ff' ? 'image/jpeg' : b.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' ? 'image/png'
    : b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP' ? 'image/webp' : null);
  const photoBody = express.raw({ type: () => true, limit: '4mb' });
  const checkPhoto = (b) => {
    if (!Buffer.isBuffer(b)) throw bad('No photo received.');
    const mime = imageType(b);
    if (!mime) throw bad('Please choose a JPEG, PNG or WebP photo.');
    return mime;
  };
  const sendPhoto = async (res, id) => {
    const p = uploadId.test(id) && await photos.get(id);
    if (!p) throw new HttpError(404, 'Photo not found.');
    res.set({ 'Content-Type': p.mime, 'Cache-Control': 'private, max-age=86400' }).end(Buffer.from(p.bytes));
  };
  api.get('/uploads/:id', async (req, res) => {
    const id = req.params.id;
    if (req.guest) {
      const d = liveDesign();
      const allowed = [...(d ? designPhotos(d) : []), ...guestEvents(req.guest.id).venues.flatMap((v) => v.photos)];
      if (!allowed.includes(id)) throw new HttpError(404, 'Photo not found.');
    } else if (!req.user) throw new HttpError(401, 'Please log in.');
    await sendPhoto(res, id);
  });

  // ---------- public invitation link (no guest details) ----------
  const shared = (t) => {
    const w = db.get('SELECT * FROM wedding');
    if (!w.share_token || t !== w.share_token) throw new HttpError(404, 'This invitation link is no longer active.');
    return w;
  };
  api.get('/shared/:token', (req, res) => {
    const w = shared(req.params.token);
    const events = db.all('SELECT * FROM events WHERE is_main=1').map(publicEvent);
    res.json({ wedding: publicWedding(w), events, venues: publicVenues(events), design: liveDesign() || null });
  });
  api.get('/shared/:token/photo/:id', async (req, res) => {
    shared(req.params.token);
    const d = liveDesign();
    if (!d || !designPhotos(d).includes(req.params.id)) throw new HttpError(404, 'Photo not found.');
    await sendPhoto(res, req.params.id);
  });

  // ---------- photos from guests: open to anyone with the link, shown only after approval ----------
  const photoTries = limiter(db, 'photo', 400, 15 * 60e3); // generous, because a whole venue may share one address
  const gallery = (t) => {
    const w = db.get('SELECT bride_name, groom_name, gallery_token FROM wedding');
    if (!w.gallery_token || t !== w.gallery_token) throw new HttpError(404, 'This photo link is no longer active.');
    return w;
  };
  api.get('/gallery/:token', (req, res) => {
    const { bride_name, groom_name } = gallery(req.params.token);
    res.json({ bride_name, groom_name, photos: db.all('SELECT id, name FROM gallery WHERE approved=1 ORDER BY created_at DESC, id') });
  });
  api.get('/gallery/:token/photo/:id', async (req, res) => {
    gallery(req.params.token);
    if (!db.get('SELECT 1 FROM gallery WHERE id=? AND approved=1', req.params.id)) throw new HttpError(404, 'Photo not found.');
    await sendPhoto(res, req.params.id);
  });
  api.post('/gallery/:token', (req, res, next) => { gallery(req.params.token); guard([photoTries, ip(req)]); next(); }, photoBody, async (req, res) => {
    const mime = checkPhoto(req.body), name = text('Your name', 80)(req.query.name), id = photoId(req.body);
    if (!db.get('SELECT 1 FROM gallery WHERE id=?', id)) {
      if (db.get('SELECT COUNT(*) n FROM gallery').n >= 5000) throw bad('The gallery is full. Please tell the couple.');
      await photos.put(id, mime, req.body);
      db.run('INSERT INTO gallery (id, name, created_at) VALUES (?,?,?) ON CONFLICT DO NOTHING', id, name, Date.now());
      photoTries.hit(ip(req));
      changed();
    }
    res.json({ ok: true });
  });

  // ---------- guest area: only ever this guest's own data ----------
  const publicWedding = (w) => ({ bride_name: w.bride_name, groom_name: w.groom_name, city: w.city, welcome: w.welcome });
  const publicEvent = (e) => ({ id: e.id, name: e.name, date: e.date, start_time: e.start_time, end_time: e.end_time, venue_id: e.venue_id, dress_code: e.dress_code, description: e.description, is_main: e.is_main });
  const publicVenues = (events) => {
    const ids = new Set(events.map((e) => e.venue_id));
    return db.all('SELECT * FROM venues').filter((v) => ids.has(v.id) || (v.is_final && ids.has(null)))
      .map((v) => ({ id: v.id, name: v.name, address: v.address, map_url: v.map_url, is_final: v.is_final, photos: JSON.parse(v.photos) }));
  };
  function guestEvents(guestId) {
    const events = db.all('SELECT e.*, i.status, i.attending FROM events e JOIN invites i ON i.event_id=e.id WHERE i.guest_id=? ORDER BY e.date=\'\', e.date, e.start_time, e.position', guestId)
      .map((e) => ({ ...publicEvent(e), status: e.status, attending: e.attending }));
    return { events, venues: publicVenues(events) };
  }
  // Songs are for the Sangeet. Without an event of that name, any invited guest can ask.
  const songEvent = (guestId) => {
    const events = db.all('SELECT id, name FROM events'), mine = db.all('SELECT event_id FROM invites WHERE guest_id=?', guestId).map((i) => i.event_id);
    const sangeet = events.filter((e) => /sang(ee|i)t/i.test(e.name));
    if (!sangeet.length) return mine.length ? 'the celebrations' : null;
    return sangeet.find((e) => mine.includes(e.id))?.name || null;
  };
  const saveTravel = (guestId, row) => {
    db.run('INSERT INTO travel (guest_id) VALUES (?) ON CONFLICT DO NOTHING', guestId);
    const k = Object.keys(row);
    if (k.length) db.run(`UPDATE travel SET ${k.map((x) => x + '=?').join(',')} WHERE guest_id=?`, ...Object.values(row), guestId);
  };
  const guestOnly = (req, res, next) => { if (!req.guest) throw new HttpError(req.user ? 403 : 401, 'Please log in with your invite code.'); next(); };
  api.get('/guest', guestOnly, (req, res) => {
    const g = req.guest;
    res.json({
      guest: { name: g.name, party_size: g.party_size, food: g.food, allergies: g.allergies, message: g.message },
      wedding: publicWedding(db.get('SELECT * FROM wedding')), ...guestEvents(g.id), design: liveDesign() || null,
      travel: db.get('SELECT * FROM travel WHERE guest_id=?', g.id) || null, song_event: songEvent(g.id),
      songs: db.all('SELECT id, title, artist FROM songs WHERE guest_id=? ORDER BY id', g.id), gallery: db.get('SELECT gallery_token FROM wedding').gallery_token,
    });
  });
  api.put('/guest/travel', guestOnly, (req, res) => { saveTravel(req.guest.id, clean(MY_TRAVEL, req.body, true)); changed(); res.json({ ok: true }); });
  api.post('/guest/songs', guestOnly, (req, res) => {
    if (!songEvent(req.guest.id)) throw new HttpError(403, 'Song requests are for guests of the Sangeet.');
    const { title, artist = '' } = clean(TABLES.songs, { title: req.body?.title, artist: req.body?.artist });
    if (db.get('SELECT COUNT(*) n FROM songs WHERE guest_id=?', req.guest.id).n >= 10) throw bad('You can ask for up to 10 songs. Remove one to add another.');
    db.insert('songs', { guest_id: req.guest.id, title, artist });
    changed(); res.json({ ok: true });
  });
  api.delete('/guest/songs/:id', guestOnly, (req, res) => { db.run('DELETE FROM songs WHERE id=? AND guest_id=?', Number(req.params.id), req.guest.id); changed(); res.json({ ok: true }); });
  api.put('/guest/rsvp', guestOnly, (req, res) => {
    const b = req.body || {}, g = req.guest;
    if (!FOODS.includes(b.food)) throw bad('Choose a food preference.');
    const allergies = text('Allergies', 500)(b.allergies), message = text('Message', 1000)(b.message);
    if (!Array.isArray(b.events)) throw bad('Invalid RSVP.');
    db.tx(() => {
      for (const r of b.events) {
        if (!db.get('SELECT 1 FROM invites WHERE guest_id=? AND event_id=?', g.id, Number(r?.id))) throw new HttpError(403, 'You are not invited to that event.');
        saveInvite(g, r);
      }
      db.update('guests', g.id, { food: b.food, allergies, message });
    });
    changed();
    res.json({ ok: true });
  });
  function saveInvite(g, r) {
    if (!STATUSES.includes(r.status)) throw bad('Choose whether you can attend.');
    const n = r.status === 'accepted' ? Number(r.attending) : 0;
    if (r.status === 'accepted' && (!Number.isInteger(n) || n < 1 || n > g.party_size)) throw bad(`Number attending must be from 1 to ${g.party_size}.`);
    db.run('INSERT INTO invites (guest_id,event_id,status,attending) VALUES (?,?,?,?) ON CONFLICT DO UPDATE SET status=excluded.status, attending=excluded.attending', g.id, Number(r.id), r.status, n);
  }

  // ---------- everything below is for the couple only ----------
  const c = express.Router();
  api.use('/plan', (req, res, next) => { if (!req.user) throw new HttpError(req.guest ? 403 : 401, 'Only the bride and groom can do that.'); next(); }, c);

  c.get('/', (req, res) => {
    const invites = db.all('SELECT * FROM invites');
    const byGuest = Map.groupBy(invites, (i) => i.guest_id);
    const { id, ...wedding } = db.get('SELECT * FROM wedding');
    res.json({
      me: { role: req.user.role, login_id: req.user.login_id }, wedding,
      partner_ready: db.get('SELECT COUNT(*) n FROM users').n === 2,
      recovery_left: db.get('SELECT COUNT(*) n FROM recovery_codes WHERE user_id=?', req.user.id).n,
      has_sample: SAMPLE_TABLES.some((t) => db.get(`SELECT 1 FROM ${t} WHERE sample=1 LIMIT 1`)),
      tasks: db.all('SELECT * FROM tasks ORDER BY position, id'),
      events: db.all("SELECT * FROM events ORDER BY date='', date, start_time, position, id"),
      venues: db.all('SELECT * FROM venues ORDER BY id').map((v) => parse(v, 'photos')),
      guests: db.all('SELECT * FROM guests ORDER BY name COLLATE NOCASE').map((g) => ({ ...g, invites: (byGuest.get(g.id) || []).map(({ guest_id, ...i }) => i) })),
      caterers: db.all('SELECT * FROM caterers ORDER BY name'), catering: db.all('SELECT * FROM catering'),
      dishes: db.all('SELECT * FROM dishes ORDER BY id'), budget: db.all("SELECT * FROM budget ORDER BY due_date='', due_date, id"),
      designs: db.all('SELECT * FROM designs ORDER BY id').map((d) => parse(d, 'design')),
      timeline: db.all('SELECT * FROM timeline'), travel: db.all('SELECT * FROM travel'), songs: db.all('SELECT * FROM songs ORDER BY id'),
      gallery: db.all('SELECT * FROM gallery ORDER BY created_at DESC, id').map((p) => ({ ...p })), ideas: db.all('SELECT * FROM ideas ORDER BY id DESC').map((i) => parse(i, 'colors')),
    });
  });
  const done = (res, extra = {}) => { changed(); res.json({ ok: true, ...extra }); };

  c.patch('/wedding', (req, res) => { db.update('wedding', 1, clean(WEDDING, req.body, true)); done(res); });
  c.delete('/sample', (req, res) => { removeSample(db); done(res); });
  c.post('/partner-link', (req, res) => {
    const role = req.user.role === 'bride' ? 'groom' : 'bride';
    if (db.get('SELECT 1 FROM users WHERE role=?', role)) throw bad('Your partner already has an account.');
    res.json({ path: makeLink(db, role, 'setup', 72) });
  });
  const confirmPassword = async (req) => {
    guard([accountTries, 'p:' + req.user.id]);
    const u = db.get('SELECT password FROM users WHERE id=?', req.user.id);
    if (!(await checkPassword(String(req.body?.current || '').slice(0, 200), u.password))) { accountTries.hit('p:' + req.user.id); throw bad('Your current password is not right.'); }
  };
  c.post('/password', async (req, res) => {
    await confirmPassword(req);
    db.update('users', req.user.id, { password: await hashPassword(password(req.body.password)) });
    signOutEverywhere(req.user.id);
    start(res, { user_id: req.user.id }, 30);
    res.json({ ok: true });
  });
  c.post('/recovery-codes', async (req, res) => { await confirmPassword(req); res.json({ codes: db.tx(() => newRecovery(req.user.id)) }); });
  c.post('/share', (req, res) => { const t = req.body?.on ? token(16) : null; db.update('wedding', 1, { share_token: t }); done(res, { token: t }); });

  // tasks
  c.post('/tasks/move', (req, res) => {
    const { id, status, before } = req.body || {};
    if (!['todo', 'doing', 'done'].includes(status)) throw bad('Invalid column.');
    db.tx(() => {
      if (!db.get('SELECT 1 FROM tasks WHERE id=?', Number(id))) throw new HttpError(404, 'This task was deleted.');
      const ids = db.all('SELECT id FROM tasks WHERE status=? AND id<>? ORDER BY position, id', status, Number(id)).map((r) => r.id);
      const at = ids.indexOf(Number(before));
      ids.splice(at < 0 ? ids.length : at, 0, Number(id));
      ids.forEach((t, position) => db.update('tasks', t, t === Number(id) ? { status, position } : { position }));
    });
    done(res);
  });
  c.post('/tasks/suggest-dates', (req, res) => {
    const main = db.get('SELECT date FROM events WHERE is_main=1');
    if (!main?.date) throw bad('Set the wedding date first.');
    const now = new Date().toISOString().slice(0, 10);
    db.tx(() => {
      for (const t of db.all("SELECT id, lead_days FROM tasks WHERE lead_days>0 AND due_date='' AND status<>'done'")) {
        const d = new Date(Date.parse(main.date) - t.lead_days * DAY).toISOString().slice(0, 10);
        db.update('tasks', t.id, { due_date: d < now ? now : d });
      }
    });
    done(res);
  });

  // guests
  const setInvites = (id, party_size, list) => {
    if (!Array.isArray(list)) throw bad('Invalid events.');
    const ids = list.map((i) => Number(i.id));
    for (const old of db.all('SELECT event_id FROM invites WHERE guest_id=?', id)) if (!ids.includes(old.event_id)) db.run('DELETE FROM invites WHERE guest_id=? AND event_id=?', id, old.event_id);
    for (const i of list) {
      if (!db.get('SELECT 1 FROM events WHERE id=?', Number(i.id))) throw bad('One of those events no longer exists.');
      saveInvite({ id, party_size }, i);
    }
  };
  const newGuest = (body) => {
    const row = clean(TABLES.guests, body);
    const id = db.insert('guests', { ...row, code: code() });
    setInvites(id, row.party_size ?? 1, body.invites || []);
    return id;
  };
  c.post('/guests', (req, res) => done(res, { id: db.tx(() => newGuest(req.body)) }));
  c.patch('/guests/:id', (req, res) => {
    const id = Number(req.params.id), row = clean(TABLES.guests, req.body, true);
    db.tx(() => {
      if (!db.get('SELECT 1 FROM guests WHERE id=?', id)) throw new HttpError(404, 'This guest was deleted.');
      db.update('guests', id, { ...row, sample: 0 });
      const { party_size } = db.get('SELECT party_size FROM guests WHERE id=?', id);
      if (req.body.invites) setInvites(id, party_size, req.body.invites);
      db.run('UPDATE invites SET attending=? WHERE guest_id=? AND attending>?', party_size, id, party_size);
    });
    done(res);
  });
  c.post('/guests/:id/new-code', (req, res) => {
    const id = Number(req.params.id);
    db.update('guests', id, { code: code() });
    db.run('DELETE FROM sessions WHERE guest_id=?', id);
    dropStreams((s) => s.guest_id === id);
    done(res);
  });
  c.post('/guests/import', (req, res) => {
    const rows = req.body?.rows;
    if (!Array.isArray(rows) || !rows.length || rows.length > 2000) throw bad('Import between 1 and 2,000 guests at a time.');
    db.tx(() => rows.forEach((r, i) => { try { newGuest(r); } catch (e) { throw e instanceof HttpError ? bad(`Guest ${i + 1} (${String(r?.name || 'no name').slice(0, 60)}): ${e.message}`) : e; } }));
    done(res, { count: rows.length });
  });

  // travel, timeline, guest photos and mood board
  c.put('/travel/:guest', (req, res) => {
    const id = Number(req.params.guest);
    if (!db.get('SELECT 1 FROM guests WHERE id=?', id)) throw new HttpError(404, 'This guest was deleted.');
    saveTravel(id, clean(TRAVEL, req.body, true)); done(res);
  });
  c.post('/timeline/suggest', (req, res) => {
    const e = db.get('SELECT * FROM events WHERE id=?', Number(req.body?.event_id));
    if (!e) throw bad('That event no longer exists.');
    if (!e.start_time) throw bad('Set the start time of this event first.');
    if (db.get('SELECT 1 FROM timeline WHERE event_id=?', e.id)) throw bad('This event already has a timeline.');
    db.tx(() => suggestTimeline(e).forEach((r) => db.insert('timeline', { ...r, event_id: e.id })));
    done(res);
  });
  c.post('/gallery', (req, res) => { db.update('wedding', 1, { gallery_token: req.body?.on ? token(16) : null }); done(res); });
  c.post('/gallery/approve', (req, res) => {
    const { ids, approved } = req.body || {};
    if (!Array.isArray(ids)) throw bad('Choose a photo.');
    db.tx(() => ids.forEach((id) => db.run('UPDATE gallery SET approved=? WHERE id=?', approved ? 1 : 0, String(id))));
    done(res);
  });
  c.delete('/gallery/:id', async (req, res) => {
    const { id } = req.params;
    if (db.run('DELETE FROM gallery WHERE id=?', id).changes) await photos.remove(id);
    done(res);
  });
  c.post('/ideas/batch', (req, res) => {
    const rows = req.body?.rows;
    if (!Array.isArray(rows) || !rows.length || rows.length > 20) throw bad('Choose a look to add.');
    db.tx(() => rows.forEach((r) => { const row = clean(TABLES.ideas, r); known('ideas', row); db.insert('ideas', row); }));
    done(res);
  });

  // venues and events
  c.post('/venues/:id/final', (req, res) => {
    const id = Number(req.params.id);
    db.tx(() => {
      if (!db.get('SELECT 1 FROM venues WHERE id=?', id)) throw new HttpError(404, 'This venue was deleted.');
      db.run('UPDATE venues SET is_final=0'); if (req.body?.on) db.run('UPDATE venues SET is_final=1 WHERE id=?', id);
    });
    done(res);
  });
  c.post('/events/:id/main', (req, res) => {
    db.tx(() => {
      if (!db.get('SELECT 1 FROM events WHERE id=?', Number(req.params.id))) throw new HttpError(404, 'This event was deleted.');
      db.run('UPDATE events SET is_main=(id=?)', Number(req.params.id));
    });
    done(res);
  });

  // catering
  c.put('/catering/:event', (req, res) => {
    const event_id = Number(req.params.event), b = req.body || {};
    const { price_per_plate } = clean({ price_per_plate: TABLES.caterers.price_per_plate }, { price_per_plate: b.price_per_plate });
    const { extra_cost } = clean({ extra_cost: TABLES.budget.planned }, { extra_cost: b.extra_cost });
    const caterer_id = b.caterer_id ? Number(b.caterer_id) : null;
    if (caterer_id && !db.get('SELECT 1 FROM caterers WHERE id=?', caterer_id)) throw bad('That caterer no longer exists.');
    if (!db.get('SELECT 1 FROM events WHERE id=?', event_id)) throw bad('That event no longer exists.');
    db.run('INSERT INTO catering VALUES (?,?,?,?) ON CONFLICT DO UPDATE SET caterer_id=excluded.caterer_id, price_per_plate=excluded.price_per_plate, extra_cost=excluded.extra_cost', event_id, caterer_id, price_per_plate, extra_cost);
    done(res);
  });

  // invitation drafts
  c.post('/designs', (req, res) => {
    const design = JSON.stringify(cleanDesign(req.body?.design));
    const id = db.insert('designs', { name: text('Name', 80, true)(req.body.name), design, is_live: db.get('SELECT 1 FROM designs WHERE is_live=1') ? 0 : 1 });
    done(res, { id, version: 1 });
  });
  c.put('/designs/:id', (req, res) => {
    const id = Number(req.params.id), d = db.get('SELECT version FROM designs WHERE id=?', id);
    if (!d) throw new HttpError(404, 'This draft was deleted.');
    if (!req.body.force && d.version !== req.body.version) throw new HttpError(409, 'Your partner saved changes to this draft while you were editing.');
    db.update('designs', id, { name: text('Name', 80, true)(req.body.name), design: JSON.stringify(cleanDesign(req.body.design)), version: d.version + 1, sample: 0 });
    done(res, { version: d.version + 1 });
  });
  c.post('/designs/:id/live', (req, res) => {
    db.tx(() => {
      if (!db.get('SELECT 1 FROM designs WHERE id=?', Number(req.params.id))) throw new HttpError(404, 'This draft was deleted.');
      db.run('UPDATE designs SET is_live=(id=?)', Number(req.params.id));
    });
    done(res);
  });
  c.delete('/designs/:id', (req, res) => {
    const d = db.get('SELECT is_live FROM designs WHERE id=?', Number(req.params.id));
    if (d?.is_live) throw bad('Guests see this invitation. Choose another one for guests before deleting it.');
    db.run('DELETE FROM designs WHERE id=?', Number(req.params.id)); done(res);
  });

  api.post('/uploads', (req, res, next) => { if (!req.user) throw new HttpError(403, 'Only the bride and groom can add photos.'); next(); },
    photoBody, async (req, res) => {
      const mime = checkPhoto(req.body), id = token(16);
      await photos.put(id, mime, req.body);
      res.json({ id });
    });

  // simple add / edit / delete for the remaining tables
  const known = (t, row) => {
    if (t === 'events' && row.venue_id && !db.get('SELECT 1 FROM venues WHERE id=?', row.venue_id)) throw bad('That venue no longer exists.');
    const event = (id) => db.get('SELECT 1 FROM events WHERE id=?', id);
    if ((t === 'dishes' || t === 'timeline') && 'event_id' in row && !event(row.event_id)) throw bad('Choose an event.');
    if (t === 'ideas' && row.event_id && !event(row.event_id)) throw bad('That event no longer exists.');
  };
  for (const t of ['tasks', 'venues', 'events', 'caterers', 'dishes', 'budget', 'timeline', 'songs', 'ideas']) {
    c.post('/' + t, (req, res) => {
      const row = clean(TABLES[t], req.body);
      if (t === 'dishes' || t === 'timeline') row.event_id ??= null;
      if (t === 'timeline' && !row.time) throw bad('Choose a time.');
      if (t === 'budget') row.category ??= TABLES.budget.category('');
      if (t === 'dishes' && !row.category) throw bad('Choose a category.');
      known(t, row);
      if (t === 'tasks') row.position = (db.get('SELECT MIN(position) m FROM tasks').m ?? 0) - 1;
      if (t === 'events') { row.position = (db.get('SELECT MAX(position) m FROM events').m ?? 0) + 1; row.is_main = db.get('SELECT 1 FROM events WHERE is_main=1') ? 0 : 1; }
      done(res, { id: db.insert(t, row) });
    });
    c.patch(`/${t}/:id`, (req, res) => {
      const id = Number(req.params.id), row = clean(TABLES[t], req.body, true);
      if (!db.get(`SELECT 1 FROM ${t} WHERE id=?`, id)) throw new HttpError(404, 'This was deleted by your partner.');
      known(t, row);
      db.update(t, id, { ...row, sample: 0 }); // once edited, it is yours and no longer a sample
      done(res);
    });
  }
  c.delete('/:table/:id', (req, res) => {
    const t = req.params.table, id = Number(req.params.id);
    if (!Object.hasOwn(TABLES, t)) throw new HttpError(404, 'Not found.');
    if (t === 'events' && db.get('SELECT is_main FROM events WHERE id=?', id)?.is_main) throw bad('This is your main event. Mark another event as main before deleting it.');
    db.run(`DELETE FROM ${t} WHERE id=?`, id);
    if (t === 'guests') dropStreams((s) => s.guest_id === id);
    done(res);
  });
  c.get('/warnings', (req, res) => {
    const guests = db.all('SELECT * FROM guests').map((g) => ({ ...g, invites: db.all('SELECT * FROM invites WHERE guest_id=?', g.id) }));
    res.json(warnings(db.all('SELECT * FROM events'), db.all('SELECT * FROM venues'), guests));
  });

  api.use((req, res) => res.status(404).json({ error: 'Not found.' }));
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'That file is too large.' });
    if (err.status >= 400 && err.status < 500) return res.status(err.status).json({ error: 'Invalid request.' });
    console.error(err);
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  });
  return app;
}
