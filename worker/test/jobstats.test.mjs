/**
 * Tests for the jobs board stats (src/jobstats.js): visits and rough unique
 * visitors with a daily salt, apply clicks, searches, filters and sources,
 * bots and other sites ignored, and old data deleted.   npm test
 */
import worker, { JobStats } from '../src/index.js';
import { sourceOf, dayOf, KEEP_DAYS } from '../src/jobstats.js';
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
  const storage = fakeStorage();
  const obj = new JobStats({ storage });
  const ns = { idFromName: (n) => n, get: () => ({ fetch: (u, init) => obj.fetch(new Request(u, init)) }) };
  return { env: { JOB_STATS: ns }, obj, storage };
}
const SITE = 'https://thetechhut.co';
const UA = 'Mozilla/5.0 (Linux; Android 14) Chrome/131 Mobile';
async function hit(env, ev, { ip = '41.90.1.1', ua = UA, origin = SITE } = {}) {
  const r = await worker.fetch(new Request('https://api.test/jobs/hit', { method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'text/plain;charset=UTF-8', 'CF-Connecting-IP': ip, 'User-Agent': ua }, body: JSON.stringify(ev) }), env);
  assert.equal(r.status, 204);
}
const ROLE = { s: 'data-analyst-safaricom-ab12', c: 'Safaricom', n: 'Data Analyst' };

console.log('jobs board stats');
await t('a view counts once per page and once per visitor a day; the IP address is not stored', async () => {
  const { env, obj, storage } = setup();
  await hit(env, { t: 'view', p: 'board' });
  await hit(env, { t: 'view', p: 'role', r: ROLE });
  await hit(env, { t: 'view', p: 'board' }, { ip: '102.0.0.9' });
  const s = await obj.summary(Date.now(), 30);
  assert.equal(s.today.views, 3); assert.equal(s.today.board, 2); assert.equal(s.today.role, 1);
  assert.equal(s.today.uniq, 2);
  assert.deepEqual(s.topViewed[0], { company: 'Safaricom', title: 'Data Analyst', slug: ROLE.s, n: 1 });
  const dump = JSON.stringify([...storage.store]);
  assert.ok(!dump.includes('41.90.1.1') && !dump.includes('102.0.0.9') && !dump.includes('Android'), 'no IP or browser string kept');
});
await t('apply clicks by role and by employer', async () => {
  const { env, obj } = setup();
  await hit(env, { t: 'apply', r: ROLE });
  await hit(env, { t: 'apply', r: ROLE }, { ip: '1.2.3.4' });
  await hit(env, { t: 'apply', r: { s: 'x1', c: 'Safaricom', n: 'Network Engineer' } });
  await hit(env, { t: 'apply', r: { s: 'x2', c: 'Andela', n: 'Backend Engineer' } });
  await hit(env, { t: 'apply', r: { s: 'x3' } });                   // no company or title: ignored
  const s = await obj.summary(Date.now(), 30);
  assert.equal(s.totals.applies, 4);
  assert.deepEqual(s.topApplied[0], { company: 'Safaricom', title: 'Data Analyst', slug: ROLE.s, n: 2 });
  assert.deepEqual(s.employers, [{ company: 'Safaricom', n: 3 }, { company: 'Andela', n: 1 }]);
});
await t('searches (lower-cased, trimmed) and filters by kind', async () => {
  const { env, obj } = setup();
  await hit(env, { t: 'search', q: '  Data   Analyst ' });
  await hit(env, { t: 'search', q: 'data analyst', f: { region: 'Kenya', level: 'intern', days: 0 } });
  await hit(env, { t: 'search', q: 'x', f: { region: 'Kenya', cat: 'Data & AI' } });
  const s = await obj.summary(Date.now(), 30);
  assert.deepEqual(s.searches, [{ q: 'data analyst', n: 2 }]);
  assert.deepEqual(s.filters.region, [{ value: 'Kenya', n: 2 }]);
  assert.deepEqual(s.filters.level, [{ value: 'intern', n: 1 }]);
  assert.deepEqual(s.filters.cat, [{ value: 'Data & AI', n: 1 }]);
  assert.equal(s.filters.days, undefined, '"any time" is not a filter');
});
await t('sources: utm tags first, then the referring site; moves inside our site are not a source', async () => {
  const { env, obj } = setup();
  await hit(env, { t: 'view', p: 'role', r: ROLE, src: { s: 'whatsapp', m: 'autopost', c: 'job_broadcast' } });
  await hit(env, { t: 'view', p: 'board', ref: 'www.google.com' });
  await hit(env, { t: 'view', p: 'board', ref: 'thetechhut.co' });
  await hit(env, { t: 'view', p: 'board' });
  const s = await obj.summary(Date.now(), 30);
  const by = Object.fromEntries(s.sources.map((x) => [x.source, x.n]));
  assert.deepEqual(by, { whatsapp: 1, google: 1, direct: 1 });
  assert.deepEqual(s.campaigns, [{ campaign: 'job_broadcast', n: 1 }]);
  assert.equal(sourceOf(null, 'l.facebook.com'), 'facebook');
  assert.equal(sourceOf(null, 't.co'), 'x');
  assert.equal(sourceOf({ s: 'WA' }, ''), 'whatsapp');
  assert.equal(sourceOf({ s: 'Daily Savannah' }, ''), 'dailysavannah');
});
await t('bots, other sites and junk are ignored, and the page always gets 204', async () => {
  const { env, obj } = setup();
  await hit(env, { t: 'view', p: 'board' }, { ua: 'Mozilla/5.0 (compatible; Googlebot/2.1)' });
  await hit(env, { t: 'view', p: 'board' }, { origin: 'https://evil.example' });
  await hit(env, { t: 'nonsense' });
  const r = await worker.fetch(new Request('https://api.test/jobs/hit', { method: 'POST', headers: { Origin: SITE, 'User-Agent': UA }, body: 'not json' }), env);
  assert.equal(r.status, 204);
  const s = await obj.summary(Date.now(), 30);
  assert.equal(s.today.views, 0);
});
await t('one visitor cannot pump the numbers past 300 events a day', async () => {
  const { obj } = setup();
  for (let i = 0; i < 320; i++) await obj.hit({ t: 'apply', r: ROLE }, '9.9.9.9', UA, Date.now());
  const s = await obj.summary(Date.now(), 30);
  assert.equal(s.totals.applies, 300);
});
await t('a new day: new salt, yesterday\'s visitor hashes deleted, day records kept; very old ones deleted', async () => {
  const { obj, storage } = setup();
  const now = Date.now();
  await storage.put('d:' + dayOf(now - (KEEP_DAYS + 5) * 864e5), { v: { board: 1, role: 0, hub: 0 }, u: 1, a: {}, r: {}, q: {}, f: {}, s: {}, c: {}, ac: {}, m: {} });
  await obj.hit({ t: 'view', p: 'board' }, '1.1.1.1', UA, now - 864e5);
  const y = dayOf(now - 864e5);
  assert.ok(storage.store.has('u:' + y) && storage.store.has('salt:' + y));
  await obj.hit({ t: 'view', p: 'board' }, '1.1.1.1', UA, now);
  assert.ok(!storage.store.has('u:' + y) && !storage.store.has('salt:' + y), 'yesterday\'s hashes and salt are gone');
  assert.ok(storage.store.has('d:' + y), 'yesterday\'s counts stay');
  assert.ok(![...storage.store.keys()].some((k) => k === 'd:' + dayOf(now - (KEEP_DAYS + 5) * 864e5)), 'past KEEP_DAYS deleted');
  const s = await obj.summary(now, 7);
  assert.equal(s.series.length, 7);
  assert.equal(s.totals.uniq, 2, 'the same person on two days counts on each day');
});
console.log('\n' + pass + ' passed, ' + fail + ' failed');
if (fail) process.exit(1);
