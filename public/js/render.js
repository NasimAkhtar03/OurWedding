// Draws an invitation on a canvas. The editor, guest view, PNG and PDF all use this, so they always match.
import { html, useEffect, useRef, useState, Icon } from './core.js';
import { fillText } from './shared/calc.js';

export const W = 1000, H = 1400;
const images = new Map();
const image = (url) => {
  if (!images.has(url)) images.set(url, new Promise((ok) => { const i = new Image(); i.onload = () => { i.ok = true; ok(i); }; i.onerror = () => { images.delete(url); ok(null); }; i.src = url; }).then((i) => { if (i) images.set(url, i); return i; }));
  return images.get(url);
};
const fontOf = (e, size = e.size) => {
  // Only some fonts come in bold or italic; the browser imitates the rest.
  return `${e.italic ? 'italic ' : ''}${e.bold ? 700 : e.font === 'Cormorant Garamond' ? 500 : 400} ${size}px "${e.font}", serif`;
};
export async function ready(design, photo) {
  const urls = [design.background.type === 'photo' && design.background.photo, ...design.elements.map((e) => e.photo)].filter(Boolean).map(photo);
  await Promise.all([...urls.map(image), ...design.elements.filter((e) => e.type === 'text').map((e) => document.fonts.load(fontOf(e), 'Aa₹').catch(() => {}))]);
}

const circle = (c, x, y, r) => { c.beginPath(); c.arc(x, y, r, 0, 7); };
function petalRing(c, n, r, len, wid, fill) {
  for (let i = 0; i < n; i++) {
    c.save(); c.rotate((i * 2 * Math.PI) / n); c.beginPath(); c.moveTo(0, -r);
    c.bezierCurveTo(wid, -r - len * 0.35, wid * 0.7, -r - len * 0.75, 0, -r - len); c.bezierCurveTo(-wid * 0.7, -r - len * 0.75, -wid, -r - len * 0.35, 0, -r);
    if (fill) c.fill(); c.stroke(); c.restore();
  }
}
function mandala(c, x, y, s) {
  c.save(); c.translate(x, y); c.scale(s, s); c.lineWidth = 2;
  petalRing(c, 12, 26, 44, 14); petalRing(c, 16, 76, 56, 18); petalRing(c, 24, 140, 50, 16);
  for (const r of [22, 74, 136, 196]) { circle(c, 0, 0, r); c.stroke(); }
  for (let i = 0; i < 36; i++) { c.save(); c.rotate((i * Math.PI) / 18); circle(c, 0, -208, 4); c.fill(); c.restore(); }
  c.restore();
}
function frame(c, m = 48) {
  c.lineWidth = 3; c.strokeRect(m, m, W - 2 * m, H - 2 * m); c.lineWidth = 1.2; c.strokeRect(m + 14, m + 14, W - 2 * m - 28, H - 2 * m - 28);
  for (const [x, y] of [[m, m], [W - m, m], [m, H - m], [W - m, H - m]]) { c.save(); c.translate(x, y); c.rotate(Math.PI / 4); c.fillRect(-10, -10, 20, 20); c.restore(); }
}
function flower(c, x, y, r, a = 0) {
  c.save(); c.translate(x, y); c.rotate(a); c.globalAlpha = 0.55;
  for (let i = 0; i < 6; i++) { c.save(); c.rotate((i * Math.PI) / 3); c.beginPath(); c.ellipse(0, -r * 0.55, r * 0.36, r * 0.52, 0, 0, 7); c.fill(); c.restore(); }
  c.globalAlpha = 0.9; circle(c, 0, 0, r * 0.2); c.fill(); c.restore();
}
function leaf(c, x, y, len, a) {
  c.save(); c.translate(x, y); c.rotate(a); c.fillStyle = '#7d9a78'; c.globalAlpha = 0.65; c.beginPath(); c.moveTo(0, 0);
  c.quadraticCurveTo(len * 0.32, -len * 0.5, 0, -len); c.quadraticCurveTo(-len * 0.32, -len * 0.5, 0, 0); c.fill(); c.restore();
}
const ORNAMENTS = {
  none() {}, frame,
  mandala(c) {
    c.save(); c.globalAlpha = 0.5;
    for (const [x, y] of [[0, 0], [W, 0], [0, H], [W, H]]) mandala(c, x, y, 1.05);
    c.restore(); frame(c);
  },
  floral(c) {
    for (const [sx, sy, x, y] of [[1, 1, 0, 0], [-1, -1, W, H], [-0.72, 0.72, W, 0], [0.72, -0.72, 0, H]]) {
      c.save(); c.translate(x, y); c.scale(sx, sy);
      [[90, 215, 90, 2.6], [215, 80, 90, 1.9], [160, 160, 80, 2.3], [285, 40, 85, 1.8], [40, 290, 85, 2.9], [120, 60, 70, 1.2], [60, 130, 70, 3]].forEach((l) => leaf(c, ...l));
      flower(c, 85, 85, 88, 0.2); flower(c, 200, 60, 58, 0.5); flower(c, 60, 205, 60, 0.1); flower(c, 285, 45, 36, 0.8); flower(c, 40, 295, 36, 0.4); flower(c, 165, 150, 34, 0.3);
      c.restore();
    }
  },
  arch(c) {
    const path = (m, top) => {
      c.beginPath(); c.moveTo(m, H - 70); c.lineTo(m, top + 270);
      c.bezierCurveTo(m, top + 150, m + 130, top + 160, m + 190, top + 100); c.bezierCurveTo(m + 270, top + 70, W / 2 - 50, top + 60, W / 2, top);
      c.bezierCurveTo(W / 2 + 50, top + 60, W - m - 270, top + 70, W - m - 190, top + 100); c.bezierCurveTo(W - m - 130, top + 160, W - m, top + 150, W - m, top + 270); c.lineTo(W - m, H - 70); c.closePath();
    };
    c.lineWidth = 5; path(80, 80); c.stroke(); c.lineWidth = 1.5; path(102, 112); c.stroke();
    c.save(); c.globalAlpha = 0.55; mandala(c, W / 2, 218, 0.24); c.globalAlpha = 0.35; mandala(c, 0, 0, 0.9); mandala(c, W, 0, 0.9); c.restore(); c.fillRect(60, H - 74, W - 120, 9);
  },
  marigold(c, color) {
    const ball = (x, y, r, alt) => { c.fillStyle = alt ? '#f2b134' : color; circle(c, x, y, r); c.fill(); c.strokeStyle = 'rgba(90,40,0,.28)'; c.lineWidth = 1.5; circle(c, x, y, r * 0.6); c.stroke(); circle(c, x, y, r * 0.28); c.stroke(); };
    for (let i = 0; i <= 10; i++) {
      const x = i * 100, len = 3 + Math.round(Math.abs(i - 5) * 1.1);
      for (let j = 0; j < len; j++) ball(x, 14 + j * 34, 17, (i + j) % 2); leaf(c, x, 14 + len * 34 - 14, 34, Math.PI);
    }
    for (let i = 0; i < 26; i++) ball(20 + i * 38.4, H - 20, 19, i % 2);
  },
};

function wrap(c, e, text) {
  const width = (s) => c.measureText(s).width + e.spacing * Math.max(0, [...s].length - 1);
  let size = e.size;
  c.font = fontOf(e, size);
  // Shrink a little when a long name would not fit on one line
  const widest = Math.max(1, ...text.split(/\s+/).map(width));
  if (widest > e.w) { size = Math.max(8, size * (e.w / widest)); c.font = fontOf(e, size); }
  const lines = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(' ')) {
      const next = line ? line + ' ' + word : word;
      if (line && width(next) > e.w + 0.5) { lines.push(line); line = word; } else line = next;
    }
    lines.push(line);
  }
  return { lines, size, width };
}
function cover(c, img, x, y, w, h) {
  const k = Math.max(w / img.width, h / img.height), sw = w / k, sh = h / k;
  c.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, x, y, w, h);
}

// Where the venue and address sit on the page, so they can be made into links to the map.
const isPlace = (e) => e.type === 'text' && /\{\{\s*(venue|address)\s*\}\}/.test(e.text);
function places(design, ctx, heights) {
  if (!ctx.map_url) return [];
  return design.elements.filter((e) => isPlace(e) && fillText(e.text, ctx).trim()).map((e) => {
    const x = Math.max(0, e.x), y = Math.max(0, e.y);
    return { id: e.id, x, y, w: Math.min(W, e.x + e.w) - x, h: Math.min(H, e.y + (heights[e.id] || e.h)) - y };
  }).filter((p) => p.w > 0 && p.h > 0);
}

// Returns each element's real height, which the editor uses for its handles.
export function draw(c, design, ctx, photo, editing) {
  const b = design.background, heights = {};
  const got = (id) => { const i = id && images.get(photo(id)); return i?.ok ? i : null; };
  c.save(); c.globalAlpha = 1;
  if (b.type === 'gradient') { const g = c.createRadialGradient(W / 2, H * 0.42, 80, W / 2, H * 0.5, H * 0.75); g.addColorStop(0, b.color); g.addColorStop(1, b.color2); c.fillStyle = g; } else c.fillStyle = b.color;
  c.fillRect(0, 0, W, H);
  if (b.type === 'photo' && got(b.photo)) { cover(c, got(b.photo), 0, 0, W, H); c.globalAlpha = b.veil; c.fillStyle = b.color; c.fillRect(0, 0, W, H); c.globalAlpha = 1; }
  c.fillStyle = c.strokeStyle = b.ornamentColor;
  c.save(); (ORNAMENTS[b.ornament] || ORNAMENTS.none)(c, b.ornament === 'marigold' ? b.ornamentColor : undefined); c.restore();
  for (const e of design.elements) {
    c.save();
    if (e.type === 'text') {
      const { lines, size, width } = wrap(c, e, fillText(e.text, ctx));
      c.fillStyle = e.color; c.textBaseline = 'alphabetic';
      const lh = size * e.line, link = ctx.linked && ctx.map_url && isPlace(e);
      lines.forEach((l, i) => {
        const w = width(l); let x = e.align === 'left' ? e.x : e.align === 'right' ? e.x + e.w - w : e.x + (e.w - w) / 2;
        const y = e.y + lh * i + lh / 2 + size * 0.32;
        if (link) c.fillRect(x, y + size * 0.16, w, Math.max(1.5, size * 0.045));
        if (!e.spacing) return c.fillText(l, x, y);
        for (const ch of l) { c.fillText(ch, x, y); x += c.measureText(ch).width + e.spacing; }
      });
      heights[e.id] = Math.max(20, lh * lines.length);
    } else if (e.type === 'photo') {
      heights[e.id] = e.h; c.beginPath();
      if (e.shape === 'circle') c.ellipse(e.x + e.w / 2, e.y + e.h / 2, e.w / 2, e.h / 2, 0, 0, 7);
      else if (e.shape === 'arch') { const r = Math.min(e.w / 2, e.h); c.moveTo(e.x, e.y + e.h); c.lineTo(e.x, e.y + r); c.ellipse(e.x + e.w / 2, e.y + r, e.w / 2, r, 0, Math.PI, 0); c.lineTo(e.x + e.w, e.y + e.h); c.closePath(); } else c.rect(e.x, e.y, e.w, e.h);
      const img = got(e.photo);
      if (img) { c.save(); c.clip(); cover(c, img, e.x, e.y, e.w, e.h); c.restore(); c.lineWidth = 5; c.strokeStyle = e.color; c.stroke(); }
      else if (editing) { c.fillStyle = e.color; c.globalAlpha = 0.25; c.fill(); c.globalAlpha = 1; c.font = '28px Mulish'; c.textAlign = 'center'; c.fillText('Add a photo', e.x + e.w / 2, e.y + e.h / 2 + 10); }
    } else {
      heights[e.id] = Math.max(e.h, 24); const y = e.y + heights[e.id] / 2, m = e.x + e.w / 2;
      c.strokeStyle = c.fillStyle = e.color; c.lineWidth = 2; c.beginPath(); c.moveTo(e.x, y); c.lineTo(m - 22, y); c.moveTo(m + 22, y); c.lineTo(e.x + e.w, y); c.stroke();
      c.translate(m, y); c.rotate(Math.PI / 4); c.fillRect(-7, -7, 14, 14);
    }
    c.restore();
  }
  c.restore();
  return heights;
}

export async function toCanvas(design, ctx, photo, scale = 2) {
  await ready(design, photo);
  const cv = Object.assign(document.createElement('canvas'), { width: W * scale, height: H * scale });
  const c = cv.getContext('2d'); c.scale(scale, scale); cv.heights = draw(c, design, ctx, photo);
  return cv;
}
export const toPng = async (...a) => { const cv = await toCanvas(...a); return new Promise((r) => cv.toBlob(r, 'image/png')); };
// A one-page 5 x 7 inch PDF holding the invitation at 400 dpi. The venue and address open the map.
export async function toPdf(design, ctx, photo) {
  const cv = await toCanvas(design, { ...ctx, linked: true }, photo), k = 360 / W;
  const uri = ctx.map_url && new URL(ctx.map_url).href.replace(/[()\\]/g, '\\$&');
  const links = places(design, ctx, cv.heights).map((p) => `<</Type/Annot/Subtype/Link/Border[0 0 0]/Rect[${[p.x, H - p.y - p.h, p.x + p.w, H - p.y].map((n) => (n * k).toFixed(2)).join(' ')}]/A<</S/URI/URI(${uri})>>>>`).join('');
  const jpg = new Uint8Array(await (await new Promise((r) => cv.toBlob(r, 'image/jpeg', 0.94))).arrayBuffer());
  const enc = new TextEncoder(), parts = [], at = []; let len = 0;
  const add = (p) => { const u = typeof p === 'string' ? enc.encode(p) : p; parts.push(u); len += u.length; };
  const obj = (n, ...p) => { at[n] = len; add(`${n} 0 obj\n`); p.forEach(add); add('\nendobj\n'); };
  const page = 'q 360 0 0 504 0 0 cm /I Do Q';
  add('%PDF-1.4\n');
  obj(1, '<</Type/Catalog/Pages 2 0 R>>'); obj(2, '<</Type/Pages/Kids[3 0 R]/Count 1>>');
  obj(3, '<</Type/Page/Parent 2 0 R/MediaBox[0 0 360 504]/Resources<</XObject<</I 4 0 R>>>>/Contents 5 0 R' + (links && `/Annots[${links}]`) + '>>');
  obj(4, `<</Type/XObject/Subtype/Image/Width ${cv.width}/Height ${cv.height}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${jpg.length}>>\nstream\n`, jpg, '\nendstream');
  obj(5, `<</Length ${page.length}>>\nstream\n${page}\nendstream`);
  const x = len;
  add('xref\n0 6\n0000000000 65535 f \n' + at.slice(1).map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('') + `trailer\n<</Size 6/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`);
  return new Blob(parts, { type: 'application/pdf' });
}

export const MapButton = ({ ctx }) => (ctx.map_url ? html`<a class="btn map-btn" target="_blank" rel="noopener" href=${ctx.map_url}><${Icon} n="pin" />View ${ctx.venue} on the map</a>` : null);

// linked: the venue and address on the page open the map
export function Invitation({ design, ctx, photo, onHeights, editing, linked, scale = 1.5 }) {
  const ref = useRef(), [, redraw] = useState(0), [spots, setSpots] = useState([]);
  useEffect(() => { let on = true; ready(design, photo).then(() => on && redraw((n) => n + 1)); return () => { on = false; }; }, [JSON.stringify(design)]);
  useEffect(() => { const c = ref.current.getContext('2d'); c.setTransform(scale, 0, 0, scale, 0, 0); const h = draw(c, design, linked ? { ...ctx, linked } : ctx, photo, editing); onHeights?.(h);
    const next = linked ? places(design, ctx, h) : []; if (JSON.stringify(next) !== JSON.stringify(spots)) setSpots(next); });
  const words = design.elements.filter((e) => e.type === 'text').map((e) => fillText(e.text, ctx)).join('. ');
  const canvas = html`<canvas ref=${ref} class="invitation" width=${W * scale} height=${H * scale} role="img" aria-label=${'Invitation: ' + words}></canvas>`;
  if (!linked) return canvas;
  // Keyboard and screen reader users get the same link from MapButton.
  return html`<div class="invite-page">${canvas}${spots.map((p) => html`<a key=${p.id} class="spot" target="_blank" rel="noopener" href=${ctx.map_url} tabindex="-1" aria-hidden="true" title="Open the map" style=${`left:${(p.x / W) * 100}%;top:${(p.y / H) * 100}%;width:${(p.w / W) * 100}%;height:${(p.h / H) * 100}%`}></a>`)}</div>`;
}
