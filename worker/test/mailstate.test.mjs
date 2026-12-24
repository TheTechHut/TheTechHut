/**
 * While Brevo is down, sign-in is Google only; email comes back by itself (src/mailstate.js).   npm test
 */
import worker, { Market, PayGuard } from '../src/index.js';
import { HOLD, CHECK_EVERY } from '../src/mailstate.js';
import { _resetJwksCache } from '../src/games.js';
import assert from 'node:assert';

let pass = 0, fail = 0;
async function t(name, fn) {
  try { await fn(); console.log('  ok   ' + name); pass++; } catch (e) { console.log('  FAIL ' + name + '\n       ' + (e.stack || e.message).split('\n').slice(0, 4).join('\n       ')); fail++; }
}
function ns(Cls) {
  const store = new Map();
  const storage = { get: async (k) => structuredClone(store.get(k)),
    put: async (k, v) => { if (typeof k === 'object') for (const [a, b] of Object.entries(k)) store.set(a, structuredClone(b)); else store.set(k, structuredClone(v)); },
    delete: async (k) => { for (const x of [].concat(k)) store.delete(x); },
    list: async ({ prefix }) => new Map([...store].filter(([k]) => k.startsWith(prefix))) };
  const obj = new Cls({ storage });
  return { idFromName: (n) => n, get: () => ({ fetch: (u, init) => obj.fetch(new Request(u, init)) }) };
}
let clock = Date.UTC(2026, 11, 24, 7, 0, 0); Date.now = () => clock;
const SITE = 'https://thetechhut.co', CLIENT = 'client-1.apps.googleusercontent.com';
const keys = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const jwk = { ...(await crypto.subtle.exportKey('jwk', keys.publicKey)), kid: 'k1' };
const b64 = (x) => Buffer.from(x).toString('base64url');
async function google(claims) {
  const body = b64(JSON.stringify({ alg: 'RS256', kid: 'k1' })) + '.' + b64(JSON.stringify({ iss: 'https://accounts.google.com', aud: CLIENT, exp: clock / 1000 + 600, email_verified: true, ...claims }));
  return body + '.' + b64(new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', keys.privateKey, new TextEncoder().encode(body))));
}
let send = 201, account = 200, mails = [], checks = 0;      // what Brevo answers; 0 = no answer
globalThis.fetch = async (u, init = {}) => {
  u = String(u);
  if (u === 'https://api.brevo.com/v3/account') { checks++; if (!account) throw new Error('timeout'); return new Response('{}', { status: account }); }
  if (u === 'https://api.brevo.com/v3/smtp/email') { if (!send) throw new Error('timeout'); if (send < 300) mails.push(JSON.parse(init.body)); return new Response('{}', { status: send }); }
  if (u.startsWith('https://cloudflare-dns.com')) return Response.json({ Status: 0, Answer: [{ type: 15, data: '10 mx.' }] });
  if (u.includes('oauth2/v3/certs')) return Response.json({ keys: [jwk] });
  throw new Error('unexpected fetch ' + u);
};
_resetJwksCache();
const env = (x) => { send = 201; account = 200; mails = []; checks = 0; return { MARKET: ns(Market), PAY_GUARD: ns(PayGuard), MARKET_SECRET: 'test-secret-0123456789', GOOGLE_CLIENT_ID: CLIENT, BREVO_API_KEY: 'k', BREVO_SENDER_EMAIL: 'hi@thetechhut.co', ...x }; };
async function call(e, path, body = {}) {
  const r = await worker.fetch(new Request('https://api.test' + path, { method: 'POST', headers: { Origin: SITE, 'Content-Type': 'application/json', 'CF-Connecting-IP': '1.1.1.' + (pass + fail) }, body: JSON.stringify(body) }), e);
  return { status: r.status, body: await r.json() };
}
const ways = async (e) => (await call(e, '/account/ways')).body;

await t('Brevo up: both ways in, one check a minute however many people ask', async () => {
  const e = env();
  for (let i = 0; i < 5; i++) assert.deepEqual(await ways(e), { email: true, google: true });
  assert.equal(checks, 1); clock += CHECK_EVERY; await ways(e); assert.equal(checks, 2);
});
for (const [name, status] of [['no answer', 0], ['HTTP 522', 522], ['HTTP 403', 403]]) {
  await t('Brevo down (' + name + '): email is refused on both sign-ins, without trying to send', async () => {
    const e = env(); account = status;
    assert.deepEqual(await ways(e), { email: false, google: true });
    for (const path of ['/account/login', '/market/login']) {
      const r = await call(e, path, { email: 'a@example.com' });
      assert.equal(r.status, 503); assert.equal(r.body.emailDown, true); assert.match(r.body.error, /Google/);
    }
    assert.equal(mails.length, 0);
  });
}
await t('Google still signs people up and in while Brevo is down', async () => {
  const e = env(); account = 0; send = 0;
  const a = await call(e, '/account/google', { credential: await google({ sub: '1', email: 'new@gmail.com' }) });
  assert.equal(a.status, 200); assert.ok(a.body.session);
  const b = await call(e, '/account/google', { credential: await google({ sub: '1', email: 'new@gmail.com' }) });
  assert.equal(b.body.user.id, a.body.user.id);
});
await t('a Google account on another address is not let in unchecked, and is told why', async () => {
  const e = env(); account = 0;
  const r = await call(e, '/account/google', { credential: await google({ sub: '2', email: 'me@yahoo.com' }) });
  assert.equal(r.status, 503); assert.match(r.body.error, /Gmail or Google Workspace/); assert.ok(!r.body.session);
});
await t('a failed email closes email sign-in even if Brevo says it is fine; it reopens by itself', async () => {
  const e = env(); send = 500;
  assert.equal((await call(e, '/account/login', { email: 'b@example.com' })).body.emailDown, true);
  assert.equal((await ways(e)).email, false);
  send = 201; clock += HOLD;
  assert.equal((await ways(e)).email, true);
  assert.equal((await call(e, '/account/login', { email: 'b@example.com' })).status, 200); assert.equal(mails.length, 1);
});
await t('back up: open again within a minute of Brevo answering', async () => {
  const e = env(); account = 0; assert.equal((await ways(e)).email, false);
  account = 200; clock += CHECK_EVERY; assert.equal((await ways(e)).email, true);
});
await t('one address Brevo refuses (400) does not close email for everyone', async () => {
  const e = env(); send = 400; await call(e, '/account/login', { email: 'c@example.com' }); assert.equal((await ways(e)).email, true);
});
await t('email is never hidden when it is the only way in, or when the check itself is missing', async () => {
  const e = env({ GOOGLE_CLIENT_ID: '' }); account = 0; assert.equal((await ways(e)).email, true);
  const f = env({ PAY_GUARD: undefined }); account = 0; assert.equal((await ways(f)).email, true);
});
console.log('\n' + pass + ' passed, ' + fail + ' failed');
if (fail) process.exit(1);
