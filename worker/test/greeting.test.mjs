/** Tests for the season's greeting (src/greeting.js): who gets it, once each, and who never does.   npm test */
import worker, { Market, Events, PayGuard } from '../src/index.js';
import { sign } from '../src/market.js';
import { GREETINGS, kindOf } from '../src/greeting.js';
import assert from 'node:assert';
let pass = 0, fail = 0;
async function t(name, fn) { try { await fn(); console.log('  ok   ' + name); pass++; } catch (e) { console.log('  FAIL ' + name + '\n       ' + (e.stack || e.message).split('\n').slice(0, 5).join('\n       ')); fail++; } }
function ns(Cls) {
  const store = new Map(), storage = { get: async (k) => structuredClone(store.get(k)), put: async (k, v) => { if (typeof k === 'object') for (const [a, b] of Object.entries(k)) store.set(a, structuredClone(b)); else store.set(k, structuredClone(v)); },
    delete: async (k) => { for (const x of [].concat(k)) store.delete(x); }, list: async ({ prefix } = {}) => new Map([...store].filter(([k]) => k.startsWith(prefix || '')).map(([k, v]) => [k, structuredClone(v)])), setAlarm: () => {}, getAlarm: async () => null };
  const obj = new Cls({ storage, blockConcurrencyWhile: (f) => f() }, {}); return { store, idFromName: (n) => n, get: () => ({ fetch: (u, i) => obj.fetch(new Request(u, i)) }) };
}
let clock = Date.UTC(2026, 11, 25, 16), mails = [], lists = {}, listsDown = false, refuse = ''; Date.now = () => clock;
globalThis.fetch = async (u, init = {}) => {
  u = String(u); const m = /contacts\/lists\/(\d+)\/contacts\?/.exec(u);
  if (m) return listsDown ? new Response('{}', { status: 500 }) : Response.json({ contacts: lists[m[1]] || [], count: 0 });
  if (u.endsWith('/smtp/email')) { const b = JSON.parse(init.body); if (b.to[0].email === refuse) return new Response('{}', { status: 400 }); mails.push(b); return new Response('{}', { status: 201 }); }
  if (u.startsWith('https://api.brevo.com')) return Response.json({});
  throw new Error('unexpected fetch ' + u);
};
const env = () => ({ MARKET: ns(Market), EVENTS: ns(Events), PAY_GUARD: ns(PayGuard), MARKET_SECRET: 'test-secret-0123456789', BREVO_API_KEY: 'k', BREVO_SENDER_EMAIL: 'hi@thetechhut.co', SITE_ADMINS: 'boss@thetechhut.co', BREVO_LIST_ID: '1', BREVO_LIST_ID_DAILY: '2', BREVO_LIST_ID_JOBS: '3' });
const post = async (e, p, b) => { const r = await worker.fetch(new Request('https://api.test' + p, { method: 'POST', headers: { Origin: 'https://thetechhut.co', 'Content-Type': 'application/json' }, body: JSON.stringify(b) }), e); return { status: r.status, body: await r.json() }; };
const join = async (e, email) => (await post(e, '/account/session', { t: await sign({ k: 'l', e: email, n: 'n' + email, x: clock + 6e4 }, e.MARKET_SECRET) })).body;
const admin = async (e, b) => post(e, '/admin/announce', { session: await sign({ k: 'as', e: 'boss@thetechhut.co', x: clock + 6e4 }, e.MARKET_SECRET), aid: 'christmas-2026', ...b });
const c = (email, name, x) => ({ email, attributes: name ? { FIRSTNAME: name } : {}, ...x }), to = () => mails.map((m) => m.to[0].email).sort(), it = (r) => r.body.announcements.find((a) => a.id === 'christmas-2026');
await t('members and all three lists, one email per address; never people who stopped', async () => {
  const e = env(); await join(e, 'ann@example.com'); const ben = await join(e, 'ben@example.com'); const gone = await join(e, 'gone@example.com');
  await post(e, '/account/save', { session: ben.session, name: 'Benedict' });
  lists = { 1: [c('ANN@example.com', 'Ann'), c('dan@example.com', 'Dan')], 2: [c('dan@example.com'), c('eve@example.com', '', { emailBlacklisted: true })], 3: [c('fay@example.com'), c('gone@example.com')] };
  await post(e, '/account/emails', { session: gone.session, emails: { follow: false } });
  mails = []; assert.equal((await admin(e, { test: true })).body.test, true); assert.deepEqual([...new Set(to())], ['boss@thetechhut.co']); assert.equal(new Set(mails.map((m) => m.subject)).size, 8, 'one of each version');
  let s = it(await admin(e, { status: true })); assert.equal(s.remaining, 4, JSON.stringify(s)); assert.equal(s.off, 1 + 0, JSON.stringify(s)); assert.equal(s.sent, 0);
  mails = []; refuse = 'fay@example.com'; let r = (await admin(e, {})).body; assert.equal(r.sent, 3); assert.equal(r.failed, 1); assert.equal(r.remaining, 1);
  assert.deepEqual(to(), ['ann@example.com', 'ben@example.com', 'dan@example.com']);
  const sub = Object.fromEntries(mails.map((m) => [m.to[0].email, m.subject])); assert.match(sub['ann@example.com'], /^Merry Christmas, Ann\./); assert.match(sub['ben@example.com'], /, Benedict\./); assert.match(sub['dan@example.com'], /, Dan\./);
  refuse = ''; mails = []; r = (await admin(e, {})).body; assert.deepEqual(to(), ['fay@example.com']); assert.match(mails[0].subject, /^Merry Christmas\. Nothing/); mails = []; await admin(e, {}); assert.equal(mails.length, 0, 'nobody twice');
  assert.ok(![...e.MARKET.store].some(([k, v]) => k.startsWith('an:') && JSON.stringify(v).includes('@')), 'no addresses kept');
});
await t('the stop link works for a subscriber without an account', async () => {
  const e = env(); lists = { 1: [c('dan@example.com')] }; mails = []; await admin(e, {});
  const h = mails[0].headers['List-Unsubscribe'].slice(1, -1).replace('https://api.thetechhut.co', 'https://api.test'); assert.ok(mails[0].htmlContent.includes('Stop emails like this'));
  assert.equal((await worker.fetch(new Request(h, { method: 'POST' }), e)).status, 200); e.MARKET.store.delete('an:christmas-2026'); mails = []; await admin(e, {}); assert.equal(mails.length, 0);
});
await t('if Brevo cannot give us the lists nothing is sent; after 2 January it is gone', async () => {
  const e = env(); await join(e, 'ann@example.com'); listsDown = true; mails = []; const r = await admin(e, {}); assert.equal(r.status, 400); assert.equal(mails.length, 0); assert.ok(it(await admin(e, { status: true })).error); listsDown = false;
  clock = GREETINGS['christmas-2026'].until + 1; assert.equal((await admin(e, {})).status, 400); assert.equal(it(await admin(e, { status: true })), undefined);
});
await t('the words fit what each person did here', async () => {
  clock = Date.UTC(2026, 11, 25, 16); const e = env(), st = e.MARKET.store, id = async (m) => (await join(e, m)).user.id;
  const sam = await id('sam@example.com'), bo = await id('bo@example.com'), al = await id('al@example.com'), of = await id('of@example.com'), sk = await id('sk@example.com'), da = await id('da@example.com');
  st.set('p:p1', { id: 'p1', uid: sam, title: 'Tidy <b>notes</b>', sales: 2, price: 100 }); st.set('p:p2', { id: 'p2', uid: bo, title: 'Old', sales: 1, hidden: true });
  st.set('b:' + bo + ':p1', { at: 1 }); st.set('b:' + al + ':gone', { at: 1 });
  st.set('ap:' + al, [{ id: 'a' }, { id: 'b', status: 'none' }, { id: 'c', status: 'skip' }]); st.set('ap:' + of, [{ id: 'a', status: 'offer' }]); st.set('ap:' + sk, [{ id: 'a', status: 'skip' }]);
  st.set('pf:' + da, { ...(st.get('pf:' + da) || {}), alert: true });
  lists = { 1: [c('sam@example.com'), c('cv@example.com')], 2: [c('sam@example.com'), c('news@example.com')], 3: [c('sam@example.com'), c('of@example.com'), c('job@example.com')] };
  mails = []; const label = it(await admin(e, { status: true })).label; assert.match(label, /1 prompt sellers/); assert.match(label, /2 daily job emails/);
  await admin(e, {}); assert.equal(mails.length, 9); const m = Object.fromEntries(mails.map((x) => [x.to[0].email.split('@')[0], x]));
  assert.match(m.sam.subject, /maker/); assert.match(m.sam.textContent, /Tidy <b>notes<\/b>/); assert.ok(!m.sam.htmlContent.includes('<b>notes')); assert.match(m.sam.textContent, /paid for your work 2 times/);
  assert.match(m.sam.textContent, /every morning/); assert.match(m.sam.textContent, /Mondays/); assert.ok(!/Sundays/.test(m.sam.textContent), 'at most two extra lines');
  assert.match(m.bo.textContent, /You bought “Tidy/); assert.match(m.al.textContent, /forward for 2 roles/); assert.match(m.of.textContent, /job offer/); assert.ok(!/courage/.test(m.of.textContent)); assert.match(m.of.textContent, /every morning/);
  assert.match(m.sk.textContent, /made an account/); assert.match(m.da.subject, /Nothing to apply/); assert.match(m.job.subject, /Nothing to apply/); assert.match(m.cv.subject, /CV can wait/); assert.match(m.news.subject, /news can wait/);
  for (const x of mails) { assert.ok(!/undefined|NaN|\bnull\b|#/.test(x.textContent + x.subject), x.textContent); assert.ok(!/\bKES\b|discount|buy now|% off/i.test(x.textContent)); }
  assert.equal(kindOf({}).id, 'member');
});
console.log('\n' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
