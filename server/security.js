import { randomBytes, randomInt, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt);
const OPTS = { N: 32768, r: 8, p: 2, maxmem: 128 * 1024 * 1024 };

export const token = (n = 32) => randomBytes(n).toString('base64url');
export const sha = (s) => createHash('sha256').update(String(s)).digest('hex');

export async function hashPassword(pw) {
  const salt = randomBytes(16);
  return `${salt.toString('hex')}:${(await scryptAsync(pw, salt, 64, OPTS)).toString('hex')}`;
}
const DUMMY = `${'00'.repeat(16)}:${'00'.repeat(64)}`;
// Always does the hashing work, so timing does not reveal whether an email exists.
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

export function limiter(max, windowMs) {
  const hits = new Map();
  setInterval(() => { const now = Date.now(); for (const [k, v] of hits) if (v.until < now) hits.delete(k); }, 60000).unref();
  return {
    blocked(key) { const h = hits.get(key); return !!h && h.until > Date.now() && h.n >= max; },
    hit(key) {
      const h = hits.get(key);
      if (!h || h.until < Date.now()) hits.set(key, { n: 1, until: Date.now() + windowMs });
      else h.n++;
    },
    clear(key) { hits.delete(key); },
  };
}
