import { html, useState, usePlan, useAct, SampleVenue, ask, toast, copy, save as download, waLink, inviteUrl, Btn, Icon, Head, Modal, Form, Empty, Sample } from './core.js';
import { guestStatus, headcount } from './shared/calc.js';
import { guestsToCsv, csvToGuests } from './csv.js';

export const FOOD = { '': 'Not chosen', veg: 'Vegetarian', 'non-veg': 'Non-vegetarian', jain: 'Jain', vegan: 'Vegan' };
const STATUS = { accepted: 'Accepted', declined: 'Declined', pending: 'Waiting', 'not invited': 'No events yet' };
const cap = (s) => s[0].toUpperCase() + s.slice(1);

export function Guests() {
  const { plan } = usePlan(), act = useAct();
  const [edit, setEdit] = useState(null), [share, setShare] = useState(null), [imp, setImp] = useState(null);
  const [q, setQ] = useState(''), [f, setF] = useState({ side: '', status: '', event: '', food: '' });
  const { guests, events } = plan;
  const shown = guests.filter((g) => {
    const s = q.trim().toLowerCase(), digits = s.replace(/\D/g, '');
    const inv = f.event && g.invites.find((i) => i.event_id === +f.event);
    return (!s || [g.name, g.email, g.family_group].some((x) => x.toLowerCase().includes(s)) || (digits.length > 2 && g.phone.replace(/\D/g, '').includes(digits)))
      && (!f.side || g.side === f.side) && (!f.food || g.food === f.food) && (!f.event || inv) && (!f.status || (inv ? inv.status : guestStatus(g)) === f.status);
  });
  const filter = (k, label, opts) => html`<select aria-label=${label} value=${f[k]} onChange=${(e) => setF({ ...f, [k]: e.currentTarget.value })}><option value="">${label}</option>${opts.map(([v, l]) => html`<option value=${v}>${l}</option>`)}</select>`;
  const filtering = q || Object.values(f).some(Boolean);
  const fields = [
    { k: 'name', label: 'Name', required: true, max: 150 }, { k: 'phone', label: 'Phone', type: 'tel', half: true, max: 30, help: 'Used for WhatsApp invitations.' }, { k: 'email', label: 'Email', type: 'email', half: true },
    { k: 'side', label: 'Side', type: 'select', options: [['bride', 'Bride’s side'], ['groom', 'Groom’s side']], half: true }, { k: 'party_size', label: 'Number of people', type: 'number', min: 1, max: 50, required: true, half: true, help: 'Including this guest.' },
    { k: 'family_group', label: 'Family group', half: true, max: 100, list: [...new Set(guests.map((g) => g.family_group).filter(Boolean))] }, { k: 'food', label: 'Food preference', type: 'select', options: Object.entries(FOOD), half: true },
    { k: 'allergies', label: 'Allergies', max: 500 },
  ];
  const submit = async (v, all) => {
    const size = Number(all.party_size);
    const before = JSON.stringify(edit.inv), body = { ...v };
    if ('party_size' in v) body.party_size = size;
    if (!edit.id || JSON.stringify(all.inv) !== before || 'party_size' in v) body.invites = Object.entries(all.inv).map(([id, i]) => ({ id: +id, status: i.status, attending: i.status === 'accepted' ? Math.max(1, Math.min(size, +i.attending || size)) : 0 }));
    if (await act(edit.id ? 'PATCH' : 'POST', '/plan/guests' + (edit.id ? '/' + edit.id : ''), body, 'Guest saved')) setEdit(null);
  };
  const open = (g) => setEdit(g ? { ...g, inv: Object.fromEntries(g.invites.map((i) => [i.event_id, { status: i.status, attending: i.attending }])) } : { side: plan.me.role, party_size: 1, food: '', inv: {} });
  const del = async (g) => { if (await ask({ title: `Remove ${g.name}?`, text: 'Their replies will be deleted and their invite code will stop working.' })) act('DELETE', '/plan/guests/' + g.id, null, 'Guest removed'); };
  const read = async (e) => {
    const input = e.currentTarget, file = input.files[0];
    if (!file) return;
    try { setImp(csvToGuests(await file.text(), events, guests)); } catch (err) { toast(err.message, true); }
    input.value = '';
  };
  const people = guests.reduce((s, g) => s + g.party_size, 0);
  return html`<${Head} title="Guest list" text=${`${guests.length} ${guests.length === 1 ? 'invitation' : 'invitations'} for ${people} people${plan.wedding.guest_estimate ? `, planning for about ${plan.wedding.guest_estimate}` : ''}`}>
      <label class="btn file"><${Icon} n="share" />Import CSV<input type="file" accept=".csv,text/csv" onChange=${read} /></label><${Btn} icon="down" onClick=${() => download(new Blob([guestsToCsv(shown, events)], { type: 'text/csv;charset=utf-8' }), 'wedding-guests.csv')} disabled=${!shown.length}>Export CSV<//><${Btn} kind="primary" icon="plus" onClick=${() => open()}>Add guest<//><//>
    <div class="counts">${events.map((e) => { const h = headcount(e.id, guests); return html`<span><strong>${e.name}</strong> ${h.accepted} coming, ${h.pending} waiting</span>`; })}</div>
    <div class="filters"><input type="search" aria-label="Search guests" placeholder="Search name, phone, email or family" value=${q} onInput=${(e) => setQ(e.currentTarget.value)} />
      ${filter('side', 'Both sides', [['bride', 'Bride’s side'], ['groom', 'Groom’s side']])}${filter('event', 'All events', events.map((e) => [String(e.id), e.name]))}${filter('status', 'Any reply', Object.entries(STATUS))}${filter('food', 'Any food', Object.entries(FOOD).slice(1))}
      ${filtering && html`<${Btn} kind="ghost" onClick=${() => { setQ(''); setF({ side: '', status: '', event: '', food: '' }); }}>Clear<//>`}</div>
    ${!guests.length ? html`<${Empty} title="Your guest list starts here" text="Add your first guest, or import a list from a spreadsheet."><${Btn} kind="primary" icon="plus" onClick=${() => open()}>Add guest<//><//>`
      : !shown.length ? html`<${Empty} title="No matching guests" text="Try a different search, or clear the filters." />`
        : html`<ul class="guests">${shown.map((g) => { const st = guestStatus(g); return html`<li key=${g.id} class="card"><div class="grow"><h3>${g.name} <${Sample} on=${g.sample} /></h3><p class="muted">${[cap(g.side) + '’s side', g.family_group, `${g.party_size} ${g.party_size === 1 ? 'person' : 'people'}`, g.food && FOOD[g.food], g.phone, g.email].filter(Boolean).join(' · ')}</p>
          ${g.allergies && html`<p class="allergy">Allergies: ${g.allergies}</p>`}<div class="tags">${g.invites.map((i) => html`<span class=${'tag s-' + i.status}>${events.find((e) => e.id === i.event_id)?.name}: ${i.status === 'accepted' ? i.attending + ' coming' : STATUS[i.status].toLowerCase()}</span>`)}</div></div>
          <span class=${'status s-' + st.replace(' ', '')}>${STATUS[st]}</span><div class="row tight"><${Btn} icon="mail" onClick=${() => setShare(g)}>Invite<//><${Btn} kind="ghost" icon="edit" label=${`Edit ${g.name}`} onClick=${() => open(g)} /><${Btn} kind="ghost" icon="trash" label=${`Remove ${g.name}`} onClick=${() => del(g)} /></div></li>`; })}</ul>`}
    ${edit && html`<${Modal} title=${edit.id ? 'Edit guest' : 'Add guest'} onClose=${() => setEdit(null)}><${Form} fields=${fields} initial=${edit} onSave=${submit} onCancel=${() => setEdit(null)} submit="Save guest" extra=${(v, setV) => {
      const inv = v.inv, set = (id, x) => setV((o) => { const n = { ...o.inv }; if (x) n[id] = x; else delete n[id]; return { ...o, inv: n }; });
      return html`<fieldset class="full"><legend>Invited to</legend><${Btn} kind="ghost" onClick=${() => setV((o) => ({ ...o, inv: Object.fromEntries(events.map((e) => [e.id, o.inv[e.id] || { status: 'pending', attending: 0 }])) }))}>Invite to all events<//>
        ${events.map((e) => html`<div class="inv-row"><label class="check"><input type="checkbox" checked=${!!inv[e.id]} onChange=${(x) => set(e.id, x.currentTarget.checked ? { status: 'pending', attending: 0 } : null)} /><span>${e.name}</span></label>
          ${inv[e.id] && html`<select aria-label=${`${e.name} reply`} value=${inv[e.id].status} onChange=${(x) => set(e.id, { status: x.currentTarget.value, attending: x.currentTarget.value === 'accepted' ? +v.party_size || 1 : 0 })}><option value="pending">Waiting</option><option value="accepted">Accepted</option><option value="declined">Declined</option></select>
          ${inv[e.id].status === 'accepted' && html`<input type="number" aria-label=${`${e.name} number attending`} min="1" max=${v.party_size} value=${inv[e.id].attending} onInput=${(x) => set(e.id, { ...inv[e.id], attending: x.currentTarget.value })} />`}`}</div>`)}</fieldset>`; }} /><//>`}
    ${share && html`<${ShareInvite} g=${guests.find((x) => x.id === share.id)} onClose=${() => setShare(null)} />`}
    ${imp && html`<${Modal} title="Import guests" onClose=${() => setImp(null)}><p>${imp.good.length} ${imp.good.length === 1 ? 'guest is' : 'guests are'} ready to import.${imp.skipped ? ` ${imp.skipped} already on your list will be skipped.` : ''}</p>
      ${imp.problems.length > 0 && html`<div class="notice warn"><div><p><strong>These rows will be left out. Fix them in the file and import again:</strong></p><ul>${imp.problems.slice(0, 20).map((p) => html`<li>${p}</li>`)}</ul>${imp.problems.length > 20 && html`<p>And ${imp.problems.length - 20} more.</p>`}</div></div>`}
      <div class="dialog-foot"><${Btn} onClick=${() => setImp(null)}>Cancel<//><${Btn} kind="primary" disabled=${!imp.good.length} onClick=${async () => { if (await act('POST', '/plan/guests/import', { rows: imp.good }, `${imp.good.length} guests imported`)) setImp(null); }}>Import ${imp.good.length}<//></div><//>`}`;
}

function ShareInvite({ g, onClose }) {
  const { plan } = usePlan(), act = useAct(), w = plan.wedding;
  if (!g) return null;
  const msg = `Dear ${g.name},\n\n${w.bride_name || 'Bride'} & ${w.groom_name || 'Groom'} would love you to join their wedding celebrations. Open your personal invitation and reply here:\n${inviteUrl(g)}\n\nYour invite code: ${g.code}`;
  const renew = async () => { if (await ask({ title: 'Make a new code?', text: `The old link and code for ${g.name} will stop working straight away.`, yes: 'Make new code' })) act('POST', `/plan/guests/${g.id}/new-code`, {}, 'New code ready'); };
  return html`<${Modal} title=${`Invite ${g.name}`} onClose=${onClose}>${!g.invites.length && html`<div class="notice warn"><p>This guest is not invited to any events yet. Edit the guest to choose events first.</p></div>`}
    <${SampleVenue} /><p class="big-code">${g.code}</p><p class="muted">Anyone with this link can reply for ${g.name}, so send it only to them.</p><p class="linkbox">${inviteUrl(g)}</p>
    <div class="row"><a class="btn primary" target="_blank" rel="noopener" href=${waLink(msg, g.phone)}>Send on WhatsApp</a><${Btn} icon="copy" onClick=${() => copy(msg, 'Message copied')}>Copy message<//><${Btn} icon="copy" onClick=${() => copy(inviteUrl(g), 'Link copied')}>Copy link<//><${Btn} kind="ghost" onClick=${renew}>Make a new code<//></div><//>`;
}
