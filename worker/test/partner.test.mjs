/**
 * Tests for partner dashboards (src/partner.js): only the partner's team and our
 * own admins get a sign-in link, a partner session opens only its own board's
 * stats, and a site session or another board's session is refused.   npm test
 */
import worker, { JobStats } from '../src/index.js';
import { Events } from '../src/events.js';
import { sign } from '../src/market.js';
import assert from 'node:assert';

let pass = 0, fail = 0;
async function t(name, fn) {
  try { await fn(); console.log('  ok   ' + name); pass++; }
  catch (e) { console.log('  FAIL ' + name + '\n       ' + (e.stack || e.message).split('\n').slice(0, 3).join('\n       ')); fail++; }
}
function fakeStorage(store = new Map()) {
  return {
    get: async (k) => structuredClone(store.get(k)),
    put: async (k, v) => { if (typeof k === 'object') for (const [a, b] of Object.entries(k)) store.set(a, structuredClone(b)); else store.set(k, structuredClone(v)); },
    delete: async (k) => { for (const x of [].concat(k)) store.delete(x); },
    list: async ({ prefix }) => new Map([...store].filter(([k]) => k.startsWith(prefix)).map(([k, v]) => [k, structuredClone(v)])),
  };
}
function nsMany(Cls) {
  const objs = {};
  return { idFromName: (n) => n, get: (n) => { objs[n] = objs[n] || new Cls({ storage: fakeStorage() }); return { fetch: (u, init) => objs[n].fetch(new Request(u, init)) }; }, objs };
}
const SITE = 'https://thetechhut.co', SECRET = 'test-secret-0123456789';
let mails = [];
globalThis.fetch = async (u, init = {}) => {
  u = String(u);
  if (u === 'https://api.brevo.com/v3/smtp/email') { mails.push(JSON.parse(init.body)); return new Response('{"messageId":"x"}', { status: 201 }); }
  if (u.startsWith('https://cloudflare-dns.com')) return new Response(JSON.stringify({ Status: 0, Answer: [{ type: 15, data: '10 mx.example.com.' }] }));
  throw new Error('unexpected fetch ' + u);
};
const mkEnv = () => ({ EVENTS: nsMany(Events), JOB_STATS: nsMany(JobStats), MARKET_SECRET: SECRET, BREVO_API_KEY: 'k', BREVO_SENDER_EMAIL: 'hi@thetechhut.co',
  GMC_ADMINS: 'john@gomycode.co, careers@gomycode.co', SITE_ADMINS: 'info@thetechhut.co' });
const call = async (env, path, body, origin = SITE) => {
  const r = await worker.fetch(new Request('https://api.test' + path, { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', 'CF-Connecting-IP': '1.1.1.1' }, body: JSON.stringify(body) }), env);
  return { status: r.status, body: await r.json() };
};
async function signIn(env, email) {
  mails = [];
  const r = await call(env, '/partner/login', { board: 'gmc', email });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  if (!mails.length) return null;
  const link = mails[0].htmlContent.match(/gomycodecasestudy\/admin\/#login=([A-Za-z0-9._-]+)/)[1];
  return { link, session: (await call(env, '/partner/session', { board: 'gmc', t: link })).body.session };
}

console.log('partner dashboards');
await t('the partner team and our admins get a branded link; anyone else gets the same answer and no email', async () => {
  const env = mkEnv();
  const a = await signIn(env, 'John@GOMYCODE.co');
  assert.ok(a && a.session, 'partner gets a session');
  assert.match(mails[0].subject, /GOMYCODE graduate board/);
  assert.ok(await signIn(env, 'info@thetechhut.co'), 'our admin too');
  assert.equal(await signIn(env, 'someone@example.com'), null, 'no email to strangers');
});
await t('a link works once', async () => {
  const env = mkEnv();
  const a = await signIn(env, 'careers@gomycode.co');
  const again = await call(env, '/partner/session', { board: 'gmc', t: a.link });
  assert.equal(again.status, 400);
});
await t('a partner session reads its own board only; site sessions and forged boards are refused', async () => {
  const env = mkEnv();
  const { session } = await signIn(env, 'john@gomycode.co');
  // a GOMYCODE hit and one on our board
  const hit = (ev) => worker.fetch(new Request('https://api.test/jobs/hit', { method: 'POST', headers: { Origin: SITE, 'User-Agent': 'Mozilla/5.0 Chrome', 'CF-Connecting-IP': '9.9.9.9' }, body: JSON.stringify(ev) }), env);
  await hit({ b: 'gmc', t: 'view', p: 'board' }); await hit({ t: 'view', p: 'board' }); await hit({ t: 'view', p: 'role', r: { s: 'x', c: 'A', n: 'B' } });
  const r = await call(env, '/partner/stats', { board: 'gmc', session, days: 7 });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.partner, 'GOMYCODE'); assert.equal(r.body.days, 7);
  assert.equal(r.body.totals.views, 1, 'only the GOMYCODE board view');
  const siteSession = await sign({ k: 'as', e: 'info@thetechhut.co', x: Date.now() + 864e5 }, SECRET);
  assert.equal((await call(env, '/partner/stats', { board: 'gmc', session: siteSession })).status, 401);
  const otherBoard = await sign({ k: 'ps', b: 'xyz', e: 'john@gomycode.co', x: Date.now() + 864e5 }, SECRET);
  assert.equal((await call(env, '/partner/stats', { board: 'gmc', session: otherBoard })).status, 401);
  assert.equal((await call(env, '/partner/stats', { board: 'tth', session })).status, 400, 'our own board is not a partner board');
  assert.equal((await call(env, '/partner/stats', { board: 'gmc', session }, 'https://evil.example')).status, 403);
});
await t('removing someone from GMC_ADMINS locks them out at once', async () => {
  const env = mkEnv();
  const { session } = await signIn(env, 'careers@gomycode.co');
  env.GMC_ADMINS = 'john@gomycode.co';
  assert.equal((await call(env, '/partner/stats', { board: 'gmc', session })).status, 401);
});
console.log('\n' + pass + ' passed, ' + fail + ' failed');
if (fail) process.exit(1);
