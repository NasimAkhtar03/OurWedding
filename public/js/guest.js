import { html, useState, useEffect, api, toast, confetti, calm, save as download, useLive, photoUrl, Btn, Countdown, Petals } from './core.js';
import { Invitation, MapButton } from './render.js';
import { MyTravel } from './travel.js';
import { MySongs } from './songs.js';
import { Bismillah, Verse } from './verse.js';
import { fmtDate, fmtTimes, eventStart, eventEnd, eventVenue, inviteContext, mapLink } from './shared/calc.js';

const stamp = (d) => d.toISOString().replace(/[-:]|\.\d{3}/g, '');
const esc = (s) => String(s).replace(/([\\;,])/g, '\\$1').replace(/\r?\n/g, '\\n');
const fold = (l) => l.match(/.{1,60}/gu).join('\r\n '); // calendar files limit line length
export function ics(events, venues, w) {
  const out = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Our Wedding//EN'];
  for (const e of events.filter((x) => x.date)) {
    const v = eventVenue(e, venues), day = e.date.replace(/-/g, '');
    out.push('BEGIN:VEVENT', `UID:event-${e.id}@our-wedding`, `DTSTAMP:${stamp(new Date())}`, ...(e.start_time ? [`DTSTART:${stamp(eventStart(e))}`, `DTEND:${stamp(eventEnd(e))}`] : [`DTSTART;VALUE=DATE:${day}`]),
      `SUMMARY:${esc(`${e.name}: ${w.bride_name} & ${w.groom_name}`)}`, ...(v ? [`LOCATION:${esc([v.name, v.address].filter(Boolean).join(', '))}`] : []), ...(e.dress_code ? [`DESCRIPTION:${esc('Dress code: ' + e.dress_code)}`] : []), 'END:VEVENT');
  }
  return [...out, 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';
}
const google = (e, v, w) => {
  const next = new Date(Date.parse(e.date) + 86400e3).toISOString().slice(0, 10).replace(/-/g, '');
  return 'https://calendar.google.com/calendar/render?' + new URLSearchParams({ action: 'TEMPLATE', text: `${e.name}: ${w.bride_name} & ${w.groom_name}`, dates: e.start_time ? `${stamp(eventStart(e))}/${stamp(eventEnd(e))}` : `${e.date.replace(/-/g, '')}/${next}`, location: v ? [v.name, v.address].filter(Boolean).join(', ') : '', details: e.dress_code ? 'Dress code: ' + e.dress_code : '' });
};

export function GuestArea({ onOut }) {
  const { data, error, load } = useLive('/guest', onOut);
  const [open, setOpen] = useState(false), [gone, setGone] = useState(false);
  useEffect(() => { if (!open) return; const t = setTimeout(() => setGone(true), calm() ? 0 : 2300); return () => clearTimeout(t); }, [open]);
  if (!data) return html`<div class="boot"><p>${error || 'Bringing your invitation…'}</p>${error && html`<${Btn} onClick=${load}>Try again<//>`}</div>`;
  const { wedding: w, guest: g, events, venues, design } = data;
  const main = events.find((e) => e.is_main) || events[0], names = `${w.bride_name || 'Bride'} & ${w.groom_name || 'Groom'}`;
  const ctx = inviteContext({ ...data, guestName: g.name });
  // The card inside the envelope is part of a button, so only the opened invitation has links.
  const card = design ? html`<${Invitation} design=${design} ctx=${ctx} photo=${photoUrl} linked=${gone} />` : html`<div class="plain-invite"><h2>${names}</h2></div>`;
  if (!gone) return html`<main class="envelope-page"><${Petals} /><h1 class=${open ? "fade" : ""}>${g.name}, this is for you</h1><button class=${'envelope' + (open ? ' open' : '')} aria-label="Open your invitation" onClick=${() => setOpen(true)}><span class="env-back"></span><span class="env-card">${card}</span><span class="env-front"></span><span class="env-flap"></span><span class="seal">${(w.bride_name || 'B')[0]}${(w.groom_name || 'G')[0]}</span></button><p>${open ? 'Opening…' : 'Tap the envelope to open it'}</p></main>`;
  return html`<main class="guest-page"><${Petals} />
    <header class="guest-top"><${Bismillah} /><p class="eyebrow">Dear ${g.name}</p><h1>${names}</h1>${w.welcome && html`<p>${w.welcome}</p>`}<${Countdown} event=${main} /></header>
    <div class="guest-invite">${card}<${MapButton} ctx=${ctx} /></div><${Verse} />
    ${!events.length ? html`<section class="card"><h2>Your events</h2><p>The couple have not added your events yet. Please check back soon.</p></section>` : html`
      <${Rsvp} data=${data} load=${load} />
      <section><div class="section-head"><h2>Your schedule</h2>${events.some((e) => e.date) && html`<${Btn} icon="cal" onClick=${() => download(new Blob([ics(events, venues, w)], { type: 'text/calendar' }), 'wedding.ics')}>Add all to my calendar<//>`}</div>
        <ol class="schedule">${events.map((e) => { const v = eventVenue(e, venues); return html`<li class="card" key=${e.id}><h3>${e.name}</h3><p class="when">${e.date ? fmtDate(e.date) : 'Date to be announced'}<br />${fmtTimes(e) || 'Time to be announced'}</p>${e.description && html`<p>${e.description}</p>`}
          <dl><dt>Venue</dt><dd>${v ? html`<strong>${v.name}</strong>${v.address && html`<br />${v.address}`}` : 'To be announced'}</dd>${e.dress_code && html`<dt>Dress code</dt><dd>${e.dress_code}</dd>`}</dl>
          ${v?.photos.length > 0 && html`<div class="photos">${v.photos.map((p, i) => html`<img src=${photoUrl(p)} alt=${`${v.name}, photo ${i + 1}`} loading="lazy" />`)}</div>`}
          <div class="row">${v && html`<a class="btn" target="_blank" rel="noopener" href=${mapLink(v)}>Open map</a>`}${e.date && html`<${Btn} icon="cal" onClick=${() => download(new Blob([ics([e], venues, w)], { type: 'text/calendar' }), `${e.name}.ics`)}>Calendar file<//><a class="btn" target="_blank" rel="noopener" href=${google(e, v, w)}>Google Calendar</a>`}</div></li>`; })}</ol></section>
      ${events.some((e) => e.status === 'accepted') && html`<${MyTravel} travel=${data.travel} load=${load} />`}
      ${data.song_event && html`<${MySongs} songs=${data.songs} event=${data.song_event} load=${load} />`}`}
    ${data.gallery && html`<section class="card my-photos"><h2>Share your photos</h2><p>Took some lovely pictures? Add them to our gallery.</p><a class="btn primary" href=${'#/photos/' + data.gallery}>Add photos</a></section>`}
    <footer><${Btn} kind="ghost" icon="out" onClick=${async () => { await api('POST', '/logout').catch(() => {}); onOut(); }}>Log out<//></footer></main>`;
}

function Rsvp({ data, load }) {
  const { guest: g, events } = data;
  // Only holds what the guest has changed, so updates from the couple still come through.
  const [edits, setEdits] = useState({}), [ev, setEv] = useState({}), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const val = (k) => edits[k] ?? g[k], reply = (e) => ({ status: e.status, attending: Math.min(e.attending || g.party_size, g.party_size), ...ev[e.id] });
  const set = (id, patch) => { setErr(''); setEv((o) => ({ ...o, [id]: { ...o[id], ...patch } })); };
  const waiting = events.filter((e) => reply(e).status === 'pending'), sent = events.some((e) => e.status !== 'pending');
  const send = async (x) => {
    x.preventDefault();
    if (waiting.length === events.length) { setErr('Please choose whether you can come to at least one event.'); return; }
    const coming = events.some((e) => reply(e).status === 'accepted');
    if (coming && !val('food')) { setErr('Please choose a food preference.'); return; }
    setBusy(true);
    try {
      await api('PUT', '/guest/rsvp', { food: val('food'), allergies: val('allergies'), message: val('message'), events: events.map((e) => ({ id: e.id, ...reply(e) })) });
      await load(); setEdits({}); setEv({}); setErr('');
      toast(coming ? 'Thank you! We cannot wait to see you.' : 'Thank you for letting us know. You will be missed.');
      if (coming) confetti();
    } catch (e) { setErr(e.message); }
    setBusy(false);
  };
  return html`<section class="card rsvp"><h2>${sent ? 'Your reply' : 'Will you join us?'}</h2>${sent && html`<p class="muted">We have your reply. You can change it here at any time.</p>`}<form onSubmit=${send}>
    ${events.map((e) => { const r = reply(e); return html`<fieldset key=${e.id}><legend>${e.name}</legend><div class="choice">${[['accepted', 'Joyfully accept'], ['declined', 'Sadly decline']].map(([v, l]) => html`<label><input type="radio" name=${'e' + e.id} checked=${r.status === v} onChange=${() => set(e.id, { status: v })} /><span>${l}</span></label>`)}</div>
      ${r.status === 'accepted' && html`<label class="attend">How many of you will come?<select value=${r.attending} onChange=${(x) => set(e.id, { attending: +x.currentTarget.value })}>${Array.from({ length: g.party_size }, (_, i) => html`<option value=${i + 1}>${i + 1}</option>`)}</select></label>`}</fieldset>`; })}
    <div class="form"><div class="field"><label for="food">Food preference</label><select id="food" value=${val('food')} onChange=${(e) => setEdits({ ...edits, food: e.currentTarget.value })}><option value="">Please choose</option><option value="veg">Vegetarian</option><option value="non-veg">Non-vegetarian</option></select></div>
      <div class="field"><label for="allergies">Allergies</label><input id="allergies" maxlength="500" placeholder="For example, peanuts" value=${val('allergies')} onInput=${(e) => setEdits({ ...edits, allergies: e.currentTarget.value })} /></div>
      <div class="field full"><label for="message">A message for the couple</label><textarea id="message" rows="3" maxlength="1000" value=${val('message')} onInput=${(e) => setEdits({ ...edits, message: e.currentTarget.value })}></textarea></div></div>
    ${err && html`<p class="err" role="alert">${err}</p>`}${waiting.length > 0 && waiting.length < events.length && html`<p class="muted">Still to answer: ${waiting.map((e) => e.name).join(', ')}. You can reply to these later.</p>`}
    <button class="btn primary" disabled=${busy}>${busy ? 'Sending…' : sent ? 'Update my reply' : 'Send my reply'}</button></form></section>`;
}
