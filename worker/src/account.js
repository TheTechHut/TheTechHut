/**
 * One Tech Hut account, for the whole site.
 *
 * It is the prompt marketplace's account (market.js: same people, same `u:` records, same
 * session token), opened up to the rest of the site, so nobody who joined there loses
 * anything or has to sign in again. The staff sign-ins (/admin/, /events/ posting and the
 * partner dashboards) are separate on purpose: a member session never opens them.
 *
 * Two ways in, one account per email address:
 *   - an emailed link (one use, 20 minutes), or
 *   - Sign in with Google. Google proves a Gmail or Workspace address by itself. For any
 *     other address Google may have checked it long ago, so the first time we email a link
 *     to that address too; after that Google works in one press.
 *
 * Stored in the Market object, beside u:<uid>:
 *   pf:<uid>   { country, cats, regions, level, skills, likes, nick, alert, alertAt, day, sent }
 *              their country (from the connection at sign-in until they choose), what they told us they want, their leaderboard name ('' = not on the boards),
 *              whether they asked for the daily email, and which roles it already carried
 *   or:<uid>   what they bought from the shop; buyers.js opens accounts for buyers
 *   sv:<uid>   [ { id, title, company, location, url, page, at } ]      saved jobs
 *   g:<hash>   uid      a Google account number, scrambled with MARKET_SECRET
 *   k:<nonce>  { keep, x }      what a guest chose before asking for a sign-in link, because the link often opens in
 *              another browser. Deleted when the link is used, or by the next cron run after it expires.
 *
 * Routes (POST, JSON, `session` in the body unless noted):
 *   /account/ways     {}                           -> { email, google }  how people can sign in right now: no email while Brevo is down
 *   /account/login    { email, next, view?, keep?, website } -> { ok }   email a link back to `next` (and its section, `view`)
 *                     keep: { profile?: {cats, regions, country, level}, alert?, jobs?: [ids] }   chosen before signing in
 *   /account/google   { credential, next, view?, keep? } -> { session, user, fresh } | { check: true } (link emailed)
 *   /account/session  { t }                        -> { session, user, fresh, kept? }  swap a link
 *   /account/me       { full? }                    -> { user, profile, saved, arcade }, and with full: games, prompts, orders
 *   /account/save     { profile: {…}, name? }      -> the same
 *   /account/job      { job, on }                  -> { saved }
 *   /account/apply    { job }                      -> { applied }        a role they pressed Apply on
 *   /account/applied  { id, status }               -> { applied }        interview | offer | none | skip | '' | gone
 *   /account/emails   { emails: { follow?, news? } } -> the same as me   follow-ups, and tips and news (followups.js)
 *   /account/letters  { set?, on?, role?, country? } -> { letters, already? }   our newsletters: which they get, or turn one on or off
 *   /account/arcade   { pid, sig? }                -> the same as me; moves this browser's play time in
 *   /account/export                                -> everything we hold on the account
 *   /account/close    { confirm: 'DELETE' }        -> { ok }
 *   GET|POST /account/unsubscribe?t=               stop the daily email
 *
 * runAlerts() is the daily email of matching roles, and runWelcomes() sends welcome emails that
 * could not go out at sign-in. Both are called by the Worker's cron.
 */
import { sign, unsign, meView, nameFromEmail, call, session, brevo, promptPath, LINK_TTL, SESSION_TTL } from './market.js';
import { LIMITS, guard, emailDomainOk, sha256Hex } from './payguard.js';
import { cleanName, verifyGoogleToken, hmac, stubOf, googlePid } from './games.js';
import { mailUp, PAUSED } from './mailstate.js';
import { LETTERS, lettersFor, setLetter } from './newsletter.js';
import { mailChoices, handleFollowPages, ANSWERS } from './followups.js';
import { handleDecline } from './buyers.js';
import M from '../../assets/js/match.js';
import { african, countryOf, PLACES } from './place.js';

const SITE = 'https://thetechhut.co', API = 'https://api.thetechhut.co';
const MIN = 60 * 1000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const MAX_SAVED = 100, MAX_SENT = 300, MAX_KEEP = 20;
export const GAME_CATS = ['africa', 'code', 'shooters', 'strategy', 'racing', 'puzzle', 'arcade', 'sandbox', 'io', 'retro', 'idle'];
const rid = (n) => { const a = new Uint8Array(n); crypto.getRandomValues(a); return [...a].map((x) => 'abcdefghijkmnpqrstuvwxyz23456789'[x % 32]).join(''); };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const words = (s, max) => (typeof s === 'string' ? s.replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '');
const pick = (list, from) => (Array.isArray(list) ? from.filter((x) => list.includes(x)) : []);

/* ------------------------------------------------------------------ input */

/** Only our own public pages, so a sign-in link can never send anyone elsewhere. */
export function safeNext(s) {
  if (typeof s !== 'string' || s.length > 200) return '/account/';
  const game = /^\/games\/play\/\?g=[a-z0-9-]{1,40}$/.test(s);
  if (!game && !/^\/([A-Za-z0-9_-][A-Za-z0-9_.-]*\/)*([A-Za-z0-9_-][A-Za-z0-9_.-]*)?$/.test(s)) return '/account/';
  return /^\/(admin|partner|gomycode)(\/|$)/i.test(s) ? '/account/' : s;
}
/** The part of one of our pages to open after signing in, such as `foryou` on /jobs/. */
export const safeView = (s) => (typeof s === 'string' && /^[a-z]{2,20}$/.test(s) && s !== 'signin' ? s : '');
export function cleanProfile(p, before = {}) {
  const out = { ...before };
  if ('cats' in p) out.cats = pick(p.cats, M.CATS);
  if ('regions' in p) out.regions = pick(p.regions, M.REGIONS);
  if ('country' in p) out.country = african(p.country);
  if ((out.regions || []).includes('Kenya') && 'regions' in p && (out.country || 'KE') === 'KE') {   // what Home was called before members had a country
    out.country = 'KE'; out.regions = pick(['Home', ...out.regions], M.REGIONS.filter((r) => r !== 'Kenya'));
  }
  if ('level' in p) out.level = Object.prototype.hasOwnProperty.call(M.LEVELS, p.level) ? p.level : '';
  if ('likes' in p) out.likes = pick(p.likes, GAME_CATS);
  if ('skills' in p) {
    const seen = new Set();
    out.skills = (Array.isArray(p.skills) ? p.skills : String(p.skills || '').split(',')).map((s) => words(s, 30))
      .filter((s) => s.length > 0 && /[\p{L}\p{N}]/u.test(s) && !/https?:|www\.|@/i.test(s) && !seen.has(s.toLowerCase()) && seen.add(s.toLowerCase())).slice(0, 12);
  }
  return out;
}
function cleanJob(j) {
  if (!j || typeof j !== 'object') return null;
  const url = typeof j.url === 'string' && /^https:\/\/[^\s"'<>]{4,600}$/.test(j.url) ? j.url : '';
  const page = typeof j.page === 'string' && /^[a-z0-9-]{1,140}$/.test(j.page) ? j.page : '';
  const id = words(String(j.id == null ? '' : j.id), 200), title = words(j.title, 160);
  if (!id || !title || (!url && !page)) return null;
  return { id, title, company: words(j.company, 100), location: words(j.location, 120), url, page };
}
/**
 * What a guest chose before asking for a link. Anyone can type anyone's address into that form, so nothing here is
 * free text: choices come from our own lists, and roles are ids, looked up on our own board when the link is used.
 */
export function cleanKeep(k) {
  if (!k || typeof k !== 'object') return null;
  const out = {}, p = k.profile && typeof k.profile === 'object' ? k.profile : {};
  const chosen = cleanProfile({ cats: p.cats, regions: p.regions, country: p.country, level: p.level });
  if (M.wants(chosen)) { out.profile = chosen; if (k.alert === true) out.alert = true; }
  const jobs = (Array.isArray(k.jobs) ? k.jobs : []).filter((x) => typeof x === 'string' && x).slice(0, MAX_KEEP).map((x) => words(x, 200));
  if (jobs.length) out.jobs = jobs;
  return Object.keys(out).length ? out : null;
}
async function fromBoard(ids) {
  try {
    const r = await fetch(SITE + '/data/jobs-board.json', { signal: AbortSignal.timeout(8000) });
    const by = new Map((await r.json()).jobs.map((j) => [String(j.id), j]));
    return ids.map((id) => cleanJob(by.get(id))).filter(Boolean);
  } catch (e) { return []; }
}
/** What the browser may see: not the list of roles already emailed. */
const view = (pf) => ({ country: pf.country || ((pf.regions || []).includes('Kenya') ? 'KE' : ''), cats: pf.cats || [], regions: (pf.regions || []).map((r) => (r === 'Kenya' && (pf.country || 'KE') === 'KE' ? 'Home' : r)), level: pf.level || '', skills: pf.skills || [], likes: pf.likes || [], nick: pf.nick || '', alert: !!pf.alert });

/* ------------------------------------------------- inside the Market object */

/** Finds or creates the member for a proven email address. Shared by links and Google. */
export async function enter(st, { email, g, news }, now) {
  const eh = await sha256Hex(email);
  let uid = await st.get('e:' + eh);
  let u = uid && (await st.get('u:' + uid));
  if (!u) {
    uid = rid(12);
    u = { id: uid, email, name: nameFromEmail(email), created: now, welcome: 'pending' };
    await st.put({ ['u:' + uid]: u, ['e:' + eh]: uid });
    await st.delete('nx:' + eh);             // they came back by themselves: purchases may join this account again (buyers.js)
  } else if (u.auto) {                       // we opened it when they bought something; this is the day they join
    delete u.auto; delete u.tell; u.created = now; u.welcome = 'pending'; await st.put('u:' + uid, u);
  }
  if (news && !u.news) {                     // they ticked "tips and news": when they said yes
    u.news = now; delete u.noNews; await st.put('u:' + u.id, u);
  }
  if (g) {
    if (!(u.g || []).includes(g)) { u.g = [...(u.g || []), g]; await st.put('u:' + u.id, u); }
    await st.put('g:' + g, u.id);
  }
  return u;
}

async function sweepKept(st, now) {
  const old = [...(await st.list({ prefix: 'k:' }))].filter(([, v]) => v.x < now).map(([k]) => k);
  if (old.length) await st.delete(old);
}

/** The account's own operations; null if `b.op` is not one of them. */
export async function accountOp(st, b, now) {
  const u = b.uid ? await st.get('u:' + b.uid) : null;
  const need = ['acct', 'acctPlace', 'acctSave', 'acctJob', 'acctKeep', 'acctClose', 'alertDone'].includes(b.op);
  if (need && !u) return { error: 'no user' };
  const all = async () => ({ user: meView(u), profile: (await st.get('pf:' + u.id)) || {}, saved: (await st.get('sv:' + u.id)) || [],
    applied: (await st.get('ap:' + u.id)) || [], emails: await mailChoices(st, u) });
  switch (b.op) {
    case 'google': {
      const uid = await st.get('g:' + b.g);
      const known = uid && (await st.get('u:' + uid));
      if (known) { if (b.news) await enter(st, { email: known.email, news: true }, now); return { user: meView(known), welcome: known.welcome === 'pending' }; }
      if (!b.sure) return { check: true };                       // confirm this address by email first
      const made = await enter(st, { email: b.email, g: b.g, news: b.news }, now);
      return { user: meView(made), welcome: made.welcome === 'pending', fresh: made.created === now };
    }
    case 'acct': {
      if (!b.quiet && now - (u.seen || 0) > DAY / 2) { u.seen = now; await st.put('u:' + u.id, u); }      // for "while you were away"
      return all();
    }
    case 'acctPlace': {                                       // where they signed in from, until they choose for themselves
      const pf = (await st.get('pf:' + u.id)) || {};
      if (pf.country === undefined) { pf.country = (pf.regions || []).includes('Kenya') ? 'KE' : african(b.country); if (pf.country) await st.put('pf:' + u.id, pf); }
      return all();
    }
    case 'acctSave': {
      const before = (await st.get('pf:' + u.id)) || {};
      const pf = { ...cleanProfile(b.profile || {}, before) };
      if ('nick' in (b.profile || {})) pf.nick = b.profile.nick;   // already checked by the Worker
      if ('alert' in (b.profile || {})) {
        const on = !!b.profile.alert;
        if (on && !before.alert) pf.alertAt = now;                 // when they asked for it
        pf.alert = on;
      }
      await st.put('pf:' + u.id, pf);
      if (b.name && b.name !== u.name) { u.name = b.name; await st.put('u:' + u.id, u); }
      return all();
    }
    case 'acctJob': {
      let list = ((await st.get('sv:' + u.id)) || []).filter((x) => x.id !== b.job.id);
      if (b.on) list = [{ ...b.job, at: now }, ...list].slice(0, MAX_SAVED);
      await st.put('sv:' + u.id, list);
      return { saved: list };
    }
    case 'keep': {                                            // stored beside the link, never inside it
      await sweepKept(st, now);
      await st.put('k:' + b.nonce, { keep: b.keep, x: b.x }); return { ok: true };
    }
    case 'acctKeep': {        // choices and roles from before they signed in. Never over the choices of someone who has some.
      const kept = {}, k = b.keep;
      if (k.profile) {
        const pf = (await st.get('pf:' + u.id)) || {}, same = JSON.stringify(cleanProfile({ cats: pf.cats, regions: pf.regions, country: pf.country, level: pf.level })) === JSON.stringify(k.profile);
        if (!M.wants(pf) || same) {
          Object.assign(pf, k.profile);
          if (k.alert && !pf.alert) { pf.alert = true; pf.alertAt = now; }
          await st.put('pf:' + u.id, pf); kept.choices = true; if (k.alert) kept.alert = true;
        } else { kept.had = true; if (k.alert && !pf.alert) kept.noAlert = true; }
      }
      const list = (await st.get('sv:' + u.id)) || [], add = (b.jobs || []).filter((j) => !list.some((x) => x.id === j.id));
      if (add.length) await st.put('sv:' + u.id, [...add.map((j) => ({ ...j, at: now })), ...list].slice(0, MAX_SAVED));
      if ((b.jobs || []).length) { kept.jobs = b.jobs.length; kept.title = b.jobs[0].title; }
      return { kept };
    }
    case 'joinStats': {       // for the dashboard: totals only, no names
      const day = (t) => new Date(t + 3 * HOUR).toISOString().slice(0, 10);
      let joined = 0, returned = 0;
      for (const w of (await st.list({ prefix: 'u:' })).values()) {
        if (w.created < b.from || w.auto) continue;
        joined++;
        const did = [...((await st.get('sv:' + w.id)) || []), ...((await st.get('ap:' + w.id)) || [])];
        if (did.some((x) => x.at > w.created && x.at - w.created <= 14 * DAY && day(x.at) !== day(w.created))) returned++;
      }
      return { joined, returned };
    }
    case 'acctClose': {
      // Buyers keep what they paid for, so a sold prompt is hidden, not erased. Payment records stay for tax rules.
      const dropped = [];
      for (const p of [...(await st.list({ prefix: 'p:' })).values()].filter((x) => x.uid === u.id)) {
        if (p.sales > 0) { p.hidden = true; await st.put('p:' + p.id, p); }
        else { dropped.push(...(p.media || [])); await st.delete('p:' + p.id); }
      }
      const eh = await sha256Hex(u.email), l = await st.get('ml:' + eh);
      if (l && l.off) await st.put('ml:' + eh, { sent: {}, off: l.off }); else await st.delete('ml:' + eh);    // a "stop" outlives the account, as a scrambled address only
      if (((await st.get('or:' + u.id)) || []).length) await st.put('nx:' + eh, now);         // held purchases: do not open another by ourselves
      await st.delete(['u:' + u.id, 'e:' + eh, 'or:' + u.id, 'pf:' + u.id, 'sv:' + u.id, 'ap:' + u.id, ...(u.g || []).map((g) => 'g:' + g)]);
      return { ok: true, dropped };
    }
    case 'welcomeDue': {        // opened an account while email was down: see runWelcomes()
      await sweepKept(st, now);
      const due = [];
      for (const w of (await st.list({ prefix: 'u:' })).values()) {
        if (w.welcome === 'pending' && w.created > now - WELCOME_FOR && w.created < now - WELCOME_AFTER && due.length < b.limit) due.push({ uid: w.id, email: w.email, name: w.name });
      }
      return { due };
    }
    case 'alertDue': {
      const due = [];
      let left = 0;
      for (const [k, pf] of await st.list({ prefix: 'pf:' })) {
        if (!pf.alert || pf.day === b.day || !M.wants(pf)) continue;
        if (due.length >= b.limit) { left++; continue; }
        const who = await st.get('u:' + k.slice(3));
        if (who) due.push({ uid: who.id, email: who.email, name: who.name, profile: pf });
      }
      return { due, left };
    }
    case 'alertDone': {
      const pf = (await st.get('pf:' + u.id)) || {};
      pf.day = b.day; pf.sent = [...(b.ids || []), ...(pf.sent || [])].slice(0, MAX_SENT);
      await st.put('pf:' + u.id, pf); return { ok: true };
    }
    case 'alertOff': {
      const pf = await st.get('pf:' + b.uid); if (!pf) return { ok: false };
      pf.alert = false; await st.put('pf:' + b.uid, pf); return { ok: true };
    }
  }
  return null;
}

/* ------------------------------------------------------------------ emails */

const shell = (inner) => '<div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#102c4f;line-height:1.55">'
  + '<p style="font-weight:800;font-size:18px;letter-spacing:.5px;margin:0">THE TECH HUT</p><p style="margin:0 0 20px;font-size:13px;color:#526579">A home for tech people.</p>' + inner + '</div>';
const button = (href, label) => '<p style="margin:22px 0"><a href="' + href + '" style="background:#0c7d62;color:#fff;padding:13px 24px;border-radius:30px;text-decoration:none;font-weight:700">' + label + '</a></p>';

/** keep: what they chose before asking. If the link turns an email on, the email says so. */
export function linkEmail(link, keep) {
  const p = keep && keep.alert && keep.profile, where = p && (p.regions || []).includes('Home') ? PLACES.from(p.country) : 'Africa';
  const on = p ? 'It also turns on an email when a new ' + ((p.cats || [])[0] ? p.cats[0] + ' ' : '') + 'role opens in ' + where + ', as you asked: one a day at most, and one click stops it.' : '';
  return { subject: 'Your Tech Hut sign-in link',
    html: shell('<p style="font-size:17px">Press the button to sign in. There is no password, and if you are new, this creates your account.</p>' + (on ? '<p>' + esc(on) + '</p>' : '') + button(link, 'Sign in to The Tech Hut')
      + '<p style="font-size:13px;color:#526579">The link works once, for 20 minutes. If you did not ask for it, ignore this email: nothing happens.</p>'),
    text: 'Sign in to The Tech Hut (works once, for 20 minutes):\n\n' + link + (on ? '\n\n' + on : '') + '\n\nIf you did not ask for it, ignore this email.\n' };
}
/**
 * Sent once to every new account: straight after the first sign-in (opened()), or by the cron
 * (runWelcomes()) if Brevo was down at that moment. The links carry utm_campaign=welcome, so
 * the dashboard's Campaigns tables show what new people open. No counts in here: they go out of date.
 */
export function accountWelcome(u) {
  const name = u && u.name ? String(u.name) : '';
  const tag = '?utm_source=email&utm_medium=email&utm_campaign=welcome';
  const steps = [
    ['Say what you want', 'Pick your field, level and place once. The jobs board then shows the roles that fit you.', '/account/' + tag + '#jobs', 'Set up my matches'],
    ['Save the good ones', 'Press Save on any role. It stays in your account, on your phone and your laptop.', '/jobs/' + tag, 'Open the jobs board'],
    ['Get your CV past the software', 'The free CV Pack shows which hiring systems the big Kenyan tech employers use, and the rules that work in all of them.', '/cv-pack/' + tag, 'Get the free CV Pack'],
  ];
  const more = [['Hackathons you can enter from Kenya', '/hackathons/' + tag], ['The Daily Savannah, tech news every evening', '/blog/daily/' + tag],
    ['AI prompts to use, share or sell', '/prompts/' + tag], ['The games arcade, for when you need a break', '/games/' + tag]];
  const font = "font-family:'Plus Jakarta Sans',Inter,Arial,sans-serif;";
  const row = (inner, style) => '<tr><td style="' + style + '">' + inner + '</td></tr>';
  const html = '<div style="display:none;max-height:0;overflow:hidden;opacity:0">Three quick things to do first. The first takes about a minute.</div>'
    + '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef6f3;border-collapse:collapse"><tr><td align="center" style="padding:24px 12px">'
    + '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:24px;border-collapse:separate;overflow:hidden;' + font + 'color:#102c4f">'
    + row('<table role="presentation" cellpadding="0" cellspacing="0"><tr><td><img src="' + SITE + '/assets/img/favicon-192.png" width="48" height="48" alt="" style="display:block;border-radius:12px"></td>'
      + '<td style="padding-left:12px;' + font + 'color:#ffffff;font-weight:800;font-size:17px;line-height:1.25">THE TECH HUT<br><span style="font-weight:500;font-size:13px;color:#cfe3dd">A home for tech people.</span></td></tr></table>'
      + '<h1 style="margin:30px 0 8px;' + font + 'font-size:36px;line-height:1.1;letter-spacing:-1px;color:#ffffff">Karibu' + (name ? ', ' + esc(name) : '') + '.</h1>'
      + '<p style="margin:0;font-size:17px;line-height:1.5;color:#dcebe6">Your account is ready. Here are three things worth doing first.</p>', 'background:#102c4f;padding:30px 32px 34px')
    + steps.map(([h, p, href, label], i) => row('<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td width="44" valign="top"><div style="width:34px;height:34px;border-radius:17px;background:#fbb91e;color:#102c4f;text-align:center;line-height:34px;font-weight:800;font-size:16px">' + (i + 1) + '</div></td>'
      + '<td valign="top"><p style="margin:0 0 4px;font-size:19px;font-weight:800;letter-spacing:-.3px">' + h + '</p><p style="margin:0 0 ' + (i ? 6 : 14) + 'px;font-size:16px;line-height:1.5;color:#3f546c">' + p + '</p>'
      + (i ? '<a href="' + SITE + href + '" style="color:#0c7d62;font-weight:700;font-size:16px">' + label + '</a>'
        : '<a href="' + SITE + href + '" style="display:inline-block;background:#0c7d62;color:#ffffff;padding:14px 26px;border-radius:30px;text-decoration:none;font-weight:700;font-size:16px">' + label + '</a>')
      + '</td></tr></table>', 'padding:' + (i ? 22 : 32) + 'px 32px 0')).join('')
    + row('<div style="background:#eef6f3;border-radius:16px;padding:20px 22px"><p style="margin:0 0 8px;font-weight:800;font-size:16px">Also in the Hut</p>'
      + more.map(([t, h]) => '<p style="margin:0 0 6px;font-size:16px;line-height:1.5"><a href="' + SITE + h + '" style="color:#0c7d62;font-weight:600">' + t + '</a></p>').join('') + '</div>', 'padding:30px 32px 0')
    + row('<p style="margin:0 0 14px;font-size:16px;line-height:1.5">Stuck, or looking for something we don&rsquo;t have? Reply to this email. A person reads it.</p>'
      + '<p style="margin:0;font-size:13px;line-height:1.5;color:#526579">You get this once, because you opened a Tech Hut account. There is no password: sign in with Google or an emailed link. You can download or delete your data on <a href="' + SITE + '/account/" style="color:#526579">your account page</a> at any time.</p>', 'padding:26px 32px 32px')
    + '</table></td></tr></table>';
  return { subject: 'Karibu' + (name ? ', ' + name : '') + '. Your Tech Hut account is ready', html,
    text: 'Karibu' + (name ? ', ' + name : '') + '.\n\nYour Tech Hut account is ready. Three things worth doing first:\n\n'
      + steps.map(([h, p, href], i) => (i + 1) + '. ' + h + '. ' + p + '\n   ' + SITE + href).join('\n\n') + '\n\nAlso in the Hut:\n' + more.map(([t, h]) => '- ' + t + ': ' + SITE + h).join('\n')
      + '\n\nStuck? Reply to this email. A person reads it.\nYou get this once, because you opened a Tech Hut account. Download or delete your data any time: ' + SITE + '/account/\n' };
}
const jobUrl = (j) => (j.page ? SITE + '/jobs/role/' + encodeURIComponent(j.page) + '/' : j.url);
export function alertEmail(name, matches, remote, unsub, country) {
  const n = matches.length, first = matches[0].job;
  const subject = n === 1 ? first.title + ' at ' + (first.company || 'a new employer') : n + ' new roles for you: ' + first.title + ' and more';
  const rows = matches.map(({ job: j, why }) => '<div style="border:1px solid #dce8e5;border-radius:14px;padding:14px 16px;margin:0 0 10px"><a href="' + esc(jobUrl(j)) + '" style="color:#102c4f;font-weight:700;font-size:16px;text-decoration:none">' + esc(j.title) + '</a>'
    + '<div style="font-size:14px;color:#526579">' + esc([j.company, j.location].filter(Boolean).join(' · ')) + '</div>' + (why.length ? '<div style="font-size:13px;color:#0c7d62">Matches: ' + esc(why.slice(0, 4).join(', ')) + '</div>' : '') + '</div>').join('');
  const place = PLACES.name(country) ? PLACES.from(country) : '', there = place ? matches.filter(({ job: j }) => PLACES.inside(j, country)).length : 0;
  const where = there ? (there === n ? (n === 1 ? ' It is in ' : ' They are in ') + place + '.' : ' ' + there + (there === 1 ? ' is in ' : ' are in ') + place + ', listed first.') : '';
  const more = remote ? '<p>There ' + (remote === 1 ? 'is 1 more remote role' : 'are ' + remote + ' more remote roles') + ' that fit you on the site.</p>' : '';
  return { subject: subject.slice(0, 140),
    html: shell('<p style="font-size:17px">Hi ' + esc(name) + ', here ' + (n === 1 ? 'is a new role that fits' : 'are new roles that fit') + ' what you asked for.' + esc(where) + '</p>' + rows + more + button(SITE + '/jobs/#foryou', 'See all my matches')
      + '<p style="font-size:13px;color:#526579">You get this because you turned on daily matches in your Tech Hut account. <a href="' + SITE + '/account/#jobs" style="color:#526579">Change what you see</a> or <a href="' + unsub + '" style="color:#526579">stop these emails</a>.</p>'),
    text: 'Hi ' + name + ',\n\n' + (where ? where.trim() + '\n\n' : '') + matches.map(({ job: j }) => '- ' + j.title + ', ' + [j.company, j.location].filter(Boolean).join(', ') + '\n  ' + jobUrl(j)).join('\n') + '\n\nAll your matches: ' + SITE + '/jobs/#foryou\nStop these emails: ' + unsub + '\n' };
}

/* ------------------------------------------------------------- daily email */

export const ALERTS_PER_RUN = 30;
/**
 * New roles (data/jobs-new.json, written by scripts/build_jobs_board.js) matched to everyone
 * who asked for them. At most one email a day each, never an empty one, never the same role
 * twice. Runs a few times each morning; people left over from one run are first in the next.
 * Remote-anywhere roles are counted, not listed: they are the paid list's, as in send_digest.py.
 */
export async function runAlerts(env, now) {
  if (!env.MARKET || !env.MARKET_SECRET || !env.BREVO_API_KEY || !env.BREVO_SENDER_EMAIL || env.JOB_ALERTS === 'off') return { off: true };
  const day = new Date(now + 3 * HOUR).toISOString().slice(0, 10);              // Nairobi date
  const { due, left } = await call(env, { op: 'alertDue', day, limit: ALERTS_PER_RUN });
  if (!due.length) return { sent: 0, due: 0 };
  const r = await fetch(SITE + '/data/jobs-new.json?t=' + Math.floor(now / HOUR), { signal: AbortSignal.timeout(15000) });
  const d = r.ok ? await r.json().catch(() => null) : null;
  if (!d || !Array.isArray(d.jobs) || now - Date.parse(d.updated) > 36 * HOUR) return { error: 'jobs-new.json is missing or old' };
  let sent = 0, none = 0, failed = 0;
  for (const p of due) {
    const seen = new Set(p.profile.sent || []);
    const fits = M.jobs(p.profile, d.jobs.filter((j) => !seen.has(j.id)), now);
    const near = fits.filter((m) => m.job.region !== 'Remote'), own = (m) => M.local(p.profile, m.job);
    const list = [...near.filter(own), ...near.filter((m) => !own(m))].slice(0, 10);          // their own country first
    if (!list.length) { none++; await call(env, { op: 'alertDone', uid: p.uid, day, ids: [] }); continue; }
    const unsub = API + '/account/unsubscribe?t=' + (await sign({ k: 'ju', u: p.uid, x: now + 400 * DAY }, env.MARKET_SECRET));
    const ok = await brevo(env, p.email, alertEmail(p.name, list, fits.length - near.length, unsub, p.profile.country), 'job-matches',
      { 'List-Unsubscribe': '<' + unsub + '>', 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' });
    if (ok) { sent++; await call(env, { op: 'alertDone', uid: p.uid, day, ids: list.map((m) => m.job.id) }); } else failed++;
  }
  return { sent, none, failed, left };
}

/* ----------------------------------------------------------- late welcomes */

const WELCOMES_PER_RUN = 20, WELCOME_FOR = 14 * DAY, WELCOME_AFTER = 10 * MIN;
/** The welcome email for new accounts whose first try failed. Not before 10 minutes, so it never races the sign-in, nor after 14 days. */
export async function runWelcomes(env, now) {
  if (!env.MARKET || !env.MARKET_SECRET || !env.BREVO_API_KEY || !env.BREVO_SENDER_EMAIL) return { off: true };
  const { due } = await call(env, { op: 'welcomeDue', limit: WELCOMES_PER_RUN });
  if (!due.length) return { sent: 0 };
  if (!(await mailUp(env, now))) return { sent: 0, waiting: due.length, down: true };
  let sent = 0;
  for (const p of due) {
    if (!(await brevo(env, p.email, accountWelcome(p), 'account-welcome'))) break;      // still down: leave the rest for the next run
    await call(env, { op: 'welcomed', uid: p.uid }); sent++;
  }
  return { sent, waiting: due.length - sent };
}

/* ------------------------------------------------------------------ routes */

const arcadeKey = (env) => env.GAMES_SECRET || env.MARKET_SECRET;
const arcadeOp = async (env, body) => (await stubOf(env).fetch('https://game-stats/' + body.op, { method: 'POST', body: JSON.stringify(body) })).json();
/** The member's leaderboard identity: a scrambled id, so the boards never hold the account id. */
export async function arcadeId(env, uid) {
  const pid = 'a_' + (await hmac(env.MARKET_SECRET, 'arcade:' + uid)).slice(0, 22);
  return { pid, sig: await hmac(arcadeKey(env), pid) };
}
async function everything(env, r) {
  const nick = (r.profile && r.profile.nick) || '';
  return { user: r.user, profile: view(r.profile || {}), saved: r.saved || [], applied: r.applied || [], emails: r.emails || { follow: true, news: false }, arcade: nick ? { ...(await arcadeId(env, r.user.id)), name: nick } : null };
}

async function mailLink(env, email, { next, view: at, keep }, ip, g, news) {
  if (!env.BREVO_API_KEY || !env.BREVO_SENDER_EMAIL) return { status: 503, error: 'Sign-in emails are switching on. Try again soon.' };
  if (!(await mailUp(env))) return { status: 503, down: true, error: g   // g: Google signed them in, but this address needs a link first
    ? 'We confirm this address by email the first time, and the service that sends our emails is down. Use a Gmail or Google Workspace account, or try again later.' : PAUSED };
  const lim = await guard(env, { op: 'hit', keys: [                              // shared with the marketplace's own limits
    { k: 'mlb:' + ip, limit: LIMITS.ipBurst.limit, window: LIMITS.ipBurst.window },
    { k: 'mle:' + (await sha256Hex(email)), limit: LIMITS.emailDay.limit, window: LIMITS.emailDay.window }] });
  if (lim && lim.ok === false) return { status: 429, error: 'Too many sign-in emails. Wait a few minutes and try again.' };
  if (!(await emailDomainOk(email))) return { status: 400, error: 'That email address cannot receive mail. Check the part after the @.' };
  const nonce = rid(16), x = Date.now() + LINK_TTL, kept = cleanKeep(keep), to = safeNext(next);
  if (kept) await call(env, { op: 'keep', nonce, keep: kept, x });
  const t = await sign({ k: 'l', a: 1, e: email, n: nonce, x, ...(g ? { g } : {}), ...(news ? { w: 1 } : {}) }, env.MARKET_SECRET);
  return (await brevo(env, email, linkEmail(SITE + to + '#' + (safeView(at) && to === next ? safeView(at) + '&' : '') + 'signin=' + t, kept), 'account-login')) ? { ok: true } : { status: 502, down: true, error: 'We could not send the email just now. Try again in a few minutes, or use Google.' };
}
async function opened(env, r, now, country) {
  if (country) await call(env, { op: 'acctPlace', uid: r.user.id, country });
  if (r.welcome && (await brevo(env, r.user.email, accountWelcome(r.user), 'account-welcome'))) await call(env, { op: 'welcomed', uid: r.user.id });
  return { session: await sign({ k: 's', u: r.user.id, x: now + SESSION_TTL }, env.MARKET_SECRET), user: r.user };
}

export async function handleAccount(req, env, url, origin, { json, allowedOrigins, shopItem }) {
  const route = url.pathname.slice(9), now = Date.now();
  if (!env.MARKET || !env.MARKET_SECRET) return json({ error: 'Accounts are switching on. Try again soon.' }, 503, origin);
  const own = await handleFollowPages(req, env, url, now);       // the buttons and stop link in follow-up emails
  if (own) return own;
  const gone = await handleDecline(req, env, url, now);           // "delete it" in a buyer's receipt
  if (gone) return gone;

  if (route === 'unsubscribe' && (req.method === 'GET' || req.method === 'POST')) {
    const t = await unsign(url.searchParams.get('t') || '', env.MARKET_SECRET, 'ju', now);
    if (t) await call(env, { op: 'alertOff', uid: t.u });
    return new Response('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Daily matches | The Tech Hut</title><body style="margin:40px auto">'
      + shell('<h1 style="font-size:26px">' + (t ? 'Daily matches are off.' : 'That link is not valid.') + '</h1><p>' + (t ? 'Your matches are still on the jobs board whenever you want them.' : 'Turn the email off on your account page, or write to info@thetechhut.co.') + '</p>' + button(SITE + '/account/#jobs', 'Open my account')) + '</body>',
      { status: t ? 200 : 400, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });
  }
  if (req.method !== 'POST') return json({ error: 'not found' }, 404, origin);
  if (!allowedOrigins.includes(origin)) return json({ error: 'forbidden' }, 403, origin);
  const b = (await req.json().catch(() => null)) || {};
  const ip = req.headers.get('CF-Connecting-IP') || '';

  // Asked each time the sign-in window opens. Without Google set up, email is the only way in, so it is never hidden.
  if (route === 'ways') return json({ email: !env.GOOGLE_CLIENT_ID || (await mailUp(env, now)), google: !!env.GOOGLE_CLIENT_ID }, 200, origin);

  if (route === 'login') {
    if (typeof b.website === 'string' && b.website.trim()) return json({ ok: true }, 200, origin);   // honeypot
    const email = typeof b.email === 'string' ? b.email.trim().toLowerCase() : '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 200) return json({ error: 'Enter a valid email address.' }, 400, origin);
    const r = await mailLink(env, email, b, ip, null, b.news === true);
    return r.ok ? json({ ok: true }, 200, origin) : json({ error: r.error, ...(r.down ? { emailDown: true } : {}) }, r.status, origin);
  }

  if (route === 'google') {
    if (!env.GOOGLE_CLIENT_ID) return json({ error: 'Google sign-in is switching on. Use your email instead.' }, 503, origin);
    const lim = await guard(env, { op: 'hit', keys: [{ k: 'agl:' + ip, limit: 30, window: HOUR }] });
    if (lim && lim.ok === false) return json({ error: 'Too many tries. Wait a few minutes and try again.' }, 429, origin);
    let p = null;
    try { p = await verifyGoogleToken(b.credential, env.GOOGLE_CLIENT_ID); } catch (e) { return json({ error: 'Could not check with Google. Try again, or use your email.' }, 502, origin); }
    const email = p && typeof p.email === 'string' ? p.email.trim().toLowerCase() : '';
    if (!p || !email || p.email_verified !== true) return json({ error: 'Google could not confirm that account. Use your email instead.' }, 401, origin);
    const g = (await hmac(env.MARKET_SECRET, 'google:' + p.sub)).slice(0, 32);
    // Google runs these addresses itself, so its word is enough. See the note at the top.
    const sure = /@(gmail|googlemail)\.com$/.test(email) || (typeof p.hd === 'string' && email.endsWith('@' + p.hd.toLowerCase()));
    const r = await call(env, { op: 'google', g, email, sure, news: b.news === true });
    if (r.check) {
      const m = await mailLink(env, email, b, ip, g, b.news === true);
      return m.ok ? json({ check: true, email }, 200, origin) : json({ error: m.error }, m.status, origin);
    }
    // Play time from the arcade's old Google sign-in is the same person's: bring it along.
    if (env.GAME_STATS && env.GAMES_SECRET) {
      try {
        const old = await googlePid(env, p.sub);
        const me = await arcadeId(env, r.user.id);
        const acct = await call(env, { op: 'acct', uid: r.user.id });
        const moved = await arcadeOp(env, { op: 'merge', from: old, to: me.pid, name: acct.profile.nick || '' });
        if (moved.name && !acct.profile.nick) await call(env, { op: 'acctSave', uid: r.user.id, profile: { nick: moved.name } });
      } catch (e) { /* sign-in matters more; the next one tries again */ }
    }
    return json({ ...(await opened(env, r, now, countryOf(req))), fresh: !!r.fresh }, 200, origin);
  }

  if (route === 'session') {
    const p = await unsign(b.t, env.MARKET_SECRET, 'l', now);
    if (!p) return json({ error: 'That sign-in link has expired or is not valid. Ask for a new one.' }, 400, origin);
    const r = await call(env, { op: 'login', email: p.e, nonce: p.n, g: p.g, news: !!p.w });
    if (r.error) return json({ error: 'That sign-in link was already used. Ask for a new one.' }, 400, origin);
    let kept;
    if (r.keep) {
      const jobs = r.keep.jobs ? await fromBoard(r.keep.jobs) : [];
      kept = (await call(env, { op: 'acctKeep', uid: r.user.id, keep: r.keep, jobs })).kept;
      if (r.keep.jobs && jobs.length < r.keep.jobs.length) kept.missed = r.keep.jobs.length - jobs.length;
    }
    return json({ ...(await opened(env, r, now, countryOf(req))), fresh: !!r.fresh, ...(kept ? { kept } : {}) }, 200, origin);
  }

  const u = await session(env, b.session, now);
  if (!u) return json({ error: 'signin' }, 401, origin);

  if (route === 'me') {
    let acct = await call(env, { op: 'acct', uid: u.id });
    const from = acct.profile.country === undefined ? countryOf(req) : '';      // members from before accounts had a country
    if (from) acct = await call(env, { op: 'acctPlace', uid: u.id, country: from });
    const out = await everything(env, acct);
    if (b.full === true) {        // the dashboard (/account/) also shows play time and prompts
      const [games, market, shop] = await Promise.all([
        out.arcade && env.GAME_STATS ? arcadeOp(env, { op: 'card', pid: out.arcade.pid }).catch(() => null) : null,
        call(env, { op: 'me', uid: u.id }), call(env, { op: 'buyerOrders', uid: u.id })]);
      out.orders = shopItem ? shop.orders.map((o) => shopItem(o, env, now)).filter(Boolean) : [];
      out.games = (games && games.me) || null;
      out.prompts = { mine: (market.mine || []).map((p) => ({ title: p.title, price: p.price, sales: p.sales || 0, hidden: !!p.hidden, path: p.path })),
        bought: (market.bought || []).map((p) => ({ title: p.title, amount: p.amount || 0, at: p.at, path: p.path })) };
    }
    return json(out, 200, origin);
  }

  if (route === 'save') {
    const p = b.profile && typeof b.profile === 'object' ? { ...b.profile } : {};
    let name;
    if ('name' in b) {
      name = words(b.name, 30);
      if (name.length < 2 || /https?:|www\.|[<>{}\\@]/i.test(name)) return json({ error: 'Use 2 to 30 letters or numbers for your name.' }, 400, origin);
    }
    const before = await call(env, { op: 'acct', uid: u.id });
    const was = before.profile.nick || '';
    if ('nick' in p) {
      p.nick = p.nick ? cleanName(String(p.nick)) : '';
      if (p.nick === null) return json({ error: 'That name can\u2019t go on a public board. Use 2 to 20 letters, numbers, spaces, dots or dashes.', field: 'nick' }, 400, origin);
    }
    const r = await call(env, { op: 'acctSave', uid: u.id, profile: p, name });
    if (env.GAME_STATS && 'nick' in p && p.nick !== was) {
      const me = await arcadeId(env, u.id);
      // '' takes them off the boards and deletes their play records, as "Leave the leaderboard" always has.
      await arcadeOp(env, p.nick ? { op: 'rename', pid: me.pid, name: p.nick } : { op: 'forget', pid: me.pid });
    }
    return json(await everything(env, r), 200, origin);
  }

  if (route === 'job') {
    const job = cleanJob(b.job);
    if (!job) return json({ error: 'Could not save that role.' }, 400, origin);
    return json(await call(env, { op: 'acctJob', uid: u.id, job, on: b.on !== false }), 200, origin);
  }

  if (route === 'apply') {                   // pressed Apply while signed in: we ask how it went two weeks later
    const job = cleanJob(b.job);
    if (!job) return json({ error: 'Could not note that role.' }, 400, origin);
    return json(await call(env, { op: 'acctApply', uid: u.id, job }), 200, origin);
  }
  if (route === 'applied') {
    if (!['', 'gone', ...Object.keys(ANSWERS)].includes(b.status)) return json({ error: 'Unknown answer.' }, 400, origin);
    const r = await call(env, { op: 'acctApplied', uid: u.id, id: String(b.id || ''), status: b.status });
    return r.error ? json({ error: 'That role is no longer on your list.' }, 404, origin) : json({ applied: r.applied }, 200, origin);
  }
  if (route === 'emails') {
    const e = {}; for (const k of ['follow', 'news']) if (typeof (b.emails || {})[k] === 'boolean') e[k] = b.emails[k];
    await call(env, { op: 'acctEmails', uid: u.id, emails: e });
    return json(await everything(env, await call(env, { op: 'acct', uid: u.id })), 200, origin);
  }

  // The newsletters live in Brevo, so this asks Brevo. The address was proved at sign-in: no confirmation email.
  if (route === 'letters') {
    if (b.set === undefined) return json({ letters: await lettersFor(env, u.email) }, 200, origin);
    if (!LETTERS.includes(b.set)) return json({ error: 'Unknown email.' }, 400, origin);
    const lim = await guard(env, { op: 'hit', keys: [{ k: 'let:' + u.id, limit: 20, window: DAY }] });
    if (lim && lim.ok === false) return json({ error: 'You have changed this a few times today. Try again tomorrow.' }, 429, origin);
    const acct = await call(env, { op: 'acct', uid: u.id });
    const r = await setLetter(env, { email: u.email, name: u.name === nameFromEmail(u.email) ? '' : String(u.name || '').split(' ')[0], role: b.role,
      country: african(b.country) || acct.profile.country || countryOf(req), product: b.set, on: b.on !== false });
    return json(r, r.error ? 502 : 200, origin);
  }

  if (route === 'arcade') {
    const pid = typeof b.pid === 'string' ? b.pid : '';
    const mine = /^n_[A-Za-z0-9_-]{20,40}$/.test(pid) || (/^g_[A-Za-z0-9_-]{22}$/.test(pid) && env.GAMES_SECRET && b.sig === (await hmac(env.GAMES_SECRET, pid)));
    if (!mine || !env.GAME_STATS) return json({ error: 'Could not find that player.' }, 400, origin);
    const lim = await guard(env, { op: 'hit', keys: [{ k: 'arm:' + u.id, limit: 5, window: DAY }] });
    if (lim && lim.ok === false) return json({ error: 'You have moved play time a few times today. Try again tomorrow.' }, 429, origin);
    let acct = await call(env, { op: 'acct', uid: u.id });
    const me = await arcadeId(env, u.id);
    const moved = await arcadeOp(env, { op: 'merge', from: pid, to: me.pid, name: acct.profile.nick || '' });
    const nick = acct.profile.nick || moved.name || cleanName(String(b.name || '')) || '';
    if (nick !== (acct.profile.nick || '')) acct = await call(env, { op: 'acctSave', uid: u.id, profile: { nick } });
    return json(await everything(env, acct), 200, origin);
  }

  if (route === 'export') {
    const [acct, market, shop] = await Promise.all([call(env, { op: 'acct', uid: u.id }), call(env, { op: 'me', uid: u.id }), call(env, { op: 'buyerOrders', uid: u.id })]);
    const games = env.GAME_STATS ? await arcadeOp(env, { op: 'card', pid: (await arcadeId(env, u.id)).pid }) : null;
    return json({ exported: new Date(now).toISOString(), account: { ...acct.user, joined: new Date(u.created).toISOString() }, preferences: view(acct.profile), dailyEmailSince: acct.profile.alert && acct.profile.alertAt ? new Date(acct.profile.alertAt).toISOString() : null,
      savedJobs: acct.saved, applications: acct.applied, emails: { followUps: acct.emails.follow, tipsAndNews: acct.emails.news }, prompts: market.mine, boughtPrompts: market.bought, shopPurchases: shop.orders, games: (games && games.me) || null }, 200, origin);
  }

  if (route === 'close') {
    if (b.confirm !== 'DELETE') return json({ error: 'Type DELETE to confirm.' }, 400, origin);
    if (env.GAME_STATS) await arcadeOp(env, { op: 'forget', pid: (await arcadeId(env, u.id)).pid });
    const r = await call(env, { op: 'acctClose', uid: u.id });
    if (r.dropped && r.dropped.length && env.MEDIA) await env.MEDIA.delete(r.dropped).catch(() => {});
    return json({ ok: true }, 200, origin);
  }
  return json({ error: 'not found' }, 404, origin);
}
