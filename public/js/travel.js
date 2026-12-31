import { html, useState, usePlan, useAct, api, toast, copy, Btn, Head, Modal, Form, Empty, Sample } from './core.js';
import { fmtDate, fmtTime, mapLink } from './shared/calc.js';

const BY = [['', 'Not decided yet'], ['flight', 'Flight'], ['train', 'Train'], ['road', 'Car or bus']];
// What guests tell the couple. The couple can fill this in for them too.
const GUEST_FIELDS = [
  { k: 'arrive_date', label: 'Arriving on', type: 'date', half: true }, { k: 'arrive_time', label: 'Arrival time', type: 'time', half: true },
  { k: 'arrive_by', label: 'Coming by', type: 'select', options: BY, half: true }, { k: 'arrive_at', label: 'Airport or station, and flight or train number', max: 200, half: true },
  { k: 'leave_date', label: 'Leaving on', type: 'date', half: true }, { k: 'leave_time', label: 'Departure time', type: 'time', half: true },
  { k: 'needs_pickup', label: 'Needs a pickup on arrival', type: 'check' }, { k: 'needs_room', label: 'Needs a place to stay', type: 'check' },
];
const NOTE = { k: 'note', label: 'Anything else about travel or stay', type: 'area', max: 500 };
const EMPTY = { arrive_date: '', arrive_time: '', arrive_by: '', arrive_at: '', leave_date: '', leave_time: '', needs_pickup: 0, needs_room: 0, note: '', hotel: '', room: '', pickup_by: '', pickup_phone: '', pickup_time: '' };
const short = (d) => fmtDate(d, { weekday: 'short', day: 'numeric', month: 'short' });
const when = (d, t) => [d && short(d), fmtTime(t)].filter(Boolean).join(', ');
const arrival = (t) => [when(t.arrive_date, t.arrive_time), t.arrive_by && 'by ' + BY.find((b) => b[0] === t.arrive_by)[1].toLowerCase(), t.arrive_at].filter(Boolean).join(' · ');

export function Travel() {
  const { plan } = usePlan(), act = useAct();
  const [edit, setEdit] = useState(null), [f, setF] = useState('all');
  const rows = plan.guests.map((g) => { const t = plan.travel.find((x) => x.guest_id === g.id); return { g, t: { ...EMPTY, ...t }, told: !!t }; })
    .filter((r) => r.told || r.g.invites.some((i) => i.status === 'accepted'))
    .sort((a, b) => (a.t.arrive_date || '9999').localeCompare(b.t.arrive_date || '9999') || (a.t.arrive_time || '99').localeCompare(b.t.arrive_time || '99') || a.g.name.localeCompare(b.g.name));
  const TESTS = { all: () => true, pickup: (r) => r.t.needs_pickup, room: (r) => r.t.needs_room, todo: (r) => (r.t.needs_pickup && !r.t.pickup_by) || (r.t.needs_room && !r.t.hotel), none: (r) => !r.told };
  const count = (k) => rows.filter(TESTS[k]).length, shown = rows.filter(TESTS[f]);
  const pickups = rows.filter(TESTS.pickup), rooms = rows.filter(TESTS.room), hotels = [...new Set(plan.travel.map((t) => t.hotel).filter(Boolean))], drivers = [...new Set(plan.travel.map((t) => t.pickup_by).filter(Boolean))];
  const list = () => ['Pickups', '', ...pickups.map(({ g, t }) => `${g.name}, ${g.party_size} ${g.party_size === 1 ? 'person' : 'people'}${g.phone ? ', ' + g.phone : ''}\n   ${arrival(t) || 'Arrival not known yet'}${t.pickup_time ? '\n   Pickup at ' + fmtTime(t.pickup_time) : ''}${t.pickup_by ? '\n   Driver: ' + [t.pickup_by, t.pickup_phone].filter(Boolean).join(', ') : ''}${t.hotel ? '\n   Going to ' + t.hotel : ''}`)].join('\n');
  const fields = [...GUEST_FIELDS,
    { k: 'hotel', label: 'Hotel or place to stay', max: 150, half: true, list: hotels }, { k: 'room', label: 'Room numbers', max: 60, half: true },
    { k: 'pickup_by', label: 'Who picks them up', max: 100, half: true, list: drivers }, { k: 'pickup_phone', label: 'Driver’s phone', type: 'tel', max: 30, half: true }, { k: 'pickup_time', label: 'Pickup time', type: 'time', half: true }, NOTE];
  return html`<${Head} title="Travel & stay" text="Guests can add their own travel plans. They see only their own hotel and pickup."><${Btn} icon="copy" disabled=${!pickups.length} onClick=${() => copy(list(), 'Pickup list copied')}>Copy pickup list<//><//>
    <div class="tiles"><div class="card tile"><h2>Pickups arranged</h2><b>${pickups.filter((r) => r.t.pickup_by).length} of ${pickups.length}</b><p>${pickups.reduce((s, r) => s + r.g.party_size, 0)} people need a pickup</p></div>
      <div class="card tile"><h2>Stays arranged</h2><b>${rooms.filter((r) => r.t.hotel).length} of ${rooms.length}</b><p>${rooms.reduce((s, r) => s + r.g.party_size, 0)} people need a room</p></div></div>
    <div class="tabs" role="group" aria-label="Show">${[['all', 'Everyone'], ['todo', 'Still to arrange'], ['pickup', 'Need a pickup'], ['room', 'Need a room'], ['none', 'No plans yet']].map(([k, l]) => html`<button aria-pressed=${f === k} onClick=${() => setF(k)}>${l} (${count(k)})</button>`)}</div>
    ${!rows.length ? html`<${Empty} title="No travel plans yet" text="Guests appear here once they accept an invitation. They can then add when they arrive and whether they need a room or a pickup." />` : !shown.length ? html`<${Empty} title="No one here" text="No guests match this right now." />`
      : html`<ul class="guests">${shown.map(({ g, t, told }) => html`<li key=${g.id} class="card"><div class="grow"><h3>${g.name} <${Sample} on=${g.sample} /></h3><p class="muted">${[`${g.party_size} ${g.party_size === 1 ? 'person' : 'people'}`, g.phone].filter(Boolean).join(' · ')}</p>
          <p>${told ? html`<strong>Arrives:</strong> ${arrival(t) || 'not known yet'}` : 'No travel plans yet'}</p>${(t.leave_date || t.leave_time) && html`<p><strong>Leaves:</strong> ${when(t.leave_date, t.leave_time)}</p>`}${t.note && html`<p class="guest-note">${t.note}</p>`}
          <div class="tags">${t.needs_pickup || t.pickup_by ? html`<span class=${'tag ' + (t.pickup_by ? 's-accepted' : 's-pending')}>${t.pickup_by ? `Pickup: ${[t.pickup_by, fmtTime(t.pickup_time)].filter(Boolean).join(', ')}` : 'Pickup to arrange'}</span>` : ''}${t.needs_room || t.hotel ? html`<span class=${'tag ' + (t.hotel ? 's-accepted' : 's-pending')}>${t.hotel ? `Stay: ${t.hotel}${t.room ? ', room ' + t.room : ''}` : 'Room to arrange'}</span>` : ''}</div></div>
          <${Btn} icon="edit" label=${`Travel for ${g.name}`} onClick=${() => setEdit({ g, t })}>${told ? 'Edit' : 'Add plans'}<//></li>`)}</ul>`}
    ${edit && html`<${Modal} title=${`Travel for ${edit.g.name}`} onClose=${() => setEdit(null)}><${Form} fields=${fields} initial=${{ ...edit.t, id: edit.g.id }} submit="Save travel" onCancel=${() => setEdit(null)} onSave=${async (v) => { if (await act('PUT', '/plan/travel/' + edit.g.id, v, 'Travel saved')) setEdit(null); }} /><//>`}`;
}

// The guest's own form
export function MyTravel({ travel, load }) {
  const t = { ...EMPTY, ...travel }, mine = [...GUEST_FIELDS.map((f) => (f.k === 'needs_pickup' ? { ...f, label: 'Please arrange a pickup for us' } : f.k === 'needs_room' ? { ...f, label: 'We need a place to stay' } : f)), NOTE];
  const save = async (v) => { try { await api('PUT', '/guest/travel', v); await load(); toast('Thank you. The couple can see your travel plans.'); } catch (e) { toast(e.message, true); } };
  return html`<section class="card my-travel"><h2>Travel and stay</h2><p class="muted">Coming from out of town? Tell us when you arrive so we can help. You can change this at any time.</p>
    ${(t.hotel || t.pickup_by) && html`<div class="notice"><div>${t.hotel && html`<p><strong>Your stay:</strong> <a target="_blank" rel="noopener" href=${mapLink({ name: t.hotel })}>${t.hotel}</a>${t.room && `, room ${t.room}`}</p>`}${t.pickup_by && html`<p><strong>Your pickup:</strong> ${[t.pickup_by, t.pickup_time && 'at ' + fmtTime(t.pickup_time)].filter(Boolean).join(' ')}${t.pickup_phone && html`, <a href=${'tel:' + t.pickup_phone.replace(/[^+\d]/g, '')}>${t.pickup_phone}</a>`}</p>`}</div></div>`}
    <${Form} key=${mine.map((f) => t[f.k]).join('|')} fields=${mine} initial=${{ ...t, id: 1 }} submit="Save travel plans" onSave=${save} /></section>`;
}
