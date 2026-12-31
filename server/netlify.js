// Runs the normal server inside a Netlify function.
// The database is one SQLite file kept in Netlify Blobs. Each request works on a local copy and, if it changed
// anything, saves the file back only if nobody else saved first. If they did, the request runs again on the newer
// file. A reply is sent only after its changes are safely stored.
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb } from './db.js';
import { seed } from './seed.js';
import { createApp } from './app.js';

const KEY = 'wedding.db', IP = 'x-visitor-ip', TRIES = 8;

// Netlify gives the function a new, short-lived storage token on each visit, and a store keeps the token it was opened
// with. So the store is opened again for every call; one that is kept stops working when its token expires.
export const freshStore = (open) => Object.fromEntries(['get', 'getWithMetadata', 'set', 'delete'].map((m) => [m, (...a) => open()[m](...a)]));

export function createHandler({ data, photoStore, firstLinks = [], log = console.log }) {
  const file = join(mkdtempSync(join(tmpdir(), 'wedding-')), KEY);
  let db, etag, server, base, links = [], backedUp, step = '';

  const photos = {
    async get(id) { const p = await photoStore.getWithMetadata(id, { type: 'arrayBuffer' }); return p && { mime: p.metadata.mime, bytes: Buffer.from(p.data) }; },
    async put(id, mime, b) { await photoStore.set(id, b.buffer.slice(b.byteOffset, b.byteOffset + b.length), { metadata: { mime } }); },
    async remove(id) { await photoStore.delete(id); },
  };
  const forget = () => { db?.raw.close(); db = null; etag = undefined; };
  let appDb; // one database object for the life of this copy; only the file behind it is replaced

  async function refresh() {
    const got = await data.getWithMetadata(KEY, { type: 'arrayBuffer', consistency: 'strong', ...(etag ? { etag } : {}) });
    if (db && got && etag && got.etag === etag) return; // our copy is current
    forget();
    rmSync(file, { force: true }); rmSync(file + '-journal', { force: true });
    if (got) writeFileSync(file, Buffer.from(got.data));
    if (appDb) appDb.open(); else appDb = openDb(file, 'DELETE');
    db = appDb;
    etag = got?.etag;
    if (!got) {
      seed(db);
      for (const l of firstLinks) db.insert('links', { ...l, kind: 'setup' });
    }
  }

  const total = () => db.raw.prepare('SELECT total_changes() n').get().n;
  async function store() {
    const bytes = readFileSync(file);
    const body = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length);
    const r = await data.set(KEY, body, etag ? { onlyIfMatch: etag } : { onlyIfNew: true });
    if (r.modified) etag = r.etag;
    else {
      // If an earlier try was stored but its answer got lost, the automatic retry reports a conflict with our own save.
      const now = await data.getWithMetadata(KEY, { type: 'arrayBuffer', consistency: 'strong' });
      if (!now || !bytes.equals(Buffer.from(now.data))) return false;
      etag = now.etag;
    }
    const day = new Date().toISOString().slice(0, 10);
    // Keep the first save of each day as a backup. A failed backup must not fail the save itself.
    if (backedUp !== day) { backedUp = day; await data.set('backup/' + day, body, { onlyIfNew: true }).catch((e) => console.error('Backup failed', e)); }
    return true;
  }

  async function listen() {
    const app = createApp(appDb, { secure: true, push: false, version: () => etag || '', ipHeader: IP, photos, onSetupLink: (role, path) => links.push([role, path]) });
    server = app.listen(0, '127.0.0.1');
    await new Promise((ok, no) => { server.once('listening', ok); server.once('error', no); });
    base = `http://127.0.0.1:${server.address().port}`;
  }

  async function run(req, ip) {
    const url = new URL(req.url), body = ['GET', 'HEAD'].includes(req.method) ? undefined : await req.arrayBuffer();
    const headers = { [IP]: ip || 'unknown' };
    for (const h of ['cookie', 'content-type', 'x-wedding']) if (req.headers.get(h)) headers[h] = req.headers.get(h);
    for (let i = 0; i < TRIES; i++) {
      if (i) await new Promise((r) => setTimeout(r, Math.random() * 120 * i));
      step = 'load';
      await refresh();
      step = 'start';
      if (!server) await listen();
      step = 'answer';
      links = [];
      const isNew = !etag, before = total();
      const r = await fetch(base + url.pathname + url.search, { method: req.method, headers, body });
      const out = await r.arrayBuffer();
      step = 'save';
      if ((isNew || total() !== before) && !(await store())) { forget(); continue; }
      for (const [role, path] of links) log(`${role === 'bride' ? 'Bride' : 'Groom'} setup link (private, works once): ${url.origin}${path}`);
      const h = new Headers();
      r.headers.forEach((v, k) => { if (!['connection', 'keep-alive', 'transfer-encoding', 'content-length', 'date', 'set-cookie'].includes(k)) h.set(k, v); });
      for (const c of r.headers.getSetCookie()) h.append('set-cookie', c);
      return new Response(r.status === 204 || r.status === 304 ? null : out, { status: r.status, headers: h });
    }
    return Response.json({ error: 'The site is busy. Please try again.' }, { status: 503 });
  }

  // Names the failing step and the kind of error, never its message, so a fault can be traced without exposing data.
  const fault = (e) => [step, e?.name, e?.code ?? e?.cause?.code, e?.errcode, e?.status, /\b(\d{3}) status code/.exec(e?.message)?.[1]].filter(Boolean).join(' ').replace(/[^\w .-]/g, '').slice(0, 120);

  // One request at a time per copy, because they share one local file.
  let queue = Promise.resolve();
  const handler = (req, ip) => {
    const job = queue.then(() => run(req, ip)).catch((e) => {
      console.error(e);
      const reason = fault(e);
      try { forget(); } catch { db = null; etag = undefined; }
      return Response.json({ error: 'Something went wrong. Please try again.' }, { status: 503, headers: { 'x-fault': reason } });
    });
    queue = job;
    return job;
  };
  handler.close = () => { server?.closeAllConnections(); server?.close(); forget(); };
  return handler;
}
