import { html, render, useState, useEffect, api, go, useRoute } from './core.js';
import { Landing, Login, Setup, CodeLink, Shared } from './landing.js';
import { Plan } from './plan.js';
import { GuestArea } from './guest.js';
import { PhotoDrop } from './gallery.js';

function App() {
  const [page, arg] = useRoute();
  const [info, setInfo] = useState(null), [error, setError] = useState('');
  const refresh = async () => { try { setInfo(await api('GET', '/public')); setError(''); } catch (e) { setError(e.message); } };
  useEffect(() => { refresh(); }, [page === '']);
  useEffect(() => { if (info?.bride_name) document.title = `${info.bride_name} & ${info.groom_name}`; }, [info]);
  if (!info) return html`<div class="boot"><p>${error || 'Opening…'}</p>${error && html`<button class="btn" onClick=${refresh}>Try again</button>`}</div>`;
  const out = async () => { await refresh(); go(''); };
  if (page === 'setup') return html`<${Setup} key=${arg} token=${arg} refresh=${refresh} />`;
  if (page === 'code') return html`<${CodeLink} key=${arg} code=${arg} refresh=${refresh} />`;
  if (page === 'i') return html`<${Shared} key=${arg} token=${arg} />`;
  if (page === 'photos') return html`<${PhotoDrop} key=${arg} token=${arg} />`;
  if (page === 'plan') return info.me && info.me.role !== 'guest' ? html`<${Plan} section=${arg || 'home'} onOut=${out} />` : html`<${Login} role="bride" info=${info} refresh=${refresh} />`;
  if (page === 'guest') return info.me?.role === 'guest' ? html`<${GuestArea} onOut=${out} />` : html`<${Login} role="guest" info=${info} refresh=${refresh} />`;
  if (page === 'login') return html`<${Login} key=${arg} role=${arg} info=${info} refresh=${refresh} />`;
  return html`<${Landing} info=${info} />`;
}
const root = document.getElementById('app');
root.textContent = '';
render(html`<${App} />`, root);
