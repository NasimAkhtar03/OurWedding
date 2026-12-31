import { html, useState, useRef, useEffect, usePlan, useAct, api, SampleVenue, ask, toast, copy, save as download, waLink, photoUrl, PhotoButton, Btn, Head, Modal, Sample } from './core.js';
import { TEMPLATES, fromTemplate } from './shared/templates.js';
import { inviteContext } from './shared/calc.js';
import { Invitation, toPng, toPdf, W, H } from './render.js';

const FONTS = ['Cormorant Garamond', 'Great Vibes', 'Cinzel', 'Playfair Display', 'Mulish'];
const TOKENS = [['bride', 'Bride'], ['groom', 'Groom'], ['guest', 'Guest’s name'], ['date', 'Date'], ['time', 'Time'], ['venue', 'Venue'], ['address', 'Address'], ['city', 'City'], ['events', 'Their events']];
const ORNAMENTS = [['none', 'None'], ['frame', 'Gold frame'], ['mandala', 'Mandalas'], ['floral', 'Flowers'], ['arch', 'Palace arch'], ['marigold', 'Marigold garlands']];

export function Designer() {
  const { plan } = usePlan(), act = useAct();
  const [open, setOpen] = useState(null), [pick, setPick] = useState(false);
  const ctx = inviteContext({ ...plan, guestName: 'Asha' });
  const create = async (t) => { const r = await act('POST', '/plan/designs', { name: t.name, design: fromTemplate(t) }, 'Draft created'); if (r) { setPick(false); setOpen(r.id); } };
  const cur = plan.designs.find((d) => d.id === open);
  if (cur) return html`<${Editor} key=${cur.id} saved=${cur} onBack=${() => setOpen(null)} />`;
  return html`<${Head} title="Invitation" text="Names, venue, date and time stay up to date on their own."><${Btn} kind="primary" icon="plus" onClick=${() => setPick(true)}>New from template<//><//>
    <${ShareLink} />
    ${!plan.designs.length ? html`<div class="empty"><h3>No drafts yet</h3><p>Choose a template to begin.</p></div>` : html`<ul class="drafts">${plan.designs.map((d) => html`<li key=${d.id} class="card"><button class="thumb" aria-label=${`Edit ${d.name}`} onClick=${() => setOpen(d.id)}><${Invitation} design=${d.design} ctx=${ctx} photo=${photoUrl} scale=${0.6} /></button><h3>${d.name} ${d.is_live ? html`<span class="tag gold">Guests see this</span>` : ''} <${Sample} on=${d.sample} /></h3>
      <div class="row tight"><${Btn} icon="edit" onClick=${() => setOpen(d.id)}>Edit<//>${!d.is_live && html`<${Btn} onClick=${() => act('POST', `/plan/designs/${d.id}/live`, {}, 'Guests now see this invitation')}>Use for guests<//><${Btn} kind="ghost" icon="trash" label=${`Delete ${d.name}`} onClick=${async () => { if (await ask({ title: `Delete ${d.name}?`, text: 'This draft will be gone for both of you.' })) act('DELETE', '/plan/designs/' + d.id, null, 'Draft deleted'); }} />`}</div></li>`)}</ul>`}
    ${pick && html`<${Modal} wide title="Choose a template" onClose=${() => setPick(false)}><div class="templates">${TEMPLATES.map((t) => html`<button onClick=${() => create(t)}><${Invitation} design=${t} ctx=${ctx} photo=${photoUrl} editing scale=${0.4} /><span>${t.name}</span></button>`)}</div><//>`}`;
}

function ShareLink() {
  const { plan } = usePlan(), act = useAct(), t = plan.wedding.share_token, url = `${location.origin}/#/i/${t}`;
  const text = `${plan.wedding.bride_name || 'Bride'} & ${plan.wedding.groom_name || 'Groom'} are getting married! See the invitation: ${url}`;
  return html`<section class="card share"><div class="grow"><h2>Share with everyone</h2><p>${t ? 'Anyone with this link can see the invitation, but not reply. For replies, send each guest their own link from the guest list.' : 'Make a link that shows the invitation without any guest details.'}</p>${t && html`<p class="linkbox">${url}</p>`}<${SampleVenue} /></div>
    <div class="row">${t ? html`<a class="btn primary" target="_blank" rel="noopener" href=${waLink(text)}>Share on WhatsApp</a><${Btn} icon="copy" onClick=${() => copy(url, 'Link copied')}>Copy link<//><${Btn} kind="ghost" onClick=${async () => { if (await ask({ title: 'Turn off this link?', text: 'It will stop working for everyone who has it.', yes: 'Turn off' })) act('POST', '/plan/share', { on: false }, 'Link turned off'); }}>Turn off<//>` : html`<${Btn} icon="share" onClick=${() => act('POST', '/plan/share', { on: true }, 'Link ready')}>Create link<//>`}</div></section>`;
}

const Range = ({ label, value, ...p }) => html`<label class="ctl"><span>${label}</span><input type="range" value=${value} ...${p} /></label>`;
const Color = ({ label, value, onInput }) => html`<label class="ctl color"><span>${label}</span><input type="color" value=${value} onInput=${(e) => onInput(e.currentTarget.value)} /></label>`;

function Editor({ saved, onBack }) {
  const { plan, load } = usePlan();
  const [doc, setDoc] = useState(saved.design), [name, setName] = useState(saved.name), [sel, setSel] = useState(null), [dirty, setDirty] = useState(false);
  const [past, setPast] = useState([]), [future, setFuture] = useState([]), [heights, setHeights] = useState({}), [busy, setBusy] = useState(''), [as, setAs] = useState('');
  const version = useRef(saved.version), stage = useRef(), last = useRef({}), docRef = useRef(doc);
  docRef.current = doc;
  const guest = plan.guests.find((g) => g.id === +as);
  const events = guest ? plan.events.filter((e) => guest.invites.some((i) => i.event_id === e.id)) : plan.events;
  const ctx = inviteContext({ ...plan, events, guestName: guest?.name || 'Asha' });
  const el = doc.elements.find((e) => e.id === sel);

  // Changes to the same control within a moment count as one undo step.
  const change = (next, key) => {
    const now = Date.now();
    if (!key || last.current.key !== key || now - last.current.t > 900) { setPast((p) => [...p.slice(-79), docRef.current]); setFuture([]); }
    last.current = { key, t: now }; docRef.current = next; setDoc(next); setDirty(true);
  };
  const setEl = (patch, key = Object.keys(patch).join() + sel) => change({ ...docRef.current, elements: docRef.current.elements.map((e) => (e.id === sel ? { ...e, ...patch } : e)) }, key);
  const setBg = (patch) => change({ ...docRef.current, background: { ...docRef.current.background, ...patch } }, 'bg' + Object.keys(patch));
  const step = (from, setFrom, setTo) => { if (!from.length) return; setTo((x) => [...x, docRef.current]); const d = from[from.length - 1]; setFrom(from.slice(0, -1)); docRef.current = d; setDoc(d); setDirty(true); last.current = {}; };
  const undo = () => step(past, setPast, setFuture), redo = () => step(future, setFuture, setPast);
  const add = (e) => { const id = 'e' + Date.now().toString(36); change({ ...docRef.current, elements: [...docRef.current.elements, { id, x: 250, y: 600, w: 500, h: 60, color: '#6b1430', ...e }] }); setSel(id); };
  const remove = () => { change({ ...docRef.current, elements: docRef.current.elements.filter((e) => e.id !== sel) }); setSel(null); };
  const layer = (d) => { const a = [...doc.elements], i = a.findIndex((e) => e.id === sel), j = i + d; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; change({ ...doc, elements: a }); };

  const save = async (force) => {
    setBusy('save');
    const sent = docRef.current;
    try { const r = await api('PUT', '/plan/designs/' + saved.id, { name, design: sent, version: version.current, force }); version.current = r.version; if (docRef.current === sent) setDirty(false); toast('Draft saved'); load(); setBusy(''); return true; }
    catch (e) {
      setBusy('');
      if (e.status === 409) { if (await ask({ title: 'Your partner changed this draft', text: 'Saving now replaces their version with yours. Cancel to keep theirs, then reopen the draft to see it.', yes: 'Replace with mine' })) return save(true); } else toast(e.message, true);
      return false;
    }
  };
  const back = async () => { if (!dirty || await ask({ title: 'Leave without saving?', text: 'Your latest changes to this invitation will be lost.', yes: 'Leave' })) onBack(); };
  useEffect(() => { if (!dirty) return; const f = (e) => e.preventDefault(); addEventListener('beforeunload', f); return () => removeEventListener('beforeunload', f); }, [dirty]);
  useEffect(() => {
    const f = (e) => {
      if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || document.querySelector('dialog[open]')) return;
      const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase(), d = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[k];
      if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); } else if (mod && k === 'y') { e.preventDefault(); redo(); }
      else if (el && (k === 'delete' || k === 'backspace')) { e.preventDefault(); remove(); } else if (el && d) { e.preventDefault(); const n = e.shiftKey ? 20 : 4; setEl({ x: el.x + d[0] * n, y: el.y + d[1] * n }, 'nudge' + sel); } else if (k === 'escape') setSel(null);
    };
    addEventListener('keydown', f); return () => removeEventListener('keydown', f);
  });
  const file = async (kind) => {
    setBusy(kind);
    try { const b = await (kind === 'pdf' ? toPdf : toPng)(doc, ctx, photoUrl); download(b, `invitation${guest ? '-' + guest.name.replace(/[^\p{L}\p{N}]+/gu, '-') : ''}.${kind}`); } catch { toast('The file could not be made. Please try again.', true); }
    setBusy('');
  };
  const shareImage = async () => {
    setBusy('share');
    try {
      const f = new File([await toPng(doc, ctx, photoUrl)], 'invitation.png', { type: 'image/png' });
      if (navigator.canShare?.({ files: [f] })) await navigator.share({ files: [f] }); else { download(f, f.name); toast('Image downloaded. You can now attach it in WhatsApp.'); }
    } catch (e) { if (e.name !== 'AbortError') toast('Sharing did not work. Try downloading the PNG.', true); }
    setBusy('');
  };

  const grab = (e, item, mode) => {
    if (e.button) return;
    e.preventDefault(); e.stopPropagation(); setSel(item.id);
    const k = W / stage.current.clientWidth, x0 = e.clientX, y0 = e.clientY, start = docRef.current; let moved = false;
    const move = (m) => {
      if (m.pointerId !== e.pointerId) return;
      const dx = (m.clientX - x0) * k, dy = (m.clientY - y0) * k;
      if (!moved && Math.hypot(dx, dy) < 4) return;
      let p;
      if (mode === 'move') {
        p = { x: Math.round(item.x + dx), y: Math.round(item.y + dy) };
        if (Math.abs(p.x + item.w / 2 - W / 2) < 10) p.x = Math.round(W / 2 - item.w / 2); // snap to the centre
        p.x = Math.max(20 - item.w, Math.min(W - 20, p.x)); p.y = Math.max(-20, Math.min(H - 20, p.y));
      } else if (mode === 'width') p = { w: Math.max(60, Math.round(item.w + dx)) };
      else { const sx = dx / item.w, sy = dy / Math.max(item.w / 3, heights[item.id] || item.h), s = Math.max(0.1, 1 + (Math.abs(sx) > Math.abs(sy) ? sx : sy));
        p = item.type === 'text' ? { w: Math.round(Math.max(60, item.w * s)), size: Math.round(Math.max(12, Math.min(260, item.size * s))) } : item.type === 'photo' ? { w: Math.round(Math.max(60, item.w + dx)), h: Math.round(Math.max(60, item.h + dy)) } : { w: Math.round(Math.max(60, item.w + dx)) }; }
      const next = { ...start, elements: start.elements.map((q) => (q.id === item.id ? { ...q, ...p } : q)) };
      if (!moved) { moved = true; setPast((q) => [...q.slice(-79), start]); setFuture([]); last.current = {}; setDirty(true); }
      docRef.current = next; setDoc(next);
    };
    const end = (u) => { if (u.pointerId !== e.pointerId) return; removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); };
    addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end);
  };
  const pc = (v, of) => (v / of) * 100 + '%', b = doc.background;

  return html`<div class="editor"><div class="toolbar"><${Btn} onClick=${back}>All drafts<//><input aria-label="Draft name" class="draft-name" maxlength="80" value=${name} onInput=${(e) => { setName(e.currentTarget.value); setDirty(true); }} />
      <${Btn} icon="undo" label="Undo" disabled=${!past.length} onClick=${undo} /><${Btn} icon="redo" label="Redo" disabled=${!future.length} onClick=${redo} />
      <${Btn} icon="down" disabled=${busy} onClick=${() => file('png')}>${busy === 'png' ? 'Making…' : 'PNG'}<//><${Btn} icon="down" disabled=${busy} onClick=${() => file('pdf')}>${busy === 'pdf' ? 'Making…' : 'PDF'}<//><${Btn} icon="share" disabled=${busy} onClick=${shareImage}>Share image<//>
      <${Btn} kind="primary" disabled=${busy || !name.trim()} onClick=${() => save()}>${busy === 'save' ? 'Saving…' : dirty ? 'Save draft' : 'Saved'}<//></div>
    <div class="edit-area"><div class="stage" ref=${stage} onPointerDown=${() => setSel(null)}><${Invitation} design=${doc} ctx=${ctx} photo=${photoUrl} editing onHeights=${(h) => { if (JSON.stringify(h) !== JSON.stringify(heights)) setHeights(h); }} />
        ${doc.elements.map((e) => html`<div key=${e.id} class=${'box' + (sel === e.id ? ' on' : '')} style=${`left:${pc(e.x, W)};top:${pc(e.y, H)};width:${pc(e.w, W)};height:${pc(heights[e.id] || e.h, H)}`} role="button" tabindex="0" aria-label=${`Select ${e.type === 'text' ? 'text: ' + e.text : e.type}`} aria-pressed=${sel === e.id} onFocus=${() => setSel(e.id)} onPointerDown=${(x) => grab(x, e, 'move')}>
          ${sel === e.id && html`<i class="h corner" onPointerDown=${(x) => grab(x, e, 'size')}></i>${e.type === 'text' && html`<i class="h edge" onPointerDown=${(x) => grab(x, e, 'width')}></i>`}`}</div>`)}</div>
      <aside class="panel card"><div class="row tight"><${Btn} icon="plus" onClick=${() => add({ type: 'text', text: 'Your text', font: FONTS[0], size: 48, align: 'center', bold: false, italic: false, spacing: 0, line: 1.25, color: b.ornamentColor })}>Text<//><${PhotoButton} onPhoto=${(photo) => add({ type: 'photo', photo, shape: 'rect', x: 300, y: 450, w: 400, h: 400, color: b.ornamentColor })}>Photo<//><${Btn} icon="plus" onClick=${() => add({ type: 'divider', x: 350, w: 300, h: 30, color: b.ornamentColor })}>Divider<//></div>
        ${el ? html`<h2>${el.type === 'text' ? 'Text' : el.type === 'photo' ? 'Photo' : 'Divider'}</h2>
          ${el.type === 'text' && html`<label class="ctl full"><span>Words</span><textarea rows="3" maxlength="1000" value=${el.text} onInput=${(e) => setEl({ text: e.currentTarget.value })}></textarea></label>
            <div class="chips" role="group" aria-label="Add a live detail">${TOKENS.map(([k, l]) => html`<button title="Fills in on its own" onClick=${() => setEl({ text: el.text + (el.text && !/\s$/.test(el.text) ? ' ' : '') + `{{${k}}}` }, '')}>+ ${l}</button>`)}</div>
            <label class="ctl"><span>Font</span><select value=${el.font} onChange=${(e) => setEl({ font: e.currentTarget.value }, '')}>${FONTS.map((f) => html`<option value=${f}>${f}</option>`)}</select></label>
            <${Range} label="Size" min="14" max="220" value=${el.size} onInput=${(e) => setEl({ size: +e.currentTarget.value })} /><${Range} label="Letter spacing" min="0" max="20" value=${el.spacing} onInput=${(e) => setEl({ spacing: +e.currentTarget.value })} /><${Range} label="Line spacing" min="0.8" max="2.2" step="0.05" value=${el.line} onInput=${(e) => setEl({ line: +e.currentTarget.value })} />
            <div class="row tight">${['left', 'center', 'right'].map((a) => html`<button class="btn" aria-pressed=${el.align === a} onClick=${() => setEl({ align: a }, '')}>${a[0].toUpperCase() + a.slice(1)}</button>`)}<button class="btn" aria-pressed=${el.bold} onClick=${() => setEl({ bold: !el.bold }, '')}><b>Bold</b></button><button class="btn" aria-pressed=${el.italic} onClick=${() => setEl({ italic: !el.italic }, '')}><i>Italic</i></button></div>`}
          ${el.type === 'photo' && html`<label class="ctl"><span>Shape</span><select value=${el.shape} onChange=${(e) => setEl({ shape: e.currentTarget.value }, '')}><option value="rect">Rectangle</option><option value="circle">Oval</option><option value="arch">Arch</option></select></label><${PhotoButton} onPhoto=${(photo) => setEl({ photo }, '')}>${el.photo ? 'Change photo' : 'Add photo'}<//>`}
          <${Color} label=${el.type === 'photo' ? 'Border color' : 'Color'} value=${el.color} onInput=${(color) => setEl({ color })} />
          <div class="row tight"><${Btn} onClick=${() => layer(1)}>Forward<//><${Btn} onClick=${() => layer(-1)}>Back<//><${Btn} icon="copy" label="Duplicate" onClick=${() => add({ ...el, id: undefined, ...{ x: el.x + 20, y: el.y + 30 } })} /><${Btn} kind="danger" icon="trash" label="Delete element" onClick=${remove} /></div>`
        : html`<h2>Background</h2><label class="ctl"><span>Type</span><select value=${b.type} onChange=${(e) => setBg({ type: e.currentTarget.value })}><option value="solid">One color</option><option value="gradient">Two colors</option><option value="photo">Photo</option></select></label>
          <${Color} label=${b.type === 'photo' ? 'Tint' : 'Color'} value=${b.color} onInput=${(color) => setBg({ color })} />${b.type === 'gradient' && html`<${Color} label="Outer color" value=${b.color2} onInput=${(color2) => setBg({ color2 })} />`}
          ${b.type === 'photo' && html`<${PhotoButton} onPhoto=${(photo) => setBg({ photo })}>${b.photo ? 'Change photo' : 'Add photo'}<//><${Range} label="Tint strength" min="0" max="0.95" step="0.05" value=${b.veil} onInput=${(e) => setBg({ veil: +e.currentTarget.value })} />`}
          <label class="ctl"><span>Decoration</span><select value=${b.ornament} onChange=${(e) => setBg({ ornament: e.currentTarget.value })}>${ORNAMENTS.map(([v, l]) => html`<option value=${v}>${l}</option>`)}</select></label><${Color} label="Decoration color" value=${b.ornamentColor} onInput=${(ornamentColor) => setBg({ ornamentColor })} />
          <p class="muted">Tap anything on the invitation to edit it. Drag to move, and use the round handles to resize.</p>`}
        <label class="ctl full preview-as"><span>Preview as</span><select value=${as} onChange=${(e) => setAs(e.currentTarget.value)}><option value="">Example guest</option>${plan.guests.map((g) => html`<option value=${g.id}>${g.name}</option>`)}</select></label></aside></div></div>`;
}
