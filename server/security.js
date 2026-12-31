import { randomBytes, randomInt, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt);
const OPTS = { N: 32768, r: 8, p: 2, maxmem: 128 * 1024 * 1024 };

export const token = (n = 32) => randomBytes(n).toString('base64url');
// The same photo always gets the same ID, so a repeated upload is not stored twice.
export const photoId = (bytes) => createHash('sha256').update(bytes).digest('base64url').slice(0, 22);
export const sha = (s) => createHash('sha256').update(String(s)).digest('hex');

export async function hashPassword(pw) {
  const salt = randomBytes(16);
  return `${salt.toString('hex')}:${(await scryptAsync(pw, salt, 64, OPTS)).toString('hex')}`;
}
const DUMMY = `${'00'.repeat(16)}:${'00'.repeat(64)}`;
// Always does the hashing work, so timing does not reveal whether a user ID exists.
export async function checkPassword(pw, stored) {
  const [salt, hash] = (stored || DUMMY).split(':');
  const got = await scryptAsync(pw, Buffer.from(salt, 'hex'), 64, OPTS);
  return timingSafeEqual(got, Buffer.from(hash, 'hex')) && !!stored;
}

// No 0/O or 1/I/L, so codes are easy to read aloud.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function code(len = 10) {
  let s = '';
  for (let i = 0; i < len; i++) s += (i && i % 5 === 0 ? '-' : '') + ALPHABET[randomInt(ALPHABET.length)];
  return s;
}
export function normCode(s) {
  const c = String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return c.replace(/(.{5})(?=.)/g, '$1-');
}

// Counts failed tries in the database, so limits hold across restarts and across several copies of the server.
export function limiter(db, name, max, windowMs) {
  const id = (key) => sha(name + ':' + key);
  return {
    blocked: (key) => !!db.get('SELECT 1 FROM attempts WHERE key=? AND until>? AND n>=?', id(key), Date.now(), max),
    hit(key) {
      const now = Date.now();
      db.run('DELETE FROM attempts WHERE until<=?', now);
      db.run('INSERT INTO attempts VALUES (?,1,?) ON CONFLICT DO UPDATE SET n=n+1', id(key), now + windowMs);
    },
    clear: (key) => db.run('DELETE FROM attempts WHERE key=?', id(key)),
  };
}