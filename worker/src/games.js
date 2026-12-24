/**
 * The games arcade: live counts, visits and play-time leaderboards for
 * thetechhut.co/games/.
 *
 * One Durable Object (GameStats, named "games") holds everything, so every
 * visitor sees the same numbers wherever Cloudflare serves them from.
 *
 *   POST /games/ping   { sid, visit?, slug?, pid?, sig?, name?, claim? } -> { live, visits, me?, guest?, claimed?, nameOk? }
 *   POST /games/leave  { sid }                                   -> { live, visits }
 *   GET  /games/board                                            -> this month's and all-time leaderboards
 *   POST /games/login  { credential }                            -> { pid, sig, name }  (Sign in with Google)
 *   POST /games/forget { pid, sig? }                             -> { ok }               (leave the boards)
 *
 * How play time is counted
 *   The game player page (/games/play/?g=<slug>) pings every 30 seconds while
 *   it is on screen. Each ping adds the time since that tab's last ping for
 *   the same game, capped at 35 seconds, so a tab left in the background or
 *   a closed laptop adds nothing. A player's time is counted once however
 *   many tabs they open, and one IP address can earn time in at most six
 *   tabs at once. Monthly boards reset on the 1st at 00:00 Nairobi time;
 *   all-time boards never reset.
 *
 * Who is on the boards
 *   Nobody, unless they choose to be. A visitor either picks a nickname (a
 *   random player id is kept in their browser) or signs in with Google. For
 *   Google players we keep a scrambled id derived from Google's account id,
 *   never the email or name, and show a tick next to the nickname they chose.
 *
 * Playing first, joining after
 *   Time played without a name is kept for a day under the random tab id
 *   (gt:<tab id>: seconds per game, and when), so that whoever is in that tab
 *   can put it on the boards by joining: their first named ping says claim.
 *   It is the time this object counted itself, it can be claimed once, and the
 *   part that overlaps time the player already has is not counted again.
 *
 * What is stored
 *   Visit total; per game: play time and plays (this month and all time); per
 *   named player: nickname, play time per game, best session and days played,
 *   once per month (pm:<month>:<pid>, kept 12 months) and once all time
 *   (pa:<pid>, kept until the player leaves the boards). Each live tab has a small record (s:<tab id>) that is deleted
 *   75 seconds after its last ping.
 *
 * Everything is written to storage before a request returns. Cloudflare can
 * evict a Durable Object from memory after about ten idle seconds, well inside
 * the 30 seconds between pings, so nothing may live only in memory: a woken
 * object rebuilds its live tabs from the s: records. (The first version
 * batched writes for a minute and kept tabs in memory only; every eviction
 * dropped them, so play time and plays were never recorded.)
 *
 * Bodies are sent as text/plain so the browser skips the CORS preflight.
 */

import { GAME_SLUGS } from './game-slugs.js';

export const LIVE_MS = 75 * 1000;
export const MAX_STEP_MS = 35 * 1000;          // most time one ping can add
const HOUR = 60 * 60 * 1000;
const VISITS_PER_IP_PER_HOUR = 30;
const ACCRUING_TABS_PER_IP = 6;
const MAX_LIVE = 50000;
const TOP_SESSIONS = 10;
export const GUEST_MS = 24 * HOUR;              // how long time played without a name can still be claimed
export const GUEST_MIN = 60;                    // seconds: less than this is not worth offering
const SLUGS = new Set(GAME_SLUGS);
const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;
// New games reach the boards without a Worker redeploy: an unknown slug makes the
// object re-read the site's own game list (at most every 10 minutes) and keep it.
export const GAMES_DATA_URL = 'https://thetechhut.co/assets/js/games-data.js';
const SLUG_REFRESH_MS = 10 * 60 * 1000;

/** Slugs listed in games-data.js. */
export function slugsFromData(js) {
  const out = new Set();
  for (const m of String(js).matchAll(/slug:\s*'([a-z0-9-]+)'/g)) out.add(m[1]);
  return out;
}

/** ISO week in Nairobi time (UTC+3, no daylight saving), e.g. "2026-W44". */
export function weekOf(ms) {
  const d = new Date(ms + 3 * HOUR);
  const day = (d.getUTCDay() + 6) % 7;                 // Monday = 0
  const thu = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day + 3));
  const jan4 = new Date(Date.UTC(thu.getUTCFullYear(), 0, 4));
  const wk = 1 + Math.round(((thu - jan4) / 86400000 - 3 + ((jan4.getUTCDay() + 6) % 7)) / 7);
  return thu.getUTCFullYear() + '-W' + String(wk).padStart(2, '0');
}
/** Calendar month in Nairobi time, e.g. "2026-12": the period of the monthly boards. */
export function monthOf(ms) { return new Date(ms + 3 * HOUR).toISOString().slice(0, 7); }
const dayKey = ms => new Date(ms + 3 * HOUR).toISOString().slice(0, 10);        // "2026-12-06", Nairobi time
const dayOfMonth = ms => new Date(ms + 3 * HOUR).getUTCDate();

// A short list of words that keep a nickname off a public board. Matching is on
// the nickname with spaces, dots and digits removed, so "f.u.c.k" is caught too.
const BLOCKED = ['fuck', 'shit', 'cunt', 'nigg', 'fag', 'rape', 'porn', 'pussy', 'dick', 'bitch', 'whore',
  'slut', 'hitler', 'nazi', 'kuma', 'malaya', 'msenge', 'shoga', 'mavi', 'matako', 'mkundu', 'admin', 'thetechhut'];

export function cleanName(raw) {
  if (typeof raw !== 'string') return null;
  const n = raw.normalize('NFC').replace(/\s+/g, ' ').trim();
  if (n.length < 2 || n.length > 20) return null;
  if (!/^[\p{L}\p{N} _.'-]+$/u.test(n)) return null;
  const flat = n.toLowerCase().replace(/[\s._'\-0-9]/g, '');
  if (!flat || BLOCKED.some(w => flat.includes(w))) return null;
  return n;
}

const r1 = x => Math.round(x * 10) / 10;
function shortHash(str) {                                     // FNV-1a, enough to tell sessions apart
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(36);
}

export class GameStats {
  constructor(state, env) {
    this.state = state;
    this.env = env || null;     // no env (tests): only the built-in GAME_SLUGS count
    this.siteSlugs = null;      // slugs read from the site, cached in storage as 'slugs'
    this.slugsAt = 0;
    this.seen = new Map();      // sid -> { t, slug, ip, pid }
    this.counted = new Set();   // sids whose visit is counted
    this.played = new Set();    // "sid|slug" already counted as a play
    this.perIp = new Map();     // ip -> { start, n } visits this hour
    this.pidLast = new Map();   // pid -> last time play time was credited
    this.ipTabs = new Map();    // ip -> Map(sid -> last credit), tabs earning time
    this.sessions = new Map();  // "sid|slug" -> { pid, n, v, slug, s }
    this.tabRec = new Map();    // sid -> { w: month, played: [slug], sess: { slug: secs } }, mirrored to s:<sid>
    this.dead = new Set();      // s:<sid> keys to delete
    this.bank = new Map();      // sid -> guest time from a closed tab, on its way to gt:<sid>
    this.sweptAt = 0;           // last time old gt: records were cleared
    this.restored = false;
    this.visits = null;
    this.month = null;
    this.gm = {}; this.ga = {};             // per game, this month and all time: { s, p }
    this.top = []; this.topA = [];          // longest sittings, this month and all time
    this.pm = new Map(); this.pa = new Map();   // named players, this month and all time
    this.dirty = { visits: false, gm: false, ga: false, top: false, topA: false, pids: new Set(), aids: new Set() };
  }

  async load(now) {
    const st = this.state.storage;
    if (this.visits === null) {
      if (!(await st.get('mig:monthly'))) await this.migrateWeekly(now);
      this.visits = (await st.get('visits')) || 0;
      this.ga = (await st.get('ga')) || {};
      this.topA = (await st.get('topa')) || [];
      this.pa = new Map();
      for (const [k, v] of await st.list({ prefix: 'pa:' })) { const id = k.slice(3); v.id = id; this.pa.set(id, v); }
    }
    const m = monthOf(now);
    if (m !== this.month) await this.loadMonth(m, now);
    if (!this.restored) await this.restore(now);
  }

  /* The boards used to reset every week (pw:<week>:<pid>, gw:<week>, top:<week>).
     Once, add every week's player records into all-time records, start this month
     from the current week's boards, then delete the weekly keys. */
  async migrateWeekly(now) {
    const st = this.state.storage, puts = {}, del = [];
    const cw = weekOf(now), month = monthOf(now);
    const all = new Map(), monthRows = {};
    for (const [k, v] of await st.list({ prefix: 'pw:' })) {
      del.push(k);
      const [, wk, pid] = k.split(':');
      if (!v || !pid) continue;
      const a = all.get(pid) || { n: v.n, v: !!v.v, s: 0, g: {}, b: 0, dn: 0, l: 0, wk: '' };
      a.s = r1(a.s + (v.s || 0));
      for (const [g, secs] of Object.entries(v.g || {})) a.g[g] = r1((a.g[g] || 0) + secs);
      a.b = Math.max(a.b, v.b || 0); a.dn += (v.d || []).length; a.l = Math.max(a.l, v.l || 0);
      if (wk >= a.wk) { a.n = v.n; a.v = !!v.v; a.wk = wk; }
      all.set(pid, a);
      if (wk === cw) monthRows[pid] = { ...v, d: [] };           // which days of the month is not recorded
    }
    for (const [pid, a] of all) { const { wk, ...row } = a; puts['pa:' + pid] = row; }
    for (const [pid, row] of Object.entries(monthRows)) puts['pm:' + month + ':' + pid] = row;
    let tops = [];
    for (const [k, v] of await st.list({ prefix: 'top:' })) if (/^top:\d{4}-W\d\d$/.test(k)) { del.push(k); if (k === 'top:' + cw) puts['top:' + month] = v; tops = tops.concat(v || []); }
    if (tops.length) puts.topa = tops.filter(t => all.has(t.p)).sort((a, b) => b.s - a.s).slice(0, TOP_SESSIONS);
    for (const [k, v] of await st.list({ prefix: 'gw:' })) { del.push(k); if (k === 'gw:' + cw) puts['gm:' + month] = v; }
    puts['mig:monthly'] = now;
    const keys = Object.keys(puts);
    for (let i = 0; i < keys.length; i += 128) { const part = {}; for (const k of keys.slice(i, i + 128)) part[k] = puts[k]; await st.put(part); }
    for (let i = 0; i < del.length; i += 128) await st.delete(del.slice(i, i + 128));
  }

  /** Rebuild the live tabs after the object was evicted from memory. */
  async restore(now) {
    this.restored = true;
    const rows = await this.state.storage.list({ prefix: 's:' });
    for (const [k, v] of rows) {
      const sid = k.slice(2);
      if (!v || now - v.t > LIVE_MS) { if (v && v.gt) this.keepGuest(sid, v.gt); this.dead.add(k); continue; }
      this.seen.set(sid, { t: v.t, slug: v.slug, ip: v.ip, pid: v.pid });
      if (v.w !== this.month) continue;                // a tab left over from last month
      const rec = { w: v.w, played: v.played || [], sess: v.sess || {}, gt: v.gt || null };
      this.tabRec.set(sid, rec);
      for (const g of rec.played) this.played.add(sid + '|' + g);
      for (const [g, secs] of Object.entries(rec.sess)) this.sessions.set(sid + '|' + g, { s: secs, slug: g, pid: v.pid, n: v.n, v: v.vv });
    }
    for (const p of this.pa.values()) if (p.l) this.pidLast.set(p.id, p.l);
  }

  async loadMonth(m, now) {
    const st = this.state.storage;
    if (this.month) await this.flush();               // close the old month first
    this.month = m;
    // Keep 12 months of monthly player records (see the privacy policy).
    const old = await st.list({ prefix: 'pm:', end: 'pm:' + monthOf(now - 365 * 86400000) });
    if (old.size) { const ks = [...old.keys()]; for (let i = 0; i < ks.length; i += 128) await st.delete(ks.slice(i, i + 128)); }
    this.gm = (await st.get('gm:' + m)) || {};
    this.top = (await st.get('top:' + m)) || [];
    this.pm = new Map();
    const rows = await st.list({ prefix: 'pm:' + m + ':' });
    for (const [k, v] of rows) { const id = k.slice(('pm:' + m + ':').length); v.id = id; this.pm.set(id, v); }
    for (const [sid, rec] of this.tabRec) if (rec.gt) this.keepGuest(sid, rec.gt);
    this.sessions.clear(); this.played.clear(); this.tabRec.clear();
  }

  markDirty(key, pid) {
    if (pid) { this.dirty.pids.add(pid); this.dirty.aids.add(pid); } else this.dirty[key] = true;
  }

  async flush() {
    const st = this.state.storage, d = this.dirty, m = this.month, puts = {};
    if (d.visits) puts.visits = this.visits;
    if (d.ga) puts.ga = this.ga;
    if (d.gm && m) puts['gm:' + m] = this.gm;
    if (d.top && m) puts['top:' + m] = this.top;
    if (d.topA) puts.topa = this.topA;
    for (const pid of d.pids) { const p = this.pm.get(pid); if (p && m) { const { id, ...row } = p; puts['pm:' + m + ':' + pid] = row; } }
    for (const pid of d.aids) { const p = this.pa.get(pid); if (p) { const { id, ...row } = p; puts['pa:' + pid] = row; } }
    this.dirty = { visits: false, gm: false, ga: false, top: false, topA: false, pids: new Set(), aids: new Set() };
    const keys = Object.keys(puts);
    for (let i = 0; i < keys.length; i += 128) {             // storage.put takes at most 128 keys
      const part = {}; for (const k of keys.slice(i, i + 128)) part[k] = puts[k];
      await st.put(part);
    }
    for (const [sid, g] of [...this.bank]) {
      this.bank.delete(sid);
      await st.put('gt:' + sid, this.addGuest(await st.get('gt:' + sid), g));
    }
    if (this.dead.size) {
      const gone = [...this.dead]; this.dead.clear();
      for (let i = 0; i < gone.length; i += 128) await st.delete(gone.slice(i, i + 128));
    }
  }

  /** Mirror one tab to storage, so it survives the object being evicted. */
  async saveTab(sid) {
    const s = this.seen.get(sid);
    if (!s) return;
    const rec = this.tabRec.get(sid) || {};
    const sess = this.sessions.get(sid + '|' + s.slug);
    this.dead.delete('s:' + sid);
    await this.state.storage.put('s:' + sid, {
      t: s.t, slug: s.slug, ip: s.ip, pid: s.pid, w: this.month,
      n: sess && sess.n, vv: sess && sess.v, played: rec.played || [], sess: rec.sess || {}, gt: rec.gt || null,
    });
  }

  // Writes no longer wait for an alarm; one left over from the first version just flushes.
  async alarm() { await this.flush(); }

  /* ---- time played before joining: { a: from, t: to, w: month, g: { slug: secs } } ---- */
  addGuest(x, y) {
    if (!x) return y;
    const g = { ...x.g };
    for (const [k, s] of Object.entries(y.g)) g[k] = r1((g[k] || 0) + s);
    return { a: Math.min(x.a, y.a), t: Math.max(x.t, y.t), w: y.w, g };
  }
  keepGuest(sid, gt) { this.bank.set(sid, this.addGuest(this.bank.get(sid), gt)); }

  /** Everything this tab has played without a name in the last day, closed or still running. */
  async guestOf(sid, now) {
    let g = await this.state.storage.get('gt:' + sid);
    if (g && now - g.t > GUEST_MS) g = null;
    if (this.bank.has(sid)) g = this.addGuest(g, this.bank.get(sid));
    const rec = this.tabRec.get(sid);
    if (rec && rec.gt) g = this.addGuest(g, rec.gt);
    return g || null;
  }

  /** Put that time on the boards under the player who just joined. Returns the seconds added. */
  async claim(sid, who, now) {
    const gt = await this.guestOf(sid, now);
    if (!gt) return 0;
    this.bank.delete(sid);
    const rec = this.tabRec.get(sid); if (rec) rec.gt = null;
    await this.state.storage.delete('gt:' + sid);
    const total = Object.values(gt.g).reduce((x, y) => x + y, 0);
    const from = Math.max(gt.a, this.pidLast.get(who.pid) || 0);           // not what they already have
    const share = total ? Math.min(1, Math.max(0, (gt.t - from) / 1000) / total) : 0;
    if (total * share < 1) return 0;
    const blank = { id: who.pid, n: who.name, v: who.v, s: 0, g: {}, b: 0 };
    const p = this.pm.get(who.pid) || { ...blank, d: [] }, a = this.pa.get(who.pid) || { ...blank, g: {}, dn: 0, ld: '' };
    const same = gt.w === this.month;                                       // last month's time is for all time only
    for (const x of same ? [p, a] : [a]) {
      x.n = who.name; x.v = who.v; x.id = who.pid; x.l = Math.max(x.l || 0, gt.t);
      for (const [slug, secs] of Object.entries(gt.g)) { const s = r1(secs * share); x.s = r1(x.s + s); x.g[slug] = r1((x.g[slug] || 0) + s); x.b = Math.max(x.b || 0, s); }
    }
    for (const [slug, secs] of Object.entries(gt.g)) {
      const sess = { s: r1(secs * share), slug, pid: who.pid, n: who.name, v: who.v };
      if (same) this.updateTop('top', sid + '|' + slug, sess);
      this.updateTop('topA', sid + '|' + slug, sess);
    }
    const day = dayOfMonth(gt.t), dk = dayKey(gt.t);
    if (same && !p.d.includes(day)) p.d.push(day);
    if (dk > (a.ld || '')) { a.ld = dk; a.dn = (a.dn || 0) + 1; }
    if (same) this.pm.set(who.pid, p);
    this.pa.set(who.pid, a);
    this.pidLast.set(who.pid, Math.max(this.pidLast.get(who.pid) || 0, gt.t));
    this.markDirty(null, who.pid);
    return Math.round(total * share);
  }

  /** Guest time nobody claimed is deleted after a day (looked at once an hour). */
  async sweepGuests(now) {
    if (now - this.sweptAt < HOUR) return;
    this.sweptAt = now;
    const old = [];
    for (const [k, g] of await this.state.storage.list({ prefix: 'gt:' })) if (!g || now - g.t > GUEST_MS) old.push(k);
    for (let i = 0; i < old.length; i += 128) await this.state.storage.delete(old.slice(i, i + 128));
  }

  /** A tab has gone: what it played without a name stays claimable for a day. */
  closeTab(sid) {
    const rec = this.tabRec.get(sid);
    if (rec && rec.gt) this.keepGuest(sid, rec.gt);
    this.tabRec.delete(sid); this.dead.add('s:' + sid);
  }

  prune(now) {
    for (const [sid, s] of this.seen) if (now - s.t > LIVE_MS) { this.seen.delete(sid); this.closeTab(sid); }
    if (this.perIp.size > 10000) for (const [ip, w] of this.perIp) if (now - w.start > HOUR) this.perIp.delete(ip);
    if (this.counted.size > 100000) this.counted.clear();
    if (this.played.size > 100000) this.played.clear();
    if (this.ipTabs.size > 10000) for (const [ip, m] of this.ipTabs) { for (const [id, at] of m) if (now - at > LIVE_MS) m.delete(id); if (!m.size) this.ipTabs.delete(ip); }
    if (this.sessions.size > 20000) for (const [k] of this.sessions) { if (!this.seen.has(k.split('|')[0])) this.sessions.delete(k); }
  }

  /** Is this a game in the directory? Built-in list first, then the site's own list. */
  async knows(slug, now) {
    if (typeof slug !== 'string' || !SLUG_RE.test(slug)) return false;
    if (SLUGS.has(slug)) return true;
    const st = this.state.storage;
    if (!this.siteSlugs) {
      const c = await st.get('slugs');
      if (c) { this.siteSlugs = new Set(c.list); this.slugsAt = c.at; }
    }
    if (this.siteSlugs && this.siteSlugs.has(slug)) return true;
    if (!this.env || now - this.slugsAt < SLUG_REFRESH_MS) return false;
    this.slugsAt = now;
    try {
      const url = this.env.GAMES_DATA_URL || GAMES_DATA_URL;
      const r = await fetch(url + '?t=' + Math.floor(now / SLUG_REFRESH_MS), { signal: AbortSignal.timeout(4000) });
      const found = r.ok ? slugsFromData(await r.text()) : new Set();
      if (found.size >= 10) this.siteSlugs = found;          // a broken or empty file never wipes the list
    } catch (e) { /* site unreachable: try again in 10 minutes */ }
    await st.put('slugs', { at: this.slugsAt, list: [...(this.siteSlugs || [])] });
    return !!(this.siteSlugs && this.siteSlugs.has(slug));
  }

  liveBySlug() {
    const out = {};
    for (const s of this.seen.values()) if (s.slug) out[s.slug] = (out[s.slug] || 0) + 1;
    return out;
  }

  /** A player's card: this month at the top level (as before), all time under `all`. */
  me(pid) {
    const p = this.pm.get(pid), a = this.pa.get(pid);
    if (!p && !a) return null;
    const rank = (map, x) => { const r = [...map.values()].filter(y => y.s >= 1).sort((u, v) => v.s - u.s); return { rank: x ? r.indexOf(x) + 1 || null : null, players: r.length }; };
    const mr = rank(this.pm, p), ar = rank(this.pa, a);
    const who = a || p;
    return { name: who.n, verified: !!who.v,
             secs: Math.round(p ? p.s : 0), games: p ? Object.keys(p.g).length : 0, best: Math.round(p ? p.b || 0 : 0),
             days: p ? (p.d || []).length : 0, rank: mr.rank, players: mr.players,
             played: Object.keys((a || p).g),
             all: { secs: Math.round(a ? a.s : 0), games: a ? Object.keys(a.g).length : 0, best: Math.round(a ? a.b || 0 : 0),
                    days: a ? a.dn || 0 : 0, rank: ar.rank, players: ar.players } };
  }

  credit(now, sid, slug, ip, who) {
    const prev = this.seen.get(sid);
    const key = sid + '|' + slug;
    let rec = this.tabRec.get(sid);
    if (!rec) { rec = { w: this.month, played: [], sess: {} }; this.tabRec.set(sid, rec); }
    if (!this.played.has(key)) {                                  // a new play of this game in this tab
      this.played.add(key);
      rec.played.push(slug);
      for (const g of [this.gm, this.ga]) { g[slug] = g[slug] || { s: 0, p: 0 }; g[slug].p++; }
      this.markDirty('gm'); this.markDirty('ga');
    }
    if (!prev || prev.slug !== slug) return;                     // time starts with the second ping
    // At most six tabs per IP earn time at once; the first six to start keep their place.
    let tabs = this.ipTabs.get(ip);
    if (!tabs) { tabs = new Map(); this.ipTabs.set(ip, tabs); }
    for (const [id, at] of tabs) if (now - at > LIVE_MS) tabs.delete(id);
    if (!tabs.has(sid) && tabs.size >= ACCRUING_TABS_PER_IP) return;
    tabs.set(sid, now);
    const dt = Math.min(now - prev.t, MAX_STEP_MS) / 1000;
    if (dt <= 0) return;
    this.gm[slug].s += dt; this.ga[slug].s += dt;
    this.markDirty('gm'); this.markDirty('ga');

    const sess = this.sessions.get(key) || { s: 0, slug };
    sess.s += dt;
    if (who) { sess.pid = who.pid; sess.n = who.name; sess.v = who.v; }
    this.sessions.set(key, sess);
    rec.sess[slug] = r1(sess.s);
    this.updateTop('top', key, sess);
    this.updateTop('topA', key, sess);

    if (!who) {
      const g = rec.gt || (rec.gt = { a: now - dt * 1000, t: now, w: this.month, g: {} });
      g.t = now; g.w = this.month; g.g[slug] = r1((g.g[slug] || 0) + dt);
    }
    if (who) {
      const pdt = Math.min(dt, (now - (this.pidLast.get(who.pid) || 0)) / 1000);   // many tabs count once
      this.pidLast.set(who.pid, now);
      const p = this.pm.get(who.pid) || { id: who.pid, n: who.name, v: who.v, s: 0, g: {}, b: 0, d: [] };
      const a = this.pa.get(who.pid) || { id: who.pid, n: who.name, v: who.v, s: 0, g: {}, b: 0, dn: 0, ld: '' };
      for (const x of [p, a]) {
        x.n = who.name; x.v = who.v; x.l = now; x.id = who.pid;
        if (pdt > 0) { x.s = r1(x.s + pdt); x.g[slug] = r1((x.g[slug] || 0) + pdt); x.b = Math.max(x.b || 0, r1(sess.s)); }
      }
      if (pdt > 0) {
        const day = dayOfMonth(now), dk = dayKey(now);
        if (!p.d.includes(day)) p.d.push(day);
        if (a.ld !== dk) { a.ld = dk; a.dn = (a.dn || 0) + 1; }
      }
      this.pm.set(who.pid, p); this.pa.set(who.pid, a);
      this.markDirty(null, who.pid);
    }
  }

  /** A member changed their leaderboard name. */
  async rename(pid, name) {
    for (const map of [this.pm, this.pa]) { const p = map.get(pid); if (p) { p.n = name; this.markDirty(null, pid); } }
    for (const w of ['top', 'topA']) for (const t of this[w]) if (t.p === pid) { t.n = name; this.markDirty(w); }
    for (const s of this.sessions.values()) if (s.pid === pid) s.n = name;
    await this.flush();
  }

  /** Move one player's records into another's (a nickname into its owner's account).
      Returns the name now on the boards, or null if `from` had never played. */
  async merge(from, to, name) {
    if (!from || !to || from === to) return null;
    await this.flush();
    const st = this.state.storage, old = this.pa.get(from), n = name || (old && old.n) || null;
    const keys = [...(await st.list({ prefix: 'pm:' })).keys()].filter(k => k.endsWith(':' + from));
    if (old) keys.push('pa:' + from);
    if (!keys.length) return null;
    const join = (a, b) => {
      const g = { ...a.g };
      for (const [k, s] of Object.entries(b.g || {})) g[k] = r1((g[k] || 0) + s);
      const row = { ...a, n: n || a.n, v: true, s: r1((a.s || 0) + (b.s || 0)), g, b: Math.max(a.b || 0, b.b || 0), l: Math.max(a.l || 0, b.l || 0) };
      if (a.d || b.d) row.d = [...new Set([...(a.d || []), ...(b.d || [])])];
      if (a.dn || b.dn) { row.dn = Math.max(a.dn || 0, b.dn || 0); row.ld = (a.ld || '') > (b.ld || '') ? a.ld : b.ld; }   // the days may overlap, so never add them
      return row;
    };
    for (const k of keys) {
      const src = await st.get(k), dest = k.slice(0, -from.length) + to;
      const { id, ...row } = join((await st.get(dest)) || { s: 0, g: {} }, src);
      await st.put(dest, row); await st.delete(k);
      if (k.startsWith('pa:')) this.pa.set(to, { ...row, id: to });
      else if (k.startsWith('pm:' + this.month + ':')) this.pm.set(to, { ...row, id: to });
    }
    this.pa.delete(from); this.pm.delete(from);
    for (const w of ['top', 'topA']) for (const t of this[w]) if (t.p === from) { t.p = to; t.n = n || t.n; t.v = true; this.markDirty(w); }
    for (const s of this.sessions.values()) if (s.pid === from) { s.pid = to; s.n = n || s.n; s.v = true; }
    this.pidLast.set(to, Math.max(this.pidLast.get(to) || 0, this.pidLast.get(from) || 0)); this.pidLast.delete(from);
    await this.flush();
    return n;
  }

  /** Keep a sitting on a session board: 'top' (this month) or 'topA' (all time). */
  updateTop(which, key, sess) {
    if (!sess.pid) return;                                       // only named players on the session board
    const id = shortHash(key);                                   // not the tab id itself
    let list = this[which];
    const i = list.findIndex(t => t.k === id);
    const row = { k: id, p: sess.pid, n: sess.n, v: !!sess.v, slug: sess.slug, s: r1(sess.s) };
    if (i >= 0) { if (list[i].p === row.p && list[i].s > row.s) return; list[i] = row; }      // a later, shorter sitting in the same tab
    else if (list.length < TOP_SESSIONS || row.s > list[list.length - 1].s) list.push(row);
    else return;
    list.sort((a, b) => b.s - a.s);
    this[which] = list.slice(0, TOP_SESSIONS);
    this.markDirty(which);
  }

  /* Monthly boards (games, players, sessions) and all-time boards (allTime,
     playersAll, sessionsAll). `week` repeats the month for pages cached from
     before the boards went monthly. */
  board() {
    const live = this.liveBySlug();
    const players = map => [...map.values()].filter(p => p.s >= 1).sort((a, b) => b.s - a.s).slice(0, 20)
      .map(p => ({ name: p.n, verified: !!p.v, secs: Math.round(p.s),
                   top: Object.entries(p.g).sort((a, b) => b[1] - a[1])[0]?.[0] || null }));
    const sessions = list => list.map(t => ({ name: t.n, verified: t.v, slug: t.slug, secs: Math.round(t.s) }));
    const games = Object.entries(this.gm).map(([slug, g]) => ({ slug, secs: Math.round(g.s), plays: g.p, live: live[slug] || 0 }))
      .sort((a, b) => b.secs - a.secs || b.plays - a.plays);
    const allTime = Object.entries(this.ga).map(([slug, g]) => ({ slug, secs: Math.round(g.s), plays: g.p, live: live[slug] || 0 }))
      .sort((a, b) => b.secs - a.secs || b.plays - a.plays).slice(0, 20);
    // Who has played each game the most, for the line on that game's screen.
    const leaders = map => {
      const out = {};
      for (const p of map.values()) for (const [slug, s] of Object.entries(p.g)) if (s >= 60 && (!out[slug] || s > out[slug].secs)) out[slug] = { name: p.n, verified: !!p.v, secs: Math.round(s) };
      return out;
    };
    return { leaders: leaders(this.pm), leadersAll: leaders(this.pa), month: this.month, week: this.month, live: this.seen.size, visits: this.visits, liveBySlug: live,
             games, players: players(this.pm), sessions: sessions(this.top),
             allTime, playersAll: players(this.pa), sessionsAll: sessions(this.topA) };
  }

  async fetch(req) {
    const now = Date.now();
    let b = {};
    try { b = await req.json(); } catch (e) { /* GET */ }
    await this.load(now);
    const op = b.op || new URL(req.url).pathname.slice(1);
    const sid = typeof b.sid === 'string' ? b.sid : '';
    const out = {};

    if (op === 'board') {
      this.prune(now);
      await this.flush();
      return Response.json(this.board());
    }
    if (op === 'forget') {
      if (b.pid) {
        // Every month's record and the all-time record for this player.
        const mine = [...(await this.state.storage.list({ prefix: 'pm:' })).keys(), ...(await this.state.storage.list({ prefix: 'pw:' })).keys()]
          .filter(k => k.endsWith(':' + b.pid));
        mine.push('pa:' + b.pid);
        for (let i = 0; i < mine.length; i += 128) await this.state.storage.delete(mine.slice(i, i + 128));
        this.pm.delete(b.pid); this.pa.delete(b.pid); this.dirty.pids.delete(b.pid); this.dirty.aids.delete(b.pid);
        this.top = this.top.filter(t => t.p !== b.pid);
        this.topA = this.topA.filter(t => t.p !== b.pid);
        this.markDirty('topA');
        for (const s of this.sessions.values()) if (s.pid === b.pid) s.pid = null;
        this.pidLast.delete(b.pid);
        this.markDirty('top');
        await this.flush();
      }
      return Response.json({ ok: true });
    }
    if (op === 'card') return Response.json({ me: this.me(b.pid) });
    if (op === 'rename') { await this.rename(b.pid, b.name); return Response.json({ ok: true }); }
    if (op === 'merge') return Response.json({ name: await this.merge(b.from, b.to, b.name) });
    if (op === 'leave') {
      this.seen.delete(sid); this.closeTab(sid);
    } else if (op === 'ping' && sid) {
      if (b.visit && !this.counted.has(sid)) {
        let w = this.perIp.get(b.ip || '');
        if (!w || now - w.start > HOUR) w = { start: now, n: 0 };
        if (w.n < VISITS_PER_IP_PER_HOUR) { w.n++; this.visits++; this.counted.add(sid); this.markDirty('visits'); }
        this.perIp.set(b.ip || '', w);
      }
      const slug = (await this.knows(b.slug, now)) ? b.slug : null;
      const who = b.who || null;
      if (who && b.claim) { const s = await this.claim(sid, who, now); if (s) out.claimed = s; }
      if (slug) this.credit(now, sid, slug, b.ip || '', who);
      if (this.seen.has(sid) || this.seen.size < MAX_LIVE) this.seen.set(sid, { t: now, slug, ip: b.ip || '', pid: who && who.pid });
      if (who) out.me = this.me(who.pid) || { name: who.name, verified: !!who.v, secs: 0, games: 0, best: 0, days: 0, rank: null, players: this.pm.size, played: [],
                                              all: { secs: 0, games: 0, best: 0, days: 0, rank: null, players: this.pa.size } };
      if (!who && !slug) {                                       // back from a game: is there time to offer?
        const g = await this.guestOf(sid, now), rows = g ? Object.entries(g.g).sort((x, y) => y[1] - x[1]) : [];
        const secs = Math.round(rows.reduce((x, y) => x + y[1], 0));
        if (secs >= GUEST_MIN) out.guest = { secs, slug: rows[0][0], games: rows.length };
      }
      if (slug) out.playing = this.liveBySlug()[slug] || 1;
      await this.saveTab(sid);
    }
    this.prune(now);
    await this.sweepGuests(now);
    await this.flush();
    return Response.json({ live: this.seen.size, visits: this.visits, ...out });
  }
}

/* ------------------------------------------------------------------ worker side */

const SID = /^[A-Za-z0-9_-]{16,64}$/;
const NICK_PID = /^n_[A-Za-z0-9_-]{20,40}$/;
const GOOGLE_PID = /^g_[A-Za-z0-9_-]{22}$/;
const ACCOUNT_PID = /^a_[A-Za-z0-9_-]{22}$/;                 // a Tech Hut account (account.js arcadeId)
const enc = new TextEncoder();

function b64url(buf) {
  let s = ''; const a = new Uint8Array(buf);
  for (let i = 0; i < a.length; i++) s += String.fromCharCode(a[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fromB64url(s) {
  s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '=';
  const bin = atob(s), a = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
  return a;
}
export async function hmac(secret, msg) {
  const k = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64url(await crypto.subtle.sign('HMAC', k, enc.encode(msg))).slice(0, 32);
}

let JWKS = null, JWKS_AT = 0;
async function googleKeys() {
  if (JWKS && Date.now() - JWKS_AT < 6 * HOUR) return JWKS;
  const r = await fetch('https://www.googleapis.com/oauth2/v3/certs');
  if (!r.ok) throw new Error('jwks');
  JWKS = (await r.json()).keys || []; JWKS_AT = Date.now();
  return JWKS;
}
export function _resetJwksCache() { JWKS = null; JWKS_AT = 0; }

/** Verify a Google Identity Services ID token; returns its payload or null. */
export async function verifyGoogleToken(token, clientId) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) return null;
  let header, payload;
  try { header = JSON.parse(new TextDecoder().decode(fromB64url(parts[0]))); payload = JSON.parse(new TextDecoder().decode(fromB64url(parts[1]))); }
  catch (e) { return null; }
  if (header.alg !== 'RS256') return null;
  const jwk = (await googleKeys()).find(k => k.kid === header.kid);
  if (!jwk) return null;
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, fromB64url(parts[2]), enc.encode(parts[0] + '.' + parts[1]));
  if (!ok) return null;
  if (payload.aud !== clientId) return null;
  if (payload.iss !== 'accounts.google.com' && payload.iss !== 'https://accounts.google.com') return null;
  if (!(payload.exp * 1000 > Date.now())) return null;
  if (!payload.sub) return null;
  return payload;
}

async function identity(body, env) {
  const name = cleanName(body.name);
  const pid = typeof body.pid === 'string' ? body.pid : '';
  if (!pid) return { who: null };
  if (!name) return { who: null, nameOk: false };
  if (NICK_PID.test(pid)) return { who: { pid, name, v: false } };
  if (GOOGLE_PID.test(pid) && env.GAMES_SECRET && body.sig === await hmac(env.GAMES_SECRET, pid)) return { who: { pid, name, v: true } };
  if (ACCOUNT_PID.test(pid) && (env.GAMES_SECRET || env.MARKET_SECRET) && body.sig === await hmac(env.GAMES_SECRET || env.MARKET_SECRET, pid)) return { who: { pid, name, v: true } };
  return { who: null, badId: true };
}

/** The arcade's own Google id, from before site-wide accounts. */
export async function googlePid(env, sub) {
  return 'g_' + b64url(await crypto.subtle.digest('SHA-256', enc.encode(env.GAMES_SECRET + ':' + sub))).slice(0, 22);
}

export const stubOf = env => env.GAME_STATS.get(env.GAME_STATS.idFromName('games'));

export async function handleGames(req, env, url, origin, { json, allowedOrigins }) {
  if (!env.GAME_STATS) return json({ error: 'not configured' }, 503, origin);

  // The leaderboards are public and cached for 20 seconds at the edge.
  if (req.method === 'GET' && url.pathname === '/games/board') {
    const cache = typeof caches !== 'undefined' ? caches.default : null;
    const ck = new Request('https://game-stats/board');
    if (cache) { const hit = await cache.match(ck); if (hit) return json(await hit.json(), 200, origin); }
    const data = await (await stubOf(env).fetch('https://game-stats/board')).json();
    if (cache) await cache.put(ck, new Response(JSON.stringify(data), { headers: { 'Cache-Control': 'max-age=20' } }));
    return json(data, 200, origin);
  }

  if (!allowedOrigins.includes(origin)) return json({ error: 'forbidden' }, 403, origin);
  let body = {};
  try { body = JSON.parse((await req.text()) || '{}'); } catch (e) { return json({ error: 'bad json' }, 400, origin); }

  if (url.pathname === '/games/login') {
    if (!env.GOOGLE_CLIENT_ID || !env.GAMES_SECRET) return json({ error: 'google sign-in not configured' }, 503, origin);
    let p = null;
    try { p = await verifyGoogleToken(body.credential, env.GOOGLE_CLIENT_ID); } catch (e) { return json({ error: 'could not check sign-in' }, 502, origin); }
    if (!p) return json({ error: 'sign-in not valid' }, 401, origin);
    const pid = await googlePid(env, p.sub);
    const suggest = cleanName(p.given_name || '') || '';
    return json({ pid, sig: await hmac(env.GAMES_SECRET, pid), name: suggest }, 200, origin);
  }

  if (url.pathname === '/games/forget') {
    const pid = typeof body.pid === 'string' ? body.pid : '';
    const ok = NICK_PID.test(pid) || (GOOGLE_PID.test(pid) && env.GAMES_SECRET && body.sig === await hmac(env.GAMES_SECRET, pid));
    if (!ok) return json({ error: 'bad id' }, 400, origin);
    await stubOf(env).fetch('https://game-stats/forget', { method: 'POST', body: JSON.stringify({ op: 'forget', pid }) });
    return json({ ok: true }, 200, origin);
  }

  const sid = typeof body.sid === 'string' ? body.sid : '';
  if (!SID.test(sid)) return json({ error: 'bad sid' }, 400, origin);
  const op = url.pathname === '/games/leave' ? 'leave' : 'ping';
  const id = op === 'ping' ? await identity(body, env) : { who: null };
  const slug = typeof body.slug === 'string' ? body.slug : null;
  const r = await stubOf(env).fetch('https://game-stats/' + op, {
    method: 'POST',
    body: JSON.stringify({ op, sid, visit: body.visit === true, claim: body.claim === true, slug, who: id.who, ip: req.headers.get('CF-Connecting-IP') || '' }),
  });
  const data = await r.json();
  if (id.nameOk === false) data.nameOk = false;
  if (id.badId) data.badId = true;
  return json(data, 200, origin);
}
