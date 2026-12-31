import { html, useState, useEffect, useRef, usePlan, useAct, api, ask, toast, copy, save as download, waLink, photoUrl, shrinkPhoto, Btn, Icon, Head, Empty, Petals } from './core.js';
import qrcode from '/vendor/qr.js';

const names = (w) => `${w.bride_name || 'Bride'} & ${w.groom_name || 'Groom'}`;
const linkOf = (t) => `${location.origin}/#/photos/${t}`;

function drawQr(c, text, x, y, size) {
  const q = qrcode(0, 'M'); q.addData(text); q.make();
  const n = q.getModuleCount(), cell = Math.floor(size / (n + 8)), pad = Math.floor((size - cell * n) / 2); // at least 4 empty squares around the code
  c.fillStyle = '#fff'; c.fillRect(x, y, size, size); c.fillStyle = '#2a0713';
  for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (q.isDark(r, k)) c.fillRect(x + pad + k * cell, y + pad + r * cell, cell, cell);
}
function Qr({ text }) {
  const ref = useRef();
  useEffect(() => { drawQr(ref.current.getContext('2d'), text, 0, 0, 480); }, [text]);
  return html`<canvas ref=${ref} class="qr" width="480" height="480" role="img" aria-label="QR code that opens the photo page"></canvas>`;
}
// A sign to print and put on the tables
async function sign(w, url) {
  const cv = Object.assign(document.createElement('canvas'), { width: 1200, height: 1700 }), c = cv.getContext('2d');
  await Promise.all(['110px "Great Vibes"', '700 64px "Cormorant Garamond"', '36px "Mulish"'].map((f) => document.fonts.load(f)));
  c.fillStyle = '#fffaf0'; c.fillRect(0, 0, 1200, 1700); c.strokeStyle = '#b8791f'; c.lineWidth = 5; c.strokeRect(50, 50, 1100, 1600); c.lineWidth = 2; c.strokeRect(70, 70, 1060, 1560);
  c.textAlign = 'center'; const put = (t, y, font, size, color) => { c.fillStyle = color; do c.font = font(size); while (c.measureText(t).width > 1000 && (size -= 4) > 20); c.fillText(t, 600, y); };
  put(names(w), 260, (s) => `${s}px "Great Vibes"`, 120, '#6b1430'); put('Share your photos with us', 400, (s) => `700 ${s}px "Cormorant Garamond"`, 72, '#6b1430');
  drawQr(c, url, 230, 480, 740); c.strokeStyle = '#e6c67c'; c.lineWidth = 4; c.strokeRect(230, 480, 740, 740);
  put('1. Point your phone camera at the code', 1330, (s) => `${s}px "Mulish"`, 40, '#33181f'); put('2. Open the link and choose your pictures', 1400, (s) => `${s}px "Mulish"`, 40, '#33181f'); put('Thank you for capturing our day', 1540, (s) => `italic 500 ${s}px "Cormorant Garamond"`, 54, '#7a5a20');
  return new Promise((r) => cv.toBlob(r, 'image/png'));
}

const alt = (p) => (p.name ? 'Photo by ' + p.name : 'Guest photo');
function Grid({ photos, url, children }) {
  const [n, setN] = useState(24);
  return html`<ul class="gallery">${photos.slice(0, n).map((p) => html`<li key=${p.id}><a href=${url(p.id)} target="_blank" rel="noopener"><img src=${url(p.id)} alt=${alt(p)} loading="lazy" /></a>${p.name && html`<small>${p.name}</small>`}${children?.(p)}</li>`)}</ul>
    ${photos.length > n && html`<p class="more"><${Btn} onClick=${() => setN(n + 24)}>Show more (${photos.length - n})<//></p>`}`;
}

export function Gallery() {
  const { plan } = usePlan(), act = useAct(), t = plan.wedding.gallery_token, url = linkOf(t);
  const waiting = plan.gallery.filter((p) => !p.approved), shown = plan.gallery.filter((p) => p.approved);
  const set = (list, approved, ok) => act('POST', '/plan/gallery/approve', { ids: list.map((p) => p.id), approved }, ok);
  const del = async (p) => { if (await ask({ title: 'Delete this photo?', text: 'It will be gone for good.' })) act('DELETE', '/plan/gallery/' + p.id, null, 'Photo deleted'); };
  const off = async () => { if (await ask({ title: 'Stop photo sharing?', text: 'The link and QR code will stop working for good, including any printed signs. Your photos stay here.', yes: 'Stop sharing' })) act('POST', '/plan/gallery', { on: false }, 'Photo sharing is off'); };
  const makeSign = async () => { try { download(await sign(plan.wedding, url), 'photo-sign.png'); } catch { toast('The sign could not be made. Please try again.', true); } };
  return html`<${Head} title="Guest photos" text="Guests scan the code and add their pictures. Nothing appears until you approve it." />
    <section class="card share">${t ? html`<${Qr} text=${url} /><div class="grow"><h2>Scan to share photos</h2><p>Print the sign for the tables, or send the link. Anyone who has it can add photos and see the ones you approve. No login is needed.</p><p class="linkbox">${url}</p>
        <div class="row"><${Btn} kind="primary" icon="down" onClick=${makeSign}>Download sign to print<//><${Btn} icon="copy" onClick=${() => copy(url, 'Link copied')}>Copy link<//><a class="btn" target="_blank" rel="noopener" href=${waLink('Share your photos from our wedding here: ' + url)}>Send on WhatsApp</a><${Btn} kind="ghost" onClick=${off}>Stop sharing<//></div></div>`
      : html`<div class="grow"><h2>Collect photos from your guests</h2><p>Turn this on to get a QR code and a link. You can stop it at any time.</p></div><${Btn} kind="primary" onClick=${() => act('POST', '/plan/gallery', { on: true }, 'Photo sharing is on')}>Start photo sharing<//>`}</section>
    ${waiting.length > 0 && html`<section class="waiting"><div class="section-head"><h2>Waiting for you (${waiting.length})</h2><${Btn} onClick=${() => set(waiting, true, 'Photos approved')}>Approve all<//></div>
      <${Grid} photos=${waiting} url=${photoUrl}>${(p) => html`<div class="row tight nowrap"><${Btn} kind="primary" onClick=${() => set([p], true, 'Photo approved')}>Approve<//><${Btn} kind="ghost" icon="trash" label="Delete photo" onClick=${() => del(p)} /></div>`}<//></section>`}
    <section class="approved"><div class="section-head"><h2>In the gallery (${shown.length})</h2></div>${!shown.length ? html`<${Empty} title="No photos in the gallery yet" text="Photos you approve appear here and on the page your guests open." />`
      : html`<${Grid} photos=${shown} url=${photoUrl}>${(p) => html`<div class="row tight nowrap"><${Btn} onClick=${() => set([p], false, 'Photo hidden from guests')}>Hide<//><${Btn} kind="ghost" icon="trash" label="Delete photo" onClick=${() => del(p)} /></div>`}<//>`}</section>`;
}

// The page behind the QR code. No login.
export function PhotoDrop({ token }) {
  const [d, setD] = useState(null), [error, setError] = useState(''), [busy, setBusy] = useState(''), [sent, setSent] = useState(0);
  const [name, setName] = useState(() => { try { return localStorage.getItem('photo-name') || ''; } catch { return ''; } });
  const load = () => api('GET', '/gallery/' + token).then((x) => { setD(x); setError(''); }, (e) => setError(e.message));
  useEffect(() => { load(); }, [token]);
  if (!d) return html`<main class="shared"><${Petals} /><div class="card drop"><h1>${error ? 'Photos not available' : 'One moment…'}</h1>${error && html`<p>${error}</p>`}</div></main>`;
  const pick = async (e) => {
    const input = e.currentTarget, files = [...input.files]; let ok = 0, problem = '';
    try { localStorage.setItem('photo-name', name.trim()); } catch { /* private browsing */ }
    for (const [i, f] of files.entries()) {
      setBusy(`Sending ${i + 1} of ${files.length}…`);
      try {
        const blob = await shrinkPhoto(f);
        // Many guests may send at once, so try again when the site is busy.
        for (let n = 0; ; n++) try { await api('POST', `/gallery/${token}?name=${encodeURIComponent(name.trim())}`, blob); break; } catch (x) { if (x.status !== 503 || n > 3) throw x; await new Promise((r) => setTimeout(r, 800 * (n + 1))); }
        ok++;
      } catch (x) { problem = x.message; }
    }
    input.value = ''; setBusy(''); setSent((n) => n + ok);
    if (problem) toast(`${files.length - ok} of ${files.length} not sent. ${problem}`, true); else if (ok) toast(ok === 1 ? 'Photo sent. Thank you!' : `${ok} photos sent. Thank you!`);
    load();
  };
  return html`<main class="photo-page"><${Petals} /><section class="card drop"><p class="eyebrow">${names(d)}</p><h1>Share your photos</h1><p>Add the pictures you took. They appear here once the couple has approved them.</p>
      <div class="field"><label for="photo-name">Your name (optional)</label><input id="photo-name" maxlength="80" autocomplete="name" value=${name} onInput=${(e) => setName(e.currentTarget.value)} /></div>
      <label class=${'btn primary file' + (busy ? ' busy' : '')}><${Icon} n="photo" /><span role="status">${busy || 'Choose photos'}</span><input type="file" accept="image/*" multiple disabled=${!!busy} onChange=${pick} /></label>
      ${sent > 0 && html`<p class="sent"><strong>${sent} ${sent === 1 ? 'photo' : 'photos'} sent.</strong> You can add more.</p>`}</section>
    ${d.photos.length > 0 && html`<section><h2>From our guests</h2><${Grid} photos=${d.photos} url=${(id) => `/api/gallery/${token}/photo/${id}`} /></section>`}</main>`;
}
