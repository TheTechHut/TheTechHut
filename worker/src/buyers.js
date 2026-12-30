/**
 * An account for everyone who buys from the shop, opened when the payment lands, so their purchase
 * waits for them on any device. Nobody can open it but the owner of the address: signing in still
 * needs an emailed link or Google (account.js).
 *
 * An account opened here is marked `auto` until its owner signs in for the first time. While it is:
 *   - it gets no welcome, follow-up, announcement or greeting, and is left out of the join counts
 *   - it can be deleted with one press from the receipt, without signing in
 * The first sign-in turns it into an ordinary account (enter() in account.js).
 *
 * Stored in the Market object, beside u:<uid>:
 *   u:<uid>.auto   when we opened it      u:<uid>.tell   1 until the "your account is ready" email has gone (past buyers only)
 *   or:<uid>       [ { ref, product, at } ]      what they bought, newest first. The access links are made when they look, never stored.
 *   nx:<hash>      they deleted an account that held purchases: never open one for this address by ourselves again.
 *
 * New buyers: index.js calls saveOrder() after a confirmed payment. Members who bought something: attachOrders(), on the cron.
 * Past buyers: only when an admin presses the button in the dashboard (/admin/buyers), which also sends them one email.
 */
import { sign, unsign, nameFromEmail, call, brevo } from './market.js';
import { sha256Hex } from './payguard.js';
import { orders, page } from './followups.js';
import { mailUp } from './mailstate.js';

const SITE = 'https://thetechhut.co', API = 'https://api.thetechhut.co', DAY = 864e5;
const PAST_DAYS = 1095;                          // three years: Paystack refuses to look back more than 1,099 days
const MAX_ORDERS = 100, BATCH = 12;             // the free plan allows 50 outside requests in one run
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rid = (n) => { const a = new Uint8Array(n); crypto.getRandomValues(a); return [...a].map((x) => 'abcdefghijkmnpqrstuvwxyz23456789'[x % 32]).join(''); };
const clean = (e) => String(e || '').trim().toLowerCase();
/** What they typed at checkout, if it is a name. */
const nameOf = (s, email) => { const w = String(s || '').replace(/[\u0000-\u001f<>{}\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 30); return w.length >= 2 && !/https?:|www\.|@|\d{5}/i.test(w) ? w : nameFromEmail(email); };

/* ------------------------------------------------- inside the Market object */

async function add(st, uid, list) {
  const had = (await st.get('or:' + uid)) || [], fresh = list.filter((o) => o.ref && !had.some((x) => x.ref === o.ref));
  if (fresh.length) await st.put('or:' + uid, [...fresh.map(({ ref, product, at }) => ({ ref, product, at })), ...had].sort((a, b) => b.at - a.at).slice(0, MAX_ORDERS));
  return fresh.length;
}
async function whose(st, eh) { const uid = await st.get('e:' + eh); return uid ? (await st.get('u:' + uid)) || null : null; }

/** The operations of this file; null if `b.op` is not one of them. */
export async function buyersOp(st, b, now) {
  switch (b.op) {
    case 'buyerOrder': {        // idempotent: the page, a reload and the webhook all land here
      let u = await whose(st, b.eh), made = false;
      if (!u) {
        if (!b.open || (await st.get('nx:' + b.eh))) return { none: true };
        if (b.past && ((await st.get('ml:' + b.eh)) || {}).off) return { none: true };       // asked us to stop writing: leave them be
        u = { id: rid(12), email: b.email, name: b.name, created: now, auto: now, ...(b.past ? { tell: 1 } : {}) };
        await st.put({ ['u:' + u.id]: u, ['e:' + b.eh]: u.id }); made = true;
      }
      return { uid: u.id, made, auto: !!u.auto, added: await add(st, u.id, b.orders) };
    }
    case 'buyerOrders': return { orders: (await st.get('or:' + b.uid)) || [] };
    case 'buyerScan': {         // which of these scrambled addresses have an account, for the dashboard
      const out = { none: [], have: 0, left: 0, tell: [] };
      for (const eh of b.list) {
        const u = await whose(st, eh);
        if (u) { out.have++; if (u.auto && u.tell) out.tell.push(eh); }
        else if ((await st.get('nx:' + eh)) || ((await st.get('ml:' + eh)) || {}).off) out.left++;
        else out.none.push(eh);
      }
      return out;
    }
    case 'buyerTold': { const u = await st.get('u:' + b.uid); if (u && u.tell) { delete u.tell; await st.put('u:' + u.id, u); } return { ok: true }; }
    case 'buyerDecline': {
      const u = await whose(st, b.eh);
      if (u && !u.auto) return { used: true };                       // they have signed in since: deleting is on their account page
      if (u) await st.delete(['u:' + u.id, 'e:' + b.eh, 'or:' + u.id]);
      await st.put('nx:' + b.eh, now); return { ok: true };
    }
  }
  return null;
}

/* ------------------------------------------------------------ new payments */

const ready = (env) => !!(env.MARKET && env.MARKET_SECRET);
export const declineLink = async (env, eh, now) => API + '/account/decline?t=' + (await sign({ k: 'dc', h: eh, x: now + 400 * DAY }, env.MARKET_SECRET));

/**
 * After a confirmed payment. -> { made, link } for the receipt, or null if there is no account to speak of.
 * Never throws: a paid order must go through whatever happens here.
 */
export async function saveOrder(env, { email, name, ref, product }, now = Date.now()) {
  const to = clean(email);
  if (!ready(env) || !ref || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(to)) return null;
  try {
    const eh = await sha256Hex(to);
    const r = await call(env, { op: 'buyerOrder', eh, email: to, name: nameOf(name, to), open: true, orders: [{ ref: String(ref), product, at: now }] });
    return r.uid ? { auto: r.auto, link: r.auto ? await declineLink(env, eh, now) : '' } : null;
  } catch (e) { console.log('buyer account failed', String((e && e.message) || e)); return null; }
}

/** Groups Paystack's payments by buyer: Map of scrambled address -> { email, name, orders }. */
async function buyers(env, now, days, pages) {
  const by = new Map();
  for (const o of await orders(env, now - days * DAY, pages)) {
    const email = clean(o.email); if (!email) continue;
    const eh = await sha256Hex(email), b = by.get(eh) || { eh, email, name: '', orders: [] };
    b.name = b.name || o.name; b.orders.push({ ref: o.ref, product: o.product, at: o.at }); by.set(eh, b);
  }
  return by;
}

/** The cron's part, once a day: purchases made before someone opened their own account join it. Opens no accounts. */
export async function attachOrders(env, now) {
  if (!ready(env) || !env.PAYSTACK_SECRET_KEY) return { off: true };
  let added = 0;
  for (const b of (await buyers(env, now, 370)).values()) added += (await call(env, { op: 'buyerOrder', eh: b.eh, orders: b.orders })).added || 0;
  return { added };
}

/* -------------------------------------------------- past buyers, by an admin */

/** The one email a past buyer gets when we open their account. `names` are products. */
export function readyEmail({ name, names, decline }) {
  const list = names.length ? names : ['Your purchase'], hi = name ? 'Hi ' + name + ',' : 'Hi,', open = SITE + '/account/#bought';
  const text = [hi, '', 'You bought something from The Tech Hut, so we have opened a free account for this email address. What you bought is waiting in it:', '',
    ...list.map((n) => '- ' + n), '', 'Open it: ' + open, '',
    'There is no password. Use Google or ask for a sign-in link, with this same address.', '',
    'You can also save jobs there and get the roles that fit you. We will not send you offers unless you ask for them.', '',
    'Do not want an account? Delete it here, without signing in: ' + decline, 'What you bought stays yours either way.', '',
    'You get this once. Questions? Reply to this email.', '', 'The Tech Hut'].join('\n');
  const html = '<div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#102c4f;line-height:1.55">'
    + '<p style="font-weight:800;font-size:18px;letter-spacing:.5px;margin:0">THE TECH HUT</p><p style="margin:0 0 20px;font-size:13px;color:#526579">A home for tech people.</p>'
    + '<p style="font-size:17px">' + esc(hi) + '</p><p style="font-size:17px">You bought something from The Tech Hut, so we have opened a free account for this email address. What you bought is waiting in it:</p>'
    + '<ul style="padding-left:20px;font-size:16px">' + list.map((n) => '<li style="margin:0 0 6px"><b>' + esc(n) + '</b></li>').join('') + '</ul>'
    + '<p style="margin:22px 0"><a href="' + open + '" style="background:#0c7d62;color:#fff;padding:13px 24px;border-radius:30px;text-decoration:none;font-weight:700">Open my account</a></p>'
    + '<p>There is no password. Use Google or ask for a sign-in link, with this same address.</p>'
    + '<p>You can also save jobs there and get the roles that fit you. We will not send you offers unless you ask for them.</p>'
    + '<p style="border-top:1px solid #dce8e5;padding-top:16px;font-size:14px;color:#526579">Do not want an account? <a href="' + esc(decline) + '" style="color:#526579">Delete it here</a>, without signing in. What you bought stays yours either way.<br>You get this once. Questions? Reply to this email.</p></div>';
  return { subject: 'Your Tech Hut account is ready, with what you bought', text, html };
}

/** /admin/buyers. `do`: look (counts and the email), test (a sample to the admin), go (one batch; the page repeats until left is 0). */
export async function adminBuyers(env, b, me, now, products) {
  if (!ready(env)) return { error: 'MARKET is not bound.' };
  if (!env.PAYSTACK_SECRET_KEY) return { error: 'PAYSTACK_SECRET_KEY is not set.' };
  const title = (o) => (products[o.product] || {}).name, namesOf = (x) => [...new Set(x.orders.map(title).filter(Boolean))];
  const sample = readyEmail({ name: nameFromEmail(me), names: [products['remote-list'].name], decline: SITE + '/account/' });
  if (b.do === 'test') return (await brevo(env, me, { ...sample, subject: '[Sample] ' + sample.subject }, 'buyer-account-sample')) ? { ok: true } : { error: 'Could not send it. Brevo may be down.' };

  const by = await buyers(env, now, PAST_DAYS, 30), scan = await call(env, { op: 'buyerScan', list: [...by.keys()] });
  const waiting = [...scan.tell, ...scan.none];
  if (b.do !== 'go') return { buyers: by.size, have: scan.have - scan.tell.length, declined: scan.left, waiting: waiting.length, subject: sample.subject, text: sample.text };
  if (!waiting.length) return { sent: 0, left: 0 };
  if (!(await mailUp(env, now))) return { error: 'Brevo is not sending email right now, so nothing was opened. Try again later.' };
  let sent = 0, failed = 0;
  for (const eh of waiting.slice(0, BATCH)) {
    const x = by.get(eh), r = await call(env, { op: 'buyerOrder', eh, email: x.email, name: nameOf(x.name, x.email), open: true, past: true, orders: x.orders });
    if (!r.uid) continue;
    const typed = nameOf(x.name, x.email) === String(x.name || '').trim() ? x.name.split(' ')[0] : '';
    // Told only once the email has left: if Brevo says no, the next press tries this person again.
    if (await brevo(env, x.email, readyEmail({ name: typed, names: namesOf(x), decline: await declineLink(env, eh, now) }), 'buyer-account')) { await call(env, { op: 'buyerTold', uid: r.uid }); sent++; } else if (++failed >= 3) break;
  }
  return failed && !sent ? { error: 'Brevo did not accept the emails. Try again later; nobody gets two.' } : { sent, failed, left: waiting.length - sent };
}

/* ---------------------------------------------------- deleting, without signing in */

/** GET shows a button and changes nothing, because mail scanners open links. Only the press deletes. */
export async function handleDecline(req, env, url, now) {
  if (url.pathname !== '/account/decline' || (req.method !== 'GET' && req.method !== 'POST')) return null;
  const t = await unsign(url.searchParams.get('t') || '', env.MARKET_SECRET, 'dc', now), to = (href, label) => '<a class="b" href="' + href + '">' + label + '</a>';
  if (!t) return page('That link is not valid', '<h1>That link is not valid.</h1><p>Write to info@thetechhut.co and we will delete the account for you.</p>', 400);
  if (req.method === 'GET') return page('Delete the account', '<h1>Delete this account?</h1><p>We remove the account we opened when you paid. What you bought stays yours: the links in your receipt keep working.</p><form method="post" action="' + esc(url.pathname + url.search) + '"><button>Delete the account</button></form>');
  const r = await call(env, { op: 'buyerDecline', eh: t.h });
  if (r.used) return page('Sign in to delete it', '<h1>You have used this account.</h1><p>It may hold saved jobs or prompts, so please sign in to delete it.</p>' + to(SITE + '/account/#details', 'Open my account'));
  return page('Deleted', '<h1>Done. The account is deleted.</h1><p>We will not open another one for you. The links in your receipt still work.</p>' + to(SITE + '/', 'Back to The Tech Hut'));
}
