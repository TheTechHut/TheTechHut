/** Accounts for people who buy (src/buyers.js).   npm test */
import worker, { Market, PayGuard, shopItem, receiptEmail, deliveryFor } from '../src/index.js';
import { attachOrders } from '../src/buyers.js';
import { runFollowups } from '../src/followups.js';
import { runWelcomes } from '../src/account.js';
import { sign } from '../src/market.js';
import assert from 'node:assert';

let pass = 0, fail = 0;
async function t(name, fn) {
  try { await fn(); console.log('  ok   ' + name); pass++; }
  catch (e) { console.log('  FAIL ' + name + '\n       ' + (e.stack || e.message).split('\n').slice(0, 5).join('\n       ')); fail++; }
}
function ns(Cls) {
  const store = new Map(), storage = {
    get: async (k) => structuredClone(store.get(k)),
    put: async (k, v) => { if (typeof k === 'object') for (const [a, b] of Object.entries(k)) store.set(a, structuredClone(b)); else store.set(k, structuredClone(v)); },
    delete: async (k) => { for (const x of [].concat(k)) store.delete(x); },
    list: async ({ prefix, end } = {}) => new Map([...store].filter(([k]) => k.startsWith(prefix || '') && (!end || k < end)).map(([k, v]) => [k, structuredClone(v)])),
    setAlarm: async () => {}, getAlarm: async () => null };
  const obj = new Cls({ storage }, {});
  return { store, idFromName: (n) => n, get: () => ({ fetch: (u, init) => obj.fetch(new Request(u, init)) }) };
}
let clock = Date.UTC(2026, 11, 29, 9, 0, 0); Date.now = () => clock;
const DAY = 864e5, SITE = 'https://thetechhut.co', ADMIN = 'boss@example.com';
let mails = [], paid = [], brevoDown = false;
globalThis.fetch = async (u, init = {}) => {
  u = String(u);
  if (u === 'https://api.brevo.com/v3/smtp/email') { if (brevoDown) return new Response('{}', { status: 500 }); mails.push(JSON.parse(init.body)); return new Response('{}', { status: 201 }); }
  if (u.startsWith('https://api.brevo.com')) return brevoDown ? new Response('{}', { status: 500 }) : Response.json({});
  if (u.startsWith('https://cloudflare-dns.com')) return Response.json({ Status: 0, Answer: [{ type: 15, data: '10 mx.' }] });
  if (u.startsWith('https://api.paystack.co/transaction/verify/')) { const x = paid.find((p) => p.reference === u.split('/').pop()); return Response.json({ status: !!x, data: x }); }
  if (u.startsWith('https://api.paystack.co/transaction?')) { const q = new URL(u).searchParams, pg = Number(q.get('page'));
    if (clock - Date.parse(q.get('from')) > 1099 * DAY) return Response.json({ status: false, message: 'from must be within the last 1099 days' }, { status: 400 });   /* as the real one does */
    return Response.json({ status: true, data: paid.slice((pg - 1) * 100, pg * 100) }); }
  return new Response('', { status: 404 });
};
const order = (ref, email, product = 'remote-list', kes = 500, ago = 0, name = '') => ({ reference: ref, status: 'success', currency: 'KES', amount: kes * 100, paid_at: new Date(clock - ago * DAY).toISOString(), customer: { email }, metadata: { product, customer_name: name } });
const env = () => { const e = { MARKET: ns(Market), PAY_GUARD: ns(PayGuard), EVENTS: {}, MARKET_SECRET: 'test-secret-0123456789', PAYSTACK_SECRET_KEY: 'sk_test_x', BREVO_API_KEY: 'k', BREVO_SENDER_EMAIL: 'hi@thetechhut.co',
  SITE_ADMINS: ADMIN, REMOTE_LIST_KEY: 'K'.repeat(43), EARLY_ACCESS_INVITE: 'https://chat.whatsapp.com/ABCDEFGHIJKLMNOPQRSTUV' }; mails = []; paid = []; brevoDown = false; return e; };
const post = async (e, path, body, origin = SITE) => { const r = await worker.fetch(new Request('https://api.thetechhut.co' + path, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin, 'CF-Connecting-IP': '1.2.3.4' }, body: JSON.stringify(body) }), e, {}); return { status: r.status, ...(await r.json()) }; };
const buy = async (e, o) => { paid.push(o); return post(e, '/verify', { reference: o.reference }); };
const hook = async (e, o) => { const raw = JSON.stringify({ event: 'charge.success', data: o }), k = await crypto.subtle.importKey('raw', new TextEncoder().encode(e.PAYSTACK_SECRET_KEY), { name: 'HMAC', hash: 'SHA-512' }, false, ['sign']);
  const s = Buffer.from(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(raw))).toString('hex'); return worker.fetch(new Request('https://api.thetechhut.co/webhook', { method: 'POST', headers: { 'x-paystack-signature': s }, body: raw }), e, {}); };
const signIn = async (e, email) => post(e, '/account/session', { t: await sign({ k: 'l', a: 1, e: email, n: 'n' + Math.random(), x: clock + 6e5 }, e.MARKET_SECRET) });
const full = async (e, s) => post(e, '/account/me', { session: s.session, full: true });
const users = (e) => [...e.MARKET.store].filter(([k]) => k.startsWith('u:')).map(([, v]) => v);
const admin = async (e, what) => post(e, '/admin/buyers', { session: await sign({ k: 'as', e: ADMIN, x: clock + DAY }, e.MARKET_SECRET), do: what });

console.log('a new payment');
await t('opens one account, holds the purchase, and says so in one receipt', async () => {
  const e = env(), o = order('ref-aaa1', 'Amina@Example.com ', 'remote-list', 500, 0, 'Amina Otieno'), r = await buy(e, o);
  await hook(e, o); await post(e, '/verify', { reference: 'ref-aaa1' });
  assert(r.paid && r.account); assert.equal(users(e).length, 1); assert.equal(users(e)[0].email, 'amina@example.com'); assert.equal(users(e)[0].name, 'Amina Otieno');
  assert.equal(mails.length, 1); assert(/account\/#bought/.test(mails[0].textContent) && /decline\?t=/.test(mails[0].htmlContent));
  const s = await signIn(e, 'amina@example.com'); assert.equal(s.fresh, true, 'the first sign-in is when they join');
  const me = await full(e, s); assert.equal(me.orders.length, 1); assert.equal(me.orders[0].links[0].url, SITE + '/remote/list/#' + 'K'.repeat(43)); assert(!users(e)[0].auto);
  assert(mails.some((m) => /Karibu/.test(m.subject)), 'and they get the welcome then');
});
await t('someone who has an account gets the purchase in it, with no delete link', async () => {
  const e = env(), s = await signIn(e, 'a@example.com'); mails = [];
  await buy(e, order('ref-bbb1', 'a@example.com', 'bundle', 1500));
  assert.equal(users(e).length, 1); assert.equal((await full(e, s)).orders[0].links.length, 2); assert(!/decline/.test(mails[0].textContent) && /account\/#bought/.test(mails[0].textContent));
});
await t('an unpaid, underpaid or unknown payment opens nothing', async () => {
  const e = env(); await buy(e, { ...order('ref-ccc1', 'x@example.com'), status: 'abandoned' }); await buy(e, order('ref-ccc2', 'x@example.com', 'remote-list', 1)); await hook(e, order('ref-ccc3', 'x@example.com', 'nope'));
  assert.equal(users(e).length, 0);
});
await t('a payment still works when accounts are broken', async () => {
  const e = env(); e.MARKET = { idFromName: () => 'x', get: () => ({ fetch: async () => { throw new Error('down'); } }) };
  const r = await buy(e, order('ref-ddd1', 'x@example.com')); assert(r.paid && !r.account); assert.equal(mails.length, 1); assert(!/account\/#bought/.test(mails[0].textContent));
});
await t('only the owner of the address can see it: another member sees nothing', async () => {
  const e = env(); await buy(e, order('ref-eee1', 'a@example.com')); assert.deepEqual((await full(e, await signIn(e, 'b@example.com'))).orders, []);
  assert.equal((await post(e, '/account/me', { full: true })).status, 401);
});
console.log('until they sign in');
await t('no welcome, follow-up or announcement goes to them, and they are not counted as members', async () => {
  const e = env(); await buy(e, order('ref-fff1', 'a@example.com', 'ats-pass', 1000)); paid = []; mails = []; clock += 3 * DAY;
  await runWelcomes(e, clock); await runFollowups(e, clock); assert.equal(mails.length, 0);
  const m = await (await e.MARKET.get().fetch('https://m/', { method: 'POST', body: JSON.stringify({ op: 'admin' }) })).json(); assert.equal(m.members.length, 0); assert.equal(m.unopened, 1);
  const a = await (await e.MARKET.get().fetch('https://m/', { method: 'POST', body: JSON.stringify({ op: 'audience', aid: 'x', limit: 9 }) })).json(); assert.equal(a.total, 0);
  const g = await (await e.MARKET.get().fetch('https://m/', { method: 'POST', body: JSON.stringify({ op: 'greet', aid: 'x', list: [], blocked: [], limit: 9 }) })).json(); assert.deepEqual(g.due, []);
  clock -= 3 * DAY;
});
await t('the receipt link deletes the account on a press, not on opening, and it stays deleted', async () => {
  const e = env(); await buy(e, order('ref-ggg1', 'a@example.com')); const link = /https:\/\/api\S+decline\?t=\S+/.exec(mails[0].textContent)[0];
  assert.equal((await worker.fetch(new Request(link), e, {})).status, 200); assert.equal(users(e).length, 1, 'a mail scanner opens links');
  await worker.fetch(new Request(link, { method: 'POST' }), e, {}); assert.equal(users(e).length, 0); assert(![...e.MARKET.store.keys()].some((k) => k.startsWith('or:') || k.startsWith('e:')));
  mails = []; const r = await buy(e, order('ref-ggg2', 'a@example.com')); assert(r.paid && !r.account); assert.equal(users(e).length, 0); assert.equal(mails.length, 1);
  await signIn(e, 'a@example.com'); await attachOrders(e, clock); assert.equal((await full(e, await signIn(e, 'a@example.com'))).orders.length, 2, 'signing in by themselves brings it all back');
});
await t('the delete link does nothing to an account that is in use, and a made-up link does nothing', async () => {
  const e = env(); await buy(e, order('ref-hhh1', 'a@example.com')); const link = /https:\/\/api\S+decline\?t=\S+/.exec(mails[0].textContent)[0]; await signIn(e, 'a@example.com');
  assert(/used this account/.test(await (await worker.fetch(new Request(link, { method: 'POST' }), e, {})).text())); assert.equal(users(e).length, 1);
  assert.equal((await worker.fetch(new Request(link.slice(0, -4) + 'aaaa', { method: 'POST' }), e, {})).status, 400);
});
await t('deleting the account on its page removes the purchases too', async () => {
  const e = env(); await buy(e, order('ref-iii1', 'a@example.com')); const s = await signIn(e, 'a@example.com'); await post(e, '/account/close', { session: s.session, confirm: 'DELETE' });
  assert.deepEqual([...e.MARKET.store.keys()].filter((k) => /^(u|e|or):/.test(k)), []); await buy(e, order('ref-iii2', 'a@example.com')); assert.equal(users(e).length, 0);
});
console.log('past buyers');
await t('counting changes nothing; one press opens each account once and sends one email each', async () => {
  const e = env(); for (let i = 0; i < 14; i++) paid.push(order('old-' + i, 'p' + i + '@example.com', 'cv-blueprint', 250, 40, 'Person ' + String.fromCharCode(65 + i)));
  paid.push(order('old-x', 'p0@example.com', 'communities', 250, 20), { ...order('mk', 'seller@example.com'), metadata: { kind: 'market' } }); await signIn(e, 'p1@example.com'); mails = [];
  let r = await admin(e, 'look'); assert.deepEqual([r.buyers, r.have, r.waiting], [14, 1, 13]); assert.equal(users(e).length, 1); assert.equal(mails.length, 0);
  r = await admin(e, 'go'); assert.deepEqual([r.sent, r.left], [12, 1]); r = await admin(e, 'go'); assert.deepEqual([r.sent, r.left], [1, 0]); r = await admin(e, 'go'); assert.equal(r.sent, 0);
  assert.equal(mails.length, 13); assert.equal(new Set(mails.map((m) => m.to[0].email)).size, 13);
  const p0 = mails.find((m) => m.to[0].email === 'p0@example.com').textContent; assert(/The CV Blueprint/.test(p0) && /Community Database/.test(p0) && /Hi Person,/.test(p0) && /decline\?t=/.test(p0));
  assert.equal((await full(e, await signIn(e, 'p0@example.com'))).orders.length, 2);
});
await t('Brevo down: nothing is opened. Brevo failing half way: the same people are tried again', async () => {
  const e = env(); paid.push(order('old-1', 'a@example.com', 'ats-pass', 1000, 9)); brevoDown = true; assert((await admin(e, 'go')).error);
  brevoDown = false; const real = globalThis.fetch; globalThis.fetch = async (u, i) => (String(u).endsWith('/smtp/email') ? new Response('{}', { status: 500 }) : real(u, i));
  assert((await admin(e, 'go')).error); globalThis.fetch = real; clock += 36e5; assert.equal((await admin(e, 'look')).waiting, 1); assert.equal((await admin(e, 'go')).sent, 1); assert.equal(users(e).length, 1); assert.equal(mails.length, 1);
});
await t('people who asked us to stop writing are left alone, and only an admin can do this', async () => {
  const e = env(); paid.push(order('old-1', 'a@example.com', 'ats-pass', 1000, 9)); const { sha256Hex } = await import('../src/payguard.js'); e.MARKET.store.set('ml:' + (await sha256Hex('a@example.com')), { sent: {}, off: 1 });
  const r = await admin(e, 'look'); assert.deepEqual([r.waiting, r.declined], [0, 1]); await admin(e, 'go'); assert.equal(mails.length, 0);
  assert.equal((await post(e, '/admin/buyers', { do: 'go' })).status, 401);
});
await t('the sample goes only to the admin', async () => { const e = env(); assert((await admin(e, 'test')).ok); assert.equal(mails.length, 1); assert.equal(mails[0].to[0].email, ADMIN); assert(/^\[Sample\]/.test(mails[0].subject)); });
await t('someone who paid on a Paystack page counts as a buyer too, by the name they gave there', async () => {
  const e = env(); paid.push({ ...order('pg1', 'cv@example.com'), customer: { email: 'cv@example.com', first_name: 'Njeri' }, metadata: { referrer: 'https://paystack.shop/pay/tpzhsf8a1w' } }, { ...order('pg2', 'seo@example.com'), metadata: { referrer: 'https://paystack.shop/pay/559v-00uot' } }, { ...order('pg3', 'no@example.com'), metadata: { referrer: 'https://paystack.shop/pay/else' } });
  assert.equal((await admin(e, 'look')).waiting, 2); await admin(e, 'go'); assert(/Hi Njeri,/.test(mails[0].textContent) && /The CV Blueprint/.test(mails[0].textContent)); assert(/SEO Automation Kit/.test(mails[1].textContent));
  const o = (await full(e, await signIn(e, 'cv@example.com'))).orders[0]; assert.equal(o.links[0].url, SITE + '/guide.html'); assert.equal((await full(e, await signIn(e, 'seo@example.com'))).orders[0].name, 'SEO Automation Kit');
  assert.equal((await post(e, '/initialize', { product: 'seo-kit', email: 'a@example.com', whatsapp: '0712345678' })).status, 400, 'our own checkout still does not sell it');
});
console.log('what the account shows');
await t('Early Access links stop when the time ends; the rest stay', async () => {
  const e = env(), at = clock - 40 * DAY; const x = shopItem({ ref: 'r', product: 'early-monthly', at }, e, clock); assert.deepEqual([x.links.length, x.renew], [0, '/early-access/']);
  assert.equal(shopItem({ ref: 'r', product: 'bundle', at }, e, clock).links.length, 2); assert.equal(shopItem({ ref: 'r', product: 'bundle', at: at - 60 * DAY }, e, clock).links.length, 1); assert.equal(shopItem({ ref: 'r', product: 'gone', at }, e, clock), null);
  assert(!/account/.test(receiptEmail('ats-pass', deliveryFor('ats-pass', e), 'r').text));
});
console.log('\n' + pass + ' passed, ' + fail + ' failed');
if (fail) process.exit(1);
