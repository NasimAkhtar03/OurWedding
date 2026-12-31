import { html, useState, usePlan, useAct, api, ask, toast, copy, Btn, Head, Modal, Form, Empty } from './core.js';

const FIELDS = [{ k: 'title', label: 'Song', required: true, max: 200 }, { k: 'artist', label: 'Singer or film', max: 200 }];
const STATUS = { asked: ['New', 's-pending'], yes: ['On the playlist', 's-accepted'], no: ['Skipped', 's-declined'] };
const line = (s) => s.title + (s.artist ? ` (${s.artist})` : '');
const key = (s) => (s.title + '|' + s.artist).toLowerCase().replace(/[^\p{L}\p{N}|]/gu, '');

export function Songs() {
  const { plan } = usePlan(), act = useAct();
  const [edit, setEdit] = useState(null), [f, setF] = useState('');
  const { songs } = plan, shown = songs.filter((s) => !f || s.status === f), yes = songs.filter((s) => s.status === 'yes');
  const who = (s) => plan.guests.find((g) => g.id === s.guest_id)?.name;
  const mark = (s, status) => act('PATCH', '/plan/songs/' + s.id, { status: s.status === status ? 'asked' : status });
  const save = async (v) => { if (await act(edit.id ? 'PATCH' : 'POST', '/plan/songs' + (edit.id ? '/' + edit.id : ''), edit.id ? v : { ...v, status: 'yes' }, 'Song saved')) setEdit(null); };
  const del = async (s) => { if (await ask({ title: `Delete ${s.title}?`, text: 'The song request will be removed.' })) act('DELETE', '/plan/songs/' + s.id, null, 'Song deleted'); };
  return html`<${Head} title="Song requests" text="Guests invited to the Sangeet can ask for songs on their page."><${Btn} icon="copy" disabled=${!yes.length} onClick=${() => copy(yes.map((s, i) => `${i + 1}. ${line(s)}`).join('\n'), 'Playlist copied')}>Copy playlist<//><${Btn} kind="primary" icon="plus" onClick=${() => setEdit({})}>Add song<//><//>
    ${!songs.length ? html`<${Empty} title="No songs yet" text="Requests from guests appear here. You can add your own favourites too."><${Btn} kind="primary" icon="plus" onClick=${() => setEdit({})}>Add song<//><//>` : html`
      <div class="tabs" role="group" aria-label="Show">${[['', 'All'], ...Object.entries(STATUS).map(([k, [l]]) => [k, l])].map(([k, l]) => html`<button aria-pressed=${f === k} onClick=${() => setF(k)}>${l} (${songs.filter((s) => !k || s.status === k).length})</button>`)}</div>
      ${!shown.length ? html`<${Empty} title="No songs here" text="Choose another tab to see the rest." />` : html`<ul class="guests">${shown.map((s) => { const same = songs.filter((x) => key(x) === key(s)).length; return html`<li key=${s.id} class="card"><div class="grow"><h3>${s.title}</h3><p class="muted">${[s.artist, who(s) ? 'asked by ' + who(s) : ''].filter(Boolean).join(' · ')}</p><div class="tags"><span class=${'tag ' + STATUS[s.status][1]}>${STATUS[s.status][0]}</span>${same > 1 && html`<span class="tag gold">${same} requests</span>`}</div></div>
        <div class="row tight"><button class="btn" aria-pressed=${s.status === 'yes'} onClick=${() => mark(s, 'yes')}>Play it</button><button class="btn" aria-pressed=${s.status === 'no'} onClick=${() => mark(s, 'no')}>Skip</button><${Btn} kind="ghost" icon="edit" label=${`Edit ${s.title}`} onClick=${() => setEdit(s)} /><${Btn} kind="ghost" icon="trash" label=${`Delete ${s.title}`} onClick=${() => del(s)} /></div></li>`; })}</ul>`}`}
    ${edit && html`<${Modal} title=${edit.id ? 'Edit song' : 'Add song'} onClose=${() => setEdit(null)}><${Form} fields=${FIELDS} initial=${edit} submit="Save song" onSave=${save} onCancel=${() => setEdit(null)} /><//>`}`;
}

// The guest's own requests
export function MySongs({ songs, event, load }) {
  const run = async (fn, ok) => { try { await fn(); await load(); toast(ok); } catch (e) { toast(e.message, true); } };
  return html`<section class="card my-songs"><h2>Request a song</h2><p class="muted">What will get you dancing at ${event}? You can ask for up to 10 songs.</p>
    ${songs.length > 0 && html`<ul class="list">${songs.map((s) => html`<li key=${s.id}><span class="grow"><strong>${s.title}</strong>${s.artist && html`<br /><small>${s.artist}</small>`}</span><${Btn} kind="ghost" icon="trash" label=${`Remove ${s.title}`} onClick=${() => run(() => api('DELETE', '/guest/songs/' + s.id), 'Song removed')} /></li>`)}</ul>`}
    ${songs.length < 10 && html`<${Form} key=${songs.map((s) => s.id).join()} fields=${FIELDS.map((f) => ({ ...f, half: true }))} submit="Send song request" onSave=${(v) => run(() => api('POST', '/guest/songs', v), 'Song request sent')} />`}</section>`;
}
