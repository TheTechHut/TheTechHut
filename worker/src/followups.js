/**
 * Follow-ups: the site writes first, at the points in the customer journey where people used to
 * hear nothing (a role they saved, the two weeks after Apply, a prompt nobody has bought yet, an
 * enquiry that went quiet). The words are in followup-mails.js; this file decides who, when and
 * how often.
 *
 * Rules every follow-up obeys (enforced in one place, the 'fuClaim' op, before anything is sent):
 *   - at most one every GAP_DAYS days per person, whatever they do on the site
 *   - each email once per person, or once per role, prompt or order (see `again` in EMAILS)
 *   - DAY_CAP a day in all, because Brevo's free plan has 300 a day and sign-in links need them
 *   - one click stops them all, with no sign-in. Receipts and sign-in links still come
 *   - kind 'news' (tips and offers) goes only to people who ticked "tips and news"; Kenya's Data
 *     Protection (General) Regulations 2021, reg. 15, asks for consent to direct marketing.
 *     Kind 'follow' is about something the person did here themselves
 *   - never to the site's own admins, and nothing at all while Brevo is down
 *
 * Stored in the Market object:
 *   ap:<uid>      [ { id, title, company, location, url, page, at, status, asked } ]  roles they pressed Apply on
 *   ml:<hash>     { sent: { key: time }, last, off }   one per email address, by SHA-256, never the address
 *   ld:<id>       an enquiry from /advertise/ or /jobs-for-your-community/
 *   fu:cfg        { off: [keys], on: [keys] }          switches from the dashboard
 *   fu:count      { key: { n, last, m: { 'YYYY-MM': n } } }, fu:day { day, n }, fu:said { interview: n, … }
 *
 * The cron calls runFollowups() three times a day. Pause everything with FOLLOW_UPS = "off".
 *
 * Routes: POST /lead (the two forms), GET|POST /account/answer?t=&a= (the buttons in "Did you
 * hear back?"), GET|POST /account/stop?t= (one-click stop). Dashboard: /admin/follow*, /admin/lead*.
 */
import { sign, unsign, call, brevo } from './market.js';
import { LIMITS, guard, emailDomainOk, sha256Hex } from './payguard.js';
import { mailUp } from './mailstate.js';
import { jobStatsSummary } from './jobstats.js';
import { MAILS, AFTERCARE, promptTips, esc } from './followup-mails.js';
import M from '../../assets/js/match.js';

const SITE = 'https://thetechhut.co', API = 'https://api.thetechhut.co', PAYSTACK = 'https://api.paystack.co';
const HOUR = 3600 * 1000, DAY = 24 * HOUR;
// PER_RUN is small on purpose: one Worker run on the free plan may make 50 outside requests, and the
// daily matches, sent just before in the same run, can use 31 of them. Raise all three on a paid plan.
export const GAP_DAYS = 3, DAY_CAP = 40, PER_RUN = 10, PEOPLE_PER_RUN = 300;
const MAX_APPLIED = 100, LEAD_DAYS = 365;
const rid = (n) => { const a = new Uint8Array(n); crypto.getRandomValues(a); return [...a].map((x) => 'abcdefghijkmnpqrstuvwxyz23456789'[x % 32]).join(''); };
const words = (s, max) => (typeof s === 'string' ? s.replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '');
const admins = (env) => String(env.SITE_ADMINS || env.EVENTS_ADMINS || 'info@thetechhut.co').toLowerCase().split(',').map((s) => s.trim()).filter(Boolean);
const nairobi = (now) => new Date(now + 3 * HOUR).toISOString().slice(0, 10);

/** Every email, in the order they win when two are due for the same person. `again`: days before the same one may repeat. */
export const EMAILS = [
  { key: 'applied', name: 'Did you hear back?', who: 'Job seekers', when: '14 days after they press Apply, once for each role', kind: 'follow', again: GAP_DAYS },
  { key: 'saved', name: 'Your saved roles', who: 'Job seekers', when: '3 days after saving a role they have not applied for, and when a saved role closes', kind: 'follow', again: 7 },
  { key: 'payout', name: 'Finish your prompt', who: 'Prompt sellers', when: 'A day after they stop at the bank account step', kind: 'follow' },
  { key: 'promptcheck', name: 'Did the prompt work?', who: 'Prompt buyers', when: '4 days after buying a prompt', kind: 'follow', per: true },
  { key: 'second', name: 'Post a second prompt', who: 'Prompt sellers', when: '3 days after a first sale, if they have only one prompt', kind: 'follow' },
  { key: 'setup', name: 'Tell us what you want', who: 'New accounts', when: '2 days after joining, if they have not chosen any roles', kind: 'follow' },
  { key: 'alerts', name: 'Turn on the daily email', who: 'Job seekers', when: '4 days after joining, if they chose roles but never tried the daily email', kind: 'follow' },
  { key: 'unsold', name: 'Get your first buyer', who: 'Prompt sellers', when: 'A prompt is on sale for 14 days with no sale, once for each prompt', kind: 'follow', again: 30 },
  { key: 'cvhelp', name: 'Hearing nothing back?', who: 'Job seekers', when: 'After 5 applications or 2 “no reply” answers. Offers ATS Pass', kind: 'news', again: 120 },
  { key: 'comeback', name: 'While you were away', who: 'Job seekers', when: '21 days without a visit, then once more after 45 days', kind: 'news', again: 45 },
  { key: 'renew', name: 'Early Access is ending', who: 'Shop buyers', when: '3 days before their time runs out', kind: 'service', per: true },
  { key: 'arrived', name: 'Did it arrive?', who: 'Shop buyers', when: 'The morning after a payment in the shop', kind: 'follow', per: true },
  { key: 'heard', name: 'How did it go?', who: 'Shop buyers', when: '21 days after a payment in the shop', kind: 'follow', per: true },
  { key: 'bought', name: 'Getting the most from it', who: 'Shop buyers', when: '5 days after a payment in the shop', kind: 'follow', per: true },
  { key: 'lead-ack', name: 'We have your enquiry', who: 'Employers and communities', when: 'Straight after they send the form', kind: 'service', per: true },
  { key: 'lead-check', name: 'Any questions?', who: 'Employers and communities', when: '4 days after you reply, if you have not marked it booked or closed', kind: 'follow', per: true },
  { key: 'lead-results', name: 'Your results', who: 'Employers', when: 'When you type in the views and clicks', kind: 'service', per: true },
  { key: 'lead-nudge', name: 'Enquiries waiting (to you)', who: 'You', when: 'On weekdays, when an enquiry has waited a day', kind: 'internal' },
  { key: 'partner-month', name: 'Monthly board numbers', who: 'Partner teams', when: 'On the 1st, to the partner’s team', kind: 'service', per: true, off: true },
];
const BY = Object.fromEntries(EMAILS.map((e) => [e.key, e]));

/* ------------------------------------------------- inside the Market object */

const isOn = (cfg, key) => !!BY[key] && (BY[key].off ? ((cfg || {}).on || []).includes(key) : !((cfg || {}).off || []).includes(key));
const ledger = async (st, eh) => (await st.get('ml:' + eh)) || { sent: {} };
export async function mailChoices(st, u) {
  const l = await ledger(st, await sha256Hex(u.email));
  return { follow: !l.off, news: !!u.news && !l.off };
}

/** This module's store operations; null if `b.op` is not one of them. */
export async function followOp(st, b, now) {
  switch (b.op) {
    /* ---- one gate for every follow-up ---- */
    case 'fuClaim': {
      const e = BY[b.key]; if (!e) return { no: 'unknown' };
      const id = b.sub ? b.key + ':' + b.sub : b.key;
      const l = await ledger(st, b.eh), at = l.sent[id], prev = { at: at || 0, last: l.last || 0 };
      if (l.off && b.key !== 'lead-ack' && b.key !== 'lead-nudge') return { no: 'stopped' };
      if (!isOn(await st.get('fu:cfg'), b.key)) return { no: 'switched off' };
      if (at && !(e.again && now - at >= e.again * DAY - HOUR)) return { no: 'sent before' };
      const paced = e.kind === 'follow' || e.kind === 'news';
      if (paced && l.last && now - l.last < GAP_DAYS * DAY - HOUR) return { no: 'too soon' };
      const day = nairobi(now), d = (await st.get('fu:day')) || {}, n = d.day === day ? d.n : 0;
      if (paced && n >= DAY_CAP) return { no: 'full today' };
      l.sent[id] = now; if (paced) l.last = now;
      const c = (await st.get('fu:count')) || {}, k = c[b.key] || { n: 0, m: {} }, mo = day.slice(0, 7);
      k.n++; k.last = now; k.m[mo] = (k.m[mo] || 0) + 1; c[b.key] = k;
      await st.put({ ['ml:' + b.eh]: l, 'fu:day': { day, n: n + 1 }, 'fu:count': c });
      return { ok: true, prev };
    }
    case 'fuUndo': {            // Brevo refused it: as if it had never been claimed
      const id = b.sub ? b.key + ':' + b.sub : b.key, l = await ledger(st, b.eh);
      if (b.prev.at) l.sent[id] = b.prev.at; else delete l.sent[id];
      l.last = b.prev.last;
      const c = (await st.get('fu:count')) || {}, k = c[b.key], mo = nairobi(now).slice(0, 7), d = await st.get('fu:day');
      if (k) { k.n = Math.max(0, k.n - 1); k.m[mo] = Math.max(0, (k.m[mo] || 1) - 1); }
      if (d) d.n = Math.max(0, d.n - 1);
      await st.put({ ['ml:' + b.eh]: l, 'fu:count': c, ...(d ? { 'fu:day': d } : {}) });
      return { ok: true };
    }
    case 'fuDone': {            // remember which roles and prompts an email was about
      if (b.applied) { const list = (await st.get('ap:' + b.uid)) || []; for (const a of list) if (b.applied.includes(a.id)) a.asked = now; await st.put('ap:' + b.uid, list); }
      if (b.saved) { const list = (await st.get('sv:' + b.uid)) || []; for (const s of list) { if (b.saved.open.includes(s.id)) s.told = now; if (b.saved.closed.includes(s.id)) s.shut = now; } await st.put('sv:' + b.uid, list); }
      if (b.prompts) for (const id of b.prompts) { const p = await st.get('p:' + id); if (p) { p.helped = now; await st.put('p:' + id, p); } }
      return { ok: true };
    }
    /* ---- who might be due ---- */
    case 'fuPeople': {
      const all = [...(await st.list({ prefix: 'u:' })).values()].filter((u) => !u.auto).sort((x, y) => (x.id < y.id ? -1 : 1));
      const from = (await st.get('fu:cur')) || '', next = all.filter((u) => u.id > from), batch = (next.length ? next : all).slice(0, b.limit);
      await st.put('fu:cur', batch.length && batch[batch.length - 1].id !== all[all.length - 1].id ? batch[batch.length - 1].id : '');
      const by = {}, titles = {};
      for (const p of (await st.list({ prefix: 'p:' })).values()) {
        titles[p.id] = p;
        (by[p.uid] = by[p.uid] || []).push({ id: p.id, title: p.title, price: p.price, sales: p.sales || 0, sold1: p.sold1, hidden: !!p.hidden, created: p.created, media: (p.media || []).length, desc: (p.desc || '').length, helped: p.helped });
      }
      const people = [];
      for (const u of batch) {
        const eh = await sha256Hex(u.email), l = await ledger(st, eh);
        if (l.off || (l.last && now - l.last < GAP_DAYS * DAY - HOUR) || u.welcome === 'pending') continue;
        const bought = [...(await st.list({ prefix: 'b:' + u.id + ':' }))].map(([k, r]) => ({ id: k.split(':')[2], at: r.at })).filter((x) => titles[x.id] && now - x.at < 30 * DAY)
          .map((x) => ({ ...x, title: titles[x.id].title, cat: titles[x.id].cat }));
        people.push({ uid: u.id, eh, email: u.email, name: u.name, created: u.created, seen: u.seen, news: !!u.news, payout: !!u.payout, wantPay: u.wantPay, sent: l.sent,
          pf: (await st.get('pf:' + u.id)) || {}, saved: (await st.get('sv:' + u.id)) || [], applied: (await st.get('ap:' + u.id)) || [], prompts: by[u.id] || [], bought });
      }
      return { people, cfg: (await st.get('fu:cfg')) || {} };
    }
    /* ---- what a member does ---- */
    case 'acctApply': {
      const u = await st.get('u:' + b.uid); if (!u) return { error: 'no user' };
      const list = (await st.get('ap:' + b.uid)) || [], old = list.find((x) => x.id === b.job.id);
      if (!old) { await st.put('ap:' + b.uid, [{ ...b.job, at: now }, ...list].slice(0, MAX_APPLIED)); }
      return { applied: old ? list : await st.get('ap:' + b.uid) };
    }
    case 'acctApplied': {       // their answer, from the email or the account page; 'gone' takes it off the list
      let list = (await st.get('ap:' + b.uid)) || []; const a = list.find((x) => x.id === b.id);
      if (!a) return { error: 'not found' };
      const said = (await st.get('fu:said')) || {};
      if (a.status) said[a.status] = Math.max(0, (said[a.status] || 1) - 1);
      if (b.status === 'gone') list = list.filter((x) => x !== a);
      else { a.status = b.status; a.told = now; if (b.status) said[b.status] = (said[b.status] || 0) + 1; }
      await st.put({ ['ap:' + b.uid]: list, 'fu:said': said });
      return { applied: list, job: a };
    }
    case 'acctEmails': {
      const u = await st.get('u:' + b.uid); if (!u) return { error: 'no user' };
      const eh = await sha256Hex(u.email), l = await ledger(st, eh);
      if ('follow' in b.emails) { if (b.emails.follow) delete l.off; else { l.off = l.off || now; u.news = 0; } }
      if ('news' in b.emails) { u.news = b.emails.news ? u.news || now : 0; if (b.emails.news) { delete l.off; delete u.noNews; } }
      await st.put({ ['ml:' + eh]: l, ['u:' + u.id]: u }); return { ok: true };
    }
    case 'fuStop': {            // the link in the email: no more follow-ups, tips or announcements
      const l = await ledger(st, b.eh); l.off = l.off || now; await st.put('ml:' + b.eh, l);
      const uid = await st.get('e:' + b.eh), u = uid && (await st.get('u:' + uid));
      if (u) { u.news = 0; u.noNews = true; await st.put('u:' + uid, u); }
      const pf = uid && (await st.get('pf:' + uid));
      return { ok: true, daily: !!(pf && pf.alert) };
    }
    case 'fuWant': { const u = await st.get('u:' + b.uid); if (u && !u.wantPay) { u.wantPay = now; await st.put('u:' + u.id, u); } return { ok: true }; }
    /* ---- enquiries ---- */
    case 'leadNew': {
      const id = rid(10); await st.put('ld:' + id, { ...b.lead, id, at: now, status: 'new' });
      for (const [k, l] of await st.list({ prefix: 'ld:' })) if (now - Math.max(l.at, l.moved || 0) > LEAD_DAYS * DAY) await st.delete(k);
      return { id };
    }
    case 'leads': return { leads: [...(await st.list({ prefix: 'ld:' })).values()].sort((x, y) => y.at - x.at) };
    case 'leadSet': {
      const l = await st.get('ld:' + b.id); if (!l) return { error: 'not found' };
      if (b.set === null) { await st.delete('ld:' + b.id); return { ok: true }; }
      Object.assign(l, b.set); await st.put('ld:' + b.id, l); return { ok: true, lead: l };
    }
    /* ---- the dashboard ---- */
    case 'fuState': return { cfg: (await st.get('fu:cfg')) || {}, count: (await st.get('fu:count')) || {}, said: (await st.get('fu:said')) || {}, day: (await st.get('fu:day')) || {},
      stopped: [...(await st.list({ prefix: 'ml:' })).values()].filter((l) => l.off).length, news: [...(await st.list({ prefix: 'u:' })).values()].filter((u) => u.news).length };
    case 'fuSwitch': {
      const c = { off: [], on: [], ...((await st.get('fu:cfg')) || {}) }, def = !BY[b.key].off;
      c.off = c.off.filter((k) => k !== b.key); c.on = c.on.filter((k) => k !== b.key);
      if (b.on !== def) c[b.on ? 'on' : 'off'].push(b.key);
      await st.put('fu:cfg', c); return { ok: true };
    }
  }
  return null;
}

/* ------------------------------------------------------------ the decision */

/**
 * The one email this person should get now, or null. Pure: everything it needs is passed in.
 * ctx: { now, on(key), board: { jobs, ids, pages } or null }
 */
export function decide(p, ctx) {
  const { now } = ctx, age = (t) => (now - t) / DAY, fits = () => {
    if (!ctx.board || !M.wants(p.pf)) return { all: [], list: [] };
    const taken = new Set([...p.saved, ...p.applied].map((x) => x.id));
    const all = M.jobs(p.pf, ctx.board.jobs, now).filter((m) => !taken.has(m.job.id));
    return { all, list: all.filter((m) => m.job.region !== 'Remote') };          // remote-anywhere roles are the paid list's
  };
  const repeat = (key) => { const at = p.sent[key], e = BY[key]; return !at || (e.again && now - at >= e.again * DAY - HOUR); };
  const applied = new Set(p.applied.flatMap((a) => (a.page ? [a.id, a.page] : [a.id]))), done = (s) => applied.has(s.id) || applied.has(s.page);
  const rules = {
    applied() {
      const roles = p.applied.filter((a) => !a.status && !a.asked && age(a.at) >= 14 && age(a.at) < 60).slice(0, 4);
      return roles.length && { args: { roles }, done: { applied: roles.map((r) => r.id) } };
    },
    saved() {
      if (!ctx.board) return null;
      const isOpen = (s) => ctx.board.ids.has(s.id) || (s.page && ctx.board.pages.has(s.page)), mine = p.saved.filter((s) => !done(s));
      const open = mine.filter((s) => !s.told && age(s.at) >= 3 && age(s.at) < 30 && isOpen(s)).slice(0, 5);
      const closed = mine.filter((s) => !s.shut && age(s.at) < 120 && !isOpen(s)).slice(0, 5);
      if (!open.length && !closed.length) return null;
      return { args: { open, closed, similar: closed.length ? fits().list.slice(0, 3) : [] }, done: { saved: { open: open.map((s) => s.id), closed: closed.map((s) => s.id) } } };
    },
    payout: () => !p.payout && p.wantPay && age(p.wantPay) >= 1 && age(p.wantPay) < 21 && { args: {} },
    promptcheck() { const x = p.bought.find((y) => age(y.at) >= 4 && age(y.at) < 21 && !p.sent['promptcheck:' + y.id]); return x && { sub: x.id, args: { title: x.title, pid: x.id, cat: x.cat } }; },
    second() { const own = p.prompts.filter((x) => !x.hidden); return own.length === 1 && own[0].sold1 && age(own[0].sold1) >= 3 && age(own[0].sold1) < 45 && { args: { title: own[0].title } }; },
    setup: () => !M.wants(p.pf) && age(p.created) >= 2 && age(p.created) < 45 && !p.prompts.length && !p.bought.length && { args: { joined: p.created } },
    alerts() {
      if (p.pf.alert || p.pf.alertAt || age(p.created) < 4) return null;                // had it and stopped it: leave them be
      const f = fits(); return f.list.length >= 3 && { args: { count: f.all.length, jobs: f.list.slice(0, 3) } };
    },
    unsold() {
      const list = p.prompts.filter((x) => !x.hidden && x.price > 0 && !x.sales && !x.helped && age(x.created) >= 14).sort((x, y) => y.created - x.created).slice(0, 2);
      return list.length && { args: { prompts: list.map((x) => ({ title: x.title, tips: promptTips(x) })) }, done: { prompts: list.map((x) => x.id) } };
    },
    cvhelp: () => p.news && (p.applied.length >= 5 || p.applied.filter((a) => a.status === 'none').length >= 2) && !p.applied.some((a) => a.status === 'offer' || a.status === 'interview') && { args: {} },
    comeback() {
      if (!p.news || !p.seen || age(p.seen) < 21 || age(p.seen) > 100 || p.applied.some((a) => a.status === 'offer')) return null;
      const f = fits(); return { args: { count: f.all.length, jobs: f.list.slice(0, 3) } };
    },
  };
  for (const e of EMAILS) {
    if (!rules[e.key] || !ctx.on(e.key) || !(e.per || repeat(e.key))) continue;
    const r = rules[e.key]();
    if (r) return { key: e.key, sub: r.sub, args: r.args, done: r.done };
  }
  return null;
}

/* ------------------------------------------------------------- sending */

const stopLink = async (env, eh, now) => API + '/account/stop?t=' + (await sign({ k: 'fs', h: eh, x: now + 400 * DAY }, env.MARKET_SECRET));

/** Claims, sends, and gives the claim back if Brevo says no. -> 'sent' | 'failed' | the reason it was not sent */
async function send(env, now, { key, sub, email, args, done, uid }) {
  const eh = await sha256Hex(String(email).trim().toLowerCase());
  const c = await call(env, { op: 'fuClaim', key, sub, eh });
  if (!c.ok) return c.no || 'refused';
  const quiet = BY[key].kind === 'internal' || key === 'lead-ack', unsub = quiet ? '' : await stopLink(env, eh, now);
  const ok = await brevo(env, email, MAILS[key]({ ...args, unsub }), 'fu-' + key, unsub ? { 'List-Unsubscribe': '<' + unsub + '>', 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } : undefined);
  if (!ok) { await call(env, { op: 'fuUndo', key, sub, eh, prev: c.prev }); return 'failed'; }
  if (done && uid) await call(env, { op: 'fuDone', uid, ...done });
  return 'sent';
}

async function openBoard(now) {
  const r = await fetch(SITE + '/data/jobs-open.json?t=' + Math.floor(now / HOUR), { signal: AbortSignal.timeout(15000) }).catch(() => null);
  const d = r && r.ok ? await r.json().catch(() => null) : null;
  // An old or half-empty file must never tell someone their role has closed.
  if (!d || !Array.isArray(d.jobs) || d.jobs.length < 100 || now - Date.parse(d.updated) > 24 * HOUR) return null;
  return { jobs: d.jobs, ids: new Set(d.jobs.map((j) => j.id)), pages: new Set(d.jobs.map((j) => j.page).filter(Boolean)) };
}

/** Until January 2027 two products were sold on Paystack's own payment pages. Those payments only say which page they came from.
 *  The pages are retired (card testers used one), but the people who paid there are still customers. */
const PAGES = { tpzhsf8a1w: 'cv-blueprint', '559v-00uot': 'seo-kit' };
export function productOf(t) {
  const m = t.metadata && typeof t.metadata === 'object' ? t.metadata : {};
  if (m.kind === 'market') return '';
  const at = /^https:\/\/paystack\.(?:shop|com)\/pay\/([\w-]+)/i.exec(String(m.referrer || ''));
  return m.product || (at && Object.prototype.hasOwnProperty.call(PAGES, at[1].toLowerCase()) ? PAGES[at[1].toLowerCase()] : '');
}

/** Shop payments, newest first, back to `from`. Prompt sales are left out: the marketplace follows those up itself. */
export async function orders(env, from, pages = 5) {
  const out = [];
  for (let page = 1; page <= pages; page++) {
    const r = await fetch(PAYSTACK + '/transaction?status=success&perPage=100&page=' + page + '&from=' + encodeURIComponent(new Date(from).toISOString()), { headers: { Authorization: 'Bearer ' + env.PAYSTACK_SECRET_KEY }, signal: AbortSignal.timeout(15000) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.status === false) throw new Error(j.message || 'Paystack HTTP ' + r.status);
    for (const t of j.data || []) {
      const m = t.metadata || {}, who = t.customer || {}, email = String(who.email || '').toLowerCase(), product = productOf(t);
      if (AFTERCARE[product] && email) out.push({ ref: String(t.reference), product, email, name: words(String(m.customer_name || who.first_name || ''), 60), at: Date.parse(t.paid_at || t.created_at) || 0 });
    }
    if ((j.data || []).length < 100) break;
  }
  return out;
}
const EARLY = { 'early-monthly': 30, 'early-quarter': 91, 'early-annual': 365, bundle: 91 };

/** The shop's emails: did it arrive, help after five days, how did it go, and a warning before Early Access ends.
 *  Half a day, not a whole one, for the first: this runs once each morning, so it is the morning after.
 *  `parts(product, ref)`: what they bought, as links (partsFor in index.js). */
export function dueOrders(list, now, parts) {
  const out = [], ends = {};
  for (const o of [...list].sort((a, b) => a.at - b.at)) {           // paying early adds to what is left
    const days = EARLY[o.product]; if (!days) continue;
    const was = ends[o.email]; ends[o.email] = { ...o, ends: Math.max(o.at, was ? was.ends : 0) + days * DAY, first: !was && o.product === 'early-monthly' };
  }
  for (const o of Object.values(ends)) if (o.ends - now <= 3 * DAY && o.ends > now) out.push({ key: 'renew', sub: o.ref, email: o.email, args: { name: o.name, ends: o.ends, first: o.first } });
  const members = new Set();                                         // paying again for Early Access is not a new purchase to check on
  for (const o of [...list].sort((a, b) => a.at - b.at)) {
    const age = now - o.at, args = { name: o.name, at: o.at, key: o.product }, again = EARLY[o.product] && members.has(o.email);
    if (EARLY[o.product]) members.add(o.email);
    if (again && o.product !== 'bundle') continue;
    if (age >= DAY / 2 && age < 4 * DAY) out.push({ key: 'arrived', sub: o.ref, email: o.email, args: { ...args, parts: parts ? parts(o.product, o.ref) : null } });
    if (age >= 5 * DAY && age < 14 * DAY) out.push({ key: 'bought', sub: o.ref, email: o.email, args: { ...args, copy: AFTERCARE[o.product] } });
    if (age >= 21 * DAY && age < 35 * DAY) out.push({ key: 'heard', sub: o.ref, email: o.email, args });
  }
  return out;
}

/** The cron's job. Members, shop buyers, enquiries, then us. */
export async function runFollowups(env, now, deps = {}) {
  if (String(env.FOLLOW_UPS || '').toLowerCase() === 'off') return { off: true };
  if (!env.MARKET || !env.MARKET_SECRET || !env.BREVO_API_KEY || !env.BREVO_SENDER_EMAIL) return { error: 'not configured' };
  if (!(await mailUp(env, now))) return { down: true };
  const res = { sent: {}, failed: 0 }, own = admins(env);
  let left = PER_RUN;
  const go = async (x) => {
    if (left <= 0 || res.failed >= 3 || own.includes(x.email)) return;
    const r = await send(env, now, x);
    if (r === 'sent') { res.sent[x.key] = (res.sent[x.key] || 0) + 1; left--; } else if (r === 'failed') res.failed++;
  };

  // Enquiries first: there are few of them and they are worth the most.
  const { leads } = await call(env, { op: 'leads' }), day = new Date(now + 3 * HOUR).getUTCDay();
  for (const l of leads) if (l.status === 'talking' && now - (l.moved || l.at) >= 4 * DAY && now - (l.moved || l.at) < 21 * DAY) await go({ key: 'lead-check', sub: l.id, email: l.email, args: l });
  const waiting = leads.filter((l) => l.status === 'new' && !l.nudged && now - l.at >= DAY);
  if (waiting.length && day > 0 && day < 6) {
    if ((await send(env, now, { key: 'lead-nudge', sub: String(now), email: own[0], args: { leads: waiting } })) === 'sent') { for (const l of waiting) await call(env, { op: 'leadSet', id: l.id, set: { nudged: now } }); res.sent['lead-nudge'] = 1; }
  }

  // Shop buyers, once a day: it means reading a year of payments from Paystack.
  if (env.PAYSTACK_SECRET_KEY && new Date(now).getUTCHours() < 8) {
    try { for (const x of dueOrders(await orders(env, now - 370 * DAY), now, deps.parts && ((product, ref) => deps.parts(product, ref, env)))) await go(x); } catch (e) { res.orders = String((e && e.message) || e).slice(0, 120); }
  }

  const { people, cfg } = await call(env, { op: 'fuPeople', limit: PEOPLE_PER_RUN });
  if (people.length) {
    const board = people.some((p) => p.saved.length || M.wants(p.pf)) ? await openBoard(now) : null;
    if (!board) res.board = 'not read';
    for (const p of people) {
      if (left <= 0) break;
      const d = decide(p, { now, board, on: (k) => isOn(cfg, k) });
      if (!d) continue;
      const args = { ...d.args, name: p.name };
      if (d.key === 'applied') args.roles = await Promise.all(d.args.roles.map(async (job) => ({ job, link: API + '/account/answer?t=' + (await sign({ k: 'fa', u: p.uid, j: job.id, x: now + 90 * DAY }, env.MARKET_SECRET)) })));
      if (d.key === 'promptcheck') args.path = '/prompts/p/' + encodeURIComponent(d.args.pid) + '/';
      await go({ key: d.key, sub: d.sub, email: p.email, uid: p.uid, args, done: d.done });
    }
  }

  // Partner teams, on the first of the month. Off until someone switches it on.
  if (new Date(now + 3 * HOUR).getUTCDate() === 1 && deps.partners && isOn(cfg, 'partner-month')) for (const p of deps.partners(env)) {
    const s = await jobStatsSummary(env, now, 30, p.board).catch(() => null); if (!s || s.error || !s.totals.uniq) continue;
    const args = { partner: p.name, page: p.page, month: new Date(now - 2 * DAY).toLocaleDateString('en-GB', { month: 'long' }), visitors: s.totals.uniq, applies: s.totals.applies, top: (s.topApplied || []).slice(0, 3).map((x) => x.title + ' at ' + x.company) };
    for (const email of p.team) await go({ key: 'partner-month', sub: p.board + nairobi(now).slice(0, 7), email, args });
  }
  return res;
}

/* ------------------------------------------------------- pages and forms */

export const page = (title, inner, status = 200) => new Response('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>' + esc(title) + ' | The Tech Hut</title>'
  + '<style>body{margin:0;background:#eef6f3;font:17px/1.55 "Plus Jakarta Sans",Inter,Arial,sans-serif;color:#102c4f}main{max-width:560px;margin:0 auto;padding:clamp(28px,8vw,72px) 20px}div{background:#fff;border-radius:24px;padding:clamp(24px,6vw,40px)}h1{font-size:30px;line-height:1.15;letter-spacing:-.03em;margin:0 0 12px;text-wrap:balance}p{margin:0 0 14px}.b,button{display:inline-block;background:#0c7d62;color:#fff;border:0;border-radius:30px;padding:14px 24px;font-family:inherit;font-size:16px;font-weight:700;line-height:1.2;text-decoration:none;cursor:pointer;margin:8px 8px 0 0}.g{background:#eef6f3;color:#102c4f}blockquote{margin:0 0 14px;background:#eef6f3;border-radius:14px;padding:14px 16px}a{color:#0c7d62}:focus-visible{outline:3px solid #fbb91e;outline-offset:3px}</style>'
  + '<main><div>' + inner + '</div></main></html>', { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });
const act = (href, label, soft) => '<a class="b' + (soft ? ' g' : '') + '" href="' + href + '">' + label + '</a>';
export const ANSWERS = { interview: 'I have an interview', offer: 'I got it', none: 'No reply yet', skip: 'I did not apply' };

/**
 * The buttons in "Did you hear back?". Mail scanners open every link in a message, so a GET only
 * shows the page; the page's own script, or its button, then POSTs the answer.
 */
async function answer(req, env, url, now) {
  const t = await unsign(url.searchParams.get('t') || '', env.MARKET_SECRET, 'fa', now), a = url.searchParams.get('a') || '';
  if (!t || !Object.prototype.hasOwnProperty.call(ANSWERS, a)) return page('That link has expired', '<h1>That link has expired.</h1><p>You can still tell us how it went in your account.</p>' + act(SITE + '/account/#applied', 'Open my applications'), 400);
  if (req.method === 'GET') return page('One moment', '<h1>' + esc(ANSWERS[a]) + '</h1><p>Saving your answer. If nothing happens, press the button.</p><form method="post" action="' + esc(url.pathname + url.search) + '"><button>Save my answer</button></form><script>document.forms[0].submit()</script>');
  const r = await call(env, { op: 'acctApplied', uid: t.u, id: t.j, status: a });
  if (r.error) return page('Not on your list', '<h1>That role is no longer on your list.</h1>' + act(SITE + '/account/#applied', 'Open my applications'), 404);
  const j = r.job, role = '<b>' + esc(j.title) + '</b>' + (j.company ? ' at ' + esc(j.company) : ''), all = act(SITE + '/account/#applied', 'My applications', true);
  if (a === 'offer') return page('Hongera', '<h1>Hongera! That is wonderful news.</h1><p>' + role + '. We will stop asking about it.</p><p>Someone in the Hut is where you were a few months ago. Would you tell them how you did it? A few lines are enough.</p>' + act(SITE + '/stories/', 'Tell my story') + all);
  if (a === 'interview') return page('Good luck', '<h1>Good luck with the interview.</h1><p>' + role + '. Three things worth doing the evening before:</p><p><b>1.</b> Read the advert again and pick the three things they ask for most.<br><b>2.</b> For each, prepare one short story of something you did, with a number in it.<br><b>3.</b> Prepare one question of your own. “What would a good first three months look like?” always works.</p>' + act(SITE + '/account/#applied', 'My applications'));
  if (a === 'none') return page('Thank you for telling us', '<h1>Silence is common. Here is what helps.</h1><p>Send one short message about ' + role + ', then put your energy into the next one:</p><blockquote>Hello, I applied for the ' + esc(j.title) + ' role on ' + new Date(j.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' }) + '. I am still very interested. Is the role still open, and is there anything else you need from me? Thank you.</blockquote><p>Not sure the employer’s software could read your CV? <a href="' + SITE + '/cv-pack/">The free CV Pack</a> helps you check.</p>' + act(SITE + '/account/#matches', 'See roles that fit me') + all);
  return page('Thank you', '<h1>Thank you, noted.</h1><p>We will not ask about ' + role + ' again.' + (j.page ? ' If you still want it, <a href="' + SITE + '/jobs/role/' + encodeURIComponent(j.page) + '/">check whether it is open</a>.' : '') + '</p>' + act(SITE + '/account/#matches', 'See roles that fit me') + all);
}

/** One click, no sign-in. Gmail's own Unsubscribe button POSTs here. */
async function stop(req, env, url, now) {
  const t = await unsign(url.searchParams.get('t') || '', env.MARKET_SECRET, 'fs', now);
  if (!t) return page('That link is not valid', '<h1>That link is not valid.</h1><p>Write to info@thetechhut.co and we will stop the emails for you.</p>', 400);
  const r = await call(env, { op: 'fuStop', eh: t.h });
  return page('Stopped', '<h1>Done. We will not follow up again.</h1><p>No more follow-ups, tips or announcements. Receipts and sign-in links still come, because you ask for those yourself.</p>' + (r.daily ? '<p>You also get a daily email of new roles, because you turned it on. That one has its own switch.</p>' : '') + act(SITE + '/account/#emails', 'Choose my emails', true));
}

/** Follow-up routes under /account/ that need no sign-in, or null. */
export async function handleFollowPages(req, env, url, now) {
  if (req.method !== 'GET' && req.method !== 'POST') return null;
  if (url.pathname === '/account/answer') return answer(req, env, url, now);
  if (url.pathname === '/account/stop') return stop(req, env, url, now);
  return null;
}

/** POST /lead: a copy of an enquiry form, so it is answered at once and never forgotten. */
export async function handleLead(req, env, origin, { json, allowedOrigins }) {
  if (req.method !== 'POST') return json({ error: 'not found' }, 404, origin);
  if (!allowedOrigins.includes(origin)) return json({ error: 'forbidden' }, 403, origin);
  if (!env.MARKET || !env.MARKET_SECRET) return json({ error: 'not set up' }, 503, origin);
  const b = (await req.json().catch(() => null)) || {}, now = Date.now(), ip = req.headers.get('CF-Connecting-IP') || '';
  if (typeof b.website === 'string' && b.website.trim()) return json({ ok: true }, 200, origin);          // honeypot
  const email = typeof b.email === 'string' ? b.email.trim().toLowerCase() : '', eh = await sha256Hex(email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 200) return json({ error: 'Enter a valid email address.' }, 400, origin);
  const lim = await guard(env, { op: 'hit', keys: [{ k: 'ldi:' + ip, limit: LIMITS.ipBurst.limit, window: LIMITS.ipBurst.window }, { k: 'lde:' + eh, limit: 3, window: DAY }] });
  if (lim && lim.ok === false) return json({ error: 'Too many messages. Try again later.' }, 429, origin);
  if (!(await emailDomainOk(email))) return json({ error: 'That email address cannot receive mail.' }, 400, origin);
  // Names go into an email to an address nobody has proved is theirs: no links, no long text.
  const safe = (s, max) => { const w = words(s, max); return /https?:|www\.|\.[a-z]{2,}\/|@/i.test(w) ? '' : w; };
  const lead = { kind: b.kind === 'community' ? 'community' : 'advertise', email, name: safe(b.name, 60), org: safe(b.org, 80), phone: words(b.phone, 30), pkg: safe(b.pkg, 80), size: words(b.size, 80), city: words(b.city, 80), details: words(b.details, 1500) };
  const { id } = await call(env, { op: 'leadNew', lead });
  const sent = await send(env, now, { key: 'lead-ack', sub: nairobi(now), email, args: lead });
  return json({ ok: true, id, emailed: sent === 'sent' }, 200, origin);
}

/* --------------------------------------------------------- the dashboard */

/** /admin/follow, /admin/follow-switch, /admin/lead. Called by admin.js after it has checked the session. */
export async function adminFollow(env, route, b, me, now) {
  if (route === 'follow') {
    const [s, { leads }] = await Promise.all([call(env, { op: 'fuState' }), call(env, { op: 'leads' })]), month = nairobi(now).slice(0, 7);
    const stats = {};
    await Promise.all(EMAILS.filter((e) => (s.count[e.key] || {}).last > now - 31 * DAY).map(async (e) => {
      const r = await fetch('https://api.brevo.com/v3/smtp/statistics/aggregatedReport?days=30&tag=' + encodeURIComponent('fu-' + e.key), { headers: { 'api-key': env.BREVO_API_KEY, Accept: 'application/json' }, signal: AbortSignal.timeout(8000) }).catch(() => null);
      const j = r && r.ok ? await r.json().catch(() => null) : null;
      if (j) stats[e.key] = { delivered: j.delivered || 0, opens: j.uniqueOpens || 0, clicks: j.uniqueClicks || 0 };
    }));
    return { paused: String(env.FOLLOW_UPS || '').toLowerCase() === 'off', gap: GAP_DAYS, cap: DAY_CAP, today: s.day.day === nairobi(now) ? s.day.n : 0, stopped: s.stopped, news: s.news, said: s.said,
      emails: EMAILS.map((e) => ({ key: e.key, name: e.name, who: e.who, when: e.when, kind: e.kind, on: isOn(s.cfg, e.key), sent: (s.count[e.key] || {}).n || 0, month: ((s.count[e.key] || {}).m || {})[month] || 0, last: (s.count[e.key] || {}).last || null, stats: stats[e.key] || null })), leads };
  }
  if (route === 'follow-switch') { if (!BY[b.key]) return { error: 'Unknown email.' }; return call(env, { op: 'fuSwitch', key: b.key, on: !!b.on }); }
  if (route === 'lead') {
    const id = String(b.id || '');
    if (b.action === 'delete') return call(env, { op: 'leadSet', id, set: null });
    if (['new', 'talking', 'booked', 'closed'].includes(b.action)) return call(env, { op: 'leadSet', id, set: { status: b.action, moved: now } });
    if (b.action === 'results') {
      const views = Math.floor(Number(b.views)), clicks = Math.floor(Number(b.clicks));
      if (!(views >= 0 && clicks >= 0 && views < 1e7 && clicks < 1e7) || b.views === '' || b.clicks === '') return { error: 'Type the views and the clicks as numbers.' };
      const l = (await call(env, { op: 'leads' })).leads.find((x) => x.id === id); if (!l) return { error: 'That enquiry is gone.' };
      const r = await send(env, now, { key: 'lead-results', sub: id + ':' + nairobi(now), email: l.email, args: { ...l, views, clicks, note: words(b.note, 300) } });
      if (r !== 'sent') return { error: r === 'failed' ? 'Brevo did not accept the email. Try again later.' : 'Not sent: ' + r + '.' };
      return call(env, { op: 'leadSet', id, set: { status: 'closed', moved: now, results: { views, clicks, at: now } } });
    }
    return { error: 'Unknown action.' };
  }
  return null;
}
