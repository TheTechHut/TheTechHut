/**
 * Jobs board stats: visits, apply clicks, searches, filters and where visitors
 * came from, for the admin dashboard. No cookies and nothing stored on the
 * visitor's device; nothing that identifies a person is kept.
 *
 *   POST /jobs/hit   text/plain JSON from navigator.sendBeacon (no preflight)
 *     { t: 'view',   p: 'board'|'role'|'hub', r?: { s: slug, c: company, n: title }, src?: { s, m, c } , ref?: host }
 *     { t: 'apply',  r: { s: slug or id, c: company, n: title } }
 *     { t: 'search', q?: words, f?: { region, level, cat, type, days } }
 *
 * Rough unique visitors are counted the way privacy-first analytics do it: a
 * hash of the IP address and browser string with a random salt that changes
 * every day (Nairobi time). The salt and the day's hashes are deleted the next
 * day, so a visitor cannot be followed from one day to the next, and the IP
 * address itself is never stored.
 *
 * One Durable Object ('jobs') holds a counter record per day (d:YYYY-MM-DD),
 * kept for KEEP_DAYS. Keys that come from visitors (search words, role names,
 * sources) are cleaned, cut short and capped per day.
 */

const DAY = 24 * 60 * 60 * 1000;
const NAIROBI = 3 * 60 * 60 * 1000;
export const KEEP_DAYS = 400;
const MAX_EVENTS_PER_VISITOR = 300;      // a day; past this a visitor's hits are ignored
const CAP = { a: 1500, r: 3000, q: 1500, f: 300, s: 150 };
const BOTS = /bot|crawl|spider|slurp|headless|lighthouse|pagespeed|preview|monitor|curl|wget|python|axios|node-fetch|go-http|java\//i;
const SEP = '\u0001';

export const dayOf = (ms) => new Date(ms + NAIROBI).toISOString().slice(0, 10);

function word(s, max) {
  if (typeof s !== 'string') return '';
  return s.normalize('NFC').replace(/[\u0000-\u001f\u007f\u0001<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}
const tag = (s) => (typeof s === 'string' ? s.toLowerCase().replace(/[^a-z0-9._-]+/g, '').slice(0, 40) : '');

// Where a visitor came from: utm_source first, else the referring site's name.
export function sourceOf(src, ref) {
  const s = tag(src && src.s);
  if (s) {
    if (/^(wa|whatsapp)/.test(s)) return 'whatsapp';
    return s;
  }
  const h = typeof ref === 'string' ? ref.toLowerCase().replace(/^www\./, '').slice(0, 80) : '';
  if (!h) return 'direct';
  if (/(^|\.)thetechhut\.co$/.test(h)) return '';         // moving around our own site
  if (/google\./.test(h)) return 'google';
  if (/bing\.com|duckduckgo|yahoo\.|ecosia|brave\.com/.test(h)) return 'other search';
  if (/whatsapp|^wa\.me$|^l\.wl\.co$/.test(h)) return 'whatsapp';
  if (/(^|\.)(t\.co|x\.com|twitter\.com)$/.test(h)) return 'x';
  if (/facebook|fb\.com|instagram/.test(h)) return 'facebook';
  if (/linkedin|lnkd\.in/.test(h)) return 'linkedin';
  if (/telegram|t\.me$/.test(h)) return 'telegram';
  if (/mail\.|outlook|brevo|sendibt|sendinblue/.test(h)) return 'email';
  if (/chatgpt|openai|perplexity|claude\.ai|gemini/.test(h)) return 'ai assistant';
  return tag(h);
}

function bump(map, key, cap, by = 1) {
  if (!key) return;
  if (!(key in map) && Object.keys(map).length >= cap) key = '(other)';
  map[key] = (map[key] || 0) + by;
}
const emptyDay = () => ({ v: { board: 0, role: 0, hub: 0 }, u: 0, n: 0, a: {}, ac: {}, r: {}, q: {}, f: {}, s: {}, m: {}, c: {} });

const FILTERS = { region: 16, level: 16, cat: 40, type: 40, days: 3 };

async function hashHex(text) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(d)].slice(0, 6).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export class JobStats {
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
    // Yesterday's salt and visitor hashes go; old day records past KEEP_DAYS go.
    const old = [];
    for (const p of ['u:', 'salt:']) for (const k of (await st.list({ prefix: p })).keys()) if (k.slice(p.length) < today) old.push(k);
    const cutoff = dayOf(Date.now() - KEEP_DAYS * DAY);
    for (const k of (await st.list({ prefix: 'd:' })).keys()) if (k.slice(2) < cutoff) old.push(k);
    if (old.length) await st.delete(old);
  }

  async hit(b, ip, ua, now) {
    if (!ua || BOTS.test(ua)) return { ok: true, skipped: 'bot' };
    await this.open(dayOf(now));
    const rec = this.rec;
    const vh = await hashHex(this.salt + '|' + ip + '|' + ua);
    const n = (this.seen[vh] || 0) + 1;
    if (n > MAX_EVENTS_PER_VISITOR) return { ok: true, skipped: 'limit' };
    if (n === 1) rec.u++;
    this.seen[vh] = n;
    rec.n++;
    const role = b.r && typeof b.r === 'object' ? { s: word(b.r.s, 120), c: word(b.r.c, 80), n: word(b.r.n, 140) } : null;
    const roleKey = role && role.c && role.n ? [role.c, role.n, role.s].join(SEP) : '';

    if (b.t === 'view') {
      const p = ['board', 'role', 'hub'].includes(b.p) ? b.p : 'board';
      rec.v[p]++;
      if (p === 'role') bump(rec.r, roleKey, CAP.r);
      const src = sourceOf(b.src, b.ref);
      if (src) bump(rec.s, src, CAP.s);
      if (src && b.src) { bump(rec.m, tag(b.src.m), CAP.s); bump(rec.c, tag(b.src.c), CAP.s); }
    } else if (b.t === 'apply') {
      if (!roleKey) return { ok: false };
      bump(rec.a, roleKey, CAP.a);
      bump(rec.ac, role.c, CAP.a);
    } else if (b.t === 'search') {
      const q = word(b.q, 60).toLowerCase();
      if (q.length >= 2) bump(rec.q, q, CAP.q);
      const f = b.f && typeof b.f === 'object' ? b.f : {};
      for (const k of Object.keys(FILTERS)) {
        const v = word(String(f[k] == null ? '' : f[k]), FILTERS[k]);
        if (v && v !== '0') bump(rec.f, k + ':' + v, CAP.f);
      }
    } else return { ok: false };

    // Write through every hit: a few hundred small writes a day.
    await this.state.storage.put('d:' + this.day, rec);
    await this.state.storage.put('u:' + this.day, this.seen);
    return { ok: true };
  }

  async summary(now, span) {
    const days = [30, 7, 90].includes(span) ? span : 30;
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
    const roleRows = (o, n) => top(o, n).map(([k, c]) => { const [co, title, slug] = k.split(SEP); return { company: co || k, title: title || '', slug: slug || '', n: c }; });
    const series = [];
    for (let i = days - 1; i >= 0; i--) {
      const d = dayOf(now - i * DAY), r = (recs.find((x) => x[0] === d) || [d, emptyDay()])[1];
      const views = r.v.board + r.v.role + r.v.hub;
      series.push({ day: d, views, board: r.v.board, role: r.v.role, uniq: r.u, applies: Object.values(r.a).reduce((s, x) => s + x, 0) });
    }
    const tot = series.reduce((t, x) => ({ views: t.views + x.views, uniq: t.uniq + x.uniq, applies: t.applies + x.applies, role: t.role + x.role }), { views: 0, uniq: 0, applies: 0, role: 0 });
    const filters = {};
    for (const [k, c] of top(sum('f'), 400)) { const i = k.indexOf(':'); const kind = k.slice(0, i), v = k.slice(i + 1); (filters[kind] = filters[kind] || []).push({ value: v, n: c }); }
    for (const k of Object.keys(filters)) filters[k] = filters[k].slice(0, 10);
    const today = series[series.length - 1];
    return {
      days, since: series[0].day, series, totals: tot, today,
      topApplied: roleRows(sum('a'), 15), topViewed: roleRows(sum('r'), 15),
      employers: top(sum('ac'), 15).map(([company, n]) => ({ company, n })),
      searches: top(sum('q'), 20).map(([q, n]) => ({ q, n })),
      filters,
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

/** POST /jobs/hit from the jobs board pages. Always 204, so a page never waits on it. */
export async function handleJobStats(req, env, url, origin, deps) {
  const { cors, allowedOrigins } = deps;
  const done = () => new Response(null, { status: 204, headers: cors(origin) });
  if (req.method !== 'POST' || url.pathname !== '/jobs/hit') return new Response('not found', { status: 404 });
  if (!allowedOrigins.includes(origin) || !env.JOB_STATS) return done();
  const text = await req.text().catch(() => '');
  if (text.length > 2000) return done();
  let ev; try { ev = JSON.parse(text); } catch (e) { return done(); }
  const ip = req.headers.get('CF-Connecting-IP') || '', ua = req.headers.get('User-Agent') || '';
  try {
    await env.JOB_STATS.get(env.JOB_STATS.idFromName('jobs')).fetch('https://job-stats/hit', { method: 'POST', body: JSON.stringify({ ev, ip, ua }) });
  } catch (e) { /* stats must never break the page */ }
  return done();
}

/** For the admin overview. */
export async function jobStatsSummary(env, now, days) {
  if (!env.JOB_STATS) return { error: 'JOB_STATS is not bound' };
  const r = await env.JOB_STATS.get(env.JOB_STATS.idFromName('jobs')).fetch('https://job-stats/summary', { method: 'POST', body: JSON.stringify({ now, days }) });
  return r.json();
}
