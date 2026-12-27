/**
 * Tests for Salamu's payments (src/salamu.js): fixed prices, only Salamu's site may call, a payment counts only
 * when Paystack's record agrees, limits hold, and its buyers never get a Tech Hut receipt or reminder.   npm test
 */
import worker, { PayGuard } from '../src/index.js';
import { Events } from '../src/events.js';
import { abandonedList, autoRemind } from '../src/abandoned.js';
import { createHmac } from 'node:crypto';
import assert from 'node:assert';

let pass = 0, fail = 0;
async function t(name, fn) {
  try { await fn(); console.log('  ok   ' + name); pass++; }
  catch (e) { console.log('  FAIL ' + name + '\n       ' + (e.stack || e.message).split('\n').slice(0, 3).join('\n       ')); fail++; }
}
console.error = () => {};
function ns(Cls) {
  const store = new Map();
  const storage = {
    get: async (k) => Array.isArray(k) ? new Map(k.filter((x) => store.has(x)).map((x) => [x, structuredClone(store.get(x))])) : structuredClone(store.get(k)),
    put: async (k, v) => { if (typeof k === 'object') for (const [a, b] of Object.entries(k)) store.set(a, structuredClone(b)); else store.set(k, structuredClone(v)); },
    delete: async (k) => { for (const x of [].concat(k)) store.delete(x); },
    list: async ({ prefix = '' } = {}) => new Map([...store].filter(([k]) => k.startsWith(prefix))),
    getAlarm: async () => null, setAlarm: async () => {},
  };
  const obj = new Cls({ storage });
  return { idFromName: (n) => n, get: () => ({ fetch: (u, init) => obj.fetch(new Request(u, init)) }) };
}
const SITE = 'https://baruayamapenzi.web.app', KEY = 'sk_test_fake', AGO = (h) => new Date(Date.now() - h * 3600e3).toISOString();
let tx = {}, mails = [], down = false, listed = { abandoned: [], success: [] };
globalThis.fetch = async (u, init = {}) => {
  u = String(u);
  const ok = (data) => new Response(JSON.stringify({ status: true, data }));
  if (u === 'https://api.brevo.com/v3/smtp/email') { mails.push(JSON.parse(init.body)); return new Response('{}', { status: 201 }); }
  if (down) return new Response('oops', { status: 500 });
  if (u.endsWith('/transaction/initialize')) {
    const b = JSON.parse(init.body); tx[b.reference] = { ...b, status: 'abandoned' };
    return ok({ access_code: 'AC', reference: b.reference });
  }
  if (u.includes('/transaction/verify/')) { const x = tx[u.split('/').pop()]; return x ? ok(x) : new Response('{"status":false}', { status: 404 }); }
  if (u.includes('/transaction?')) return ok(listed[new URL(u).searchParams.get('status')]);
  throw new Error('unexpected fetch ' + u);
};
const mkEnv = () => ({ PAYSTACK_SECRET_KEY: KEY, PAY_GUARD: ns(PayGuard), EVENTS: ns(Events), BREVO_API_KEY: 'k', BREVO_SENDER_EMAIL: 'hi@thetechhut.co' });
const call = async (env, path, body, { origin = SITE, method = 'POST', ip = '1.1.1.1' } = {}) => {
  const r = await worker.fetch(new Request('https://api.test/salamu/' + path, { method, headers: { ...(origin && { Origin: origin }), 'Content-Type': 'application/json', 'CF-Connecting-IP': ip },
    ...(method === 'POST' && { body: JSON.stringify(body) }) }), env);
  const text = await r.text();
  return { code: r.status, body: text ? JSON.parse(text) : null, headers: r.headers };
};
const email = 'a@b.co';

await t('each pack costs what the server says, whatever the page asks', async () => {
  const env = mkEnv();
  for (const [credits, kes] of [[1, 99], [5, 400], [20, 1500], [50, 3000]]) {
    const r = await call(env, 'start', { credits, email, amount: 1 });
    assert.equal(r.code, 200); assert.equal(r.body.amount, kes);
    assert.equal(tx[r.body.reference].amount, kes * 100); assert.equal(tx[r.body.reference].currency, 'KES');
  }
  for (const b of [{ credits: 2, email }, { credits: 'constructor', email }, { credits: 1 }, { credits: 1, email: 'x' }]) assert.equal((await call(env, 'start', b)).code, 400);
});
await t('paid only when status, amount and currency all agree', async () => {
  const env = mkEnv(), { reference } = (await call(env, 'start', { credits: 5, email })).body, x = tx[reference];
  const st = async () => (await call(env, 'check', { reference })).body.status;
  assert.equal(await st(), 'open');
  x.status = 'ongoing'; assert.equal(await st(), 'waiting');
  x.status = 'success'; assert.equal(await st(), 'paid');
  x.amount = 100; assert.equal(await st(), 'failed');
  x.amount = 40000; x.currency = 'NGN'; assert.equal(await st(), 'failed');
  for (const reference of ['../customer', 'salamu-' + 'z'.repeat(36), 5, null]) assert.equal((await call(env, 'check', { reference })).code, 400);
});
await t('only Salamu may call, and its browser check passes', async () => {
  const env = mkEnv();
  for (const origin of ['https://evil.example', 'https://thetechhut.co', null]) assert.equal((await call(env, 'start', { credits: 1, email }, { origin })).code, 403);
  const o = await call(env, 'start', null, { method: 'OPTIONS' });
  assert.equal(o.code, 204); assert.equal(o.headers.get('Access-Control-Allow-Origin'), SITE);
  assert.equal((await call(env, 'other', {})).code, 404); assert.equal((await call(env, 'start', null, { method: 'GET' })).code, 405);
});
await t('Paystack being down is a clean error', async () => {
  down = true; const r = await call(mkEnv(), 'start', { credits: 1, email }); down = false;
  assert.equal(r.code, 502); assert.deepEqual(r.body, { error: 'payment service unavailable' });
});
await t('limits: too many starts are refused; waiting on a payment for 5 minutes is not', async () => {
  const env = mkEnv(); let r;
  for (let i = 0; i < 20; i++) { r = await call(env, 'start', { credits: 1, email: i + '@b.co' }); assert.equal(r.code, 200); }
  assert.equal((await call(env, 'start', { credits: 1, email })).code, 429);
  assert.equal((await call(env, 'start', { credits: 1, email }, { ip: '2.2.2.2' })).code, 200);
  for (let i = 0; i < 70; i++) assert.equal((await call(env, 'check', { reference: r.body.reference })).code, 200);
});
await t('an unfinished Salamu checkout never gets a Tech Hut reminder; a Tech Hut one still does', async () => {
  const env = mkEnv(), row = (product, who) => ({ reference: 'r-' + who, amount: 9900, created_at: AGO(5), customer: { email: who }, metadata: { product } });
  listed = { abandoned: [row('salamu', 'card@b.co'), row('ats-pass', 'cv@b.co')], success: [] }; mails = [];
  const products = { 'ats-pass': { name: 'ATS Pass', kes: 1000 } };
  assert.deepEqual((await abandonedList(env, products, Date.now())).map((c) => c.email), ['cv@b.co']);
  await autoRemind(env, products, Date.now());
  assert.deepEqual(mails.map((m) => m.to[0].email), ['cv@b.co']);
});
await t('a paid Salamu card sends no Tech Hut receipt', async () => {
  mails = [];
  const raw = JSON.stringify({ event: 'charge.success', data: { reference: 'salamu-x', amount: 9900, currency: 'KES', customer: { email }, metadata: { product: 'salamu', credits: 1 } } });
  const r = await worker.fetch(new Request('https://api.test/webhook', { method: 'POST', body: raw, headers: { 'x-paystack-signature': createHmac('sha512', KEY).update(raw).digest('hex') } }), mkEnv());
  assert.equal(r.status, 200); assert.equal(mails.length, 0);
});

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
