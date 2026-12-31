import { html, useState, useEffect, api, go, toast, copy, Btn, Icon, Form, Countdown, Petals } from './core.js';
import { Invitation, MapButton } from './render.js';
import { Bismillah, Verse } from './verse.js';
import { fmtDate, inviteContext } from './shared/calc.js';

export function Mandala({ cls = '' }) {
  const ring = (n, y, rx, ry, k) => Array.from({ length: n }, (_, i) => html`<ellipse key=${k + i} cx="200" cy=${y} rx=${rx} ry=${ry} transform=${`rotate(${(i * 360) / n} 200 200)`} />`);
  return html`<svg class=${'mandala ' + cls} viewBox="0 0 400 400" aria-hidden="true">${ring(12, 150, 11, 26, 'a')}${ring(18, 104, 14, 30, 'b')}${ring(28, 52, 13, 30, 'c')}<circle cx="200" cy="200" r="22" /><circle cx="200" cy="200" r="78" /><circle cx="200" cy="200" r="132" /><circle cx="200" cy="200" r="186" /></svg>`;
}
const Names = ({ w }) => (w.bride_name || w.groom_name ? html`${w.bride_name || 'Bride'} <span class="amp">&</span> ${w.groom_name || 'Groom'}` : 'Our Wedding');

export function Landing({ info }) {
  const enter = (role) => {
    if (info.me?.role === role) return go(role === 'guest' ? 'guest' : 'plan');
    go('login/' + role);
  };
  return html`<main class="landing"><${Petals} />
    <section class="hero"><${Mandala} /><div class="hero-in"><${Bismillah} />
      <p class="eyebrow">${info.bride_name ? 'Together with their families' : 'Two hearts, one celebration'}</p>
      <h1><${Names} w=${info} /></h1>
      <p class="when">${[info.date && fmtDate(info.date), info.city].filter(Boolean).join(' · ')}</p>
      <${Countdown} event=${info} />
      <button class="btn gold" onClick=${() => document.getElementById('enter').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })}>Open the celebration</button>
    </div></section>
    <section class="verse-band"><${Verse} /></section>
    <section class="enter" id="enter"><h2>Welcome. Who is joining us?</h2>
      <div class="doors">${[['bride', 'Bride', info.bride_name, 'Plan every detail together'], ['groom', 'Groom', info.groom_name, 'Plan every detail together'], ['guest', 'Guest', '', 'See your invitation and reply']].map(([r, title, name, text], i) => html`
        <button class=${'door ' + r} style=${`--i:${i}`} onClick=${() => enter(r)}><span class="door-art"><${Mandala} /><${Icon} n=${r === 'guest' ? 'mail' : 'heart'} /></span><strong>${title}</strong>${name && html`<em>${name}</em>`}<span>${text}</span><b class="door-go">${r === 'guest' ? 'Open my invitation' : 'Log in'}</b></button>`)}</div>
    </section></main>`;
}

const Page = ({ title, text, children }) => html`<main class="auth"><${Petals} /><${Mandala} /><div class="card auth-card"><a class="back" href="#/">Back to the welcome page</a><h1>${title}</h1>${text && html`<p>${text}</p>`}${children}</div></main>`;
const LOGIN = { k: 'login_id', label: 'User ID', required: true, max: 60, auto: 'username' };
const NEWLOGIN = { ...LOGIN, label: 'Choose a user ID', minlength: 3, help: 'At least 3 letters or numbers, with no spaces. Capital letters do not matter.' };
const NEWPW = { k: 'password', label: 'New password', type: 'password', required: true, minlength: 10, auto: 'new-password', help: 'At least 10 characters. A short sentence works well.' };
const AGAIN = { k: 'again', label: 'Type the password again', type: 'password', required: true, auto: 'new-password' };
const same = (v) => { if (v.password === v.again) return true; toast('The two passwords do not match.', true); return false; };

export function Login({ role, info, refresh }) {
  const [code, setCode] = useState(false);
  if (!['bride', 'groom', 'guest'].includes(role)) role = 'guest';
  const send = (path, extra = {}) => async (v) => {
    if (code && !same(v)) return;
    try { const r = await api('POST', path, { ...v, ...extra }); await refresh(); go(r.role === 'guest' ? 'guest' : 'plan'); } catch (e) { toast(e.message, true); }
  };
  if (role === 'guest') return html`<${Page} title="Open your invitation" text="Enter the invite code the couple sent you.">
    <${Form} key="guest" submit="Open my invitation" onSave=${send('/guest-login')} fields=${[{ k: 'code', label: 'Invite code', required: true, max: 20, placeholder: 'ABCDE-12345', help: 'Capital letters and dashes do not matter.' }]} /><//>`;
  const who = role === 'bride' ? 'Bride' : 'Groom';
  if (!info.ready.includes(role)) return html`<${Page} title=${who + ' account'} text=${`This account has not been set up yet. Open the private ${role} setup link to create it. The link is shown when the site first starts, or your partner can make one in Settings.`} />`;
  if (code) return html`<${Page} title="Reset your password" text="Use one of the reset codes you saved when you set up your account.">
    <${Form} key="recover" submit="Set new password" onSave=${send('/recover')} fields=${[LOGIN, { k: 'code', label: 'Reset code', required: true, max: 30 }, NEWPW, AGAIN]} />
    <button class="link" onClick=${() => setCode(false)}>Back to login</button><//>`;
  return html`<${Page} title=${`Welcome, ${info[role + '_name'] || who}`} text="Log in to your wedding plan.">
    <${Form} key=${role} submit="Log in" onSave=${send('/login', { role })} fields=${[LOGIN, { k: 'password', label: 'Password', type: 'password', required: true, auto: 'current-password' }]} />
    <button class="link" onClick=${() => setCode(true)}>I forgot my password</button><//>`;
}

export const Codes = ({ codes }) => html`<div class="codes"><p><strong>Save these reset codes somewhere safe.</strong> Each one lets you reset your password once. They will not be shown again.</p>
  <ul>${codes.map((c) => html`<li><code>${c}</code></li>`)}</ul><${Btn} icon="copy" onClick=${() => copy(codes.join('\n'), 'Codes copied')}>Copy all<//></div>`;

export function Setup({ token, refresh }) {
  const [link, setLink] = useState(null), [error, setError] = useState(''), [codes, setCodes] = useState(null);
  useEffect(() => { api('POST', '/setup/check', { token }).then(setLink, (e) => setError(e.message)); }, [token]);
  if (error) return html`<${Page} title="This link does not work" text=${error} />`;
  if (!link) return html`<${Page} title="One moment…" />`;
  const who = link.role === 'bride' ? 'Bride' : 'Groom';
  if (codes) return html`<${Page} title="Your account is ready"><${Codes} codes=${codes} /><button class="btn primary" onClick=${async () => { await refresh(); go('plan'); }}>I have saved them. Open our plan</button><//>`;
  const setup = link.kind === 'setup';
  return html`<${Page} title=${setup ? `${who}, let’s begin` : 'Choose a new password'} text=${setup ? 'Create your private account. You and your partner will share one plan.' : ''}>
    <${Form} submit=${setup ? 'Create my account' : 'Save'} initial=${link} fields=${[...(setup ? [{ k: 'bride_name', label: 'Bride’s name', required: true, max: 80, half: true }, { k: 'groom_name', label: 'Groom’s name', required: true, max: 80, half: true }] : []), NEWLOGIN, NEWPW, AGAIN]}
      onSave=${async (v) => { if (!same(v)) return; try { setCodes((await api('POST', '/setup', { ...v, token })).codes); } catch (e) { toast(e.message, true); } }} /><//>`;
}

export function CodeLink({ code, refresh }) {
  const [error, setError] = useState('');
  useEffect(() => { api('POST', '/guest-login', { code }).then(async () => { await refresh(); location.replace('#/guest'); }, (e) => setError(e.message)); }, [code]);
  return error ? html`<${Page} title="We could not open this invitation" text=${error}><a class="btn primary" href="#/login/guest">Enter my code</a><//>` : html`<${Page} title="Opening your invitation…" />`;
}

export function Shared({ token }) {
  const [d, setD] = useState(null), [error, setError] = useState('');
  useEffect(() => { api('GET', '/shared/' + token).then(setD, (e) => setError(e.message)); }, [token]);
  if (error) return html`<${Page} title="Invitation not available" text=${error} />`;
  if (!d) return html`<${Page} title="Opening the invitation…" />`;
  return html`<main class="shared"><${Petals} />${d.design ? html`<${Invitation} design=${d.design} ctx=${inviteContext(d)} photo=${(id) => `/api/shared/${token}/photo/${id}`} linked />` : html`<h1>${d.wedding.bride_name} & ${d.wedding.groom_name}</h1>`}
    <${MapButton} ctx=${inviteContext(d)} /><${Verse} /><p>Have an invite code? <a href="#/login/guest">Open your personal invitation to reply</a></p></main>`;
}
