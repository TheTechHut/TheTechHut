/**
 * Blog stats: page views, rough unique visitors, reads, time on page, button
 * clicks and where readers came from, for the Blog section of the admin
 * dashboard. Same privacy rules as the jobs board (see jobstats.js): no
 * cookies, nothing stored on the visitor's device, the IP address is never
 * kept, and unique visitors are counted with a salt that changes every day.
 *
 *   POST /blog/hit   text/plain JSON from navigator.sendBeacon (no preflight)
 *     { t: 'view',  p: path, k: kind, n?: title, src?: { s, m, c }, ref?: host }
 *     { t: 'read',  p: path }               the reader reached the end of the article
 *     { t: 'time',  p: path, s: seconds }   time the page was open and in use, sent on leaving
 *     { t: 'click', p: path, to: whatsapp|jobs|newsletter|share|article|sponsor|outbound|cta }
 *       (sponsor: a link to the sponsor of a paid article, rel="sponsored")
 *
 * Paths are this site's own /blog/... pages only. Kinds: article (a blog
 * article), daily (a Daily Savannah edition), reading (a Reading List issue),
 * index (the blog's list pages).
 *
 * One Durable Object ('blog') holds a counter record per day (d:YYYY-MM-DD),
 * kept for KEEP_DAYS.
 */
import { dayOf, sourceOf, word, tag, bump, hashHex, BOTS, KEEP_DAYS } from './jobstats.js';

const DAY = 24 * 60 * 60 * 1000;
const MAX_EVENTS_PER_VISITOR = 300;
const MAX_SECONDS = 30 * 60;             // a single visit counts at most 30 minutes
const CAP = { p: 3000, s: 150 };
export const KINDS = ['article', 'daily', 'reading', 'index'];
export const CLICKS = ['whatsapp', 'jobs', 'newsletter', 'share', 'article', 'sponsor', 'outbound', 'cta'];

// Only our own blog pages, cut to a clean path: /blog/<words>/...
export function cleanPath(p) {
  if (typeof p !== 'string') return '';
  let x = p.toLowerCase().split(/[?#]/)[0].replace(/\/index\.html$/, '/').replace(/\/{2,}/g, '/');
  if (!x.endsWith('/')) x += '/';
  return /^\/blog\/([a-z0-9-]+\/){0,3}$/.test(x) && x.length <= 140 ? x : '';
}
export function kindOf(path) {
  if (path === '/blog/' || path === '/blog/daily/' || path === '/blog/reading/' || /^\/blog\/jobs\//.test(path)) return 'index';
  if (/^\/blog\/daily\//.test(path)) return 'daily';
  if (/^\/blog\/reading\//.test(path)) return 'reading';
  return 'article';
}
const emptyDay = () => ({ k: { article: 0, daily: 0, reading: 0, index: 0 }, u: 0, n: 0, v: {}, rd: {}, ts: {}, tn: {}, cp: {}, cl: {}, s: {}, c: {}, ti: {} });

export class BlogStats {
  constructor(state) { this.state = state; this.day = null; this.rec = null; this.seen = null; this.salt = null; }

  async open(today) {
    if (this.day === today) return;
    const st = this.state.storage;
    if (this.day && this.rec) await st.put('d:' + this.day, this.rec);
    this.day = today;
    this.rec = (await st.get('d:' + today)) || emptyDay();
    this.seen = (await st.get('u:' + today)) || {};
    this.salt = await st.get('salt:' + today);
    if (!this.salt) {
      this.salt = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
      await st.put('salt:' + today, this.salt);
    }
    const old = [];
    for (const p of ['u:', 'salt:']) for (const k of (await st.list({ prefix: p })).keys()) if (k.slice(p.length) < today) old.push(k);
    const cutoff = dayOf(Date.now() - KEEP_DAYS * DAY);
    for (const k of (await st.list({ prefix: 'd:' })).keys()) if (k.slice(2) < cutoff) old.push(k);
    if (old.length) await st.delete(old);
  }

  async hit(b, ip, ua, now) {
    if (!ua || BOTS.test(ua)) return { ok: true, skipped: 'bot' };
    const path = cleanPath(b.p);
    if (!path) return { ok: false };
    await this.open(dayOf(now));
    const rec = this.rec;
    const vh = await hashHex(this.salt + '|' + ip + '|' + ua);
    const n = (this.seen[vh] || 0) + 1;
    if (n > MAX_EVENTS_PER_VISITOR) return { ok: true, skipped: 'limit' };
    this.seen[vh] = n;
    rec.n++;

    if (b.t === 'view') {
      if (!this.seen[vh + ':v']) { rec.u++; this.seen[vh + ':v'] = 1; }
      const kind = kindOf(path);
      rec.k[kind]++;
      bump(rec.v, path, CAP.p);
      const title = word(b.n, 140).replace(/\s*[|·–-]\s*(The Tech Hut|The Daily Savannah)\s*$/i, '');
      if (title && (path in rec.v)) rec.ti[path] = title;
      const src = sourceOf(b.src, b.ref);
      if (src) bump(rec.s, src, CAP.s);
      if (src && b.src) bump(rec.c, tag(b.src.c), CAP.s);
    } else if (b.t === 'read') {
      // once per visitor per page a day
      const k = vh + ':r:' + path;
      if (this.seen[k]) return { ok: true, skipped: 'again' };
      this.seen[k] = 1;
      bump(rec.rd, path, CAP.p);
    } else if (b.t === 'time') {
      const sec = Math.round(Number(b.s));
      if (!(sec >= 2)) return { ok: true, skipped: 'short' };
      bump(rec.ts, path, CAP.p, Math.min(sec, MAX_SECONDS));
      bump(rec.tn, path, CAP.p);
    } else if (b.t === 'click') {
      const to = CLICKS.includes(b.to) ? b.to : '';
      if (!to) return { ok: false };
      bump(rec.cl, to, 20);
      bump(rec.cp, path, CAP.p);
    } else return { ok: false };

    await this.state.storage.put('d:' + this.day, rec);
    await this.state.storage.put('u:' + this.day, this.seen);
    return { ok: true };
  }

  async summary(now, span) {
    const days = [7, 30, 90].includes(span) ? span : 30;
    if (this.day && this.rec) await this.state.storage.put('d:' + this.day, this.rec);
    const st = this.state.storage, from = dayOf(now - (days - 1) * DAY);
    const recs = [];
    for (const [k, v] of await st.list({ prefix: 'd:' })) if (k.slice(2) >= from) recs.push([k.slice(2), v]);
    recs.sort((x, y) => (x[0] < y[0] ? -1 : 1));
    const sum = (field) => {
      const out = {};
      for (const [, r] of recs) for (const [k, n] of Object.entries(r[field] || {})) out[k] = (out[k] || 0) + n;
      return out;
    };
    const top = (o, n) => Object.entries(o).sort((x, y) => y[1] - x[1]).slice(0, n);
    const series = [];
    for (let i = days - 1; i >= 0; i--) {
      const d = dayOf(now - i * DAY), r = (recs.find((x) => x[0] === d) || [d, emptyDay()])[1];
      const views = Object.values(r.k).reduce((a, x) => a + x, 0);
      series.push({ day: d, views, uniq: r.u, reads: Object.values(r.rd).reduce((a, x) => a + x, 0) });
    }
    const V = sum('v'), RD = sum('rd'), TS = sum('ts'), TN = sum('tn'), CP = sum('cp'), titles = {};
    for (const [, r] of recs) Object.assign(titles, r.ti || {});
    const kinds = { article: 0, daily: 0, reading: 0, index: 0 };
    for (const [, r] of recs) for (const k of KINDS) kinds[k] += (r.k && r.k[k]) || 0;
    const page = (path) => ({ path, kind: kindOf(path), title: titles[path] || '', views: V[path] || 0, reads: RD[path] || 0,
      avgSec: TN[path] ? Math.round(TS[path] / TN[path]) : 0, clicks: CP[path] || 0 });
    const totSec = Object.values(TS).reduce((a, x) => a + x, 0), totN = Object.values(TN).reduce((a, x) => a + x, 0);
    const totals = series.reduce((t, x) => ({ views: t.views + x.views, uniq: t.uniq + x.uniq, reads: t.reads + x.reads }), { views: 0, uniq: 0, reads: 0 });
    totals.clicks = Object.values(sum('cl')).reduce((a, x) => a + x, 0);
    totals.avgSec = totN ? Math.round(totSec / totN) : 0;
    totals.articleViews = kinds.article;
    return {
      days, since: series[0].day, series, totals, kinds, today: series[series.length - 1],
      pages: top(V, 60).map(([p]) => page(p)),
      clicks: top(sum('cl'), 10).map(([to, n]) => ({ to, n })),
      sources: top(sum('s'), 15).map(([source, n]) => ({ source, n })),
      campaigns: top(sum('c'), 10).map(([campaign, n]) => ({ campaign, n })),
    };
  }

  async fetch(req) {
    const url = new URL(req.url), b = await req.json().catch(() => ({}));
    const now = typeof b.now === 'number' ? b.now : Date.now();
    if (url.pathname === '/hit') return Response.json(await this.hit(b.ev || {}, b.ip || '', b.ua || '', now));
    if (url.pathname === '/summary') return Response.json(await this.summary(now, b.days));
    return new Response('not found', { status: 404 });
  }
}

/** POST /blog/hit from blog pages. Always 204, so a page never waits on it. */
export async function handleBlogStats(req, env, url, origin, deps) {
  const { cors, allowedOrigins } = deps;
  const done = () => new Response(null, { status: 204, headers: cors(origin) });
  if (req.method !== 'POST' || url.pathname !== '/blog/hit') return new Response('not found', { status: 404 });
  if (!allowedOrigins.includes(origin) || !env.BLOG_STATS) return done();
  const text = await req.text().catch(() => '');
  if (text.length > 2000) return done();
  let ev; try { ev = JSON.parse(text); } catch (e) { return done(); }
  const ip = req.headers.get('CF-Connecting-IP') || '', ua = req.headers.get('User-Agent') || '';
  try {
    await env.BLOG_STATS.get(env.BLOG_STATS.idFromName('blog')).fetch('https://blog-stats/hit', { method: 'POST', body: JSON.stringify({ ev, ip, ua }) });
  } catch (e) { /* stats must never break the page */ }
  return done();
}

export async function blogStatsSummary(env, now, days) {
  if (!env.BLOG_STATS) return { error: 'BLOG_STATS is not bound' };
  const r = await env.BLOG_STATS.get(env.BLOG_STATS.idFromName('blog')).fetch('https://blog-stats/summary', { method: 'POST', body: JSON.stringify({ now, days }) });
  return r.json();
}
