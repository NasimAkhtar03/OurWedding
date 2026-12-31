// Pure rules shared by the server and the browser, so both always agree.
export const TZ_OFFSET = '+05:30'; // India Standard Time

export const inr = (n) => '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN');

export function fmtDate(iso, opts = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) {
  if (!iso) return '';
  return new Date(iso + 'T12:00:00Z').toLocaleDateString('en-IN', { timeZone: 'UTC', ...opts });
}
export function fmtTime(t) {
  if (!t) return '';
  const [h, m] = t.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}
export const fmtTimes = (e) => [fmtTime(e.start_time), fmtTime(e.end_time)].filter(Boolean).join(' – ');

// Today's date in India, wherever the device is
export const today = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);

export function eventStart(e) {
  if (!e?.date) return null;
  return new Date(`${e.date}T${e.start_time || '00:00'}:00${TZ_OFFSET}`);
}
// An end time earlier than the start means the event runs past midnight.
// With no end time we assume three hours.
export function eventEnd(e) {
  const start = eventStart(e);
  if (!start) return null;
  if (!e.end_time) return new Date(+start + 3 * 3600e3);
  const end = new Date(`${e.date}T${e.end_time}:00${TZ_OFFSET}`);
  return end <= start ? new Date(+end + 86400e3) : end;
}

export const eventVenue = (e, venues) =>
  venues.find((v) => v.id === e.venue_id) || (e.venue_id ? null : venues.find((v) => v.is_final)) || null;

export function headcount(eventId, guests) {
  const r = { accepted: 0, pending: 0, declined: 0, invited: 0, expected: 0 };
  for (const g of guests) {
    const i = g.invites.find((x) => x.event_id === eventId);
    if (!i) continue;
    r.invited += g.party_size;
    if (i.status === 'accepted') r.accepted += i.attending;
    else if (i.status === 'declined') r.declined += g.party_size;
    else r.pending += g.party_size;
  }
  r.expected = r.accepted + r.pending;
  return r;
}

export function warnings(events, venues, guests) {
  const out = [];
  const timed = events.filter((e) => e.date && e.start_time);
  for (let i = 0; i < timed.length; i++)
    for (let j = i + 1; j < timed.length; j++) {
      const [a, b] = [timed[i], timed[j]];
      if (eventStart(a) < eventEnd(b) && eventStart(b) < eventEnd(a)) {
        const va = eventVenue(a, venues);
        const same = va && va.id === eventVenue(b, venues)?.id;
        const assumed = !a.end_time || !b.end_time ? ' An event with no end time is assumed to last 3 hours.' : '';
        out.push({ type: 'clash', event_ids: [a.id, b.id], text: `${a.name} and ${b.name} overlap in time${same ? ` at ${va.name}` : ''}.${assumed}` });
      }
    }
  for (const e of events) {
    const v = eventVenue(e, venues);
    if (!v?.capacity) continue;
    const h = headcount(e.id, guests);
    if (h.accepted > v.capacity)
      out.push({ type: 'capacity', event_ids: [e.id], text: `${e.name}: ${h.accepted} people have accepted, but ${v.name} holds ${v.capacity}.` });
    else if (h.expected > v.capacity)
      out.push({ type: 'capacity', event_ids: [e.id], text: `${e.name}: up to ${h.expected} people could come, but ${v.name} holds ${v.capacity}.` });
  }
  return out;
}

export function cateringTotals(plan) {
  const rows = plan.events.map((e) => {
    const c = plan.catering.find((x) => x.event_id === e.id) || { price_per_plate: 0, extra_cost: 0, caterer_id: null };
    const h = headcount(e.id, plan.guests);
    return {
      event: e, ...c, plates: h.accepted, pending: h.pending,
      total: h.accepted * c.price_per_plate + c.extra_cost,
      max: h.expected * c.price_per_plate + c.extra_cost,
    };
  });
  return { rows, total: rows.reduce((s, r) => s + r.total, 0), max: rows.reduce((s, r) => s + r.max, 0) };
}

export function budgetTotals(plan) {
  const catering = cateringTotals(plan).total;
  const items = plan.budget.map((b) => {
    const actual = b.from_catering ? catering : b.actual;
    return { ...b, actual, due: Math.max(0, actual - b.paid) };
  });
  const sum = (k) => items.reduce((s, b) => s + b[k], 0);
  const cats = new Map();
  for (const b of items) {
    const c = cats.get(b.category) || { category: b.category, planned: 0, actual: 0 };
    c.planned += b.planned; c.actual += b.actual;
    cats.set(b.category, c);
  }
  return {
    items, planned: sum('planned'), actual: sum('actual'), paid: sum('paid'), due: sum('due'),
    categories: [...cats.values()].sort((a, b) => Math.max(b.planned, b.actual) - Math.max(a.planned, a.actual)),
  };
}

export function guestStatus(g) {
  if (!g.invites.length) return 'not invited';
  if (g.invites.some((i) => i.status === 'pending')) return 'pending';
  return g.invites.some((i) => i.status === 'accepted') ? 'accepted' : 'declined';
}

// Steps of one event in order. Steps after midnight come last.
export const timelineOf = (items, eventId) => items.filter((i) => i.event_id === eventId).sort((a, b) => a.next_day - b.next_day || a.time.localeCompare(b.time) || a.id - b.id);

// A first hour-by-hour plan around the start and end of an event. Steps that would fall on the day before are left out.
export function suggestTimeline(e) {
  const mins = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
  const start = mins(e.start_time); let end = e.end_time ? mins(e.end_time) : start + 180;
  if (end <= start) end += 1440;
  return [
    [start - 240, 'Decorator arrives and sets up', 'Decorator'], [start - 180, 'Sound, lights and power checked', 'Venue manager'], [start - 150, 'Hair, makeup and dressing begin', 'Makeup artist'],
    [start - 120, 'Caterer sets up the kitchen and counters', 'Caterer'], [start - 60, 'Photographer arrives, family portraits', 'Photographer'], [start - 30, 'Welcome desk ready, guests greeted', ''],
    [start, `${e.name} begins`, ''], [Math.round((start + (end - start) / 2) / 15) * 15, 'Food is served', 'Caterer'], [end - 30, 'Group photos and thank-yous', 'Photographer'],
    [end, `${e.name} ends`, ''], [end + 30, 'Gifts and valuables collected', ''], [end + 60, 'Venue cleared and handed back', 'Venue manager'],
  ].filter(([m]) => m >= 0 && m < 2880).map(([m, title, owner]) => ({ title, owner, time: `${String(Math.floor((m % 1440) / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`, next_day: m >= 1440 ? 1 : 0 }));
}

// Where a venue is on the map: the couple's own link, or a search for its name and address.
export const mapLink = (v) => (/^https?:\/\//i.test(v.map_url || '') ? v.map_url : 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent([v.name, v.address].filter(Boolean).join(', ')));

// Live details used by {{placeholders}} in invitations.
export function inviteContext({ wedding, events, venues, guestName }) {
  const main = events.find((e) => e.is_main) || events[0];
  const v = main ? eventVenue(main, venues) : null;
  return {
    bride: wedding.bride_name || 'Bride',
    groom: wedding.groom_name || 'Groom',
    guest: guestName || 'Our dear guest',
    city: wedding.city || '',
    date: main?.date ? fmtDate(main.date) : 'Date to be announced',
    time: main?.start_time ? fmtTime(main.start_time) : 'Time to be announced',
    venue: v ? v.name : 'Venue to be announced',
    address: v?.address || '',
    map_url: v ? mapLink(v) : '',
    events: events.map((e) => e.name + (e.date ? ` · ${fmtDate(e.date, { day: 'numeric', month: 'short' })}` : '') + (e.start_time ? `, ${fmtTime(e.start_time)}` : '')).join('\n'),
  };
}
export const fillText = (text, ctx) => String(text || '').replace(/\{\{\s*(\w+)\s*\}\}/g, (m, k) => (k in ctx ? ctx[k] : m));
