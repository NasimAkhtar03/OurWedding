// Usage: npm run reset-link bride   (or groom)
// For when someone has lost both their password and their reset codes.
import { join } from 'node:path';
import { openDb } from './db.js';
import { makeLink } from './app.js';

const role = process.argv[2];
if (!['bride', 'groom'].includes(role)) { console.error('Usage: npm run reset-link bride|groom'); process.exit(1); }
const db = openDb(join(process.env.DATA_DIR || 'data', 'wedding.db'));
const kind = db.get('SELECT 1 FROM users WHERE role=?', role) ? 'reset' : 'setup';
console.log((process.env.PUBLIC_URL || `http://localhost:${process.env.PORT || 3000}`).replace(/\/$/, '') + makeLink(db, role, kind, 2));
