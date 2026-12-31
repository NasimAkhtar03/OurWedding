import { html, useState, usePlan, useAct, ask, copy, photoUrl, PhotoButton, Btn, Head, Modal, Form, Empty } from './core.js';

const CATS = [['decor', 'Decor'], ['flowers', 'Flowers'], ['colors', 'Colors'], ['lighting', 'Lighting'], ['tables', 'Tables'], ['other', 'Other']];
const cat = (k) => CATS.find((c) => c[0] === k)[1];

// Ready-made looks. Adding one puts its decor, flowers and colors on the board.
const LOOKS = [
  { name: 'Ivory Nikah', good: 'Nikah or wedding ceremony', colors: ['#fffaf0', '#e8d9b8', '#c9a24b', '#8a9a7b'], decor: 'Ivory drapes behind a low stage, a gold arch, brass lanterns along the aisle, and floor cushions for close family.', flowers: 'White roses, tuberose and strings of jasmine, with a little eucalyptus.' },
  { name: 'Maroon and Gold', good: 'Wedding or reception', colors: ['#6b1430', '#a83253', '#b8791f', '#fbf5ea'], decor: 'Maroon velvet backdrop with a gold jali screen, carved chairs for the couple, and tall gold candle stands.', flowers: 'Deep red roses, burgundy dahlias and baby’s breath in gold urns.' },
  { name: 'Marigold Morning', good: 'Haldi', colors: ['#f2b134', '#e07b1a', '#fff3c4', '#5f8a4e'], decor: 'Curtains of marigold strings, a yellow canopy, brass bowls of petals, and a low wooden swing.', flowers: 'Orange and yellow marigolds, mango leaves and white mogra.' },
  { name: 'Green Courtyard', good: 'Mehendi', colors: ['#2f6b4f', '#a7c08a', '#f4c6d0', '#e9a23b'], decor: 'Printed umbrellas overhead, bright bolsters, charpais with patterned throws, and a bangle stall.', flowers: 'Pink bougainvillea, banana leaves and hanging mogra strings.' },
  { name: 'Midnight Lights', good: 'Sangeet', colors: ['#13294b', '#5b3a8c', '#d64b8a', '#e0c17a'], decor: 'Mirrored dance floor, navy drapes, a gold band stage, and lounge corners with low tables.', flowers: 'Purple orchids and magenta roses in mirrored vases.' },
  { name: 'Pastel Garden', good: 'Reception or Walima', colors: ['#f7dfe0', '#d98c97', '#dfe6d3', '#c78a5a'], decor: 'Open lawn with a floral arch, white cane chairs, linen tables, and fairy lights in the trees.', flowers: 'Blush roses, peonies or hydrangeas, and soft greenery.' },
];
const Swatches = ({ colors }) => html`<div class="swatches" role="img" aria-label=${`Colors: ${colors.join(', ')}`}>${colors.map((c) => html`<i style=${`background:${c}`}></i>`)}</div>`;

export function MoodBoard() {
  const { plan } = usePlan(), act = useAct();
  const [edit, setEdit] = useState(null), [looks, setLooks] = useState(false), [f, setF] = useState({ cat: '', event: '', chosen: false }), [to, setTo] = useState('');
  const { ideas, events } = plan, event = (id) => events.find((e) => e.id === id)?.name;
  const shown = ideas.filter((i) => (!f.cat || i.category === f.cat) && (!f.event || i.event_id === +f.event) && (!f.chosen || i.chosen)), chosen = ideas.filter((i) => i.chosen);
  const start = () => setEdit({ category: 'decor', event_id: f.event, photo: '', colors: [] });
  const save = async (v, all) => {
    const body = { ...v, ...(!edit.id || all.photo !== edit.photo ? { photo: all.photo } : {}), ...(!edit.id || all.colors !== edit.colors ? { colors: all.colors } : {}) };
    if (await act(edit.id ? 'PATCH' : 'POST', '/plan/ideas' + (edit.id ? '/' + edit.id : ''), body, 'Idea saved')) setEdit(null);
  };
  const del = async (i) => { if (await ask({ title: `Delete ${i.title}?`, text: 'It will be removed from the board for both of you.' })) act('DELETE', '/plan/ideas/' + i.id, null, 'Idea deleted'); };
  const use = async (l) => {
    const row = (category, title, notes, colors = []) => ({ category, title: `${l.name}: ${title}`, notes, colors, event_id: to || null });
    if (await act('POST', '/plan/ideas/batch', { rows: [row('decor', 'decor', l.decor), row('flowers', 'flowers', l.flowers), row('colors', 'colors', '', l.colors)] }, `${l.name} added to your board`)) setLooks(false);
  };
  const brief = () => ['Our decoration brief', ...[...events.map((e) => [e.id, e.name]), [null, 'All events']].flatMap(([id, n]) => { const list = chosen.filter((i) => (i.event_id ?? null) === id); return list.length ? ['', n, ...list.map((i) => `- ${cat(i.category)}: ${i.title}${i.notes ? '. ' + i.notes : ''}${i.colors.length ? ` [${i.colors.join(', ')}]` : ''}`)] : []; })].join('\n');
  const fields = [{ k: 'title', label: 'Idea', required: true, max: 150 }, { k: 'category', label: 'Type', type: 'select', options: CATS, half: true }, { k: 'event_id', label: 'For', type: 'select', options: [['', 'All events'], ...events.map((e) => [e.id, e.name])], half: true }, { k: 'notes', label: 'How it should look', type: 'area', max: 1000 }];
  return html`<${Head} title="Mood board" text="Collect ideas for decor, flowers and colors, then mark the ones you choose."><${Btn} icon="copy" disabled=${!chosen.length} onClick=${() => copy(brief(), 'Brief copied. Send it to your decorator.')}>Copy brief<//><${Btn} icon="palette" onClick=${() => { setTo(f.event); setLooks(true); }}>Browse looks<//><${Btn} kind="primary" icon="plus" onClick=${start}>Add idea<//><//>
    ${!ideas.length ? html`<${Empty} title="How should it all look?" text="Start from a ready-made look, or add your own photos and colors."><${Btn} kind="primary" icon="palette" onClick=${() => setLooks(true)}>Browse looks<//><//>` : html`
      <div class="tabs" role="group" aria-label="Type">${[['', 'All'], ...CATS].map(([k, l]) => html`<button aria-pressed=${f.cat === k} onClick=${() => setF({ ...f, cat: k })}>${l}</button>`)}</div>
      <div class="filters"><select aria-label="Event" value=${f.event} onChange=${(e) => setF({ ...f, event: e.currentTarget.value })}><option value="">Every event</option>${events.map((e) => html`<option value=${e.id}>${e.name}</option>`)}</select><label class="check"><input type="checkbox" checked=${f.chosen} onChange=${(e) => setF({ ...f, chosen: e.currentTarget.checked })} /><span>Only chosen (${chosen.length})</span></label></div>
      ${!shown.length ? html`<${Empty} title="Nothing here yet" text="Add an idea, or change the filters." />` : html`<ul class="ideas">${shown.map((i) => html`<li key=${i.id} class=${'card idea' + (i.chosen ? ' chosen' : '')}>${i.photo && html`<img src=${photoUrl(i.photo)} alt=${i.title} loading="lazy" />`}${i.colors.length > 0 && html`<${Swatches} colors=${i.colors} />`}
        <div class="body"><h3>${i.title}</h3><div class="tags"><span class="tag">${cat(i.category)}</span><span class="tag">${event(i.event_id) || 'All events'}</span>${i.chosen ? html`<span class="tag gold">Chosen</span>` : ''}</div>${i.notes && html`<p class="pre">${i.notes}</p>`}
          <div class="row tight"><button class="btn" aria-pressed=${!!i.chosen} onClick=${() => act('PATCH', '/plan/ideas/' + i.id, { chosen: !i.chosen })}>${i.chosen ? 'Chosen' : 'Choose this'}</button><${Btn} kind="ghost" icon="edit" label=${`Edit ${i.title}`} onClick=${() => setEdit({ ...i, event_id: i.event_id ?? '' })} /><${Btn} kind="ghost" icon="trash" label=${`Delete ${i.title}`} onClick=${() => del(i)} /></div></div></li>`)}</ul>`}`}
    ${edit && html`<${Modal} title=${edit.id ? 'Edit idea' : 'Add idea'} onClose=${() => setEdit(null)}><${Form} fields=${fields} initial=${edit} submit="Save idea" onSave=${save} onCancel=${() => setEdit(null)} extra=${(v, setV) => { const put = (colors) => setV((o) => ({ ...o, colors })); return html`
      <fieldset class="full"><legend>Photo</legend>${v.photo && html`<div class="thumbs"><div><img src=${photoUrl(v.photo)} alt="Idea" /><${Btn} icon="x" label="Remove photo" onClick=${() => setV((o) => ({ ...o, photo: '' }))} /></div></div>`}<${PhotoButton} onPhoto=${(photo) => setV((o) => ({ ...o, photo }))}>${v.photo ? 'Change photo' : 'Add photo'}<//></fieldset>
      <fieldset class="full"><legend>Colors (up to 6)</legend><div class="row">${v.colors.map((c, n) => html`<span class="pick"><input type="color" aria-label=${`Color ${n + 1}`} value=${c} onInput=${(e) => { const x = e.currentTarget.value; put(v.colors.map((o, m) => (m === n ? x : o))); }} /><${Btn} kind="ghost" icon="x" label=${`Remove color ${n + 1}`} onClick=${() => put(v.colors.filter((_, m) => m !== n))} /></span>`)}${v.colors.length < 6 && html`<${Btn} icon="plus" onClick=${() => put([...v.colors, '#d98c97'])}>Add color<//>`}</div></fieldset>`; }} /><//>`}
    ${looks && html`<${Modal} wide title="Ready-made looks" onClose=${() => setLooks(false)}><label class="ctl full"><span>Add to</span><select value=${to} onChange=${(e) => setTo(e.currentTarget.value)}><option value="">All events</option>${events.map((e) => html`<option value=${e.id}>${e.name}</option>`)}</select></label>
      <ul class="ideas looks">${LOOKS.map((l) => html`<li class="card idea"><${Swatches} colors=${l.colors} /><div class="body"><h3>${l.name}</h3><p class="muted">Good for: ${l.good}</p><p><strong>Decor:</strong> ${l.decor}</p><p><strong>Flowers:</strong> ${l.flowers}</p><${Btn} label=${`Add ${l.name}`} onClick=${() => use(l)}>Add to our board<//></div></li>`)}</ul><//>`}`;
}
