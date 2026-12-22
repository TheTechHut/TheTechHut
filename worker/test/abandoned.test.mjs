/**
 * Tests for abandoned-checkout reminders (src/abandoned.js): who is listed, one reminder
 * per person and product, tests go only to the admin.   npm test
 */
import worker, { Market } from '../src/index.js';
import { Events } from '../src/events.js';
import { reminderEmail, autoRemind } from '../src/abandoned.js';
import assert from 'node:assert';

let pass = 0, fail = 0;
async function t(name, fn) {
  try { await fn(); console.log('  ok   ' + name); pass++; }
  catch (e) { console.log('  FAIL ' + name + '\n       ' + (e.stack || e.message).split('\n').slice(0, 3).join('\n       ')); fail++; }
}
function fakeStorage(store = new Map()) {
  return {
    get: async (k) => structuredClone(store.get(k)),
    put: async (k, v) => { store.set(k, structuredClone(v)); },
    delete: async (k) => { for (const x of [].concat(k)) store.delete(x); },
    list: async ({ prefix }) => new Map([...store].filter(([k]) => k.startsWith(prefix)).map(([k, v]) => [k, structuredClone(v)])),
  };
}
function ns(Cls) { const obj = new Cls({ storage: fakeStorage() }); return { idFromName: (n) => n, get: () => ({ fetch: (u, init) => obj.fetch(new Request(u, init)) }) }; }
const SITE = 'https://thetechhut.co';
const H = 3600 * 1000, now = Date.now(), iso = (ms) => new Date(ms).toISOString();
let mails = [];
const abandoned = [
  { reference: 'r1', amount: 50000, created_at: iso(now - 5 * H), customer: { email: 'Ann@x.co' }, metadata: { product: 'remote-list', customer_name: 'Ann Wanjiru' } },
  { reference: 'r0', amount: 50000, created_at: iso(now - 9 * H), customer: { email: 'ann@x.co' }, metadata: { product: 'remote-list', customer_name: 'Ann Wanjiru' } },
  { reference: 'r2', amount: 100000, created_at: iso(now - 4 * H), customer: { email: 'bob@x.co' }, metadata: { product: 'ats-pass' } },
  { reference: 'r3', amount: 25000, created_at: iso(now - 10 * 60 * 1000), customer: { email: 'new@x.co' }, metadata: { product: 'early-monthly' } },
  { reference: 'r5', amount: 50000, created_at: iso(now - 100 * H), customer: { email: 'old@x.co' }, metadata: { product: 'communities' } },
  { reference: 'r6', amount: 50000, created_at: iso(now - 5 * H), customer: { email: 'boss@thetechhut.co' }, metadata: { product: 'bundle' } },
  { reference: 'r4', amount: 99900, created_at: iso(now - 3 * H), customer: { email: 'cy@x.co' }, metadata: { kind: 'market', pid: 'p1', custom_fields: [{ variable_name: 'prompt', value: 'Story Shorts' }] } },
];
const success = [{ reference: 's1', amount: 100000, paid_at: iso(now - 2 * H), customer: { email: 'bob@x.co' }, metadata: { product: 'ats-pass' } }];
globalThis.fetch = async (u, init = {}) => {
  u = String(u);
  if (u === 'https://api.brevo.com/v3/smtp/email') { mails.push(JSON.parse(init.body)); return new Response('{"messageId":"x"}', { status: 201 }); }
  if (u.startsWith('https://cloudflare-dns.com')) return new Response(JSON.stringify({ Status: 0, Answer: [{ type: 15, data: '10 mx.example.com.' }] }));
  if (u.startsWith('https://api.paystack.co/transaction?')) return Response.json({ status: true, data: u.includes('status=abandoned') ? abandoned : success });
  throw new Error('unexpected fetch ' + u);
};
const env = { MARKET: ns(Market), EVENTS: ns(Events), MARKET_SECRET: 'test-secret-0123456789', PAYSTACK_SECRET_KEY: 'sk_test_x',
  BREVO_API_KEY: 'k', BREVO_SENDER_EMAIL: 'hi@thetechhut.co', SITE_ADMINS: 'boss@thetechhut.co' };
const call = async (path, body) => { const r = await worker.fetch(new Request('https://api.test' + path, { method: 'POST',
  headers: { Origin: SITE, 'Content-Type': 'application/json', 'CF-Connecting-IP': '1.1.1.1' }, body: JSON.stringify(body) }), env); return { status: r.status, body: await r.json() }; };
async function session() {
  mails = [];
  await call('/admin/login', { email: 'boss@thetechhut.co' });
  const link = mails[0].htmlContent.match(/#login=([A-Za-z0-9._-]+)/)[1];
  return (await call('/admin/session', { t: link })).body.session;
}

console.log('abandoned checkouts');
const S = await session();
await t('lists one per person and product, skips paid and too recent', async () => {
  const r = await call('/admin/abandoned', { session: S });
  assert.equal(r.status, 200);
  const keys = r.body.checkouts.map((c) => c.key).sort();
  assert.deepEqual(keys, ['ann@x.co|remote-list', 'boss@thetechhut.co|bundle', 'cy@x.co|market:p1', 'old@x.co|communities']);
  const ann = r.body.checkouts.find((c) => c.email === 'ann@x.co');
  assert.equal(ann.ref, 'r1'); assert.equal(ann.kes, 500); assert.equal(ann.link, SITE + '/remote/'); assert.equal(ann.reminded, null);
});
await t('needs an admin session', async () => {
  assert.equal((await call('/admin/abandoned', { session: 'nope' })).status, 401);
  assert.equal((await call('/admin/remind', { keys: ['ann@x.co|remote-list'] })).status, 401);
});
await t('the dashboard can only send a sample to the admin', async () => {
  mails = [];
  const r = await call('/admin/remind', { session: S, keys: ['ann@x.co|remote-list'] });
  assert.equal(r.status, 200); assert.equal(mails.length, 1); assert.equal(mails[0].to[0].email, 'boss@thetechhut.co');
  assert.equal((await call('/admin/abandoned', { session: S })).body.checkouts.find((c) => c.email === 'ann@x.co').reminded, null);
});
await t('the cron reminds 2-72 hour old checkouts once, never admins', async () => {
  mails = [];
  const r = await autoRemind(env, {}, now);
  assert.deepEqual(r, { sent: 2, skipped: 0, failed: 0 });
  assert.deepEqual(mails.map((m) => m.to[0].email).sort(), ['ann@x.co', 'cy@x.co']);
  assert.match(mails.find((m) => m.to[0].email === 'cy@x.co').htmlContent, /prompts\/p\/p1\//);
  assert.deepEqual(await autoRemind(env, {}, now), { sent: 0, skipped: 0, failed: 0 });
  assert.equal(mails.length, 2);
  const list = (await call('/admin/abandoned', { session: S })).body.checkouts;
  assert.ok(list.find((c) => c.email === 'ann@x.co').reminded);
  assert.equal(list.find((c) => c.email === 'old@x.co').reminded, null);
});
await t('reminders can be paused', async () => {
  assert.deepEqual(await autoRemind({ ...env, CHECKOUT_REMINDERS: 'off' }, {}, now), { off: true });
});
await t('the email names the product, price, date and an honest opt-out', async () => {
  const m = reminderEmail({ name: 'Ann Wanjiru', product: 'The Remote-From-Kenya List', kes: 500, at: Date.parse('2026-12-20T10:00:00Z'), link: SITE + '/remote/' });
  assert.match(m.subject, /Remote-From-Kenya List is still waiting/);
  assert.match(m.text, /Hi Ann,/); assert.match(m.text, /KSh 500/); assert.match(m.text, /20 December/);
  assert.match(m.text, /utm_campaign=checkout_reminder/); assert.match(m.text, /will not remind you again/);
});
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
