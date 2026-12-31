// Serves dist/ and the Netlify version of the server on this computer, using Netlify's own local storage emulator.
// Two copies of the function take turns, as they can online.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname, normalize } from 'node:path';
import { BlobsServer } from '@netlify/blobs/server';
import { getStore } from '@netlify/blobs';
import { createHandler } from '../server/netlify.js';

export async function stores(directory) {
  const token = 'local-test', blobs = new BlobsServer({ directory, token }), { port } = await blobs.start();
  // Netlify's conditional writes are atomic, but this emulator checks and writes in separate steps, and it reuses a
  // version tag when two writes of equal size share a clock tick. Queue and space the writes to match the real thing.
  let writes = Promise.resolve();
  const store = (name) => {
    const s = getStore({ name, siteID: 'local', token, apiURL: `http://localhost:${port}`, consistency: 'strong' });
    const set = (...a) => (writes = writes.catch(() => {}).then(async () => { const r = await s.set(...a); await new Promise((ok) => setTimeout(ok, 25)); return r; }));
    return { get: (...a) => s.get(...a), getWithMetadata: (...a) => s.getWithMetadata(...a), set, delete: (...a) => s.delete(...a) };
  };
  return { blobs, make: (log) => createHandler({ data: store('data'), photoStore: store('photos'), log }), data: store('data') };
}

if (process.argv[1]?.endsWith('netlify-local.mjs')) {
  const { make } = await stores(process.env.DATA_DIR), copies = [make(), make()], types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
  let n = 0;
  http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://localhost:${process.env.PORT}`);
    if (url.pathname.startsWith('/api/')) {
      const body = ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(await req.toArray());
      const r = await copies[n++ % 2](new Request(url, { method: req.method, headers: req.headers, body }), '127.0.0.1');
      res.writeHead(r.status, { ...Object.fromEntries(r.headers), ...(r.headers.getSetCookie().length ? { 'set-cookie': r.headers.getSetCookie() } : {}) });
      return res.end(Buffer.from(await r.arrayBuffer()));
    }
    const path = normalize(url.pathname === '/' ? '/index.html' : url.pathname);
    try { const f = await readFile(join('dist', path)); res.writeHead(200, { 'content-type': types[extname(path)] || 'application/octet-stream' }).end(f); } catch { res.writeHead(404).end(); }
  }).listen(process.env.PORT, () => fetch(`http://localhost:${process.env.PORT}/api/public`));
}
