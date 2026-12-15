/**
 * Tests for the blog stats (src/blogstats.js): views and rough unique visitors,
 * reads once per visitor, time on page, clicks, sources, bots and other sites
 * ignored, and only /blog/ paths kept.   npm test
 */
import worker, { BlogStats } from '../src/index.js';
import { cleanPath, kindOf } from '../src/blogstats.js';
import assert from 'node:assert';

let pass = 0, fail = 0;
async function t(name, fn) {
  try { await fn(); console.log('  ok   ' + name); pass++; }
  catch (e) { console.log('  FAIL ' + name + '\n       ' + (e.stack || e.message).split('\n').slice(0, 3).join('\n       ')); fail++; }
}
function fakeStorage(store = new Map()) {
  return {
    store,
    get: async (k) => structuredClone(store.get(k)),
    put: async (k, v) => { store.set(k, structuredClone(v)); },
    delete: async (k) => { for (const x of [].concat(k)) store.delete(x); },
    list: async ({ prefix }) => new Map([...store].filter(([k]) => k.startsWith(prefix)).map(([k, v]) => [k, structuredClone(v)])),
  };
}
function setup() {
  const obj = new BlogStats({ storage: fakeStorage() });
  const ns = { idFromName: (n) => n, get: () => ({ fetch: (u, init) => obj.fetch(new Request(u, init)) }) };
  return { env: { BLOG_STATS: ns }, obj, storage: obj.state.storage };
}
const SITE = 'https://thetechhut.co';
const UA = 'Mozilla/5.0 (Linux; Android 14) Chrome/131 Mobile';
async function hit(env, ev, { ip = '41.90.1.1', ua = UA, origin = SITE } = {}) {
  const r = await worker.fetch(new Request('https://api.test/blog/hit', { method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'text/plain;charset=UTF-8', 'CF-Connecting-IP': ip, 'User-Agent': ua }, body: JSON.stringify(ev) }), env);
  assert.equal(r.status, 204);
}
const A = '/blog/hustler-fund-bridge-loan/', D = '/blog/daily/2026-12-15-kenya-ai-bill-language-consent/';

console.log('blog stats');
await t('paths: only /blog/ pages, cleaned; kinds', async () => {
  assert.equal(cleanPath('/blog/fuliza-how-it-works-charges/index.html?utm_source=x'), '/blog/fuliza-how-it-works-charges/');
  assert.equal(cleanPath('/jobs/'), ''); assert.equal(cleanPath('/blog/<x>/'), ''); assert.equal(cleanPath('https://evil.example/blog/x/'), '');
  assert.equal(kindOf(A), 'article'); assert.equal(kindOf(D), 'daily'); assert.equal(kindOf('/blog/reading/2026-12-02/'), 'reading');
  assert.equal(kindOf('/blog/'), 'index'); assert.equal(kindOf('/blog/daily/'), 'index');
});
await t('views, visitors and titles; the IP address and browser string are not stored', async () => {
  const { env, obj, storage } = setup();
  await hit(env, { t: 'view', p: A, n: 'Hustler Fund Bridge Loan | The Tech Hut', ref: 'www.google.com' });
  await hit(env, { t: 'view', p: D, n: 'Kenya readies AI Bill' });
  await hit(env, { t: 'view', p: A, src: { s: 'whatsapp', m: 'channel', c: 'dec-blast' } }, { ip: '102.0.0.9' });
  const s = await obj.summary(Date.now(), 30);
  assert.equal(s.today.views, 3); assert.equal(s.today.uniq, 2);
  assert.equal(s.kinds.article, 2); assert.equal(s.kinds.daily, 1);
  assert.deepEqual(s.pages[0], { path: A, kind: 'article', title: 'Hustler Fund Bridge Loan', views: 2, reads: 0, avgSec: 0, clicks: 0 });
  assert.deepEqual(s.sources.map((x) => x.source).sort(), ['direct', 'google', 'whatsapp']);
  assert.deepEqual(s.campaigns, [{ campaign: 'dec-blast', n: 1 }]);
  const dump = JSON.stringify([...storage.store]);
  assert.ok(!dump.includes('41.90.1.1') && !dump.includes('102.0.0.9') && !dump.includes('Android'));
});
await t('a read counts once per visitor and page a day; time and clicks add up', async () => {
  const { env, obj } = setup();
  await hit(env, { t: 'view', p: A });
  await hit(env, { t: 'read', p: A }); await hit(env, { t: 'read', p: A });
  await hit(env, { t: 'time', p: A, s: 120 }); await hit(env, { t: 'time', p: A, s: 60 }, { ip: '102.0.0.9' });
  await hit(env, { t: 'time', p: A, s: 99999 }, { ip: '102.0.0.10' });          // capped at 30 minutes
  await hit(env, { t: 'click', p: A, to: 'whatsapp' }); await hit(env, { t: 'click', p: A, to: 'nonsense' });
  const s = await obj.summary(Date.now(), 7);
  const pg = s.pages.find((x) => x.path === A);
  assert.equal(pg.reads, 1); assert.equal(pg.avgSec, Math.round((120 + 60 + 1800) / 3)); assert.equal(pg.clicks, 1);
  assert.deepEqual(s.clicks, [{ to: 'whatsapp', n: 1 }]); assert.equal(s.totals.reads, 1);
});
await t('bots, other sites and non-blog paths are ignored', async () => {
  const { env, obj } = setup();
  await hit(env, { t: 'view', p: A }, { ua: 'Googlebot/2.1' });
  await hit(env, { t: 'view', p: A }, { origin: 'https://evil.example' });
  await hit(env, { t: 'view', p: '/admin/' });
  await hit(env, { t: 'view', p: A });
  const s = await obj.summary(Date.now(), 30);
  assert.equal(s.totals.views, 1);
});
await t('admin route needs a session', async () => {
  const { env } = setup();
  const r = await worker.fetch(new Request('https://api.test/admin/blog', { method: 'POST', headers: { Origin: SITE, 'Content-Type': 'application/json' }, body: '{}' }), env);
  assert.ok([401, 503].includes(r.status));
});
console.log(pass + ' passed, ' + fail + ' failed');
if (fail) process.exit(1);
