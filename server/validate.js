export class HttpError extends Error {
  constructor(status, message, extra) { super(message); this.status = status; this.extra = extra; }
}
export const bad = (m) => new HttpError(400, m);

const str = (label, max = 200, required = false) => (v) => {
  if (v == null) v = '';
  if (typeof v !== 'string') throw bad(`${label} must be text.`);
  v = v.trim();
  if (required && !v) throw bad(`${label} is required.`);
  if (v.length > max) throw bad(`${label} must be ${max} characters or fewer.`);
  return v;
};
const num = (label, max = 1e10, int = false, min = 0) => (v) => {
  const n = v === '' || v == null ? min : Number(v);
  if (!Number.isFinite(n) || n < min || n > max || (int && !Number.isInteger(n)))
    throw bad(`${label} must be a ${int ? 'whole ' : ''}number from ${min} to ${max.toLocaleString('en-IN')}.`);
  return n;
};
const oneOf = (label, list) => (v) => { if (!list.includes(v)) throw bad(`Choose a valid ${label.toLowerCase()}.`); return v; };
const bool = (v) => (v ? 1 : 0);
const date = (label) => (v) => {
  if (!v) return '';
  if (typeof v !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(v) || Number.isNaN(+new Date(v)) || new Date(v).toISOString().slice(0, 10) !== v) throw bad(`${label} is not a valid date.`);
  return v;
};
const time = (label) => (v) => {
  if (!v) return '';
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) throw bad(`${label} is not a valid time.`);
  return v;
};
export const loginId = (v) => {
  v = str('User ID', 60, true)(v).toLowerCase();
  if (!/^[a-z0-9][a-z0-9._@+-]{2,59}$/.test(v)) throw bad('Use a user ID of 3 to 60 letters or numbers, with no spaces.');
  return v;
};
const phone = (v) => {
  v = str('Phone', 30)(v);
  if (v && !(/^\+?[\d\s()-]+$/.test(v) && v.replace(/\D/g, '').length >= 7 && v.replace(/\D/g, '').length <= 15)) throw bad('Enter a valid phone number.');
  return v;
};
const url = (v) => {
  v = str('Location link', 1000)(v);
  if (!v) return '';
  try { if (!/^https?:$/.test(new URL(v).protocol)) throw 0; } catch { throw bad('The location link must start with https://'); }
  return v;
};
const ref = (v) => {
  if (v == null || v === '') return null;
  if (!Number.isInteger(Number(v))) throw bad('Invalid selection.');
  return Number(v);
};
export const uploadId = /^[\w-]{22}$/;
const photos = (v) => {
  if (!Array.isArray(v) || v.length > 8 || !v.every((p) => uploadId.test(p))) throw bad('A venue can have up to 8 photos.');
  return JSON.stringify(v);
};

const onePhoto = (v) => { if (v && !uploadId.test(v)) throw bad('That photo could not be used.'); return v || ''; };
const colors = (v) => {
  if (!Array.isArray(v) || v.length > 6 || !v.every((c) => /^#[0-9a-f]{6}$/i.test(c))) throw bad('Choose up to 6 colors.');
  return JSON.stringify(v);
};

export const FOODS = ['', 'veg', 'non-veg'];
export const STATUSES = ['pending', 'accepted', 'declined'];

export const TABLES = {
  tasks: {
    title: str('Task name', 200, true), notes: str('Notes', 2000), status: oneOf('Status', ['todo', 'doing', 'done']),
    assignee: oneOf('Assignee', ['bride', 'groom', 'both']), due_date: date('Due date'), priority: oneOf('Priority', ['low', 'medium', 'high']),
  },
  venues: {
    name: str('Venue name', 150, true), address: str('Address', 400), map_url: url, capacity: num('Capacity', 100000, true),
    price: num('Price'), notes: str('Notes', 2000), photos,
  },
  events: {
    name: str('Event name', 80, true), date: date('Date'), start_time: time('Start time'), end_time: time('End time'),
    venue_id: ref, dress_code: str('Dress code', 200), description: str('Description', 1000),
  },
  caterers: {
    name: str('Caterer name', 150, true), phone, price_per_plate: num('Price per plate', 1e6), notes: str('Notes', 2000),
  },
  dishes: {
    event_id: ref, category: oneOf('Category', ['starters', 'mains', 'desserts', 'drinks']), name: str('Dish name', 150, true),
    diet: oneOf('Diet', ['veg', 'non-veg', 'jain', 'vegan']), allergens: str('Allergens', 300),
  },
  budget: {
    category: str('Category', 60, true), title: str('Item', 150, true), vendor: str('Vendor', 150),
    planned: num('Planned cost'), actual: num('Actual cost'), paid: num('Amount paid'), due_date: date('Due date'), from_catering: bool,
  },
  timeline: {
    title: str('What happens', 200, true), event_id: ref, time: (v) => { if (!v) throw bad('Choose a time.'); return time('Time')(v); }, next_day: bool,
    owner: str('Who is responsible', 100), phone, notes: str('Notes', 1000), done: bool,
  },
  songs: { title: str('Song', 200, true), artist: str('Singer or film', 200), status: oneOf('Status', ['asked', 'yes', 'no']) },
  ideas: {
    title: str('Idea', 150, true), category: oneOf('Type', ['decor', 'flowers', 'colors', 'lighting', 'tables', 'other']), event_id: ref,
    notes: str('Notes', 1000), photo: onePhoto, colors, chosen: bool,
  },
  guests: {
    name: str('Guest name', 150, true), phone, side: oneOf('Side', ['bride', 'groom']), family_group: str('Family group', 100),
    party_size: num('Number of people', 50, true, 1), food: oneOf('Food preference', FOODS), allergies: str('Allergies', 500),
  },
};
// What guests may tell the couple about their own travel, and what only the couple may fill in.
export const MY_TRAVEL = {
  arrive_date: date('Arrival date'), arrive_time: time('Arrival time'), arrive_by: oneOf('way to travel', ['', 'flight', 'train', 'road']), arrive_at: str('Airport or station', 200),
  leave_date: date('Departure date'), leave_time: time('Departure time'), needs_pickup: bool, needs_room: bool, note: str('Note', 500),
};
export const TRAVEL = { ...MY_TRAVEL, hotel: str('Hotel', 150), room: str('Room numbers', 60), pickup_by: str('Driver', 100), pickup_phone: phone, pickup_time: time('Pickup time') };
export const WEDDING = {
  bride_name: str("Bride's name", 80, true), groom_name: str("Groom's name", 80, true), city: str('City', 80), style: str('Style', 200),
  colors: str('Colors', 200), guest_estimate: num('Approximate guests', 100000, true), total_budget: num('Budget'), welcome: str('Welcome message', 500),
};
export const text = str;

export function clean(spec, body, partial) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw bad('Invalid request.');
  const out = {};
  for (const [k, fn] of Object.entries(spec)) {
    if (k in body) out[k] = fn(body[k]);
    else if (!partial && k === 'title' || !partial && k === 'name') out[k] = fn('');
  }
  return out;
}

const clamp = (v, lo, hi, d) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const color = (v, d) => (/^#[0-9a-f]{6}$/i.test(v) ? v : d);
const pick = (v, list) => (list.includes(v) ? v : list[0]);
export const FONTS = ['Cormorant Garamond', 'Great Vibes', 'Cinzel', 'Playfair Display', 'Mulish'];

// Rebuilds a design from known fields only; anything unexpected is dropped.
export function cleanDesign(d) {
  if (!d || typeof d !== 'object' || !Array.isArray(d.elements)) throw bad('This design could not be read.');
  if (d.elements.length > 60) throw bad('A design can have up to 60 elements.');
  const b = d.background || {};
  const photo = (p) => (uploadId.test(p) ? p : '');
  return {
    background: {
      type: pick(b.type, ['solid', 'gradient', 'photo']), color: color(b.color, '#fffaf0'), color2: color(b.color2, '#f5e6d0'),
      photo: photo(b.photo), veil: clamp(b.veil, 0, 0.95, 0.4),
      ornament: pick(b.ornament, ['none', 'frame', 'mandala', 'floral', 'arch', 'marigold']), ornamentColor: color(b.ornamentColor, '#b8893b'),
    },
    elements: d.elements.map((e, i) => {
      const base = {
        id: String(e.id || i).slice(0, 40), type: pick(e.type, ['text', 'photo', 'divider']),
        x: clamp(e.x, -900, 990, 100), y: clamp(e.y, -1300, 1390, 100), w: clamp(e.w, 30, 2000, 400), h: clamp(e.h, 4, 2800, 100), color: color(e.color, '#5b1a2b'),
      };
      if (base.type === 'text') return { ...base, text: String(e.text ?? '').slice(0, 1000), font: pick(e.font, FONTS), size: clamp(e.size, 12, 260, 40), align: pick(e.align, ['center', 'left', 'right']), bold: !!e.bold, italic: !!e.italic, spacing: clamp(e.spacing, 0, 30, 0), line: clamp(e.line, 0.8, 2.5, 1.25) };
      if (base.type === 'photo') return { ...base, photo: photo(e.photo), shape: pick(e.shape, ['rect', 'circle', 'arch']) };
      return base;
    }),
  };
}
export const designPhotos = (d) => [d.background.photo, ...d.elements.map((e) => e.photo)].filter(Boolean);
