/**
 * Tests for the follow-up emails (src/followups.js): who gets which and when, the limits that
 * keep them from becoming spam, one-click stop, consent for tips and news, enquiries, shop
 * buyers, and the dashboard.   npm test
 */
import worker, { Market, Events, PayGuard, partsFor } from '../src/index.js';
import { decide, dueOrders, productOf, runFollowups, EMAILS, DAY_CAP, GAP_DAYS } from '../src/followups.js';
import { MAILS, AFTERCARE, CHECKIN, sample, promptTips } from '../src/followup-mails.js';
import { sign } from '../src/market.js';
import { sha256Hex } from '../src/payguard.js';
import assert from 'node:assert';

let pass = 0, fail = 0;
async function t(name, fn) {
  try { await fn(); console.log('  ok   ' + name); pass++; }
  catch (e) { console.log('  FAIL ' + name + '\n       ' + (e.stack || e.message).split('\n').slice(0, 5).join('\n       ')); fail++; }
}
function ns(Cls) {
  const store = new Map();
  const storage = { get: async (k) => structuredClone(store.get(k)),
    put: async (k, v) => { if (typeof k === 'object') for (const [a, b] of Object.entries(k)) store.set(a, structuredClone(b)); else store.set(k, structuredClone(v)); },
    delete: async (k) => { for (const x of [].concat(k)) store.delete(x); },
    list: async ({ prefix, end } = {}) => new Map([...store].filter(([k]) => k.startsWith(prefix || '') && (!end || k < end)).map(([k, v]) => [k, structuredClone(v)])), setAlarm: () => {}, getAlarm: async () => null };
  const obj = new Cls({ storage, blockConcurrencyWhile: (f) => f() }, {});
  return { store, idFromName: (n) => n, get: () => ({ fetch: (u, init) => obj.fetch(new Request(u, init)) }) };
}
const DAY = 864e5, SITE = 'https://thetechhut.co';
let clock = Date.UTC(2027, 0, 13, 6, 47); Date.now = () => clock;                          // a Wednesday
let mails = [], brevoDown = false, board = null, paid = [], brevoStats = 0;
globalThis.fetch = async (u, init = {}) => {
  u = String(u);
  if (u.startsWith('https://api.brevo.com/v3/account')) return new Response('{}', { status: brevoDown ? 500 : 200 });
  if (u.includes('/statistics/aggregatedReport')) { brevoStats++; return Response.json({ delivered: 9, uniqueOpens: 5, uniqueClicks: 2 }); }
  if (u.startsWith('https://api.brevo.com')) { if (brevoDown) return new Response('{}', { status: 500 }); mails.push(JSON.parse(init.body)); return new Response('{}', { status: 201 }); }
  if (u.startsWith('https://cloudflare-dns.com')) return Response.json({ Status: 0, Answer: [{ type: 15, data: '10 mx.' }] });
  if (u.startsWith(SITE + '/data/jobs-open.json')) return board ? Response.json(board) : new Response('', { status: 404 });
  if (u.startsWith('https://api.paystack.co/transaction?')) return Response.json({ status: true, data: paid });
  throw new Error('unexpected fetch ' + u);
};
const env = (x) => ({ MARKET: ns(Market), EVENTS: ns(Events), PAY_GUARD: ns(PayGuard), MARKET_SECRET: 'test-secret-0123456789', BREVO_API_KEY: 'k', BREVO_SENDER_EMAIL: 'hi@thetechhut.co', SITE_ADMINS: 'boss@thetechhut.co', ...x });
const post = async (e, path, body, headers = {}) => { const r = await worker.fetch(new Request('https://api.test' + path, { method: 'POST', headers: { Origin: SITE, 'Content-Type': 'application/json', 'CF-Connecting-IP': '9.9.9.9', ...headers }, body: JSON.stringify(body) }), e); return { status: r.status, body: await r.json() }; };
async function join(e, email, news) {
  const t0 = await sign({ k: 'l', e: email, n: 'n' + Math.random(), x: clock + 6e4, ...(news ? { w: 1 } : {}) }, e.MARKET_SECRET);
  const r = await post(e, '/account/session', { t: t0 }); assert.equal(r.status, 200, JSON.stringify(r.body)); return { s: r.body.session, id: r.body.user.id };
}
const job = (n, x) => ({ id: 'j' + n, title: 'Data Analyst ' + n, company: 'Acme', location: 'Nairobi', region: 'Kenya', cats: ['Data & AI'], stage: '', page: 'data-analyst-' + n, date: new Date(clock).toISOString(), ...x });
const fresh = (from = 1, n = 120, x) => { board = { updated: new Date(clock).toISOString(), jobs: Array.from({ length: n }, (_, i) => job(from + i, x)) }; };
const run = async (e) => { mails = []; const r = await runFollowups(e, clock, { parts: partsFor }); return r; };
const PRODUCTS_SOLD = { 'remote-list': 'the Remote-From-Kenya List', bundle: 'the Job Hunt Bundle', 'ats-pass': 'an ATS Pass', 'cv-blueprint': 'the CV Blueprint', communities: 'the community database', 'early-monthly': 'Early Access', 'early-quarter': 'Early Access', 'early-annual': 'Early Access', 'seo-kit': 'the SEO Automation Kit' };
const to = (a) => mails.filter((m) => m.to[0].email === a);
const nobody = { uid: 'u', eh: 'h', email: 'a@b.co', name: 'Ann', created: clock - 400 * DAY, sent: {}, pf: {}, saved: [], applied: [], prompts: [], bought: [] };
const ctx = (x) => ({ now: clock, on: () => true, board: board && { jobs: board.jobs, ids: new Set(board.jobs.map((j) => j.id)), pages: new Set(board.jobs.map((j) => j.page)) }, ...x });

console.log('who gets what');
await t('nobody hears from us without a reason', () => { fresh(); assert.equal(decide(nobody, ctx()), null); });
await t('each rule fires at its time, and not before', () => {
  fresh();
  const at = (p, key) => { const d = decide({ ...nobody, ...p }, ctx()); assert.equal(d && d.key, key, JSON.stringify(d)); return d; };
  at({ created: clock - 1 * DAY }, null); at({ created: clock - 2 * DAY }, 'setup'); at({ created: clock - 60 * DAY }, null);
  const pf = { cats: ['Data & AI'] };
  at({ created: clock - 3 * DAY, pf }, null); assert.equal(at({ created: clock - 4 * DAY, pf }, 'alerts').args.count, 120);
  at({ created: clock - 9 * DAY, pf: { ...pf, alert: true } }, null);
  at({ created: clock - 9 * DAY, pf: { ...pf, alert: false, alertAt: 1 } }, null);                       // tried it and stopped it
  at({ applied: [{ ...job(1), at: clock - 13 * DAY }] }, null); at({ applied: [{ ...job(1), at: clock - 14 * DAY }] }, 'applied');
  at({ applied: [{ ...job(1), at: clock - 20 * DAY, status: 'interview' }] }, null); at({ applied: [{ ...job(1), at: clock - 20 * DAY, asked: 1 }] }, null);
  at({ wantPay: clock - DAY }, 'payout'); at({ wantPay: clock - DAY, payout: true }, null); at({ wantPay: clock - DAY / 2 }, null);
  const pr = { id: 'p1', title: 'T', price: 500, sales: 0, created: clock - 14 * DAY, media: 0, desc: 30 };
  at({ prompts: [pr] }, 'unsold'); at({ prompts: [{ ...pr, price: 0 }] }, null); at({ prompts: [{ ...pr, helped: 1 }] }, null); at({ prompts: [{ ...pr, hidden: true }] }, null);
  at({ prompts: [{ ...pr, sales: 1, sold1: clock - 3 * DAY }] }, 'second');
  assert.equal(at({ bought: [{ id: 'p9', title: 'X', at: clock - 4 * DAY }] }, 'promptcheck').sub, 'p9'); at({ bought: [{ id: 'p9', title: 'X', at: clock - 4 * DAY }], sent: { 'promptcheck:p9': 1 } }, null);
});
await t('saved roles: a nudge after 3 days, a note when one closes, never after they applied', () => {
  fresh();
  const s = (n, days, x) => ({ ...job(n), at: clock - days * DAY, ...x });
  let d = decide({ ...nobody, saved: [s(1, 3), s(2, 1), s(900, 5)] }, ctx());
  assert.equal(d.key, 'saved'); assert.deepEqual(d.done.saved, { open: ['j1'], closed: ['j900'] });
  assert.equal(decide({ ...nobody, saved: [s(1, 3)], applied: [{ ...job(1), at: clock }] }, ctx()), null);
  assert.equal(decide({ ...nobody, saved: [s(1, 9, { told: 1 }), s(900, 9, { shut: 1 })] }, ctx()), null);
  assert.equal(decide({ ...nobody, saved: [s(900, 5)] }, ctx({ board: null })), null, 'no board read: nothing is called closed');
});
await t('tips and offers only go to people who asked for them', () => {
  fresh();
  const p = { ...nobody, applied: [1, 2].map((n) => ({ ...job(n), at: clock - 20 * DAY, status: 'none' })) };
  assert.equal(decide(p, ctx()), null); assert.equal(decide({ ...p, news: true }, ctx()).key, 'cvhelp');
  const away = { ...nobody, seen: clock - 30 * DAY, pf: { cats: ['Data & AI'] }, sent: { alerts: 1 } };
  assert.equal(decide(away, ctx()), null); assert.equal(decide({ ...away, news: true }, ctx()).key, 'comeback');
  assert.equal(decide({ ...away, news: true, seen: clock - 120 * DAY }, ctx()), null, 'gone quiet: we go quiet too');
  assert.ok(EMAILS.filter((e) => ['cvhelp', 'comeback'].includes(e.key)).every((e) => e.kind === 'news'));
});
await t('remote-anywhere roles are counted, never listed: they are the paid list', () => {
  fresh(1, 120, { region: 'Remote' }); board.jobs.push(job(500), job(501), job(502));
  const d = decide({ ...nobody, created: clock - 5 * DAY, pf: { cats: ['Data & AI'] } }, ctx());
  assert.equal(d.args.count, 123); assert.ok(d.args.jobs.every((m) => m.job.region === 'Kenya'));
});

console.log('the limits');
await t('one email, then quiet for ' + GAP_DAYS + ' days, whatever else is due; each only once', async () => {
  const e = env(); fresh(); const a = await join(e, 'ann@example.com');
  clock += 2 * DAY; fresh(); await run(e); assert.equal(to('ann@example.com').length, 1); assert.match(mails[0].subject, /One minute/);
  await post(e, '/account/job', { session: a.s, job: { ...job(1), url: 'https://acme.test/1' } }); clock += DAY; await run(e); assert.equal(mails.length, 0);
  clock += 2 * DAY; fresh(); await run(e); assert.equal(mails.length, 1); assert.match(mails[0].subject, /^Still open: Data Analyst 1/);
  clock += 9 * DAY; fresh(); await run(e); assert.equal(mails.length, 0, 'neither is ever repeated');
});
await t('if Brevo refuses, nothing is counted and the next run tries again', async () => {
  const e = env(); fresh(); await join(e, 'ann@example.com'); clock += 2 * DAY; fresh();
  const real = globalThis.fetch; globalThis.fetch = async (u, i) => (String(u).endsWith('/smtp/email') ? new Response('{}', { status: 400 }) : real(u, i));
  const r = await runFollowups(e, clock); globalThis.fetch = real; assert.equal(r.failed, 1);
  assert.equal(e.MARKET.store.get('fu:count').setup.n, 0);
  await run(e); assert.equal(mails.length, 1);
});
await t('nothing goes out while Brevo is down, or when paused, and never to the admins', async () => {
  const e = env(); fresh(); await join(e, 'ann@example.com'); await join(e, 'boss@thetechhut.co'); clock += 2 * DAY; fresh();
  brevoDown = true; assert.deepEqual(await run(e), { down: true }); brevoDown = false; clock += 10 * 6e4;
  assert.deepEqual(await runFollowups({ ...e, FOLLOW_UPS: 'off' }, clock), { off: true });
  await run(e); assert.deepEqual(mails.map((m) => m.to[0].email), ['ann@example.com']);
});
await t('at most ' + DAY_CAP + ' a day in all, and a switched-off email is never sent', async () => {
  const e = env(); fresh(); await join(e, 'ann@example.com'); clock += 2 * DAY; fresh();
  e.MARKET.store.set('fu:day', { day: new Date(clock + 3 * 36e5).toISOString().slice(0, 10), n: DAY_CAP }); await run(e); assert.equal(mails.length, 0);
  e.MARKET.store.delete('fu:day'); e.MARKET.store.set('fu:cfg', { off: ['setup'], on: [] }); await run(e); assert.equal(mails.length, 0);
  e.MARKET.store.delete('fu:cfg'); await run(e); assert.equal(mails.length, 1);
});
await t('an old or half-empty jobs file never closes anyone’s role', async () => {
  const e = env(); fresh(); const a = await join(e, 'ann@example.com'); await post(e, '/account/save', { session: a.s, profile: { cats: ['Design'] } });
  await post(e, '/account/job', { session: a.s, job: { ...job(900), url: 'https://acme.test/1' } }); clock += 5 * DAY;
  board = { updated: new Date(clock).toISOString(), jobs: [job(1)] }; await run(e); assert.equal(mails.length, 0);
  fresh(); board.updated = new Date(clock - 2 * DAY).toISOString(); await run(e); assert.equal(mails.length, 0);
  fresh(); await run(e); assert.match(mails[0].subject, /^Closed: Data Analyst 900/);
});

console.log('did you hear back?');
const get = (e, link, method = 'GET') => worker.fetch(new Request(link.replace('https://api.thetechhut.co', 'https://api.test'), { method }), e);
await t('Apply is remembered, asked about after two weeks, and answered in one tap', async () => {
  const e = env(); fresh(); const a = await join(e, 'ann@example.com');
  assert.equal((await post(e, '/account/apply', { session: a.s, job: { ...job(1), url: 'https://acme.test/1' } })).body.applied.length, 1);
  assert.equal((await post(e, '/account/apply', { session: a.s, job: { ...job(1), url: 'https://acme.test/1' } })).body.applied.length, 1, 'pressing twice is one application');
  e.MARKET.store.get('ml:' + (await sha256Hex('ann@example.com'))) ;
  clock += 14 * DAY; fresh(); await run(e); assert.equal(mails[0].subject, 'Did Acme get back to you?');
  const link = mails[0].htmlContent.match(/https:\/\/api\.thetechhut\.co\/account\/answer\?t=[^"]+a=offer/)[0].replace(/&amp;/g, '&');
  const g = await get(e, link); assert.equal(g.status, 200); assert.match(await g.text(), /method="post"/);
  const list = async () => (await post(e, '/account/me', { session: a.s })).body.applied;
  assert.ok(!(await list())[0].status, 'opening the link alone, as a mail scanner does, records nothing');
  const r = await (await get(e, link, 'POST')).text(); assert.match(r, /Hongera/); assert.equal((await list())[0].status, 'offer');
  await get(e, link.replace('a=offer', 'a=none'), 'POST'); assert.equal((await list())[0].status, 'none'); assert.deepEqual(e.MARKET.store.get('fu:said'), { offer: 0, none: 1 });
  assert.equal((await get(e, link.replace(/t=[^&]+/, 't=bad'), 'POST')).status, 400); assert.equal((await get(e, link.replace('a=offer', 'a=constructor'), 'POST')).status, 400);
  clock += 20 * DAY; fresh(); await run(e); assert.ok(!mails.some((m) => /get back/.test(m.subject)), 'asked once');
  assert.deepEqual((await post(e, '/account/applied', { session: a.s, id: 'j1', status: 'gone' })).body.applied, []);
  assert.equal((await post(e, '/account/applied', { session: a.s, id: 'j1', status: 'x' })).status, 400);
});

console.log('stopping and choosing');
await t('one click stops everything, keeps working after the account is deleted, and can be undone', async () => {
  const e = env(); fresh(); const a = await join(e, 'ann@example.com', true); clock += 2 * DAY; fresh(); await run(e);
  const h = mails[0].headers['List-Unsubscribe'].slice(1, -1); assert.ok(mails[0].htmlContent.includes('Stop these emails')); assert.ok(mails[0].textContent.includes(h));
  assert.equal(mails[0].headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click');
  assert.match(await (await get(e, h, 'POST')).text(), /We will not follow up again/);
  const me = (await post(e, '/account/me', { session: a.s })).body; assert.deepEqual(me.emails, { follow: false, news: false });
  await post(e, '/account/job', { session: a.s, job: { ...job(1), url: 'https://acme.test/1' } }); clock += 5 * DAY; fresh(); await run(e); assert.equal(mails.length, 0);
  assert.deepEqual((await post(e, '/account/emails', { session: a.s, emails: { follow: true } })).body.emails, { follow: true, news: false });
  await run(e); assert.equal(mails.length, 1); await get(e, h, 'POST');
  await post(e, '/account/close', { session: a.s, confirm: 'DELETE' });
  const left = [...e.MARKET.store].filter(([k, v]) => JSON.stringify([k, v]).includes(a.id) || JSON.stringify(v).includes('ann@')); assert.deepEqual(left.filter(([k]) => !k.startsWith('n:')), []);
  await join(e, 'ann@example.com'); clock += 2 * DAY; fresh(); await run(e); assert.equal(mails.length, 0, 'a stop is remembered');
});
await t('the tick box in the sign-in window is what turns on tips and news', async () => {
  const e = env(); const a = await join(e, 'a@example.com'), b = await join(e, 'b@example.com', true);
  assert.deepEqual((await post(e, '/account/me', { session: a.s })).body.emails, { follow: true, news: false });
  assert.deepEqual((await post(e, '/account/me', { session: b.s })).body.emails, { follow: true, news: true });
  await join(e, 'b@example.com'); assert.equal((await post(e, '/account/me', { session: b.s })).body.emails.news, true, 'signing in again without the tick does not undo it');
  mails = []; await post(e, '/account/login', { email: 'c@example.com', news: true }); const tok = mails[0].htmlContent.match(/#signin=([A-Za-z0-9._-]+)/)[1];
  const c = await post(e, '/account/session', { t: tok }); assert.equal((await post(e, '/account/me', { session: c.body.session })).body.emails.news, true);
});
await t('a paid prompt without a bank account is followed up the next day', async () => {
  const e = env(); fresh(); const a = await join(e, 'ann@example.com');
  const r = await post(e, '/market/save', { session: a.s, title: 'A long enough title', desc: 'Something that is over twenty characters', cat: 'career', model: 'any', preview: 'x', body: 'A prompt body that is long enough to be accepted by the rules.', price: 200 });
  assert.equal(r.body.error, 'payout', JSON.stringify(r.body)); clock += DAY; await run(e); assert.match(mails[0].subject, /one step from being on sale/);
});

console.log('shop buyers');
await t('help after 5 days; a warning 3 days before Early Access ends; renewing moves the date', () => {
  const o = (ref, product, days, email = 'x@y.co') => ({ ref, product, email, name: '', at: clock - days * DAY });
  const keys = (l) => dueOrders(l, clock).map((x) => x.key + ':' + x.sub);
  assert.deepEqual(keys([o('a', 'remote-list', 5)]), ['bought:a']); assert.deepEqual(keys([o('a', 'remote-list', 20)]), []);
  for (const prod of Object.keys(AFTERCARE)) for (const [d, want] of [[0.3, []], [0.6, ['arrived:a']], [3.9, ['arrived:a']], [4.5, []], [6, ['bought:a']], [15, []], [22, ['heard:a']], [36, []]])
    assert.deepEqual(keys([o('a', prod, d)]).filter((x) => !x.startsWith('renew')), want, prod + ' ' + d);
  const renew = (l) => keys(l).filter((k) => k.startsWith('renew'));
  assert.deepEqual(renew([o('a', 'early-monthly', 26)]), []); assert.deepEqual(renew([o('a', 'early-monthly', 27)]), ['renew:a']); assert.deepEqual(renew([o('a', 'early-monthly', 31)]), []);
  assert.deepEqual(renew([o('a', 'early-monthly', 28), o('b', 'early-monthly', 2)]), []);
  assert.equal(dueOrders([o('a', 'early-monthly', 27)], clock)[0].args.first, true);
});
await t('payments are read once a day, and each order is written about once', async () => {
  const e = env({ PAYSTACK_SECRET_KEY: 'sk_live_x' }); fresh(); clock = Date.UTC(2027, 1, 3, 6, 47);
  paid = [{ reference: 'r1', paid_at: new Date(clock - 5 * DAY).toISOString(), customer: { email: 'Buyer@Example.com' }, metadata: { product: 'ats-pass', customer_name: 'Bea <b>' } },
    { reference: 'r2', paid_at: new Date(clock - 5 * DAY).toISOString(), customer: { email: 'm@example.com' }, metadata: { kind: 'market', pid: 'p' } }];
  await run(e); assert.equal(mails.length, 1); assert.equal(mails[0].subject, 'Did your new CV go out?'); assert.ok(!mails[0].htmlContent.includes('<b>,'));
  clock += 3 * 36e5; await run(e); clock += 5 * DAY - 3 * 36e5; await run(e); assert.equal(mails.length, 0); paid = [];
});
await t('every product has its own words, signed, with a real link or a way to ask for one', async () => {
  const e = { REMOTE_LIST_KEY: 'K'.repeat(43), EARLY_ACCESS_INVITE: 'https://chat.whatsapp.com/ABCDEFGHIJKLMNOPQRSTUV', COMMUNITIES_URL: 'https://thetechhut.co/communities/db/#' + 'C'.repeat(43) };
  for (const prod of Object.keys(PRODUCTS_SOLD)) {
    assert(AFTERCARE[prod] && CHECKIN[prod], prod);
    for (const env2 of [e, {}]) for (const k of ['arrived', 'bought', 'heard']) {
      const m = MAILS[k]({ name: 'Ann Lee', at: clock, key: prod, copy: AFTERCARE[prod], parts: partsFor(prod, 'REF1', env2), unsub: 'https://u/' });
      assert(/Hi Ann,/.test(m.text) && /free to email me any time, about /.test(m.text) && /Robi, The Tech Hut/.test(m.text) && /info@thetechhut\.co/.test(m.html), prod + k);
      assert(!/undefined|null|\[object|\*\*/.test(m.text + m.subject + m.html), prod + ' ' + k + '\n' + m.text); assert(m.text.includes('you bought ' + PRODUCTS_SOLD[prod]), prod);
    }
  }
  const at = (prod, env2) => partsFor(prod, 'REF1', env2 || e);
  assert.equal(at('remote-list').main[0], 'https://thetechhut.co/remote/list/#' + 'K'.repeat(43)); assert.equal(at('early-monthly').main[0], e.EARLY_ACCESS_INVITE); assert.equal(at('cv-blueprint').main[0], 'https://thetechhut.co/guide.html');
  assert(at('ats-pass').main[0].startsWith('https://wa.me/') && at('ats-pass').main[0].endsWith('REF1')); assert.equal(at('bundle').more.length, 3); assert.equal(at('seo-kit').main[0], 'https://thetechhut.co/seo-guide.html'); assert.equal(at('remote-list', {}).main, null);
});
await t('paying again for Early Access is not checked on like a new purchase', () => {
  const o = (ref, product, d) => ({ ref, product, email: 'a@example.com', name: 'A', at: clock - d * DAY }), keys = (l) => dueOrders(l, clock).map((x) => x.key + ':' + x.sub).sort();
  assert.deepEqual(keys([o('new', 'early-monthly', 1), o('old', 'early-monthly', 29)]), ['heard:old']); assert.deepEqual(keys([o('b', 'ats-pass', 1), o('a', 'ats-pass', 6)]), ['arrived:b', 'bought:a'], 'an ATS Pass is a new role each time');
  assert.deepEqual(keys([o('new', 'bundle', 1), o('old', 'early-monthly', 40)]), ['arrived:new']);
});
await t('payments on the two Paystack pages are recognised, and nothing else is', () => {
  const at = (referrer) => productOf({ metadata: { referrer } });
  assert.equal(at('https://paystack.shop/pay/tpzhsf8a1w'), 'cv-blueprint'); assert.equal(at('https://paystack.com/pay/559v-00uot?x=1'), 'seo-kit');
  for (const bad of ['https://paystack.shop/pay/other', 'https://evil.test/paystack.shop/pay/tpzhsf8a1w', 'https://paystack.shop/pay/constructor', '']) assert.equal(at(bad), '', bad);
  assert.equal(productOf({ metadata: '' }), ''); assert.equal(productOf({}), ''); assert.equal(productOf({ metadata: { kind: 'market', product: 'bundle' } }), ''); assert.equal(productOf({ metadata: { product: 'bundle' } }), 'bundle');
});
await t('a remote list buyer hears from us three times in five weeks, and a stop is a stop', async () => {
  const go = async (stopAfter) => {
    const e = env({ PAYSTACK_SECRET_KEY: 'sk_live_x', REMOTE_LIST_KEY: 'K'.repeat(43) }); fresh(); clock = Date.UTC(2027, 1, 3, 6, 47);
    paid = [{ reference: 'r9', paid_at: new Date(clock - 16 * 36e5).toISOString(), customer: { email: 'b@example.com' }, metadata: { product: 'remote-list', customer_name: 'Bea' } }];
    const got = [];
    for (let d = 0; d < 36; d++) { mails = []; await run(e); for (const m of mails) { got.push([d, m.subject]); assert.equal(m.replyTo.email, 'info@thetechhut.co'); if (!d) assert(m.htmlContent.includes('/remote/list/#' + 'K'.repeat(43)));
      if (got.length === stopAfter) await worker.fetch(new Request(/https:\/\/api\S+\/account\/stop\?t=[^"\s]+/.exec(m.textContent)[0], { method: 'POST' }), e, {}); } clock += DAY; }
    paid = []; return got;
  };
  assert.deepEqual(await go(0), [[0, 'Did your remote list open?'], [5, 'Three quick wins from your remote list'], [21, 'Did you hear back from anyone?']]);
  assert.equal((await go(1)).length, 1);
});

console.log('enquiries');
await t('answered at once, brought to us after a day, followed up after we reply, results with one button', async () => {
  const e = env(); clock = Date.UTC(2027, 1, 9, 6, 47); mails = [];                          // a Tuesday
  const r = await post(e, '/lead', { kind: 'advertise', email: 'hr@acme.test', name: 'Achieng', org: 'Acme', pkg: 'Job blast', details: 'Backend role https://acme.test' });
  assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.emailed, true); assert.equal(mails[0].subject, 'We have your enquiry, Acme');
  const session = await sign({ k: 'as', e: 'boss@thetechhut.co', x: clock + 60 * DAY }, e.MARKET_SECRET), admin = (p, b) => post(e, '/admin/' + p, { session, ...b });
  clock += DAY; await run(e); assert.equal(mails.length, 1); assert.equal(mails[0].to[0].email, 'boss@thetechhut.co'); clock += DAY; await run(e); assert.equal(mails.length, 0, 'we are told once');
  const id = (await admin('follow', {})).body.leads[0].id; assert.equal((await admin('lead', { id, action: 'talking' })).status, 200);
  clock += 4 * DAY; await run(e); assert.equal(mails[0].subject, 'Is the role still open?'); clock += 5 * DAY; await run(e); assert.equal(mails.length, 0);
  assert.equal((await admin('lead', { id, action: 'results', views: '', clicks: 3 })).status, 400);
  mails = []; assert.equal((await admin('lead', { id, action: 'results', views: 1200, clicks: 85 })).status, 200); assert.match(mails[0].htmlContent, /1,200/);
  assert.equal((await admin('lead', { id, action: 'delete' })).status, 200); assert.equal((await admin('follow', {})).body.leads.length, 0);
  assert.equal((await post(e, '/admin/follow', { session: 'x' })).status, 401);
});
await t('the form cannot be used to send someone else a link or a flood', async () => {
  const e = env(); mails = [];
  await post(e, '/lead', { kind: 'community', email: 'v@acme.test', name: 'Win at www.bad.test', org: 'https://bad.test' });
  assert.ok(!/bad\.test/.test(mails[0].htmlContent + mails[0].subject)); await post(e, '/lead', { email: 'v@acme.test' }); assert.equal(mails.length, 1, 'one answer a day');
  assert.equal((await post(e, '/lead', { email: 'v@acme.test' }, { Origin: 'https://evil.test' })).status, 403); assert.equal((await post(e, '/lead', { email: 'nope' })).status, 400);
  mails = []; await post(e, '/lead', { email: 'z@acme.test', website: 'x' }); assert.equal(mails.length, 0);
});

console.log('the dashboard');
await t('counts, results from Brevo, switches and samples', async () => {
  const e = env(); fresh(); await join(e, 'ann@example.com'); clock += 2 * DAY; fresh(); await run(e);
  const session = await sign({ k: 'as', e: 'boss@thetechhut.co', x: clock + DAY }, e.MARKET_SECRET), admin = (p, b) => post(e, '/admin/' + p, { session, ...b });
  let f = (await admin('follow', {})).body, s = f.emails.find((x) => x.key === 'setup'); assert.equal(s.sent, 1); assert.deepEqual(s.stats, { delivered: 9, opens: 5, clicks: 2 }); assert.equal(f.emails.find((x) => x.key === 'partner-month').on, false);
  await admin('follow-switch', { key: 'setup', on: false }); await admin('follow-switch', { key: 'partner-month', on: true }); f = (await admin('follow', {})).body;
  assert.equal(f.emails.find((x) => x.key === 'setup').on, false); assert.equal(f.emails.find((x) => x.key === 'partner-month').on, true); assert.equal((await admin('follow-switch', { key: 'zzz' })).status, 400);
  for (const x of EMAILS) { mails = []; assert.equal((await admin('follow-test', { key: x.key })).status, 200, x.key); assert.match(mails[0].subject, /^\[Sample\] /); }
});
await t('every email says why, carries plain text, and leaves nothing undefined', () => {
  for (const x of EMAILS) {
    const m = sample(x.key, 'Ann <x>'); assert.ok(m, x.key); assert.ok(MAILS[x.key], x.key);
    for (const s of [m.subject, m.html, m.text]) assert.ok(!/undefined|NaN|\[object|null/.test(s), x.key + ': ' + (s.match(/.{0,40}(undefined|NaN|\[object|null).{0,40}/) || [])[0]);
    assert.match(m.text, /You get this|Sent to the site/, x.key); assert.ok(!m.html.includes('Ann <x>')); assert.ok(m.subject.length < 90, x.key + ' ' + m.subject.length);
    if (x.kind !== 'internal' && x.key !== 'lead-ack') assert.ok(m.html.includes('Stop these emails'), x.key);
  }
  assert.equal(promptTips({ media: 2, desc: 400, price: 100 }).length, 1);
});

console.log('\n' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
