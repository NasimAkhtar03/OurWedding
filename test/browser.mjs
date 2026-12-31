// Drives the real site in Microsoft Edge as bride, groom and guest, on desktop and mobile.
// Uses temporary databases only. Three independent parts run side by side.
// Usage: npm run test:browser [folder for screenshots]
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import jsQR from 'jsqr';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const part = process.env.PART;
if (!part) {
  const codes = await Promise.all(['A', 'B', 'C'].map((PART) => new Promise((done) => {
    const c = spawn(process.execPath, [fileURLToPath(import.meta.url), ...process.argv.slice(2)], { env: { ...process.env, PART } }); let out = '';
    c.stdout.on('data', (d) => (out += d)); c.stderr.on('data', (d) => (out += d)); c.on('close', (code) => { console.log(`--- part ${PART}\n${out}`); done(code); });
  })));
  process.exit(codes.some(Boolean) ? 1 : 0);
}
const tmp = mkdtempSync(join(tmpdir(), 'wedding-test-')), shots = process.argv[2] || join(tmp, 'shots');
mkdirSync(shots, { recursive: true });
const PORT = String(3987 + 'ABC'.indexOf(part)), URL_ = `http://localhost:${PORT}`;
const server = spawn(process.execPath, [process.env.NETLIFY_MODE ? 'test/netlify-local.mjs' : 'server/index.js'], { cwd: root, env: { ...process.env, PORT, PUBLIC_URL: URL_, DATA_DIR: join(tmp, 'data') } });
let log = ''; server.stdout.on('data', (d) => (log += d)); server.stderr.on('data', (d) => { log += d; process.stderr.write(d); });
while (!log.includes('Groom setup link')) await new Promise((r) => setTimeout(r, 50));
const links = Object.fromEntries([...log.matchAll(/(Bride|Groom) setup link.*?: (\S+)/g)].map((m) => [m[1], m[2]]));

const browser = await chromium.launch({ channel: 'msedge' });
const problems = [], failed = [];
let count = 0;
async function person(mobile, extra = {}) {
  const c = await browser.newContext({ ...(mobile ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: { width: 1360, height: 850 } }), acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'], ...extra });
  const p = await c.newPage(); p.setDefaultTimeout(process.env.NETLIFY_MODE ? 12000 : 4000);
  p.on('pageerror', (e) => problems.push('page error: ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/status of 4\d\d/.test(m.text())) problems.push('console: ' + m.text()); });
  return p;
}
const started = Date.now();
const step = async (parts, name, fn, vital) => { if (!parts.includes(part)) return; count++; if (failed.vital) { failed.push(name); return console.log('SKIP ' + name + ' (setup failed)'); } try { await fn(); console.log(`ok   ${name} (${Math.round((Date.now() - started) / 1000)}s)`); } catch (e) { failed.push(name); if (vital) { failed.vital = true; await Promise.all([bride, groom].map((p, i) => shot(p, 'setup-failed-' + i).catch(() => {}))); } console.log('FAIL ' + name + '\n     ' + e.message.split('\n').slice(0, 6).join('\n     ')); } };
const shot = (p, n, fullPage = true) => p.screenshot({ path: join(shots, n + '.png'), fullPage });
const btn = (p, name, o = {}) => p.getByRole('button', { name, ...o });
const toast = (p, t) => p.locator('.toast', { hasText: t }).last().waitFor();
const noOverflow = async (p, n) => { const w = await p.evaluate(() => [document.documentElement.scrollWidth]); w.push(p.viewportSize().width); /* not innerWidth: phones widen it to fit overflowing pages */ assert.ok(w[0] <= w[1] + 1, `${n} is wider than the screen: ${w}`); };
const visit = async (p, s) => { await p.goto(`${URL_}/#/plan/${s}`); await p.locator('.work').waitFor(); await p.waitForTimeout(350); };

const bride = await person(false), groom = await person(true), guest = await person(true), guestDesk = await person(false);
let code, code2;

await step('A', 'landing page: hero, three cards, no login needed', async () => {
  await bride.goto(URL_); await bride.locator('.hero h1').waitFor(); assert.equal(await bride.locator('.door').count(), 3); await bride.locator('.verse .ayah').waitFor(); assert.ok(await bride.evaluate(() => document.fonts.load('30px "Amiri Quran"', 'بسم').then((l) => l.length > 0 && l.every((x) => x.status === 'loaded'))), 'Quran font loaded');
  await bride.waitForTimeout(1600); await shot(bride, 'landing-desktop');
  await guest.goto(URL_); await guest.waitForTimeout(1600); await shot(guest, 'landing-mobile'); await noOverflow(guest, 'landing');
});
await step('A', 'a visitor cannot open the plan', async () => { await guest.goto(URL_ + '/#/plan'); await guest.getByRole('heading', { name: /Bride account|Welcome/ }).waitFor(); });
await step('ABC', 'bride sets up her account and saves reset codes', async () => {
  await bride.goto(links.Bride); await btn(bride, 'Create my account').click(); await bride.getByText('Please fill this in.').first().waitFor();
  await bride.getByLabel('Bride’s name').fill('Ananya'); await bride.getByLabel('Groom’s name').fill('Vikram'); await bride.getByLabel('Choose a user ID').fill('ananya');
  await bride.getByLabel('New password').fill('marigold-morning'); await bride.getByLabel('Type the password again').fill('marigold-morning');
  await btn(bride, 'Create my account').click(); await bride.locator('.codes li').first().waitFor(); assert.equal(await bride.locator('.codes li').count(), 6);
  await btn(bride, /I have saved them/).click(); await bride.locator('.hero-card').waitFor();
}, true);
await step('C', 'bride logs out from the sidebar and back in', async () => {
  await btn(bride, 'Log out').click(); await bride.locator('.door').first().waitFor(); await bride.goto(URL_ + '/#/plan'); await bride.locator('.auth').waitFor();
  await bride.getByLabel('User ID').fill('ananya'); await bride.getByLabel('Password').fill('marigold-morning'); await btn(bride, 'Log in').click(); await bride.locator('.hero-card').waitFor(); await shot(bride, 'sidebar-logout', false);
});
await step('ABC', 'groom sets up his account on mobile, logs out and back in', async () => {
  await groom.goto(links.Groom); await groom.getByLabel('Choose a user ID').fill('vikram'); await groom.getByLabel('New password').fill('sherwani-season'); await groom.getByLabel('Type the password again').fill('sherwani-season');
  await btn(groom, 'Create my account').click(); await btn(groom, /I have saved them/).click(); await groom.locator('.hero-card').waitFor();
  await visit(groom, 'settings'); await btn(groom, 'Log out').click(); await btn(groom, /^Groom/).click();
  await groom.getByLabel('User ID').fill('Vikram'); await groom.getByLabel('Password').fill('wrong'); await btn(groom, 'Log in').click(); await toast(groom, 'not right');
  await groom.getByLabel('Password').fill('sherwani-season'); await btn(groom, 'Log in').click(); await groom.locator('.hero-card').waitFor();
}, true);
await step('C', 'groom logs out from the More menu on mobile and back in', async () => {
  await btn(groom, 'More').click(); await groom.waitForTimeout(300); await shot(groom, 'more-logout', false); await groom.locator('.sheet').getByRole('button', { name: 'Log out' }).click(); await groom.locator('.door').first().waitFor();
  await btn(groom, /^Groom/).click(); await groom.getByLabel('User ID').fill('vikram'); await groom.getByLabel('Password').fill('sherwani-season'); await btn(groom, 'Log in').click(); await groom.locator('.hero-card').waitFor();
});
await step('A', 'task added by bride appears for groom without a refresh', async () => {
  await visit(groom, 'tasks'); await visit(bride, 'tasks'); await btn(bride, 'Add task').click(); await bride.locator('dialog [name=title]').fill('Taste wedding cakes');
  await btn(bride, 'Save task').click(); await groom.getByRole('heading', { name: 'Taste wedding cakes' }).waitFor();
});
const dragTo = async (p, title, col) => {
  const grip = p.locator('.task', { hasText: title }).locator('.grip'); await grip.scrollIntoViewIfNeeded();
  const a = await grip.boundingBox(), c = await p.locator(`[data-col=${col}]`).boundingBox();
  await p.mouse.move(a.x + 10, a.y + 12); await p.mouse.down(); await p.mouse.move(a.x + 40, a.y + 30, { steps: 4 }); await p.mouse.move(c.x + c.width / 2, Math.max(c.y + 90, 120), { steps: 10 }); await p.mouse.up();
};
await step('A', 'tasks: drag to Done with confetti, reload keeps it, edit, delete with confirmation', async () => {
  await dragTo(bride, 'Taste wedding cakes', 'done'); await bride.locator('canvas.confetti').waitFor({ state: 'attached' });
  await bride.reload(); await bride.locator('[data-col=done] .task', { hasText: 'Taste wedding cakes' }).waitFor();
  await btn(bride, 'Edit Taste wedding cakes').click(); await bride.getByLabel('Due date').fill('2027-03-01'); await btn(bride, 'Save task').click(); await toast(bride, 'Task saved');
  await shot(bride, 'tasks-desktop'); await btn(bride, 'Delete Taste wedding cakes').click(); await bride.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
  await btn(bride, 'Delete Taste wedding cakes').click(); await bride.getByRole('dialog').getByRole('button', { name: 'Delete' }).click(); await toast(bride, 'Task deleted');
});
await step('A', 'tasks on mobile: finger drag and the move menu', async () => {
  const card = groom.locator('.task', { hasText: 'Visit two palace venues' }); await groom.locator('[data-col=doing]').scrollIntoViewIfNeeded();
  const cdp = await groom.context().newCDPSession(groom); const g = await card.locator('.grip').boundingBox();
  const t = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const first = await groom.locator('[data-col=todo] .task').last().boundingBox();
  await t('touchStart', g.x + 15, g.y + 15); for (let i = 1; i <= 10; i++) await t('touchMove', g.x + 15 + i * 3, g.y + 15 + ((first.y + 20 - g.y - 15) * i) / 10);
  await groom.locator('.drag-copy').waitFor(); await t('touchEnd'); await groom.locator('[data-col=todo] .task', { hasText: 'Visit two palace venues' }).waitFor();
  await groom.getByLabel('Move Visit two palace venues').selectOption('done'); await groom.locator('[data-col=done] .task', { hasText: 'Visit two palace venues' }).waitFor();
});
await step('AB', 'events: date, time, clash warning, and the task date helper', async () => {
  await visit(bride, 'venues');
  const setEvent = async (name, d, a, b) => { await bride.locator('.event', { hasText: name }).getByRole('button', { name: 'Edit' }).click(); await bride.getByLabel('Date').fill(d); await bride.getByLabel('Starts').fill(a); await bride.getByLabel('Ends').fill(b); await btn(bride, 'Save event').click(); await bride.getByRole('dialog').waitFor({ state: 'detached' }); };
  await setEvent('Sangeet', '2027-11-20', '19:00', '23:30'); await setEvent('Mehendi', '2027-11-20', '16:00', '20:00'); await bride.locator('.notice.warn', { hasText: 'Mehendi and Sangeet overlap' }).waitFor(); await shot(bride, 'venues-desktop');
  await setEvent('Mehendi', '2027-11-20', '11:00', '15:00'); await bride.locator('.notice.warn').waitFor({ state: 'detached' });
  await setEvent('Wedding', '2027-11-21', '10:00', '14:00');
  await visit(bride, 'tasks'); await btn(bride, 'Suggest due dates').click(); await toast(bride, 'Due dates added'); await btn(bride, 'Suggest due dates').waitFor({ state: 'detached' });
});
const png = Buffer.from(await bride.evaluate(async () => { const c = document.createElement('canvas'); c.width = 900; c.height = 600; const x = c.getContext('2d'); const g = x.createLinearGradient(0, 0, 900, 600); g.addColorStop(0, '#d98c97'); g.addColorStop(1, '#e6c67c'); x.fillStyle = g; x.fillRect(0, 0, 900, 600); return c.toDataURL('image/png').split(',')[1]; }), 'base64');
const photo = { name: 'photo.png', mimeType: 'image/png', buffer: png };
await step('B', 'venues: add with photo, compare, mark final, capacity warning', async () => {
  await visit(bride, 'venues'); await btn(bride, 'Add venue').click(); await bride.getByLabel('Venue name').fill('Rosewater Haveli'); await bride.getByLabel('Address').fill('7 Temple Street'); await bride.getByLabel('Location').fill('not a link');
  await btn(bride, 'Save venue').click(); await bride.locator('small.err').waitFor(); await bride.getByLabel('Location').fill('https://maps.google.com/?q=haveli'); assert.equal(await bride.getByRole('link', { name: 'Check this location' }).getAttribute('href'), 'https://maps.google.com/?q=haveli');
  await bride.getByLabel('Capacity').fill('6'); await bride.getByLabel('Price').fill('410000'); await bride.locator('dialog input[type=file]').setInputFiles(photo); await bride.locator('.thumbs img').waitFor();
  await btn(bride, 'Save venue').click(); await bride.locator('.venue', { hasText: 'Rosewater Haveli' }).waitFor();
  for (const v of ['Rosewater Haveli', 'Gulmohar Palace']) await bride.locator('.venue', { hasText: v }).getByLabel('Compare').check();
  await btn(bride, 'Compare (2)').click(); await bride.locator('table.compare').getByText('₹4,10,000').waitFor(); await bride.waitForTimeout(400); await shot(bride, 'compare-desktop', false); await btn(bride, 'Close').click();
  await bride.locator('.venue', { hasText: 'Rosewater Haveli' }).getByRole('button', { name: 'Mark as final' }).click(); await bride.locator('.notice.warn', { hasText: 'Rosewater Haveli holds 6' }).waitFor();
});
await step('B', 'guests: add, search, filter, invite link', async () => {
  await visit(bride, 'guests'); await btn(bride, 'Add guest').click(); await bride.locator('dialog [name=name]').fill('Leela Rao'); await bride.getByLabel('Phone').fill('98765 43210'); await bride.getByLabel('Number of people').fill('3');
  await bride.getByRole('dialog').getByLabel('Wedding', { exact: true }).check(); await bride.getByRole('dialog').getByLabel('Sangeet', { exact: true }).check(); await btn(bride, 'Save guest').click(); await toast(bride, 'Guest saved');
  await bride.getByLabel('Search guests').fill('leela'); assert.equal(await bride.locator('.guests li').count(), 1);
  await btn(bride, 'Invite', { exact: true }).click(); code = await bride.locator('.big-code').textContent(); assert.match(await bride.getByRole('link', { name: 'Send on WhatsApp' }).getAttribute('href'), /wa\.me\/919876543210\?text=.*code/);
  await btn(bride, 'Copy link').click(); assert.ok((await bride.evaluate(() => navigator.clipboard.readText())).endsWith(code)); await btn(bride, 'Close').click();
  await btn(bride, 'Clear').click(); await bride.getByLabel('Any reply').selectOption('declined'); assert.equal(await bride.locator('.guests li').count(), 1); await btn(bride, 'Clear').click(); await shot(bride, 'guests-desktop');
});
await step('B', 'guests: CSV import reports bad rows; export opens again as import', async () => {
  const csv = 'Name,Phone,Side,People,Food,Events\n"Iyer, Nila",+91 99887 76655,bride,2,veg,Wedding; Reception\nBad Row,abc,bride,2,veg,Wedding\n=HYPERLINK(1),,groom,1,,Wedding\n';
  await bride.locator('input[type=file][accept*=csv]').setInputFiles({ name: 'g.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await bride.getByText('phone “abc” is not valid').waitFor(); await btn(bride, 'Import 2').click(); await bride.locator('.guests li', { hasText: 'Iyer, Nila' }).waitFor();
  const [d] = await Promise.all([bride.waitForEvent('download'), btn(bride, 'Export CSV').click()]); const out = readFileSync(await d.path(), 'utf8');
  assert.ok(out.includes('"Iyer, Nila"') && out.includes("'+91 99887 76655") && out.includes("'=HYPERLINK"));
  await bride.locator('input[type=file][accept*=csv]').setInputFiles({ name: 'g.csv', mimeType: 'text/csv', buffer: Buffer.from(out) }); await bride.getByText(/0 guests are ready.*9 already/).waitFor(); await btn(bride, 'Close').click();
});
await step('B', 'designer: template, edit text, drag, resize, undo, redo, photo, save', async () => {
  await visit(bride, 'invitation'); await btn(bride, 'New from template').click(); await bride.waitForTimeout(600); await shot(bride, 'templates-desktop', false); await btn(bride, /Pastel Garden/).click(); await bride.locator('.stage').waitFor();
  const box = bride.locator('.box').first(), left = () => box.evaluate((b) => [b.style.top, b.style.width].join());
  const before = await left(), r = await box.boundingBox(); await bride.mouse.move(r.x + 40, r.y + 10); await bride.mouse.down(); await bride.mouse.move(r.x + 40, r.y - 40, { steps: 5 }); await bride.mouse.up(); const moved = await left(); assert.notEqual(moved, before);
  await btn(bride, 'Undo').click(); assert.equal(await left(), before); await btn(bride, 'Redo').click(); assert.equal(await left(), moved);
  const e = await bride.locator('.edge').boundingBox(); await bride.mouse.move(e.x + 9, e.y + 9); await bride.mouse.down(); await bride.mouse.move(e.x - 60, e.y + 9, { steps: 5 }); await bride.mouse.up(); assert.notEqual(await left(), moved); await btn(bride, 'Undo').click(); assert.equal(await left(), moved);
  const k = await bride.locator('.corner').boundingBox(), size = await bride.getByLabel('Size').inputValue(); await bride.mouse.move(k.x + 9, k.y + 9); await bride.mouse.down(); await bride.mouse.move(k.x - 80, k.y + 9, { steps: 5 }); await bride.mouse.up(); assert.ok(+(await bride.getByLabel('Size').inputValue()) < +size, 'corner shrinks text'); await btn(bride, 'Undo').click();
  await bride.getByLabel('Words').fill('With love and laughter'); await bride.getByLabel(/^Font/).selectOption('Playfair Display'); await bride.getByLabel('Color', { exact: true }).fill('#224466');
  await bride.locator('.panel > .row input[type=file]').setInputFiles(photo); await bride.getByLabel('Shape').selectOption('circle'); await btn(bride, 'Delete element').click();
  await bride.getByLabel(/^Decoration(?! color)/).selectOption('marigold'); await bride.waitForTimeout(300); await bride.getByLabel(/^Decoration(?! color)/).selectOption('floral');
  await bride.getByLabel('Preview as').selectOption({ label: 'Leela Rao' }); await btn(bride, 'Save draft').click(); await toast(bride, 'Draft saved'); await shot(bride, 'designer-desktop', false);
  for (const [name, magic] of [['PNG', '\x89PNG'], ['PDF', '%PDF']]) { const t0 = Date.now(), [d] = await Promise.all([bride.waitForEvent('download', { timeout: 15000 }), btn(bride, name, { exact: true }).click()]); console.log(`     ${name} ready in ${Date.now() - t0} ms`); const f = readFileSync(await d.path()); assert.equal(f.subarray(0, 4).toString('latin1'), magic); assert.ok(f.length > 50000); if (name === 'PDF') assert.equal(f.toString('latin1').split('/URI(https://maps.google.com/?q=haveli)').length, 3, 'venue and address are links in the PDF'); writeFileSync(join(shots, 'export.' + name.toLowerCase()), f); await btn(bride, name, { exact: true }).waitFor(); }
  await btn(bride, 'All drafts').click(); await btn(bride, 'Use for guests').click(); await toast(bride, 'Guests now see'); await btn(bride, 'Create link').click(); await bride.getByRole('link', { name: 'Share on WhatsApp' }).waitFor();
});
// Taps the venue on the invitation itself and checks where it leads
const mapLinks = async (p) => {
  const url = 'https://maps.google.com/?q=haveli'; assert.equal(await p.getByRole('link', { name: 'View Rosewater Haveli on the map' }).getAttribute('href'), url);
  assert.equal(await p.locator('.spot').count(), 2); const b = await p.locator('.invite-page').boundingBox(), s = await p.locator('.spot').first().boundingBox(); assert.ok(s.x >= b.x && s.y > b.y + b.height / 2 && s.y + s.height < b.y + b.height, 'link sits on the page');
  await p.context().route('https://maps.google.com/**', (r) => r.fulfill({ body: 'map' })); const [tab] = await Promise.all([p.waitForEvent('popup'), p.locator('.spot').first().click()]); await tab.waitForURL(url); await tab.close();
};
await step('B', 'public invitation link works without a login', async () => { const url = await bride.locator('.share .linkbox').textContent(); await guestDesk.goto(url); await guestDesk.locator('canvas.invitation').waitFor(); await guestDesk.waitForTimeout(400); assert.match(await guestDesk.locator('canvas.invitation').getAttribute('aria-label'), /Rosewater Haveli/); await mapLinks(guestDesk); await shot(guestDesk, 'shared-desktop'); });
await step('B', 'guest on mobile: code login, envelope, live details, RSVP', async () => {
  await guest.goto(URL_ + '/#/login/guest'); await guest.getByLabel('Invite code').fill('WRONG-CODES'); await btn(guest, 'Open my invitation').click(); await toast(guest, 'could not find');
  await guest.getByLabel('Invite code').fill(code.toLowerCase()); await btn(guest, 'Open my invitation').click(); await guest.locator('.envelope').waitFor(); await guest.waitForTimeout(400); await shot(guest, 'envelope-mobile', false);
  await btn(guest, 'Open your invitation').click({ force: true }); await guest.waitForTimeout(1700); await shot(guest, 'envelope-opening-mobile', false); await guest.locator('.rsvp').waitFor();
  await guest.locator('.verse .ayah').waitFor(); assert.deepEqual(await guest.locator('.schedule h3').allTextContents(), ['Sangeet', 'Wedding']); assert.match(await guest.locator('.guest-invite canvas').getAttribute('aria-label'), /Leela Rao.*21 November 2027.*Rosewater Haveli/);
  await mapLinks(guest); const text = await guest.locator('body').innerText(); assert.ok(!/Asha|4,10,000|budget/i.test(text));
  await btn(guest, 'Send my reply').click(); await guest.getByRole('alert').waitFor();
  const f = (n) => guest.locator('fieldset', { hasText: n }); await f('Sangeet').getByText('Joyfully accept').click(); await f('Sangeet').getByRole('combobox').selectOption('2'); await f('Wedding').getByText('Sadly decline').click();
  assert.deepEqual(await guest.getByLabel('Food preference').locator('option').allTextContents(), ['Please choose', 'Vegetarian', 'Non-vegetarian']); await guest.getByLabel('Food preference').selectOption('veg'); await guest.getByLabel('Allergies').fill('Cashews'); await guest.getByLabel('A message for the couple').fill('So happy for you both!'); await btn(guest, 'Send my reply').click(); await guest.locator('canvas.confetti').waitFor({ state: 'attached' }); await toast(guest, 'Thank you');
  await noOverflow(guest, 'guest area'); await guest.waitForTimeout(3300); await shot(guest, 'guest-mobile');
});
await step('B', 'RSVP reaches the couple: guest list, dashboard and catering', async () => {
  await visit(bride, 'guests'); const row = bride.locator('.guests li', { hasText: 'Leela Rao' }); await row.getByText('Sangeet: 2 coming').waitFor(); await row.getByText('Allergies: Cashews').waitFor(); await row.getByText('So happy for you both!').waitFor(); await shot(bride, 'guests-replied-desktop');
  await visit(bride, 'catering'); const cells = await bride.locator('table.data tr', { hasText: 'Sangeet' }).locator('td').allTextContents(); assert.equal(cells[2], '10'); assert.equal(cells[4], '₹9,500');
  await visit(bride, 'home'); await bride.getByText('So happy for you both!').waitFor(); await shot(bride, 'dashboard-desktop');
});
await step('B', 'a venue or time change reaches the guest live', async () => {
  await visit(groom, 'venues'); await groom.locator('.venue', { hasText: 'Gulmohar Palace' }).getByRole('button', { name: 'Mark as final' }).click(); await guest.locator('.schedule').getByText('Gulmohar Palace').first().waitFor();
  const [d] = await Promise.all([guest.waitForEvent('download'), btn(guest, 'Add all to my calendar').click()]); const ics = readFileSync(await d.path(), 'utf8'); assert.ok(ics.includes('DTSTART:20271120T133000Z') && ics.includes('Gulmohar Palace'));
  assert.match(await guest.getByRole('link', { name: 'Google Calendar' }).first().getAttribute('href'), /dates=20271120T133000Z/);
});
await step('B', 'guest on desktop with a personal link; RSVP can be changed', async () => {
  await guestDesk.goto(`${URL_}/#/code/${code}`); await btn(guestDesk, 'Open your invitation').click({ force: true }); await guestDesk.locator('.rsvp').waitFor(); await guestDesk.getByText('We have your reply').waitFor();
  await guestDesk.locator('fieldset', { hasText: 'Wedding' }).getByText('Joyfully accept').click(); await btn(guestDesk, 'Update my reply').click(); await toast(guestDesk, 'Thank you'); await guestDesk.waitForTimeout(3300); await shot(guestDesk, 'guest-desktop');
  await guestDesk.goto(URL_ + '/#/plan/budget'); await guestDesk.locator('.auth').waitFor(); assert.equal(await guestDesk.locator('.work').count(), 0);
});
await step('B', 'catering: caterer, event cost, dish add and delete', async () => {
  await visit(bride, 'catering'); await btn(bride, 'Add caterer').click(); await bride.getByLabel('Caterer name').fill('Tamarind & Co'); await bride.getByLabel('Price per plate').fill('1000'); await btn(bride, 'Save caterer').click(); await bride.getByRole('dialog').waitFor({ state: 'detached' });
  await btn(bride, 'Edit catering for Sangeet').click(); await bride.getByLabel('Caterer', { exact: true }).selectOption({ label: 'Tamarind & Co (₹1,000)' }); assert.equal(await bride.getByLabel('Price per plate').inputValue(), '1000'); await bride.getByLabel('Extra costs').fill('500'); await btn(bride, 'Save', { exact: true }).click();
  await bride.locator('table.data tr', { hasText: 'Sangeet' }).getByText('₹10,500').waitFor();
  await btn(bride, 'Add dish').click(); await bride.locator('dialog [name=name]').fill('Mango kulfi'); await bride.getByLabel('Category').selectOption('desserts'); await bride.getByLabel('Allergens').fill('Dairy'); await btn(bride, 'Save dish').click(); await bride.locator('.dish', { hasText: 'Mango kulfi' }).waitFor(); await shot(bride, 'catering-desktop');
  await btn(bride, 'Delete Mango kulfi').click(); await bride.getByRole('dialog').getByRole('button', { name: 'Delete' }).click(); await bride.locator('.dish', { hasText: 'Mango kulfi' }).waitFor({ state: 'detached' });
});
await step('A', 'budget: add, chart, live catering cost, mark paid', async () => {
  await visit(bride, 'budget'); await btn(bride, 'Add cost').click(); await bride.getByLabel('Item').fill('Wedding cake'); await bride.getByLabel('Category').fill('Other'); await bride.locator('[name=planned]').fill('20000'); await bride.locator('[name=actual]').fill('24000'); await btn(bride, 'Save cost').click(); await bride.getByRole('dialog').waitFor({ state: 'detached' });
  await bride.locator('.bar-row', { hasText: 'Other' }).hover(); await bride.locator('.tip').getByText('₹4,000 over plan').waitFor(); await shot(bride, 'budget-desktop');
  await bride.locator('.list li', { hasText: 'Wedding cake' }).getByRole('button', { name: 'Mark paid' }).click(); await btn(bride, 'Mark as paid').click(); await bride.locator('.list li', { hasText: 'Wedding cake' }).waitFor({ state: 'detached' });
});
await step('A', 'settings: details save; password change', async () => {
  await visit(bride, 'settings'); await bride.getByLabel('City').fill('Jaipur'); await btn(bride, 'Save details').click(); await toast(bride, 'Details saved'); await shot(bride, 'settings-desktop');
  const f = bride.locator('section', { has: bride.getByRole('heading', { name: 'Change password' }) }); await f.getByLabel('Current password').fill('marigold-morning'); await f.getByLabel('New password').fill('marigold-evening'); await f.getByLabel('Type it again').fill('marigold-evening'); await btn(bride, 'Change password').click(); await toast(bride, 'Password changed');
});
await step('A', 'timeline: suggest, choose who is responsible, tick off, copy', async () => {
  await visit(bride, 'timeline'); await btn(bride, 'Sangeet').click(); await btn(bride, 'Suggest a timeline').click(); await toast(bride, 'Suggested timeline added'); assert.equal(await bride.locator('.timeline li').count(), 12);
  await btn(bride, 'Edit Welcome desk ready, guests greeted').click(); await bride.getByLabel('Who is responsible').fill('Cousin Imran'); await bride.getByLabel('Their phone').fill('98765 11111'); await btn(bride, 'Save step').click(); await bride.locator('.timeline li', { hasText: 'Welcome desk' }).getByText('Cousin Imran').waitFor();
  await bride.locator('.timeline li', { hasText: 'Decorator arrives' }).getByText('Done').click(); await bride.locator('.timeline li.done').waitFor(); await btn(bride, 'Copy').click(); assert.match(await bride.evaluate(() => navigator.clipboard.readText()), /6:30 PM: Welcome desk ready, guests greeted \(Cousin Imran, 98765 11111\)/);
  await btn(bride, 'Add step').click(); await btn(bride, 'Save step').click(); await bride.locator('small.err').first().waitFor(); await btn(bride, 'Cancel').click(); await bride.waitForTimeout(3300); await shot(bride, 'timeline-desktop'); await visit(groom, 'timeline'); await btn(groom, 'Sangeet').click(); await groom.locator('.timeline li').first().waitFor(); await noOverflow(groom, 'full timeline'); await shot(groom, 'timeline-full-mobile');
});
const photoOf = (p, a, b) => p.evaluate(([x, y]) => { const c = document.createElement('canvas'); c.width = 800; c.height = 600; const k = c.getContext('2d'), g = k.createLinearGradient(0, 0, 800, 600); g.addColorStop(0, x); g.addColorStop(1, y); k.fillStyle = g; k.fillRect(0, 0, 800, 600); return c.toDataURL('image/png').split(',')[1]; }, [a, b]).then((s) => ({ name: a + '.png', mimeType: 'image/png', buffer: Buffer.from(s, 'base64') }));
await step('A', 'mood board: ready-made look, own idea with photo and colors, choose', async () => {
  await visit(bride, 'moodboard'); await btn(bride, 'Browse looks').first().click(); await bride.waitForTimeout(400); await shot(bride, 'looks-desktop', false); await bride.getByLabel('Add to').selectOption({ label: 'Wedding' }); await btn(bride, 'Add Ivory Nikah').click(); await toast(bride, 'Ivory Nikah added'); assert.equal(await bride.locator('.idea').count(), 3);
  await btn(bride, 'Add idea').click(); await bride.locator('dialog [name=title]').fill('Swing with jasmine'); await bride.locator('dialog input[type=file]').setInputFiles(await photoOf(bride, '#e8d9b8', '#8a9a7b')); await bride.locator('.thumbs img').waitFor(); await btn(bride, 'Add color').click(); await btn(bride, 'Add color').click(); await bride.getByLabel('Color 2').first().fill('#2f6b4f'); await btn(bride, 'Save idea').click();
  const mine = bride.locator('.idea', { hasText: 'Swing with jasmine' }); await mine.locator('img').waitFor(); assert.equal(await mine.locator('.swatches i').count(), 2); await btn(mine, 'Choose this').click(); await mine.getByText('Chosen').first().waitFor(); await bride.waitForTimeout(3300); await shot(bride, 'moodboard-desktop'); await visit(groom, 'moodboard'); await noOverflow(groom, 'full mood board'); await shot(groom, 'moodboard-full-mobile');
  await bride.getByText('Only chosen (1)').click(); assert.equal(await bride.locator('.idea').count(), 1); await btn(bride, 'Copy brief').click(); assert.match(await bride.evaluate(() => navigator.clipboard.readText()), /All events\r?\n- Decor: Swing with jasmine \[#d98c97, #2f6b4f\]/);
});
const read = (p, src) => p.evaluate(async (s) => { let el = document.querySelector('canvas.qr'); if (s) { el = new Image(); el.src = s; await el.decode(); } const c = document.createElement('canvas'); c.width = 600; c.height = Math.round((600 * el.height) / el.width); const x = c.getContext('2d'); x.drawImage(el, 0, 0, c.width, c.height); return { d: [...x.getImageData(0, 0, c.width, c.height).data], w: c.width, h: c.height }; }, src).then(({ d, w, h }) => jsQR(Uint8ClampedArray.from(d), w, h)?.data);
await step('C', 'guest photos: QR code works, upload without login, approve, hide', async () => {
  await visit(bride, 'photos'); await btn(bride, 'Start photo sharing').click(); await bride.locator('canvas.qr').waitFor(); const url = await bride.locator('.linkbox').textContent(); assert.ok(url.startsWith(URL_ + '/#/photos/')); await bride.waitForTimeout(200); assert.equal(await read(bride), url, 'QR on the page');
  const [d] = await Promise.all([bride.waitForEvent('download'), btn(bride, 'Download sign to print').click()]), f = readFileSync(await d.path()); writeFileSync(join(shots, 'photo-sign.png'), f); assert.equal(await read(bride, 'data:image/png;base64,' + f.toString('base64')), url, 'QR on the sign');
  await guestDesk.goto(url); await guestDesk.getByLabel('Your name').fill('Uncle Raj'); await guestDesk.locator('input[type=file]').setInputFiles([await photoOf(bride, '#d98c97', '#e6c67c'), await photoOf(bride, '#13294b', '#d64b8a')]); await toast(guestDesk, '2 photos sent'); assert.equal(await guestDesk.locator('.gallery img').count(), 0);
  await bride.locator('.waiting .gallery li').nth(1).waitFor(); await btn(bride.locator('.waiting'), 'Approve', { exact: true }).first().click(); await bride.locator('.approved .gallery img').waitFor(); await bride.waitForTimeout(3300); await shot(bride, 'photos-desktop');
  await guestDesk.reload(); await guestDesk.locator('.gallery img').waitFor(); assert.equal(await guestDesk.locator('.gallery img').count(), 1); assert.ok(await guestDesk.locator('.gallery img').evaluate((i) => i.decode().then(() => i.naturalWidth === 800)));
  await guest.goto(url); await guest.locator('.gallery img').waitFor(); await noOverflow(guest, 'photo page'); await guest.waitForTimeout(400); await shot(guest, 'photo-page-mobile');
  await visit(bride, 'home'); await bride.getByText('1 guest photo is waiting').waitFor();
});
await step('C', 'guest adds travel plans and a song; couple arranges the stay', async () => {
  await visit(bride, 'guests'); await btn(bride.locator('.guests li', { hasText: 'Asha Sample' }), 'Invite', { exact: true }).click(); const asha = await bride.locator('.big-code').textContent(); await btn(bride, 'Close').click();
  await guest.goto(`${URL_}/#/code/${asha}`); await btn(guest, 'Open your invitation').click({ force: true }); const trip = guest.locator('.my-travel'), songs = guest.locator('.my-songs'); await trip.waitFor();
  await trip.getByLabel('Arriving on').fill('2027-11-19'); await trip.getByLabel('Arrival time').fill('14:30'); await trip.getByLabel('Coming by').selectOption('flight'); await trip.getByLabel('Airport or station').fill('Jaipur, 6E 123'); await trip.getByText('Please arrange a pickup').click(); await trip.getByText('We need a place to stay').click(); await btn(trip, 'Save travel plans').click(); await toast(guest, 'can see your travel plans');
  await songs.getByLabel('Song').first().fill('Gallan Goodiyaan'); await songs.getByLabel('Singer or film').fill('Dil Dhadakne Do'); await btn(songs, 'Send song request').click(); await songs.locator('.list').getByText('Gallan Goodiyaan').waitFor();
  await visit(bride, 'travel'); const row = bride.locator('.guests li', { hasText: 'Asha Sample' }); await row.getByText('Pickup to arrange').waitFor(); await btn(bride, 'Travel for Asha Sample').click(); await bride.getByLabel('Hotel or place').fill('Lake View Hotel'); await bride.getByLabel('Room numbers').fill('204'); await bride.getByLabel('Who picks them up').fill('Imran'); await btn(bride, 'Save travel').click(); await row.getByText('Stay: Lake View Hotel, room 204').waitFor(); await bride.waitForTimeout(3300); await shot(bride, 'travel-desktop');
  await trip.getByText('Lake View Hotel').waitFor(); await noOverflow(guest, 'guest area with travel'); await guest.waitForTimeout(3300); await shot(guest, 'guest-extras-mobile');
  await visit(bride, 'songs'); await btn(bride, 'Play it').click(); await bride.locator('.tag', { hasText: 'On the playlist' }).waitFor(); await btn(bride, 'Copy playlist').click(); assert.equal(await bride.evaluate(() => navigator.clipboard.readText()), '1. Gallan Goodiyaan (Dil Dhadakne Do)'); await shot(bride, 'songs-desktop');
});
await step('C', 'every section fits a phone, with finger-sized buttons', async () => {
  for (const s of ['home', 'tasks', 'guests', 'invitation', 'venues', 'timeline', 'catering', 'budget', 'travel', 'moodboard', 'songs', 'photos', 'settings']) {
    await visit(groom, s); await noOverflow(groom, s); await shot(groom, s + '-mobile');
    const small = await groom.evaluate(() => [...document.querySelectorAll('.btn, .bottom a, .tabs button, select')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.height < 43.5 || r.width < 43.5); }).map((e) => e.outerHTML.slice(0, 90))); assert.deepEqual(small, []);
  }
  await btn(groom, 'More').click(); await groom.locator('.sheet').getByRole('link', { name: 'Budget' }).click(); await groom.getByRole('heading', { name: 'Budget', exact: true }).waitFor();
  await visit(groom, 'invitation'); await btn(groom, 'Edit', { exact: true }).first().click(); await groom.locator('.stage').waitFor(); await groom.waitForTimeout(400); await noOverflow(groom, 'designer'); await shot(groom, 'designer-mobile');
  for (const s of ['guests', 'catering', 'settings']) { await visit(groom, s); assert.ok(!/e-?mail|login id/i.test(await groom.locator('body').innerHTML()), s + ' mentions email'); }
  await visit(groom, 'guests'); await btn(groom, 'Add guest').click(); await groom.waitForTimeout(350); await noOverflow(groom, 'guest form'); await shot(groom, 'guest-form-mobile', false);
});
await step('B', 'sample data is removed in one step for both', async () => {
  await visit(groom, 'guests'); await visit(bride, 'home'); await btn(bride, 'Remove sample data').click(); await btn(bride, 'Remove samples').click(); await toast(bride, 'Sample data removed');
  await groom.locator('.guests li', { hasText: 'Asha Sample' }).waitFor({ state: 'detached' }); assert.equal(await groom.locator('.tag.sample').count(), 0); await groom.locator('.guests li', { hasText: 'Leela Rao' }).waitFor();
  for (const s of ['home', 'tasks', 'venues', 'catering', 'budget']) { await visit(bride, s); await noOverflow(bride, s); } await shot(bride, 'budget-after-samples');
});
await step('B', 'reduced motion: no petals, no confetti, envelope opens at once', async () => {
  const p = await person(true, { reducedMotion: 'reduce' }); await p.goto(`${URL_}/#/code/${code}`); await p.locator('.envelope').click(); await p.locator('.rsvp').waitFor({ timeout: 1000 }); assert.equal(await p.locator('.petals').isVisible(), false);
});

await browser.close(); server.kill(); await new Promise((r) => server.once('exit', r));
if (!process.argv[2]) rmSync(tmp, { recursive: true, force: true }); else rmSync(join(tmp, 'data'), { recursive: true, force: true });
console.log(`\n${count - failed.length} of ${count} passed`); if (problems.length) console.log('Browser problems:\n' + [...new Set(problems)].join('\n'));
process.exit(failed.length || problems.length ? 1 : 0);
