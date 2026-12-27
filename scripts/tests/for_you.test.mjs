/**
 * "For you" on the jobs board, from a first visit to an account: the real page and scripts in a
 * pretend browser (jsdom), talking to the real Worker code with a pretend mailbox.
 *
 *   npm install --no-save jsdom && node scripts/tests/for_you.test.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import worker, { Market, JobStats } from '../../worker/src/index.js';

let JSDOM, VirtualConsole;
try { ({ JSDOM, VirtualConsole } = createRequire(process.env.JSDOM_FROM || import.meta.url)('jsdom')); }
catch (e) { console.log('skipped: npm install --no-save jsdom'); process.exit(0); }

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..'), SITE = 'https://thetechhut.co';
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const HTML = read('jobs/index.html').replace(/<script src=[^>]*><\/script>/g, '').replace(/<link [^>]*>/g, '');
const INLINE = HTML.match(/<script>\n(\(function[\s\S]*?)<\/script>\s*<\/body>/)[1], PAGE = HTML.replace(/<script>\n\(function[\s\S]*?<\/script>/g, '');
const SCRIPTS = ['places', 'jobs-feeds', 'match', 'jobs-stats', 'account'].map((n) => [n, read('assets/js/' + n + '.js')]);

let pass = 0, fail = 0;
async function t(name, fn) {
  try { await fn(); console.log('  ok   ' + name); pass++; }
  catch (e) { console.log('  FAIL ' + name + '\n       ' + (e.stack || e.message).split('\n').slice(0, 5).join('\n       ')); fail++; }
}
const wait = (ms = 30) => new Promise((r) => setTimeout(r, ms));

/* ------------------------------------------------------------ the server */
function fakeStorage(store = new Map()) {
  return { store, get: async (k) => structuredClone(store.get(k)),
    put: async (k, v) => { if (typeof k === 'object') for (const [a, b] of Object.entries(k)) store.set(a, structuredClone(b)); else store.set(k, structuredClone(v)); },
    delete: async (k) => { for (const x of [].concat(k)) store.delete(x); },
    list: async ({ prefix }) => new Map([...store].filter(([k]) => k.startsWith(prefix)).map(([k, v]) => [k, structuredClone(v)])), setAlarm: () => {} };
}
function ns(Cls) {
  const objs = {}, get = (n) => (objs[n] = objs[n] || new Cls({ storage: fakeStorage() }));
  return { obj: get, idFromName: (n) => n, get: (n) => ({ fetch: (u, i) => get(n).fetch(new Request(u, i)) }) };
}
const day = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
const job = (id, title, company, location, region, cats, more) => ({ id, title, company, location, region, cats, types: ['Full-time'], excerpt: 'About ' + title, date: day(2), source: company, url: 'https://x.co/' + id, page: 'p-' + id, ...more });
const JOBS = [
  ...[1, 2, 3, 4, 5, 6].map((n) => job('ke' + n, 'Data Analyst ' + n, 'Safaricom', 'Nairobi, Kenya', 'Kenya', ['Data & AI'], { date: day(n) })),
  ...[1, 2, 3].map((n) => job('rm' + n, 'Data Scientist ' + n, 'Acme', 'Anywhere', 'Remote', ['Data & AI'], n === 1 ? { page: '' } : {})),
  job('ng1', 'Data Science Intern', 'Kuda', 'Lagos, Nigeria', 'Rest of Africa', ['Data & AI']),
  job('in1', 'Software Engineering Intern', 'Tala', 'Nairobi, Kenya', 'Kenya', ['Software Engineering']),
  ...Array.from({ length: 14 }, (_, n) => job('se' + n, 'Backend Engineer ' + n, 'Moniepoint', 'Lagos, Nigeria', 'Rest of Africa', ['Software Engineering'])),
];
const BOARD = { updated: new Date().toISOString(), jobs: JOBS };
let mails = [];
globalThis.fetch = async (u, init = {}) => {
  u = String(u);
  if (u.startsWith('https://api.brevo.com')) { mails.push(JSON.parse(init.body)); return new Response('{}', { status: 201 }); }
  if (u.startsWith('https://cloudflare-dns.com')) return Response.json({ Status: 0, Answer: [{ type: 15, data: '10 mx.' }] });
  if (u.startsWith(SITE + '/data/jobs-board.json')) return Response.json(BOARD);
  return new Response('{}', { status: 404 });
};
const server = () => ({ MARKET: ns(Market), JOB_STATS: ns(JobStats), MARKET_SECRET: 'test-secret-0123456789', BREVO_API_KEY: 'k', BREVO_SENDER_EMAIL: 'hi@thetechhut.co', GOOGLE_CLIENT_ID: 'x' });
const steps = async (env) => (await env.JOB_STATS.obj('jobs').summary(Date.now(), 30)).steps;

/* ----------------------------------------------------------- the browser: `store` is one browser's storage, kept between pages */
const browser = (ua = 'Phone A') => ({ ua, local: {}, session: {} });
async function open(env, b, hash = '', { old } = {}) {
  const errors = [], vc = new VirtualConsole(); vc.on('jsdomError', (e) => { if (!/navigation|scroll/i.test(e.message)) errors.push(e.message + (e.detail ? ' ' + e.detail : '')); });
  const dom = new JSDOM(PAGE, { url: SITE + '/jobs/' + hash, runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: vc }), w = dom.window;
  for (const [k, v] of Object.entries(b.local)) w.localStorage.setItem(k, v);
  for (const [k, v] of Object.entries(b.session)) w.sessionStorage.setItem(k, v);
  w.matchMedia = () => ({ matches: true, addEventListener() {} }); let at = null; w.Element.prototype.scrollIntoView = function () { at = this.className; }; w.scrollTo = () => {};
  w.HTMLDialogElement.prototype.showModal = function () { this.open = true; }; w.HTMLDialogElement.prototype.close = function () { this.open = false; };
  for (const n of ['email', 'website']) Object.defineProperty(w.HTMLFormElement.prototype, n, { get() { return this.elements.namedItem(n); } });      // jsdom has no form.email
  w.Intl.DateTimeFormat.prototype.resolvedOptions = () => ({ timeZone: 'Africa/Nairobi' });
  w.fetch = async (u, init = {}) => {
    u = String(u);
    if (u === '/data/jobs-board.json') return Response.json(BOARD);
    if (u.endsWith('/where')) return Response.json({ country: 'KE' });
    if (!u.startsWith('https://api.thetechhut.co')) return new Response('', { status: 404 });
    const body = old && init.body && u.includes('/account/login') ? JSON.stringify((({ email, next, website, news }) => ({ email, next, website, news }))(JSON.parse(init.body))) : init.body;
    return worker.fetch(new Request(u, { method: init.method || 'GET', body, headers: { Origin: SITE, 'Content-Type': 'text/plain', 'CF-Connecting-IP': '41.90.1.1', 'User-Agent': b.ua } }), env);
  };
  for (const [n, src] of SCRIPTS) {
    if (n === 'jobs-stats') Object.defineProperty(w.document, 'currentScript', { value: { dataset: { page: 'board' } }, configurable: true });
    w.eval(src);
  }
  w.eval(INLINE); const landed = at; await wait(60);
  const d = w.document, $ = (s) => d.querySelector(s), $$ = (s) => [...d.querySelectorAll(s)];
  const press = async (x) => { const e = typeof x === 'string' ? $(x) : x; assert.ok(e, 'nothing to press: ' + x); e.click(); await wait(); };
  return { w, d, $, $$, press, errors, landed,
    text: () => $('#list').textContent.replace(/\s+/g, ' '), titles: () => $$('#list .job h3').map((x) => x.textContent),
    answer: async (cat, place) => { await press($$('[data-cat]').find((x) => x.dataset.cat === cat)); await press(`[data-place="${place}"]`); },
    email: async (address) => { const f = $('.acc-dlg form'); f.email.value = address; f.dispatchEvent(new w.Event('submit', { cancelable: true, bubbles: true })); await wait(60); return $('.acc-msg').textContent; },
    leave: () => { b.local = { ...w.localStorage }; b.session = { ...w.sessionStorage }; w.close(); assert.deepEqual(errors, []); } };
}
const linkHash = () => mails.map((m) => /\/(jobs|account)\/(#[^"]*signin=[A-Za-z0-9._-]+)/.exec(m.htmlContent)).filter(Boolean).pop();
// Follow the emailed link: the page swaps it, reloads itself, and starts again.
async function follow(env, b) { const [, page, hash] = linkHash(); const p = await open(env, b, hash); await wait(80); const at = p.w.location.hash; p.leave(); return { page, at, p: await open(env, b, at) }; }
const DATA = 'Data & AI';

console.log('For you, before an account');
await t('two questions, then matches: five to start with, their own country first, remote under its own heading', async () => {
  const env = server(), b = browser(), p = await open(env, b, '#foryou');
  assert.match(p.text(), /Two questions, then the roles that fit.*No account needed/); assert.equal(p.$$('[data-cat]').length, 8);
  assert.equal(p.$('.ymco select').value, 'KE'); assert.equal(p.$('[data-place=both]').textContent, 'Kenya and remote');
  await p.answer(DATA, 'both');
  assert.deepEqual(p.titles(), ['Data Analyst 1', 'Data Analyst 2', 'Data Analyst 3', 'Data Scientist 1', 'Data Scientist 2']);
  assert.match(p.text(), /9 open Data & AI roles fitIn Kenya6/); assert.match(p.text(), /Remote3Many remote roles only hire in some countries/);
  assert.equal(p.$('.acc-dlg'), null, 'no sign-in window'); assert.equal(p.$('#yshown').textContent, '(9)');
  await p.press('[data-all]'); assert.equal(p.titles().length, 9); assert.equal(p.$('[data-all]'), null);
  assert.deepEqual(await steps(env), { question: 1, answered: 1, matched: 1 });
  p.leave(); const again = await open(env, b, '#foryou'); assert.equal(again.titles().length, 5, 'still there next time');
  await again.press('[data-change]'); assert.equal(again.$('[data-cat][aria-pressed=true]').dataset.cat, DATA); again.leave();
});
await t('a link to For you opens on it, not above it at the top of the page', async () => {
  const env = server(), p = await open(env, browser(), '#foryou'); assert.equal(p.landed, 'listhead'); assert.ok(p.d.getElementById('foryou').matches('.listhead')); p.leave();
  const q = await open(env, browser(), ''); assert.equal(q.landed, null); q.leave();
});
await t('level comes after, with a count on each choice, and nothing found shows the nearest roles, named as that', async () => {
  const env = server(), p = await open(env, browser(), '#foryou'); await p.answer(DATA, 'both');
  assert.deepEqual(p.$$('[data-level]').map((x) => x.textContent), ['Any level 9', 'Internship 0', 'Graduate or entry 0', 'Other roles 9']);
  await p.press('[data-level=intern]'); const s = p.text();
  assert.match(s, /No open Data & AI internships in Kenya or remote today/); assert.match(s, /Nearest: Data & AI internships in other places/); assert.match(s, /Nearest: internships in other fields, in Kenya or remote/);
  assert.deepEqual(p.titles(), ['Data Science Intern', 'Software Engineering Intern']);
  assert.match(p.$('[data-alert]').textContent, /^Email me when a new Data & AI internship opens in Kenya$/); assert.match(s, /See the \d+ we know of/);
  assert.equal(p.d.activeElement.dataset.level, 'intern', 'focus stays on the choice'); assert.equal((await steps(env)).nearest, 1); p.leave();
});
await t('a field with nothing at all still shows roles, and remote only is never offered an email that leaves remote out', async () => {
  const env = server(), p = await open(env, browser(), '#foryou'); await p.answer('Design', 'remote');
  assert.match(p.text(), /No open remote Design roles today/); assert.ok(p.titles().length >= 1); assert.equal(p.$('[data-alert]'), null); assert.ok(p.$('[data-keep]')); p.leave();
});
await t('the list invites guests to their matches, and stops once they have chosen', async () => {
  const env = server(), p = await open(env, browser()); await p.press('.pills [data-region=""]');
  assert.ok(p.$('.fitme')); await p.press('.fitme [data-tab=you]'); assert.match(p.text(), /Two questions/); assert.equal(p.w.location.hash, '#foryou');
  await p.answer(DATA, 'home'); await p.press('#tab-jobs'); assert.equal(p.$('.fitme'), null); p.leave();
});

console.log('keeping it');
await t('Save keeps the role here and names it in the sign-in window; closing the window loses nothing', async () => {
  const env = server(), b = browser(), p = await open(env, b, '#foryou'); await p.answer(DATA, 'both');
  await p.press('[data-save=ke2]'); assert.equal(p.$('#accTitle').textContent, 'Save \u201cData Analyst 2\u201d'); assert.ok(p.$('.acc-dlg').open);
  await p.press('.acc-x'); assert.match(p.text(), /Saved in this browser1Data Analyst 2/); assert.equal(p.$('[data-save=ke2]').textContent, 'Saved');
  await p.press('[data-save=rm1]'); assert.equal(p.$('.acc-dlg').open, false, 'asked once, then only told'); assert.match(p.$('.acc-note').textContent, /Saved in this browser/);
  await p.press('[data-save=ke2]'); assert.equal(JSON.parse(p.w.localStorage.tthGuest).jobs.length, 1, 'pressed again: not saved');
  assert.equal((await steps(env))['signin-save'], 1); p.leave();
});
await t('the emailed link in another browser: same matches, role saved, email on because they asked', async () => {
  const env = server(), a = browser(), p = await open(env, a, '#foryou'); mails = []; await p.answer(DATA, 'both');
  await p.press('[data-save=ke2]'); await p.press('.acc-x'); await p.press('[data-alert]');
  assert.equal(p.$('#accTitle').textContent, 'Get an email when a new Data & AI role opens in Kenya'); assert.match(await p.email('ann@example.com'), /Check your inbox/); p.leave();
  const other = browser('Laptop B'), r = await follow(env, other); assert.equal(r.page, 'jobs'); assert.equal(r.at, '#foryou');
  const me = JSON.parse(r.p.w.localStorage.tthAccount).me;
  assert.deepEqual([me.profile.cats, me.profile.regions, me.profile.country, me.profile.alert], [[DATA], ['Home', 'Remote'], 'KE', true]); assert.deepEqual(me.saved.map((x) => x.id), ['ke2']);
  assert.match(r.p.$('.acc-note').textContent, /Signed in as Ann\. \u201cData Analyst 2\u201d is saved in your account\. We will email you when a new role fits\./);
  assert.equal(r.p.titles().length, 9); assert.equal(r.p.$('[data-save=ke2]').textContent, 'Saved'); r.p.leave();
  const s = await steps(env); assert.equal(s.link, 1); assert.equal(s.joined, 1); assert.equal(s['signin-alert'], 1);
});
await t('the site works before the Worker is deployed: the same browser brings everything itself', async () => {
  const env = server(), b = browser(), p = await open(env, b, '#foryou', { old: true }); mails = []; await p.answer(DATA, 'both');
  await p.press('[data-save=ke2]'); await p.press('.acc-x'); await p.press('[data-save=rm2]'); await p.press('[data-alert]'); await p.email('ben@example.com'); p.leave();
  const r = await follow(env, b), me = JSON.parse(r.p.w.localStorage.tthAccount).me;
  assert.deepEqual(me.profile.cats, [DATA]); assert.equal(me.profile.alert, true); assert.deepEqual(me.saved.map((x) => x.id), ['rm2', 'ke2']);
  assert.match(r.p.$('.acc-note').textContent, /2 roles are saved in your account/); assert.equal(r.p.w.localStorage.tthGuest, undefined, 'nothing left behind'); r.p.leave();
});
await t('the same browser with the new Worker: nothing doubled, and nothing turned on that was not asked for', async () => {
  const env = server(), b = browser(), p = await open(env, b, '#foryou'); mails = []; await p.answer(DATA, 'both');
  await p.press('[data-alert]'); await p.press('.acc-x'); await p.press('[data-save=ke2]'); await p.email('cat@example.com'); p.leave();
  const r = await follow(env, b), me = JSON.parse(r.p.w.localStorage.tthAccount).me;
  assert.equal(me.profile.alert, false, 'they looked at the email, then signed in to save a role'); assert.equal(me.saved.length, 1); assert.match(r.p.$('.acc-note').textContent, /\u201cData Analyst 2\u201d is saved/); r.p.leave();
});
await t('an account that already has choices keeps them, and is told', async () => {
  const env = server(), b = browser(), p = await open(env, b, '#foryou'); mails = []; await p.answer('Design', 'home'); await p.press('[data-keep]'); await p.email('dee@example.com'); p.leave();
  (await follow(env, b)).p.leave();
  const c = browser('Tablet C'), q = await open(env, c, '#foryou'); await q.answer(DATA, 'both'); await q.press('[data-alert]'); await q.email('dee@example.com'); q.leave();
  const r = await follow(env, c), me = JSON.parse(r.p.w.localStorage.tthAccount).me; assert.deepEqual(me.profile.cats, ['Design']); assert.equal(me.profile.alert, false);
  assert.match(r.p.$('.acc-note').textContent, /We kept the job choices your account already had, and its new-role email is still off/); r.p.leave();
});

console.log('members');
await t('a member with no choices gets the same two questions, saved to the account; no match still shows the nearest', async () => {
  const env = server(), b = browser(), p = await open(env, b); mails = []; p.w.TTHAccount.open({}); assert.equal(p.$('#accTitle').textContent, 'Sign in or join'); await p.email('eve@example.com'); p.leave();
  (await follow(env, b)).p.leave(); const q = await open(env, b, '#foryou');
  assert.match(q.text(), /What are you looking for, Eve\?.*saved in your account/); await q.answer('Design', 'home'); await wait(60);
  assert.deepEqual(JSON.parse(q.w.localStorage.tthAccount).me.profile.cats, ['Design']); assert.match(q.text(), /No open role fits all of that today.*Nearest: roles in other fields, in Kenya/); assert.equal((await steps(env)).question, undefined, 'members are not counted as guests'); q.leave();
});
await t('Apply on a role opened from the matches is counted as one', async () => {
  const env = server(), p = await open(env, browser(), '#foryou'); await p.answer(DATA, 'both');
  assert.equal(p.$('.job h3 a').getAttribute('href'), '/jobs/role/p-ke1/#match');
  await p.press('a[data-job-id=rm1]'); await wait(60); assert.match(p.text(), /Data Scientist 1/); const a = p.$('a[data-apply]'); a.addEventListener('click', (e) => e.preventDefault()); await p.press(a);
  assert.equal((await steps(env))['match-apply'], 1); p.leave();
});
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
