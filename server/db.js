import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS wedding (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  bride_name TEXT NOT NULL DEFAULT '', groom_name TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '', style TEXT NOT NULL DEFAULT '', colors TEXT NOT NULL DEFAULT '',
  guest_estimate INTEGER NOT NULL DEFAULT 0, total_budget REAL NOT NULL DEFAULT 0,
  welcome TEXT NOT NULL DEFAULT '', share_token TEXT);
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY, role TEXT NOT NULL UNIQUE CHECK (role IN ('bride','groom')),
  login_id TEXT NOT NULL UNIQUE, password TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS recovery_codes (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, hash TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS links (
  hash TEXT PRIMARY KEY, role TEXT NOT NULL, kind TEXT NOT NULL, expires_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS attempts (key TEXT PRIMARY KEY, n INTEGER NOT NULL, until INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS uploads (
  id TEXT PRIMARY KEY, mime TEXT NOT NULL, bytes BLOB NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS venues (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, address TEXT NOT NULL DEFAULT '', map_url TEXT NOT NULL DEFAULT '',
  capacity INTEGER NOT NULL DEFAULT 0, price REAL NOT NULL DEFAULT 0, notes TEXT NOT NULL DEFAULT '',
  photos TEXT NOT NULL DEFAULT '[]', is_final INTEGER NOT NULL DEFAULT 0, sample INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, date TEXT NOT NULL DEFAULT '', start_time TEXT NOT NULL DEFAULT '',
  end_time TEXT NOT NULL DEFAULT '', venue_id INTEGER REFERENCES venues(id) ON DELETE SET NULL,
  dress_code TEXT NOT NULL DEFAULT '', description TEXT NOT NULL DEFAULT '',
  is_main INTEGER NOT NULL DEFAULT 0, position REAL NOT NULL DEFAULT 0, sample INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS guests (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, phone TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '',
  side TEXT NOT NULL DEFAULT 'bride', family_group TEXT NOT NULL DEFAULT '', party_size INTEGER NOT NULL DEFAULT 1,
  food TEXT NOT NULL DEFAULT '', allergies TEXT NOT NULL DEFAULT '', message TEXT NOT NULL DEFAULT '',
  code TEXT NOT NULL UNIQUE, sample INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS invites (
  guest_id INTEGER NOT NULL REFERENCES guests(id) ON DELETE CASCADE,
  event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending', attending INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (guest_id, event_id));
CREATE TABLE IF NOT EXISTS sessions (
  hash TEXT PRIMARY KEY, user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  guest_id INTEGER REFERENCES guests(id) ON DELETE CASCADE, expires_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS tasks (
  id INTEGER PRIMARY KEY, title TEXT NOT NULL, notes TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'todo',
  assignee TEXT NOT NULL DEFAULT 'both', due_date TEXT NOT NULL DEFAULT '', priority TEXT NOT NULL DEFAULT 'medium',
  lead_days INTEGER NOT NULL DEFAULT 0, position REAL NOT NULL DEFAULT 0, sample INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS caterers (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, phone TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '',
  price_per_plate REAL NOT NULL DEFAULT 0, notes TEXT NOT NULL DEFAULT '', sample INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS catering (
  event_id INTEGER PRIMARY KEY REFERENCES events(id) ON DELETE CASCADE,
  caterer_id INTEGER REFERENCES caterers(id) ON DELETE SET NULL,
  price_per_plate REAL NOT NULL DEFAULT 0, extra_cost REAL NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS dishes (
  id INTEGER PRIMARY KEY, event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  category TEXT NOT NULL, name TEXT NOT NULL, diet TEXT NOT NULL DEFAULT 'veg',
  allergens TEXT NOT NULL DEFAULT '', sample INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS budget (
  id INTEGER PRIMARY KEY, category TEXT NOT NULL, title TEXT NOT NULL, vendor TEXT NOT NULL DEFAULT '',
  planned REAL NOT NULL DEFAULT 0, actual REAL NOT NULL DEFAULT 0, paid REAL NOT NULL DEFAULT 0,
  due_date TEXT NOT NULL DEFAULT '', from_catering INTEGER NOT NULL DEFAULT 0, sample INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS designs (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, design TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1,
  is_live INTEGER NOT NULL DEFAULT 0, sample INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS timeline (
  id INTEGER PRIMARY KEY, event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE, title TEXT NOT NULL,
  time TEXT NOT NULL DEFAULT '', next_day INTEGER NOT NULL DEFAULT 0, owner TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '', done INTEGER NOT NULL DEFAULT 0, sample INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS travel (
  guest_id INTEGER PRIMARY KEY REFERENCES guests(id) ON DELETE CASCADE,
  arrive_date TEXT NOT NULL DEFAULT '', arrive_time TEXT NOT NULL DEFAULT '', arrive_by TEXT NOT NULL DEFAULT '', arrive_at TEXT NOT NULL DEFAULT '',
  leave_date TEXT NOT NULL DEFAULT '', leave_time TEXT NOT NULL DEFAULT '', needs_pickup INTEGER NOT NULL DEFAULT 0, needs_room INTEGER NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '', hotel TEXT NOT NULL DEFAULT '', room TEXT NOT NULL DEFAULT '',
  pickup_by TEXT NOT NULL DEFAULT '', pickup_phone TEXT NOT NULL DEFAULT '', pickup_time TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS songs (
  id INTEGER PRIMARY KEY, guest_id INTEGER REFERENCES guests(id) ON DELETE SET NULL, title TEXT NOT NULL,
  artist TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'asked', sample INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS gallery (
  id TEXT PRIMARY KEY, name TEXT NOT NULL DEFAULT '', approved INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS ideas (
  id INTEGER PRIMARY KEY, event_id INTEGER REFERENCES events(id) ON DELETE SET NULL, category TEXT NOT NULL DEFAULT 'decor', title TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '', photo TEXT NOT NULL DEFAULT '', colors TEXT NOT NULL DEFAULT '[]', chosen INTEGER NOT NULL DEFAULT 0, sample INTEGER NOT NULL DEFAULT 0);
`;

// journal 'WAL' suits a normal server. 'DELETE' keeps everything in one file, so it can be copied to cloud storage.
export function openDb(path, journal = 'WAL') {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  let raw;
  const open = () => {
    raw = new DatabaseSync(path);
    raw.exec(`PRAGMA journal_mode = ${journal}; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;`);
    raw.exec(SCHEMA);
    // Accounts made before user IDs existed: the old email carries on as the user ID.
    if (raw.prepare('PRAGMA table_info(users)').all().some((c) => c.name === 'email')) raw.exec('ALTER TABLE users RENAME COLUMN email TO login_id');
    if (!raw.prepare('PRAGMA table_info(wedding)').all().some((c) => c.name === 'gallery_token')) raw.exec('ALTER TABLE wedding ADD COLUMN gallery_token TEXT');
    // Jain and vegan are no longer guest food choices. Both become vegetarian, and a real guest's need is kept as a note.
    raw.exec(`UPDATE guests SET
      allergies = CASE WHEN sample = 1 THEN allergies ELSE trim(CASE food WHEN 'jain' THEN 'Jain food' ELSE 'Vegan food' END || '; ' || allergies, '; ') END,
      food = 'veg' WHERE food IN ('jain', 'vegan')`);
  };
  open();
  const db = {
    get raw() { return raw; },
    open,
    all: (sql, ...p) => raw.prepare(sql).all(...p).map((r) => ({ ...r })),
    get: (sql, ...p) => { const r = raw.prepare(sql).get(...p); return r && { ...r }; },
    run: (sql, ...p) => raw.prepare(sql).run(...p),
    insert(table, row) {
      const k = Object.keys(row);
      return Number(raw.prepare(`INSERT INTO ${table} (${k.join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...Object.values(row)).lastInsertRowid);
    },
    update(table, id, row) {
      const k = Object.keys(row);
      if (k.length) raw.prepare(`UPDATE ${table} SET ${k.map((c) => c + '=?').join(',')} WHERE id=?`).run(...Object.values(row), id);
    },
    tx(fn) {
      raw.exec('BEGIN IMMEDIATE');
      try { const r = fn(); raw.exec('COMMIT'); return r; } catch (e) { raw.exec('ROLLBACK'); throw e; }
    },
  };
  return db;
}
