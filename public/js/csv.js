// CSV reading and writing for the guest list
export function parseCsv(text) {
  text = text.replace(/^\ufeff/, '');
  const first = text.split(/\r?\n/, 1)[0], sep = (first.match(/;/g) || []).length > (first.match(/,/g) || []).length ? ';' : first.includes('\t') && !first.includes(',') ? '\t' : ',';
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"' && !cell) q = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell.replace(/\r$/, '')); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}
// The leading apostrophe stops spreadsheet apps from running guest-entered text as a formula.
const cell = (v) => { v = String(v ?? ''); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return /[",;\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; };
const plain = (v) => String(v ?? '').trim().replace(/^'(?=[=+\-@])/, '');

const COLS = ['Name', 'Phone', 'Email', 'Side', 'Family group', 'People', 'Food', 'Allergies', 'Events', 'Invite code', 'Message'];
export function guestsToCsv(guests, events) {
  const name = Object.fromEntries(events.map((e) => [e.id, e.name]));
  const rows = guests.map((g) => [g.name, g.phone, g.email, g.side, g.family_group, g.party_size, g.food, g.allergies,
    g.invites.map((i) => `${name[i.event_id].replace(/[|=]/g, ' ')} = ${i.status}${i.status === 'accepted' ? ' ' + i.attending : ''}`).join(' | '), g.code, g.message]);
  return '\ufeff' + [COLS, ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
}

const ALIASES = {
  name: ['name', 'guest', 'guest name', 'full name'], phone: ['phone', 'mobile', 'phone number', 'whatsapp', 'contact'], email: ['email', 'e-mail', 'email address'], side: ['side'],
  family_group: ['family group', 'family', 'group'], party_size: ['people', 'number of people', 'party size', 'count', 'guests'], food: ['food', 'food preference', 'diet'], allergies: ['allergies', 'allergy'], events: ['events', 'events invited to', 'invited to'],
};
export function csvToGuests(text, events, existing) {
  const [head, ...rows] = parseCsv(text);
  if (!head) throw new Error('This file is empty.');
  const col = {};
  for (const [k, names] of Object.entries(ALIASES)) col[k] = head.findIndex((h) => names.includes(h.trim().toLowerCase()));
  if (col.name < 0) throw new Error('The first row needs column titles, including one called “Name”.');
  const key = (g) => `${g.name.toLowerCase()}|${g.phone.replace(/\D/g, '').slice(-10)}`;
  const seen = new Set(existing.map(key)), good = [], problems = []; let skipped = 0;
  rows.forEach((r, n) => {
    const at = (k) => (col[k] < 0 ? '' : plain(r[col[k]])), errs = [];
    const g = { name: at('name'), phone: at('phone'), email: at('email'), family_group: at('family_group'), allergies: at('allergies') };
    if (!g.name) errs.push('name is missing');
    if (g.phone && !(/^\+?[\d\s()-]+$/.test(g.phone) && g.phone.replace(/\D/g, '').length >= 7)) errs.push(`phone “${g.phone}” is not valid`);
    if (g.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(g.email)) errs.push(`email “${g.email}” is not valid`);
    const side = at('side').toLowerCase(); g.side = side.startsWith('g') ? 'groom' : 'bride';
    if (side && !/^(bride|groom|b$|g$)/.test(side)) errs.push(`side “${at('side')}” should be bride or groom`);
    g.party_size = at('party_size') === '' ? 1 : Number(at('party_size'));
    if (!Number.isInteger(g.party_size) || g.party_size < 1 || g.party_size > 50) errs.push('people should be from 1 to 50');
    const food = at('food').toLowerCase().replace(/[\s_]+/g, '-').replace('vegetarian', 'veg').replace('nonveg', 'non-veg'); g.food = food;
    if (!['', 'veg', 'non-veg', 'jain', 'vegan'].includes(food)) errs.push(`food “${at('food')}” should be veg, non-veg, Jain or vegan`);
    g.invites = [];
    for (const part of at('events').split(/[|;]/).map((s) => s.trim()).filter(Boolean)) {
      const [nm, st = ''] = part.split('=').map((s) => s.trim()), e = events.find((x) => x.name.replace(/[|=]/g, ' ').trim().toLowerCase() === nm.toLowerCase());
      if (!e) { errs.push(`there is no event called “${nm}”`); continue; }
      const m = st.toLowerCase().match(/^(accepted|declined)?\s*(\d+)?/), status = m[1] || 'pending';
      if (!g.invites.some((i) => i.id === e.id)) g.invites.push({ id: e.id, status, attending: status === 'accepted' ? Math.max(1, Math.min(g.party_size || 1, Number(m[2]) || g.party_size)) : 0 });
    }
    if (errs.length) return problems.push(`Row ${n + 2}${g.name ? ` (${g.name})` : ''}: ${errs.join('; ')}.`);
    if (seen.has(key(g))) return skipped++;
    seen.add(key(g)); good.push(g);
  });
  return { good, problems, skipped };
}
