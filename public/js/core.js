import { html, render, createContext, useState, useEffect, useRef, useMemo, useContext, useCallback } from '/vendor/preact.js';
import { eventStart } from './shared/calc.js';
export { html, render, useState, useEffect, useRef, useMemo, useContext, useCallback };

// ---------- server ----------
export async function api(method, path, body) {
  const blob = body instanceof Blob;
  let r;
  try {
    r = await fetch('/api' + path, {
      method, headers: { 'X-Wedding': '1', ...(body && !blob ? { 'Content-Type': 'application/json' } : {}) },
      body: blob ? body : body && JSON.stringify(body),
    });
  } catch { throw new Error('You seem to be offline. Please check your connection and try again.'); }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(data.error || 'Something went wrong. Please try again.'), { status: r.status });
  return data;
}

// Loads data and keeps it fresh: refetches whenever the server says something changed.
export function useLive(path, onAuthLost) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const seq = useRef(0);
  const load = useCallback(async () => {
    const n = ++seq.current;
    try { const d = await api('GET', path); if (n === seq.current) { setData(d); setError(''); } }
    catch (e) { if (e.status === 401 || e.status === 403) onAuthLost(); else if (n === seq.current) setError(e.message); }
  }, [path]);
  useEffect(() => {
    load();
    const es = new EventSource('/api/stream');
    let t, opened = false;
    es.onmessage = () => { clearTimeout(t); t = setTimeout(load, 80); };
    es.onopen = () => { if (opened) load(); opened = true; };
    // Some hosts cannot hold a connection open. Then we ask for news every few seconds, less often when idle.
    let timer, seen, used = Date.now();
    const active = () => { used = Date.now(); };
    const check = async () => {
      if (!document.hidden) try { const { v } = await api('GET', '/version'); if (seen !== undefined && v !== seen) load(); seen = v; } catch (e) { if (e.status === 401) load(); }
      timer = setTimeout(check, Date.now() - used < 120000 ? 5000 : 30000);
    };
    es.onerror = () => { if (es.readyState === EventSource.CLOSED && !timer) { timer = 1; load(); check(); } };
    addEventListener('pointerdown', active); addEventListener('keydown', active);
    const back = () => { if (!document.hidden) load(); };
    document.addEventListener('visibilitychange', back);
    return () => { es.close(); clearTimeout(t); clearTimeout(timer); timer = 1; removeEventListener('pointerdown', active); removeEventListener('keydown', active); document.removeEventListener('visibilitychange', back); };
  }, [load]);
  return { data, error, load };
}

export const PlanContext = createContext(null);
export const usePlan = () => useContext(PlanContext);
export const useAct = () => {
  const { load } = usePlan();
  // Runs a change, refreshes the plan and reports the result. Returns null on failure.
  return async (method, path, body, ok) => {
    try { const r = await api(method, path, body); await load(); if (ok) toast(ok); return r; }
    catch (e) { toast(e.message, true); load(); return null; }
  };
};

// ---------- routing ----------
export const go = (p) => { location.hash = '#/' + p; };
export function useRoute() {
  const get = () => location.hash.replace(/^#\/?/, '').split('/').map((s) => { try { return decodeURIComponent(s); } catch { return s; } });
  const [r, set] = useState(get);
  useEffect(() => {
    const f = () => { set(get()); scrollTo(0, 0); clearErrors(); };
    addEventListener('hashchange', f);
    return () => removeEventListener('hashchange', f);
  }, []);
  return r;
}

// ---------- feedback ----------
const clearErrors = () => document.querySelectorAll('#toasts .error').forEach((e) => e.remove());
export function toast(text, isError) {
  document.getElementById('toasts').replaceChildren(); // one message at a time
  const box = document.getElementById('toasts');
  const el = document.createElement('div');
  el.className = 'toast' + (isError ? ' error' : '');
  el.textContent = text;
  box.append(el);
  // Re-open so messages appear above any dialog
  if (box.matches(':popover-open')) box.hidePopover();
  box.showPopover();
  setTimeout(() => { el.remove(); if (!box.children.length && box.matches(':popover-open')) box.hidePopover(); }, isError ? 6500 : 3200);
}
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function confetti() {
  if (calm()) return;
  const c = Object.assign(document.createElement('canvas'), { className: 'confetti', width: innerWidth, height: innerHeight });
  document.body.append(c);
  const x = c.getContext('2d'), colors = ['#d9b35f', '#8b1e3f', '#e9a9b3', '#f6e3b4', '#c2620f'];
  const bits = Array.from({ length: 110 }, (_, i) => ({
    x: innerWidth / 2, y: innerHeight * 0.45, vx: (Math.random() - 0.5) * 17, vy: -Math.random() * 15 - 3,
    r: Math.random() * 6, s: 5 + Math.random() * 7, c: colors[i % 5],
  }));
  let f = 0;
  (function step() {
    x.clearRect(0, 0, c.width, c.height);
    for (const b of bits) {
      b.x += b.vx; b.y += b.vy; b.vy += 0.38; b.vx *= 0.985; b.r += 0.12;
      x.save(); x.translate(b.x, b.y); x.rotate(b.r); x.globalAlpha = Math.max(0, 1 - f / 130);
      x.fillStyle = b.c; x.beginPath(); x.ellipse(0, 0, b.s, b.s * 0.5, 0, 0, 7); x.fill(); x.restore();
    }
    if (++f < 130) requestAnimationFrame(step); else c.remove();
  })();
}

export const Petals = () => html`<div class="petals" aria-hidden="true">${Array.from({ length: 14 }, (_, i) => html`
  <i style=${`left:${(i * 37) % 100}%;animation-delay:-${(i * 2.7) % 17}s;animation-duration:${13 + (i % 5) * 2.2}s;--s:${0.6 + (i % 4) * 0.2}`}></i>`)}</div>`;

// ---------- small components ----------
const P = {
  home: 'M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z', check: 'M4 12l5 5L20 6', guests: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21c0-4 3-7 7-7s7 3 7 7M16 3.5a4 4 0 0 1 0 7.5M18 14.5c2.500.8 4 3.200 4 6.500',
  mail: 'M3 5h18v14H3zM3 6l9 7 9-7', pin: 'M12 21s7-6.500 7-12a7 7 0 1 0-14 0c0 5.500 7 12 7 12zM12 11.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z', food: 'M7 3v18M4 3v5a3 3 0 0 0 6 0V3M17 21v-7M17 14c-2 0-3-2-3-5.500S15.500 3 17 3z',
  money: 'M6 4h12M6 9h12M15 4c0 6-4 8-9 8l8 8M9 4c4 0 6 2 6 4', gear: 'M12 15.500a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2',
  plus: 'M12 5v14M5 12h14', edit: 'M4 20l1-5L16 4l4 4L9 19zM14 6l4 4', trash: 'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6', x: 'M6 6l12 12M18 6L6 18', more: 'M5 12h.01M12 12h.01M19 12h.01',
  undo: 'M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3', redo: 'M15 14l5-5-5-5M20 9H10a6 6 0 0 0 0 12h3', down: 'M12 4v12M6 11l6 6 6-6M4 21h16', share: 'M12 15V3M7 8l5-5 5 5M5 13v8h14v-8', grip: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2', car: 'M5 16v3M19 16v3M3 16v-4l2-6h14l2 6v4zM3 12h18M7 14h.01M17 14h.01', photo: 'M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6M15.500 9h.01',
  music: 'M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z', palette: 'M12 3a9 9 0 1 0 0 18c2 0 2-1.500 1.500-2.500-.6-1.300.3-2.500 1.700-2.500H18a3 3 0 0 0 3-3c0-5.500-4-10-9-10zM7.500 11h.01M10 7h.01M15 7.500h.01',
  star: 'M12 3l2.700 5.800 6.300.8-4.600 4.300 1.200 6.300L12 17l-5.600 3.200 1.200-6.300L3 9.600l6.300-.8z', warn: 'M12 3l10 18H2zM12 10v5M12 18h.01', cal: 'M4 5h16v16H4zM4 10h16M8 3v4M16 3v4', copy: 'M8 8h12v12H8zM16 8V4H4v12h4', out: 'M15 4h5v16h-5M4 12h11M11 8l4 4-4 4', heart: 'M12 20S4 15 4 9a4 4 0 0 1 8-1 4 4 0 0 1 8 1c0 6-8 11-8 11z',
};
export const Icon = ({ n }) => html`<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d=${P[n]} /></svg>`;
export const Btn = ({ icon, kind = '', children, label, ...p }) => html`<button type="button" class=${`btn ${kind} ${children ? '' : 'only'}`} aria-label=${label} title=${label} ...${p}>${icon && html`<${Icon} n=${icon} />`}${children}</button>`;
export const Empty = ({ title, text, children }) => html`<div class="empty"><svg viewBox="0 0 80 80" aria-hidden="true">${[0, 60, 120, 180, 240, 300].map((a) => html`<ellipse cx="40" cy="22" rx="9" ry="16" transform=${`rotate(${a} 40 40)`} />`)}<circle cx="40" cy="40" r="7" /></svg><h3>${title}</h3><p>${text}</p>${children}</div>`;
export const Sample = ({ on }) => (on ? html`<span class="tag sample">Sample</span>` : null);
// Stops a made-up venue from being sent to real guests by accident
export const SampleVenue = () => { const v = usePlan().plan.venues.find((x) => x.is_final && x.sample); return v ? html`<div class="notice warn"><p>Your final venue, ${v.name}, is sample data. Choose your real venue before you share, or guests will see this one.</p></div>` : null; };
export const Head = ({ title, text, children }) => html`<header class="page-head"><div><h1>${title}</h1>${text && html`<p>${text}</p>`}</div><div class="row">${children}</div></header>`;

export function Modal({ title, onClose, children, wide }) {
  const ref = useRef();
  useEffect(() => { const d = ref.current; d.showModal(); return () => d.close(); }, []);
  return html`<dialog ref=${ref} class=${wide ? 'wide' : ''} aria-label=${title} onCancel=${(e) => { e.preventDefault(); onClose(); }}>
    <div class="dialog-head"><h2>${title}</h2><${Btn} icon="x" kind="ghost" label="Close" onClick=${onClose} /></div>${children}</dialog>`;
}
// ask({title, text, yes}) resolves true or false
export function ask({ title, text, yes = 'Delete', kind = 'danger' }) {
  return new Promise((resolve) => {
    const host = document.body.appendChild(document.createElement('div'));
    const end = (v) => { render(null, host); host.remove(); resolve(v); };
    render(html`<${Modal} title=${title} onClose=${() => end(false)}><p>${text}</p><div class="dialog-foot"><${Btn} onClick=${() => end(false)}>Cancel<//><${Btn} kind=${kind} onClick=${() => end(true)}>${yes}<//></div><//>`, host);
  });
}

let fid = 0;
export function Field({ f, value, onChange, error }) {
  const id = useMemo(() => 'f' + ++fid, []);
  const p = { id, 'aria-invalid': error ? 'true' : undefined, 'aria-describedby': error || f.help ? id + 'h' : undefined, required: f.required, name: f.k };
  const set = (e) => onChange(e.currentTarget.value);
  if (f.type === 'check') return html`<label class="check full"><input type="checkbox" checked=${!!value} onChange=${(e) => onChange(e.currentTarget.checked)} /><span>${f.label}</span></label>`;
  return html`<div class=${`field ${f.half ? '' : 'full'}`}><label for=${id}>${f.label}${f.required ? html` <span class="req" aria-hidden="true">*</span>` : ''}</label>
    ${f.type === 'select' ? html`<select ...${p} value=${value ?? ''} onChange=${set}>${f.options.map(([v, l]) => html`<option value=${v}>${l}</option>`)}</select>`
      : f.type === 'area' ? html`<textarea ...${p} rows="3" maxlength=${f.max} value=${value ?? ''} onInput=${set}></textarea>`
        : html`<input ...${p} type=${f.type || 'text'} autocapitalize=${f.auto === 'username' ? 'none' : undefined} spellcheck=${f.auto === 'username' ? false : undefined} value=${value ?? ''} onInput=${set} min=${f.min} max=${f.type === 'number' ? f.max : undefined} maxlength=${f.type === 'number' ? undefined : f.max || 200} minlength=${f.minlength} step=${f.step || (f.type === 'number' ? 1 : undefined)} autocomplete=${f.auto || 'off'} list=${f.list && id + 'l'} inputmode=${f.inputmode} placeholder=${f.placeholder} />`}
    ${f.list && html`<datalist id=${id + 'l'}>${f.list.map((o) => html`<option value=${o} />`)}</datalist>`}
    ${(error || f.help) && html`<small id=${id + 'h'} class=${error ? 'err' : ''}>${error || f.help}</small>`}</div>`;
}

// A validated form. When editing, sends only what changed, so partners do not undo each other's work.
export function Form({ fields, initial = {}, onSave, submit = 'Save', onCancel, children, extra }) {
  const [v, setV] = useState(() => ({ ...initial }));
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const ref = useRef(), first = useRef(initial);
  const save = async (e) => {
    e.preventDefault();
    if (busy) return;
    const errs = {};
    for (const el of ref.current.querySelectorAll('[name]')) if (!el.validity.valid) errs[el.name] = el.validity.valueMissing ? 'Please fill this in.' : el.validationMessage;
    for (const f of fields) if (f.required && f.type !== 'number' && !String(v[f.k] ?? '').trim()) errs[f.k] = 'Please fill this in.';
    setErrors(errs);
    const bad = Object.keys(errs)[0];
    if (bad) return ref.current.querySelector(`[name="${bad}"]`)?.focus();
    const out = {};
    for (const f of fields) if (!first.current.id || v[f.k] !== first.current[f.k]) out[f.k] = v[f.k] ?? '';
    setBusy(true);
    try { await onSave(out, v); } finally { setBusy(false); }
  };
  return html`<form ref=${ref} class="form" noValidate onSubmit=${save}>
    ${fields.map((f) => html`<${Field} key=${f.k} f=${f} value=${v[f.k]} error=${errors[f.k]} onChange=${(x) => setV((o) => ({ ...o, [f.k]: x, ...(f.also ? f.also(x, o) : {}) }))} />`)}
    ${extra && extra(v, setV)}${children}
    <div class="dialog-foot full">${onCancel && html`<${Btn} onClick=${onCancel}>Cancel<//>`}<button class="btn primary" disabled=${busy}>${busy ? 'Please wait…' : submit}</button></div></form>`;
}

export const SECONDS = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return [['days', Math.floor(s / 86400)], ['hours', Math.floor(s / 3600) % 24], ['minutes', Math.floor(s / 60) % 60], ['seconds', s % 60]]; };
export function Countdown({ event }) {
  const [now, tick] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => tick(Date.now()), 1000); return () => clearInterval(t); }, []);
  const start = eventStart(event);
  if (!start) return html`<p class="count-note">Date to be announced</p>`;
  if (now > +start + 86400e3) return html`<p class="count-note">Happily married</p>`;
  if (now > +start) return html`<p class="count-note">Today we celebrate!</p>`;
  return html`<div class="countdown" role="timer" aria-label=${`${SECONDS(start - now)[0][1]} days to go`}>${SECONDS(start - now).map(([l, n]) => html`<div aria-hidden="true"><b>${String(n).padStart(2, '0')}</b><span>${n === 1 ? l.slice(0, -1) : l}</span></div>`)}</div>`;
}

// ---------- helpers ----------
export async function copy(text, msg = 'Copied') {
  try { await navigator.clipboard.writeText(text); toast(msg); } catch { toast('Copying was blocked. Please select and copy the text yourself.', true); }
}
export function waLink(text, phone) {
  let p = (phone || '').replace(/\D/g, '');
  if (p.length === 11 && p[0] === '0') p = p.slice(1);
  if (p.length === 10) p = '91' + p; // assume India when no country code is given
  return `https://wa.me/${p}?text=${encodeURIComponent(text)}`;
}
export function save(blob, name) {
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
export const inviteUrl = (g) => `${location.origin}/#/code/${g.code}`;
export const photoUrl = (id) => '/api/uploads/' + id;

// Makes a photo smaller before sending. Redrawing it also removes hidden details such as where it was taken.
export async function shrinkPhoto(file) {
  if (!file.type.startsWith('image/')) throw new Error('Please choose a photo.');
  let bmp;
  try { bmp = await createImageBitmap(file); } catch { throw new Error('This photo format is not supported. Try a JPEG or PNG.'); }
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const c = Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(bmp.width * k)), height: Math.max(1, Math.round(bmp.height * k)) });
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((r) => c.toBlob(r, 'image/jpeg', 0.86));
}
export const uploadPhoto = async (file) => (await api('POST', '/uploads', await shrinkPhoto(file))).id;
export function PhotoButton({ onPhoto, children, multiple }) {
  const [busy, setBusy] = useState(false);
  const pick = async (e) => {
    const input = e.currentTarget, files = [...input.files];
    setBusy(true);
    try { for (const f of files) onPhoto(await uploadPhoto(f)); } catch (err) { toast(err.message, true); }
    setBusy(false); input.value = '';
  };
  return html`<label class=${'btn file' + (busy ? ' busy' : '')}><${Icon} n="plus" />${busy ? 'Uploading…' : children}<input type="file" accept="image/*" multiple=${multiple} disabled=${busy} onChange=${pick} /></label>`;
}
