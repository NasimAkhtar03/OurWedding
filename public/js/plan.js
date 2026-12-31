import { html, useState, useEffect, api, go, toast, ask, copy, waLink, useLive, usePlan, useAct, PlanContext, Icon, Btn, Head, Form, Modal, Countdown, Sample } from './core.js';
import { Codes } from './landing.js';
import { Tasks } from './tasks.js';
import { Guests } from './guests.js';
import { Designer } from './designer.js';
import { Venues } from './venues.js';
import { Catering } from './catering.js';
import { Budget } from './budget.js';
import { Timeline } from './timeline.js';
import { Travel } from './travel.js';
import { Gallery } from './gallery.js';
import { Songs } from './songs.js';
import { MoodBoard } from './moodboard.js';
import { inr, fmtDate, today, warnings, budgetTotals, cateringTotals, headcount, guestStatus } from './shared/calc.js';

const NAV = [
  ['home', 'Overview', 'home', () => html`<${Home} />`], ['tasks', 'Tasks', 'check', () => html`<${Tasks} />`],
  ['guests', 'Guests', 'guests', () => html`<${Guests} />`], ['invitation', 'Invitation', 'mail', () => html`<${Designer} />`],
  ['venues', 'Venues & events', 'pin', () => html`<${Venues} />`], ['timeline', 'Day-of timeline', 'clock', () => html`<${Timeline} />`], ['catering', 'Catering', 'food', () => html`<${Catering} />`],
  ['budget', 'Budget', 'money', () => html`<${Budget} />`], ['travel', 'Travel & stay', 'car', () => html`<${Travel} />`], ['moodboard', 'Mood board', 'palette', () => html`<${MoodBoard} />`],
  ['songs', 'Song requests', 'music', () => html`<${Songs} />`], ['photos', 'Guest photos', 'photo', () => html`<${Gallery} />`], ['settings', 'Settings', 'gear', (p) => html`<${Settings} ...${p} />`],
];

async function logOut(onOut) {
  try { await api('POST', '/logout'); } catch (e) { return toast(e.message, true); } // stay put if we are in fact still logged in
  onOut();
}

export function Plan({ section, onOut }) {
  const { data, error, load } = useLive('/plan', onOut);
  const [more, setMore] = useState(false);
  useEffect(() => setMore(false), [section]);
  if (!data) return html`<div class="boot"><p>${error || 'Opening your plan…'}</p>${error && html`<${Btn} onClick=${load}>Try again<//>`}</div>`;
  const cur = NAV.find((n) => n[0] === section) || NAV[0];
  const link = ([k, label, icon]) => html`<a key=${k} href=${'#/plan/' + k} aria-current=${cur[0] === k ? 'page' : undefined}><${Icon} n=${icon} /><span>${label}</span></a>`;
  const w = data.wedding;
  return html`<${PlanContext.Provider} value=${{ plan: data, load }}><div class="shell">
    <nav class="side" aria-label="Sections"><a class="brand" href="#/">${w.bride_name || 'Bride'} <i>&</i> ${w.groom_name || 'Groom'}</a>${NAV.map(link)}<button class="logout" onClick=${() => logOut(onOut)}><${Icon} n="out" /><span>Log out</span></button></nav>
    <main class="work">
      ${error && html`<div class="notice warn" role="alert"><${Icon} n="warn" /><p>${error} You may be looking at older information.</p></div>`}
      ${data.has_sample && html`<${SampleBar} />`}
      ${cur[3]({ onOut })}</main>
    <nav class="bottom" aria-label="Sections">${NAV.slice(0, 4).map(link)}<button aria-expanded=${more} aria-current=${NAV.indexOf(cur) > 3 ? 'page' : undefined} onClick=${() => setMore(!more)}><${Icon} n="more" /><span>More</span></button></nav>
    ${more && html`<div class="sheet" onClick=${() => setMore(false)}><div>${NAV.slice(4).map(link)}<button onClick=${() => logOut(onOut)}><${Icon} n="out" /><span>Log out</span></button></div></div>`}
  </div><//>`;
}

function SampleBar() {
  const act = useAct();
  const clear = async () => { if (await ask({ title: 'Remove all sample data?', text: 'Everything tagged “Sample” will be deleted. Anything you added or edited stays, and so do your events and the starter task list.', yes: 'Remove samples' })) act('DELETE', '/plan/sample', null, 'Sample data removed'); };
  return html`<div class="notice"><p>Items tagged <${Sample} on /> are examples to show how things work.</p><${Btn} onClick=${clear}>Remove sample data<//></div>`;
}

const Meter = ({ value, of, label }) => { const p = of > 0 ? Math.round((value / of) * 100) : 0; return html`<div class=${'meter' + (p > 100 ? ' over' : '')} role="img" aria-label=${`${label}: ${p}%`}><i style=${`width:${Math.min(100, p)}%`}></i></div>`; };

function Home() {
  const { plan: p } = usePlan();
  const main = p.events.find((e) => e.is_main), b = budgetTotals(p), cat = cateringTotals(p);
  const done = p.tasks.filter((t) => t.status === 'done').length, limit = p.wedding.total_budget || b.planned;
  const warn = warnings(p.events, p.venues, p.guests), now = today();
  const soon = [
    ...p.tasks.filter((t) => t.due_date && t.status !== 'done').map((t) => ({ d: t.due_date, t: t.title, s: 'Task', href: '#/plan/tasks', sample: t.sample })),
    ...b.items.filter((i) => i.due_date && i.due > 0).map((i) => ({ d: i.due_date, t: `${i.title}: ${inr(i.due)}`, s: 'Payment', href: '#/plan/budget', sample: i.sample })),
  ].sort((x, y) => x.d.localeCompare(y.d)).slice(0, 6);
  const st = { accepted: 0, pending: 0, declined: 0, 'not invited': 0 };
  p.guests.forEach((g) => st[guestStatus(g)]++);
  const notes = p.guests.filter((g) => g.message), photos = p.gallery.filter((x) => !x.approved).length;
  return html`<div class="hero-card"><div><p class="eyebrow">${main?.name || 'Wedding'}</p><h1>${p.wedding.bride_name || 'Bride'} <span class="amp">&</span> ${p.wedding.groom_name || 'Groom'}</h1><p>${main?.date ? fmtDate(main.date) : html`<a href="#/plan/venues">Choose your wedding date</a>`}</p></div>${main?.date && html`<${Countdown} event=${main} />`}</div>
    ${warn.length > 0 && html`<div class="notice warn"><${Icon} n="warn" /><div>${warn.map((x) => html`<p>${x.text}</p>`)}</div><a class="btn" href="#/plan/venues">Review</a></div>`}
    ${photos > 0 && html`<div class="notice"><p>${photos} guest ${photos === 1 ? "photo is" : "photos are"} waiting for your approval.</p><a class="btn" href="#/plan/photos">Look at photos</a></div>`}
    <div class="tiles">
      <a class="card tile" href="#/plan/tasks"><h2>Planning progress</h2><b>${p.tasks.length ? Math.round((done / p.tasks.length) * 100) : 0}%</b><${Meter} value=${done} of=${p.tasks.length} label="Tasks done" /><p>${done} of ${p.tasks.length} tasks done</p></a>
      <a class="card tile" href="#/plan/budget"><h2>Budget used</h2><b>${inr(b.actual)}</b><${Meter} value=${b.actual} of=${limit} label="Budget used" /><p>${b.actual > limit ? `${inr(b.actual - limit)} over ${inr(limit)}` : `of ${inr(limit)}, ${inr(b.due)} still to pay`}</p></a>
      <a class="card tile" href="#/plan/guests"><h2>Replies</h2><b>${st.accepted + st.declined} of ${p.guests.length}</b><${Meter} value=${st.accepted + st.declined} of=${p.guests.length} label="Invitations answered" /><p>${st.accepted} accepted, ${st.declined} declined, ${st.pending} waiting</p></a>
      <a class="card tile" href="#/plan/catering"><h2>Catering so far</h2><b>${inr(cat.total)}</b><p>Up to ${inr(cat.max)} if everyone still to reply comes</p></a>
    </div>
    <div class="cols"><section class="card"><h2>Coming up</h2>${soon.length ? html`<ul class="list">${soon.map((s) => html`<li><a href=${s.href}><span class=${'date' + (s.d < now ? ' late' : '')}>${fmtDate(s.d, { day: 'numeric', month: 'short' })}</span><span class="grow">${s.t} <${Sample} on=${s.sample} /></span><small>${s.d < now ? 'Overdue' : s.s}</small></a></li>`)}</ul>` : html`<p class="muted">No deadlines yet. Add due dates to your tasks and payments to see them here.</p>`}</section>
      <section class="card"><h2>People coming</h2><ul class="list">${p.events.map((e) => { const h = headcount(e.id, p.guests); return html`<li><span class="grow">${e.name}</span><strong>${h.accepted}</strong><small>${h.pending} waiting</small></li>`; })}</ul></section>
      ${notes.length > 0 && html`<section class="card"><h2>Messages from guests</h2>${notes.map((g) => html`<blockquote>${g.message}<cite>${g.name}</cite></blockquote>`)}</section>`}</div>`;
}

function Settings({ onOut }) {
  const { plan: p } = usePlan(), act = useAct();
  const [codes, setCodes] = useState(null), [link, setLink] = useState('');
  const partner = p.me.role === 'bride' ? 'groom' : 'bride';
  const secure = (path, after) => async (v) => {
    if (v.again !== undefined && v.again !== v.password) return toast('The two passwords do not match.', true);
    try { after(await api('POST', path, v)); } catch (e) { toast(e.message, true); }
  };
  const cur = { k: 'current', label: 'Current password', type: 'password', required: true, auto: 'current-password' };
  const makeLink = async () => { try { setLink(location.origin + (await api('POST', '/plan/partner-link')).path); } catch (e) { toast(e.message, true); } };
  return html`<${Head} title="Settings" />
    <div class="cols"><section class="card"><h2>Wedding details</h2><${Form} initial=${{ ...p.wedding, id: 1 }} submit="Save details" onSave=${(v) => act('PATCH', '/plan/wedding', v, 'Details saved')} fields=${[
      { k: 'bride_name', label: 'Bride’s name', required: true, max: 80, half: true }, { k: 'groom_name', label: 'Groom’s name', required: true, max: 80, half: true },
      { k: 'city', label: 'City', max: 80, half: true }, { k: 'guest_estimate', label: 'Approximate guests', type: 'number', min: 0, max: 100000, half: true },
      { k: 'total_budget', label: 'Total budget (₹)', type: 'number', min: 0, step: 'any' }, { k: 'style', label: 'Style' }, { k: 'colors', label: 'Colors' },
      { k: 'welcome', label: 'Welcome message for guests', type: 'area', max: 500 }]} /><p class="muted">Set the date and time of each event in <a href="#/plan/venues">Venues & events</a>.</p></section>
    <div class="stack"><section class="card"><h2>Your account</h2><p>Logged in as ${p.me.login_id}</p><${Btn} icon="out" onClick=${() => logOut(onOut)}>Log out<//></section>
      ${!p.partner_ready && html`<section class="card"><h2>Invite the ${partner}</h2><p>Create a private link so your partner can set up their own login. It works once and lasts 3 days.</p>${link ? html`<p class="linkbox">${link}</p><div class="row"><${Btn} icon="copy" onClick=${() => copy(link, 'Link copied')}>Copy link<//><a class="btn" target="_blank" rel="noopener" href=${waLink('Here is your private link to our wedding plan: ' + link)}>Send on WhatsApp</a></div>` : html`<${Btn} kind="primary" onClick=${makeLink}>Create link<//>`}</section>`}
      <section class="card"><h2>Change password</h2><${Form} key=${'pw' + p.recovery_left} submit="Change password" onSave=${secure('/plan/password', () => toast('Password changed. Other devices have been logged out.'))} fields=${[cur, { k: 'password', label: 'New password', type: 'password', required: true, minlength: 10, auto: 'new-password', help: 'At least 10 characters.' }, { k: 'again', label: 'Type it again', type: 'password', required: true, auto: 'new-password' }]} /></section>
      <section class="card"><h2>Reset codes</h2><p>You have ${p.recovery_left} unused reset codes. Making new ones cancels the old ones.</p><${Form} submit="Make new codes" onSave=${secure('/plan/recovery-codes', (r) => setCodes(r.codes))} fields=${[cur]} /></section></div></div>
    ${codes && html`<${Modal} title="New reset codes" onClose=${() => setCodes(null)}><${Codes} codes=${codes} /><//>`}`;
}
