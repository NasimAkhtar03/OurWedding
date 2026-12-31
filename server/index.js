import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from './db.js';
import { seed } from './seed.js';
import { createApp, makeLink } from './app.js';

const port = Number(process.env.PORT) || 3000;
const base = (process.env.PUBLIC_URL || `http://localhost:${port}`).replace(/\/$/, '');
const secure = base.startsWith('https://');
const db = openDb(join(process.env.DATA_DIR || 'data', 'wedding.db'));
seed(db);

const app = createApp(db, { root: join(dirname(fileURLToPath(import.meta.url)), '..'), secure, trustProxy: process.env.TRUST_PROXY === '1' });
app.listen(port, () => {
  console.log(`\nWedding site running at ${base}`);
  // Only the person who can see this log can create the two accounts.
  for (const role of ['bride', 'groom'])
    if (!db.get('SELECT 1 FROM users WHERE role=?', role)) console.log(`${role === 'bride' ? 'Bride' : 'Groom'} setup link (private, works once): ${base}${makeLink(db, role, 'setup', 72)}`);
});
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { db.raw.close(); process.exit(0); });
