/**
 * Tests for the site-wide account (src/account.js): links and Google open the same account,
 * profile and saved jobs, the leaderboard moving with the person, the daily email, and
 * downloading and deleting everything.   npm test
 */
import worker, { Market, GameStats } from '../src/index.js';
import { safeNext, safeView, cleanKeep, cleanProfile, runAlerts, runWelcomes, accountWelcome, arcadeId } from '../src/account.js';
import { sign } from '../src/market.js';
import { _resetJwksCache, hmac, googlePid } from '../src/games.js';
import M from '../../assets/js/match.js';
import assert from 'node:assert';

let pass = 0, fail = 0;
async function t(name, fn) {
  try { await fn(); console.log('  ok   ' + name); pass++; }
  catch (e) { console.log('  FAIL ' + name + '\n       ' + (e.stack || e.message).split('\n').slice(0, 4).join('\n       ')); fail++; }
}
function fakeStorage(store = new Map()) {
  return { store,
    get: async (k) => structuredClone(store.get(k)),
    put: async (k, v) => { if (typeof k === 'object') for (const [a, b] of Object.entries(k)) store.set(a, structuredClone(b)); else store.set(k, structuredClone(v)); },
    delete: async (k) => { for (const x of [].concat(k)) store.delete(x); },
    list: async ({ prefix, end }) => new Map([...store].filter(([k]) => k.startsWith(prefix) && (!end || k < end)).map(([k, v]) => [k, structuredClone(v)])),
    setAlarm: () => {} };
}
function ns(Cls) {
  const storage = fakeStorage(), obj = new Cls({ storage });
  return { store: storage.store, idFromName: (n) => n, get: () => ({ fetch: (u, init) => obj.fetch(new Request(u, init)) }) };
}
let clock = Date.UTC(2026, 11, 23, 7, 0, 0); Date.now = () => clock;
const SITE = 'https://thetechhut.co', CLIENT = 'client-1.apps.googleusercontent.com';
const keys = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const jwk = { ...(await crypto.subtle.exportKey('jwk', keys.publicKey)), kid: 'k1' };
const b64 = (x) => Buffer.from(x).toString('base64url');
async function google(claims) {
  const body = b64(JSON.stringify({ alg: 'RS256', kid: 'k1' })) + '.' + b64(JSON.stringify({ iss: 'https://accounts.google.com', aud: CLIENT, exp: clock / 1000 + 600, email_verified: true, ...claims }));
  return body + '.' + b64(new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', keys.privateKey, new TextEncoder().encode(body))));
}
let contact = null, lists = [];          // the member's contact in Brevo, and what we asked Brevo to change
let mails = [], jobsNew = null, board = null, brevoDown = false;
globalThis.fetch = async (u, init = {}) => {
  u = String(u);
  if (u.startsWith('https://api.brevo.com/v3/contacts')) {
    if (brevoDown) return new Response('{}', { status: 500 });
    if (init.method === 'GET') return contact ? Response.json(contact) : new Response('{"code":"document_not_found"}', { status: 404 });
    const b = JSON.parse(init.body); lists.push({ u: u.slice(24), ...b });
    if (u.endsWith('/contacts')) contact = { emailBlacklisted: false, listIds: [...new Set([...((contact || {}).listIds || []), ...b.listIds])] };
    else if (u.endsWith('/remove')) contact.listIds = contact.listIds.filter((x) => String(x) !== u.split('/').at(-3));
    return new Response(null, { status: 204 });
  }
  if (u.startsWith('https://api.brevo.com')) { if (brevoDown) return new Response('{}', { status: 500 }); mails.push(JSON.parse(init.body)); return new Response('{}', { status: 201 }); }
  if (u.startsWith('https://cloudflare-dns.com')) return Response.json({ Status: 0, Answer: [{ type: 15, data: '10 mx.' }] });
  if (u.includes('oauth2/v3/certs')) return Response.json({ keys: [jwk] });
  if (u.startsWith(SITE + '/data/jobs-new.json')) return jobsNew ? Response.json(jobsNew) : new Response('', { status: 404 });
  if (u === SITE + '/data/jobs-board.json') return board ? Response.json(board) : new Response('', { status: 500 });
  throw new Error('unexpected fetch ' + u);
};
_resetJwksCache();
const env = () => ({ MARKET: ns(Market), GAME_STATS: ns(GameStats), MARKET_SECRET: 'test-secret-0123456789', GAMES_SECRET: 'games-secret', GOOGLE_CLIENT_ID: CLIENT, BREVO_API_KEY: 'k', BREVO_SENDER_EMAIL: 'hi@thetechhut.co' });
async function call(e, path, body, origin = SITE) {
  const r = await worker.fetch(new Request('https://api.test' + path, { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', 'CF-Connecting-IP': '1.1.1.1' }, body: JSON.stringify(body) }), e);
  return { status: r.status, body: await r.json() };
}
const token = () => mails.filter((m) => /[#&]signin=/.test(m.htmlContent)).pop().htmlContent.match(/[#&]signin=([A-Za-z0-9._-]+)/)[1];
async function byEmail(e, email, next) {
  const r = await call(e, '/account/login', { email, next }); assert.equal(r.status, 200, JSON.stringify(r.body));
  const s = await call(e, '/account/session', { t: token() }); assert.equal(s.status, 200, JSON.stringify(s.body)); return s.body;
}
const nick = 'n_' + 'a'.repeat(24);
async function play(e, slug, secs, who) {
  const sid = 's'.repeat(20) + slug.slice(0, 4) + 'x';
  for (let i = 0; i <= secs; i += 30) { await call(e, '/games/ping', { sid, slug, ...who }); clock += 30000; }
}

console.log('signing in');
await t('a link signs in, works once, and returns to the page they were on', async () => {
  const e = env(); mails = [];
  const a = await byEmail(e, 'Jane@Example.com', '/jobs/');
  assert.equal(a.user.email, 'jane@example.com');
  assert.ok(mails[0].htmlContent.includes(SITE + '/jobs/#signin='));
  assert.equal((await call(e, '/account/session', { t: token() })).status, 400);
  assert.ok(mails.some((m) => /^Karibu, .+\. Your Tech Hut account is ready$/.test(m.subject)));
});
await t('a marketplace member keeps the same account, and their old session works everywhere', async () => {
  const e = env(); mails = [];
  await call(e, '/market/login', { email: 'old@example.com' });
  const s = (await call(e, '/market/session', { t: mails[0].htmlContent.match(/#login=([A-Za-z0-9._-]+)/)[1] })).body;
  assert.equal((await call(e, '/account/me', { session: s.session })).body.user.id, s.user.id);
  const again = await byEmail(e, 'old@example.com');
  assert.equal(again.user.id, s.user.id);
  assert.equal((await call(e, '/market/me', { session: again.session })).status, 200);
});
await t('Google with a Gmail address opens the same account as the email link', async () => {
  const e = env();
  const a = await byEmail(e, 'jane@gmail.com');
  const g = await call(e, '/account/google', { credential: await google({ sub: '11', email: 'Jane@gmail.com' }) });
  assert.equal(g.status, 200); assert.equal(g.body.user.id, a.user.id);
});
await t('Google with another address must be confirmed by email once, then works alone', async () => {
  const e = env(); mails = [];
  const victim = await byEmail(e, 'jane@company.co.ke');
  const cred = await google({ sub: '22', email: 'jane@company.co.ke' });
  const g = await call(e, '/account/google', { credential: cred, next: '/games/' });
  assert.equal(g.body.check, true); assert.ok(!g.body.session, 'no session without the email');
  const s = await call(e, '/account/session', { t: token() });
  assert.equal(s.body.user.id, victim.user.id);
  assert.equal((await call(e, '/account/google', { credential: cred })).body.user.id, victim.user.id);
});
await t('a Workspace address needs a matching domain claim', async () => {
  const e = env();
  assert.ok((await call(e, '/account/google', { credential: await google({ sub: '1', email: 'a@acme.co', hd: 'acme.co' }) })).body.session);
  assert.equal((await call(e, '/account/google', { credential: await google({ sub: '2', email: 'b@acme.co', hd: 'other.co' }) })).body.check, true);
});
await t('forged, expired, unverified and wrong-app Google tokens are refused', async () => {
  const e = env(), ok = { sub: '1', email: 'a@gmail.com' };
  for (const c of [await google({ ...ok, aud: 'someone-else' }), await google({ ...ok, exp: 1 }), await google({ ...ok, email_verified: false }), (await google(ok)).slice(0, -6) + 'AAAAAA', 'x.y.z', ''])
    assert.equal((await call(e, '/account/google', { credential: c })).status, 401);
});
await t('links only ever go to our own public pages', () => {
  for (const good of ['/jobs/', '/games/play/?g=doom', '/prompts/p/abc123/a-b/', '/cv.html', '/']) assert.equal(safeNext(good), good);
  for (const bad of ['//evil.com', 'https://evil.com', '/\\evil.com', '/../x', '/jobs/?x=1', '/a"b', '/admin/', '/partner/x', '/jobs/#x', null, '/' + 'a'.repeat(300)]) assert.equal(safeNext(bad), '/account/', String(bad));
});
await t('other sites, no session, forged and staff sessions get nothing', async () => {
  const e = env(), a = await byEmail(e, 'j@example.com');
  assert.equal((await call(e, '/account/me', { session: a.session }, 'https://evil.com')).status, 403);
  assert.equal((await call(e, '/account/me', {})).status, 401);
  assert.equal((await call(e, '/account/me', { session: a.session.slice(0, -2) + 'zz' })).status, 401);
  assert.equal((await call(e, '/account/me', { session: await sign({ k: 'as', u: a.user.id, x: clock + 1e6 }, e.MARKET_SECRET) })).status, 401);
  assert.equal((await call({ ...e, EVENTS: ns(Market) }, '/admin/overview', { session: a.session })).status, 401, 'a member is not an admin');
});

console.log('what a guest chose, through the emailed link');
const WANT = { cats: ['Data & AI'], regions: ['Home', 'Remote'], country: 'KE', level: '' };
const BOARD = () => ({ jobs: [{ id: 'a1', title: 'Data Analyst', company: 'Safaricom', location: 'Nairobi', page: 'data-analyst-safaricom', url: 'https://x.co/a1' }, { id: 7, title: 'Data Engineer', company: 'Tala', url: 'https://x.co/7' }] });
async function linked(e, email, more) {
  mails = []; assert.equal((await call(e, '/account/login', { email, next: '/jobs/', ...more })).status, 200);
  const mail = mails[0], s = await call(e, '/account/session', { t: token() }); assert.equal(s.status, 200, JSON.stringify(s.body));
  return { mail, ...s.body, acct: (await call(e, '/account/me', { session: s.body.session })).body };
}
await t('a new member finds their choices, the email they asked for and the saved role, in any browser', async () => {
  const e = env(); board = BOARD();
  const r = await linked(e, 'new@example.com', { view: 'foryou', keep: { profile: WANT, alert: true, jobs: ['a1', '7'] } });
  assert.ok(r.mail.htmlContent.includes(SITE + '/jobs/#foryou&signin=')); assert.ok(!r.mail.htmlContent.includes('Safaricom'));
  assert.ok(r.mail.htmlContent.includes('turns on an email when a new Data &amp; AI role opens in Kenya') && r.mail.textContent.includes('Data & AI role opens in Kenya'));
  assert.equal(r.fresh, true); assert.deepEqual(r.kept, { choices: true, alert: true, jobs: 2, title: 'Data Analyst' });
  assert.deepEqual([r.acct.profile.cats, r.acct.profile.regions, r.acct.profile.country, r.acct.profile.alert], [['Data & AI'], ['Home', 'Remote'], 'KE', true]);
  assert.deepEqual(r.acct.saved.map((x) => x.id), ['a1', '7']); assert.equal(r.acct.saved[0].page, 'data-analyst-safaricom');
  assert.ok(![...e.MARKET.store.keys()].some((k) => k.startsWith('k:')), 'deleted once used');
});
await t('no email is turned on, or mentioned, unless they pressed that button', async () => {
  const r = await linked(env(), 'quiet@example.com', { keep: { profile: WANT } });
  assert.equal(r.acct.profile.alert, false); assert.ok(!r.mail.htmlContent.includes('turns on')); assert.deepEqual(r.kept, { choices: true });
  assert.equal((await linked(env(), 'plain@example.com', {})).kept, undefined);
});
await t('choices an account already has are never replaced, and saved roles are added once', async () => {
  const e = env(); board = BOARD();
  const a = await byEmail(e, 'old@example.com'); await call(e, '/account/save', { session: a.session, profile: { cats: ['Design'], level: 'intern' } });
  await call(e, '/account/job', { session: a.session, job: BOARD().jobs[0] }); clock += 1000;
  const r = await linked(e, 'old@example.com', { keep: { profile: WANT, alert: true, jobs: ['a1', '7'] } });
  assert.equal(r.fresh, false); assert.equal(r.kept.had, true); assert.equal(r.kept.noAlert, true);
  assert.deepEqual(r.acct.profile.cats, ['Design']); assert.equal(r.acct.profile.level, 'intern'); assert.equal(r.acct.profile.alert, false);
  assert.deepEqual(r.acct.saved.map((x) => x.id), ['7', 'a1']);
});
await t('someone typing another person\'s address cannot plant text or links: roles come from our own board', async () => {
  const e = env(); board = BOARD();
  assert.equal(cleanKeep({ profile: { cats: ['Buy pills'] }, jobs: [{ id: 'a1', title: 'Pay here', url: 'https://evil.co' }] }), null);
  assert.deepEqual(cleanKeep({ profile: { ...WANT, skills: ['call 0700'], nick: 'x', alert: true }, alert: 'yes' }), { profile: WANT });
  const r = await linked(e, 'v@example.com', { keep: { jobs: ['a1', 'https://evil.co', 'gone'] } });
  assert.deepEqual(r.acct.saved.map((x) => x.id), ['a1']); assert.equal(r.kept.missed, 2);
  board = null; assert.equal((await linked(env(), 'w@example.com', { keep: { jobs: ['a1'] } })).kept.missed, 1, 'the board is down: they still get in, and are told');
});
await t('a link nobody used leaves nothing behind', async () => {
  const e = env(); mails = [];
  await call(e, '/account/login', { email: 'n@example.com', keep: { profile: WANT } });
  const kept = () => [...e.MARKET.store.keys()].filter((k) => k.startsWith('k:')).length; assert.equal(kept(), 1);
  clock += 10 * 60000; await runWelcomes(e, clock); assert.equal(kept(), 1, 'still good for 20 minutes');
  clock += 11 * 60000; await runWelcomes(e, clock); assert.equal(kept(), 0);
});
await t('only a plain section name can follow the page, and only on the page that was asked for', async () => {
  for (const bad of ['signin', 'a b', 'x&signin=1', '<b>', 'A', '', null]) assert.equal(safeView(bad), '');
  assert.equal(safeView('foryou'), 'foryou');
  mails = []; await call(env(), '/account/login', { email: 'n@example.com', next: 'https://evil.com', view: 'foryou' });
  assert.ok(mails[0].htmlContent.includes(SITE + '/account/#signin='));
});
await t('Google says whether the account is new, and a link sent to confirm the address carries the choices', async () => {
  const e = env(); board = BOARD(); const cred = await google({ sub: '5', email: 'g@gmail.com' });
  assert.equal((await call(e, '/account/google', { credential: cred })).body.fresh, true); clock += 1000;
  assert.equal((await call(e, '/account/google', { credential: cred })).body.fresh, false);
  mails = []; assert.equal((await call(e, '/account/google', { credential: await google({ sub: '6', email: 'g@acme.co.ke' }), next: '/jobs/', view: 'foryou', keep: { profile: WANT } })).body.check, true);
  assert.ok(mails[0].htmlContent.includes('/jobs/#foryou&signin=')); assert.equal((await call(e, '/account/session', { t: token() })).body.kept.choices, true);
});
await t('the dashboard gets totals only: who joined, and who saved or applied again on another day', async () => {
  const e = env(); board = BOARD(); const from = clock - 1;
  const a = await linked(e, 'one@example.com', { keep: { jobs: ['a1'] } }), b = await byEmail(e, 'two@example.com');
  const stats = async () => (await e.MARKET.get().fetch('https://m/', { method: 'POST', body: JSON.stringify({ op: 'joinStats', from }) })).json();
  assert.deepEqual(await stats(), { joined: 2, returned: 0 }, 'the role that came with them is not a return');
  clock += 2 * 864e5; await call(e, '/account/job', { session: b.session, job: BOARD().jobs[1] }); assert.deepEqual(await stats(), { joined: 2, returned: 1 });
  clock += 20 * 864e5; await call(e, '/account/job', { session: a.session, job: BOARD().jobs[1] }); assert.deepEqual(await stats(), { joined: 2, returned: 1 }, 'past two weeks');
});

console.log('profile and jobs');
await t('only known choices are kept, and unknown fields are dropped', () => {
  const p = cleanProfile({ cats: ['Design', 'Hacking'], regions: ['Kenya', 'Mars'], level: 'constructor', skills: ' React, react ,<b>x</b>, https://spam.co, Node.js', likes: ['code', 'zz'], payout: 1, sent: [1] });
  assert.deepEqual(p, { cats: ['Design'], country: 'KE', regions: ['Home'], level: '', skills: ['React', 'b x /b', 'Node.js'], likes: ['code'] });
});
await t('saving one part leaves the rest alone', async () => {
  const e = env(), a = await byEmail(e, 'j@example.com');
  await call(e, '/account/save', { session: a.session, profile: { cats: ['Design'], alert: true } });
  const r = await call(e, '/account/save', { session: a.session, profile: { likes: ['code'] }, name: 'Jane W' });
  assert.deepEqual(r.body.profile.cats, ['Design']); assert.equal(r.body.profile.alert, true); assert.equal(r.body.user.name, 'Jane W');
  assert.equal((await call(e, '/account/save', { session: a.session, name: '<x>' })).status, 400);
});
await t('jobs are saved once, newest first, and only with a safe link', async () => {
  const e = env(), a = await byEmail(e, 'j@example.com'), J = (id) => ({ id, title: 'Dev ' + id, url: 'https://x.co/' + id });
  for (const id of ['1', '2', '1']) await call(e, '/account/job', { session: a.session, job: J(id) });
  assert.deepEqual((await call(e, '/account/me', { session: a.session })).body.saved.map((x) => x.id), ['1', '2']);
  assert.equal((await call(e, '/account/job', { session: a.session, job: { id: '3', title: 'x', url: 'javascript:alert(1)' } })).status, 400);
  assert.equal((await call(e, '/account/job', { session: a.session, job: J('1'), on: false })).body.saved.length, 1);
});
await t('matching respects place and level, and whole words', () => {
  const j = { title: 'Senior Java Engineer', cats: ['Software Engineering'], region: 'Kenya', date: '2026-12-22' };
  assert.ok(M.job({ skills: ['Java'] }, j, clock)); assert.equal(M.job({ skills: ['JavaScript'] }, j, clock), null); assert.equal(M.job({ skills: ['Go'] }, { ...j, title: 'Google engineer' }), null);
  assert.ok(M.job({ skills: ['Node.js'] }, { ...j, title: 'Dev (Node.js)' })); assert.ok(M.job({ skills: ['C++'] }, { ...j, title: 'C++ dev' }));
  assert.equal(M.job({ cats: ['Software Engineering'], regions: ['Remote'] }, j), null); assert.equal(M.job({ cats: ['Design'] }, j), null);
  assert.equal(M.job({ cats: ['Software Engineering'], level: 'intern' }, j), null); assert.ok(M.job({ level: 'intern' }, { ...j, stage: 'intern' }));
  assert.equal(M.job({}, j), null, 'no preferences, no matches');
});

console.log('games');
await t('the dashboard gets play time and prompts only when it asks, without prompt text', async () => {
  const e = env(), a = await byEmail(e, 'j@example.com'), other = await byEmail(e, 'k@example.com');
  const who = (await call(e, '/account/save', { session: a.session, profile: { nick: 'Dash B' } })).body.arcade;
  await play(e, 'doom', 60, who);
  await call(e, '/market/save', { session: a.session, title: 'My free prompt here', desc: 'It does something useful for you.', cat: 'other', model: 'any', preview: '', body: 'SECRET body that is long enough to be accepted.', price: 0 });
  const lite = (await call(e, '/account/me', { session: a.session })).body; assert.ok(!('games' in lite) && !('prompts' in lite));
  const full = (await call(e, '/account/me', { session: a.session, full: true })).body;
  assert.equal(full.games.secs, 60); assert.equal(full.prompts.mine.length, 1); assert.ok(!JSON.stringify(full).includes('SECRET'));
  const theirs = (await call(e, '/account/me', { session: other.session, full: true })).body; assert.equal(theirs.games, null); assert.equal(theirs.prompts.mine.length, 0);
});
await t('nobody is on the boards until they choose a name', async () => {
  const e = env(), a = await byEmail(e, 'j@example.com');
  assert.equal((await call(e, '/account/me', { session: a.session })).body.arcade, null);
  assert.equal((await call(e, '/account/save', { session: a.session, profile: { nick: 'admin' } })).status, 400);
  const r = await call(e, '/account/save', { session: a.session, profile: { nick: 'Wanjiku254' } });
  const who = r.body.arcade; assert.match(who.pid, /^a_/); assert.ok(!who.pid.includes(a.user.id));
  await play(e, 'doom', 120, who);
  const p = await call(e, '/games/ping', { sid: 'z'.repeat(20), ...who }); assert.equal(p.body.me.secs, 120); assert.equal(p.body.me.verified, true);
  assert.equal((await call(e, '/games/ping', { sid: 'z'.repeat(20), pid: who.pid, sig: 'no', name: 'Fake' })).body.badId, true, 'the id alone is not enough');
});
await t('play time from a nickname moves into the account, once', async () => {
  const e = env(), a = await byEmail(e, 'j@example.com');
  await play(e, 'doom', 120, { pid: nick, name: 'Speedy' });
  const r = await call(e, '/account/arcade', { session: a.session, pid: nick });
  assert.equal(r.body.profile.nick, 'Speedy');
  await play(e, 'tetris', 60, r.body.arcade);
  const all = [...e.GAME_STATS.store.keys()].filter((k) => k.includes(nick)); assert.deepEqual(all, [], 'the old player is gone');
  const me = (await call(e, '/games/ping', { sid: 'z'.repeat(20), ...r.body.arcade })).body.me;
  assert.equal(me.secs, 180); assert.equal(me.all.secs, 180); assert.equal(me.games, 2); assert.equal(me.best, 120);
  await call(e, '/account/arcade', { session: a.session, pid: nick });
  assert.equal((await call(e, '/games/ping', { sid: 'z'.repeat(20), ...r.body.arcade })).body.me.all.secs, 180);
});
await t('nobody can take a Google player or another account', async () => {
  const e = env(), a = await byEmail(e, 'j@example.com');
  assert.equal((await call(e, '/account/arcade', { session: a.session, pid: 'g_' + 'b'.repeat(22), sig: 'guess' })).status, 400);
  assert.equal((await call(e, '/account/arcade', { session: a.session, pid: (await arcadeId(e, 'someone')).pid })).status, 400);
});
await t('the old arcade Google player follows the person when they sign in with Google', async () => {
  const e = env(), pid = await googlePid(e, '77');
  await play(e, 'doom', 90, { pid, sig: await hmac(e.GAMES_SECRET, pid), name: 'OldTimer' });
  const g = await call(e, '/account/google', { credential: await google({ sub: '77', email: 'p@gmail.com' }) });
  const me = (await call(e, '/account/me', { session: g.body.session })).body;
  assert.equal(me.profile.nick, 'OldTimer');
  assert.equal((await call(e, '/games/ping', { sid: 'z'.repeat(20), ...me.arcade })).body.me.all.secs, 90);
});
await t('leaving the leaderboard deletes the play records', async () => {
  const e = env(), a = await byEmail(e, 'j@example.com');
  const who = (await call(e, '/account/save', { session: a.session, profile: { nick: 'Ann B' } })).body.arcade;
  await play(e, 'doom', 60, who);
  await call(e, '/account/save', { session: a.session, profile: { nick: '' } });
  assert.deepEqual([...e.GAME_STATS.store.keys()].filter((k) => k.includes(who.pid)), []);
});
await t('games to try skip what they have played and what a phone cannot run', () => {
  const L = [{ slug: 'a', cat: 'code', phone: false }, { slug: 'b', cat: 'code', phone: true }, { slug: 'c', cat: 'io', phone: true }, { slug: 'd', cat: 'puzzle', phone: true }];
  assert.deepEqual(M.games(L, { likes: ['code'], played: ['c'], phone: true }, 4).map((x) => x.game.slug), ['b']);
  assert.deepEqual(M.games(L, {}, 4), []);
});

console.log('daily matches');
const NEW = () => ({ updated: new Date(clock).toISOString(), jobs: [
  { id: 'k1', title: 'React Developer', company: 'Acme', location: 'Nairobi', cats: ['Software Engineering'], region: 'Kenya', date: '2026-12-23', page: 'react-acme' },
  { id: 'r1', title: 'Remote React Developer', cats: ['Software Engineering'], region: 'Remote', date: '2026-12-23', url: 'https://x.co/1' },
  { id: 'd1', title: 'Designer', cats: ['Design'], region: 'Kenya', date: '2026-12-23', url: 'https://x.co/2' }] });
await t('only people who asked are emailed, once a day, never the same role twice, never an empty email', async () => {
  const e = env(); jobsNew = NEW();
  const yes = await byEmail(e, 'yes@example.com'), no = await byEmail(e, 'no@example.com'), none = await byEmail(e, 'none@example.com');
  await call(e, '/account/save', { session: yes.session, profile: { skills: ['React'], alert: true } });
  await call(e, '/account/save', { session: no.session, profile: { skills: ['React'] } });
  await call(e, '/account/save', { session: none.session, profile: { skills: ['Cobol'], alert: true } });
  mails = [];
  const r = await runAlerts(e, clock); assert.equal(r.sent, 1); assert.equal(r.none, 1);
  assert.deepEqual(mails.map((m) => m.to[0].email), ['yes@example.com']);
  assert.ok(mails[0].htmlContent.includes('/jobs/role/react-acme/')); assert.ok(!mails[0].htmlContent.includes('Remote React'), 'remote roles are only counted'); assert.ok(mails[0].htmlContent.includes('1 more remote role'));
  assert.ok(mails[0].headers['List-Unsubscribe-Post']);
  assert.equal((await runAlerts(e, clock)).due, 0);
  clock += 864e5; jobsNew = NEW(); mails = []; await runAlerts(e, clock); assert.equal(mails.length, 0, 'already sent k1');
  const u = mails.length; assert.equal(u, 0);
});
await t('Home means the member\'s own country, and its roles come first', async () => {
  const j = (id, location, region) => ({ id, title: 'React Developer ' + id, company: 'Acme', location, cats: ['Software Engineering'], region, date: '2026-12-23', page: 'p-' + id });
  const L = [j('ke', 'Nairobi', 'Kenya'), j('ng', 'Lagos, Nigeria', 'Rest of Africa'), j('af', 'Africa', 'Rest of Africa'), j('rm', 'Anywhere', 'Remote')], ids = (p) => M.jobs({ skills: ['React'], ...p }, L, clock).map((m) => m.job.id);
  assert.deepEqual(ids({ country: 'NG', regions: ['Home'] }).sort(), ['af', 'ng']); assert.deepEqual(ids({ country: 'NG', regions: ['Home', 'Remote'] }).sort(), ['af', 'ng', 'rm']);
  assert.deepEqual(ids({ country: 'NG', regions: ['Rest of Africa'] }).sort(), ['af', 'ke']); assert.deepEqual(ids({ regions: ['Kenya'] }).sort(), ['af', 'ke']);
  assert.ok(['ng', 'af'].includes(ids({ country: 'NG' })[0]), 'no place chosen: their country leads');
  const e = env(); jobsNew = { updated: new Date(clock).toISOString(), jobs: L.map((x) => ({ ...x })) }; const a = await byEmail(e, 'ada@example.com');
  await call(e, '/account/save', { session: a.session, profile: { country: 'NG', skills: ['React'], alert: true } });
  mails = []; await runAlerts(e, clock); const h = mails[0].htmlContent;
  assert.ok(h.indexOf('p-ng') < h.indexOf('p-ke')); assert.ok(h.includes('1 is in Nigeria, listed first'));
});
await t('an account takes the country it is opened from, once, and never overrules a choice', async () => {
  const e = env(), a = await byEmail(e, 'ama@example.com'), pf = async () => (await call(e, '/account/me', { session: a.session })).body?.profile ?? (await call(e, '/account/me', { session: a.session })).profile;
  const op = (country) => e.MARKET.get(e.MARKET.idFromName('market')).fetch('https://m/', { method: 'POST', body: JSON.stringify({ op: 'acctPlace', uid: a.user.id, country }) });
  await op('GH'); assert.equal((await pf()).country, 'GH'); await op('TZ'); assert.equal((await pf()).country, 'GH');
  await call(e, '/account/save', { session: a.session, profile: { country: '' } }); await op('TZ'); assert.equal((await pf()).country, '');
});
await t('the unsubscribe link stops it, and a failed send is tried again', async () => {
  const e = env(); jobsNew = NEW(); const a = await byEmail(e, 'yes@example.com');
  await call(e, '/account/save', { session: a.session, profile: { skills: ['React'], alert: true } });
  brevoDown = true; assert.equal((await runAlerts(e, clock)).failed, 1); brevoDown = false; mails = [];
  assert.equal((await runAlerts(e, clock)).sent, 1);
  const link = mails[0].textContent.match(/Stop these emails: \S+t=(\S+)/)[1];
  assert.equal((await worker.fetch(new Request('https://api.test/account/unsubscribe?t=' + link), e)).status, 200);
  assert.equal((await call(e, '/account/me', { session: a.session })).body.profile.alert, false);
  assert.equal((await worker.fetch(new Request('https://api.test/account/unsubscribe?t=' + a.session), e)).status, 400, 'a session is not an unsubscribe link');
});
await t('an old or missing roles file sends nothing and uses up nobody\'s day', async () => {
  const e = env(), a = await byEmail(e, 'y@example.com'); await call(e, '/account/save', { session: a.session, profile: { skills: ['React'], alert: true } });
  jobsNew = null; assert.ok((await runAlerts(e, clock)).error); jobsNew = { ...NEW(), updated: '2026-01-01' }; assert.ok((await runAlerts(e, clock)).error);
  jobsNew = NEW(); assert.equal((await runAlerts(e, clock)).sent, 1);
});

console.log('welcome email');
const welcomes = () => mails.filter((m) => m.tags[0] === 'account-welcome');
await t('one welcome per account, with links the dashboard can count, and names made safe', async () => {
  const e = env(); mails = [];
  await call(e, '/account/google', { credential: await google({ sub: 'w1', email: 'new.person@gmail.com' }) });
  await call(e, '/account/google', { credential: await google({ sub: 'w1', email: 'new.person@gmail.com' }) });
  assert.equal(welcomes().length, 1, 'not again on the second sign-in');
  const m = welcomes()[0];
  assert.deepEqual(m.to, [{ email: 'new.person@gmail.com' }]);
  assert.ok(m.htmlContent.includes(SITE + '/jobs/?utm_source=email&utm_medium=email&utm_campaign=welcome'));
  for (const p of ['/account/', '/jobs/', '/cv-pack/', '/hackathons/', '/blog/daily/', '/prompts/', '/games/']) assert.ok(m.htmlContent.includes(SITE + p) && m.textContent.includes(SITE + p), p);
  assert.equal(accountWelcome({ name: '<b>x' }).html.includes('<b>x'), false);
});
await t('if email was down at sign-up, the cron sends it once it is back, and never to old accounts', async () => {
  const e = env(), at = clock; mails = []; brevoDown = true;
  try {
    const r = await call(e, '/account/google', { credential: await google({ sub: 'w2', email: 'late@gmail.com' }) });
    assert.equal(r.status, 200, 'the account opens all the same');
    clock += 11 * 60e3;
    assert.equal((await runWelcomes(e, clock)).sent, 0); assert.equal(welcomes().length, 0);
    brevoDown = false; clock += 3 * 3600e3;
    assert.deepEqual(await runWelcomes(e, clock), { sent: 1, waiting: 0 });
    assert.equal(welcomes()[0].to[0].email, 'late@gmail.com');
    assert.equal((await runWelcomes(e, clock)).sent, 0, 'once only');
    brevoDown = true; await call(e, '/account/google', { credential: await google({ sub: 'w3', email: 'older@gmail.com' }) });
    brevoDown = false; clock += 15 * 86400e3; mails = [];
    assert.equal((await runWelcomes(e, clock)).sent, 0, 'two weeks on, a welcome would only confuse');
  } finally { brevoDown = false; clock = at; }
});

console.log('your data');
await t('the download holds what we keep, without the prompt of the internals', async () => {
  const e = env(), a = await byEmail(e, 'j@example.com');
  await call(e, '/account/save', { session: a.session, profile: { cats: ['Design'], nick: 'Jay J' } });
  const r = (await call(e, '/account/export', { session: a.session })).body;
  assert.equal(r.account.email, 'j@example.com'); assert.deepEqual(r.preferences.cats, ['Design']); assert.deepEqual(r.prompts, []);
});
await t('deleting an account needs the word, removes everything, and ends the session', async () => {
  const e = env();
  const g = (await call(e, '/account/google', { credential: await google({ sub: '9', email: 'bye@gmail.com' }) })).body;
  await call(e, '/account/save', { session: g.session, profile: { nick: 'Bye Bye', skills: ['React'], alert: true } });
  await call(e, '/account/job', { session: g.session, job: { id: '1', title: 'x', page: 'p' } });
  await call(e, '/market/save', { session: g.session, title: 'My free prompt here', desc: 'It does something useful for you.', cat: 'other', model: 'any', preview: '', body: 'A body that is long enough to be accepted by the check.', price: 0 });
  assert.equal((await call(e, '/account/close', { session: g.session })).status, 400);
  assert.equal((await call(e, '/account/close', { session: g.session, confirm: 'DELETE' })).status, 200);
  const left = [...e.MARKET.store.keys()].filter((k) => !k.startsWith('n:')); assert.deepEqual(left, []);
  assert.equal((await call(e, '/account/me', { session: g.session })).status, 401);
});
console.log('newsletters, signed in');
const letterEnv = () => ({ ...env(), BREVO_LIST_ID: '7', BREVO_LIST_ID_DAILY: '8', BREVO_LIST_ID_JOBS: '9', SUBSCRIBE_SECRET: 'a-long-random-test-secret' });
await t('one press joins the list with the account address: no typing, no confirmation email, one welcome', async () => {
  const e = letterEnv(); mails = []; lists = []; contact = null;
  const { session } = await byEmail(e, 'reader@example.com', '/blog/daily/'); mails = [];
  const seen = await call(e, '/account/letters', { session });
  assert.deepEqual(seen.body.letters, { 'cv-pack': false, daily: false, jobs: false });
  const r = await call(e, '/account/letters', { session, set: 'daily', on: true, email: 'someone@else.com' });
  assert.equal(r.status, 200); assert.equal(r.body.letters.daily, true); assert.equal(r.body.letters.jobs, false);
  assert.equal(lists.length, 1); assert.equal(lists[0].email, 'reader@example.com', 'never an address from the request'); assert.deepEqual(lists[0].listIds, [8]);
  assert.equal(mails.length, 1); assert.ok(/You are on the Daily Savannah/.test(mails[0].subject));
  const again = await call(e, '/account/letters', { session, set: 'daily', on: true });
  assert.equal(again.body.already, true); assert.equal(mails.length, 1, 'no second welcome'); assert.equal(lists.length, 1);
});
await t('a list can be left again, and the others stay', async () => {
  const e = letterEnv(); lists = []; contact = null;
  const { session } = await byEmail(e, 'reader@example.com', '/');
  await call(e, '/account/letters', { session, set: 'daily' }); await call(e, '/account/letters', { session, set: 'jobs', role: 'backend' });
  assert.equal(lists[1].attributes.ROLE, 'backend');
  const r = await call(e, '/account/letters', { session, set: 'daily', on: false });
  assert.deepEqual(r.body.letters, { 'cv-pack': false, daily: false, jobs: true });
  assert.deepEqual(contact.listIds, [9]);
});
await t('no session, an unknown list, or Brevo down: nobody is told they are on a list', async () => {
  const e = letterEnv(); contact = null; lists = [];
  assert.equal((await call(e, '/account/letters', { set: 'daily' })).status, 401);
  const { session } = await byEmail(e, 'reader@example.com', '/');
  assert.equal((await call(e, '/account/letters', { session, set: 'toString' })).status, 400);
  brevoDown = true;
  assert.equal((await call(e, '/account/letters', { session })).body.letters, null);
  const r = await call(e, '/account/letters', { session, set: 'daily' }); brevoDown = false;
  assert.equal(r.status, 502); assert.ok(/not answering/.test(r.body.error)); assert.equal(lists.length, 0);
});

console.log('\n' + pass + ' passed, ' + fail + ' failed');
if (fail) process.exit(1);
