/**
 * Abandoned checkouts: people who started paying on the site and never finished.
 *
 * Paystack marks a checkout "abandoned" when the popup was opened and closed, or the
 * M-PESA prompt was never confirmed. The dashboard lists the last WINDOW_DAYS of them,
 * one per person and product, and leaves out:
 *   - checkouts younger than WAIT_MIN minutes (they may still be paying),
 *   - anyone who paid for the same product afterwards,
 *   - Salamu's checkouts: a different site, whose buyers never asked to hear from the Tech Hut.
 * Reminders go out on their own: the Worker's cron (wrangler.toml [triggers]) calls
 * autoRemind every few hours, which emails each checkout that is between AUTO_MIN_HOURS and
 * AUTO_MAX_HOURS old. Each person gets at most one reminder per product, ever, recorded in
 * the EVENTS object ('mark' / 'marks' ops), so overlapping runs cannot send it twice.
 * The site's own admins (SITE_ADMINS) are never reminded: their test checkouts are not sales.
 * Set the Worker variable CHECKOUT_REMINDERS = off to pause them.
 *
 * Routes (mounted in admin.js, admin session required):
 *   /admin/abandoned  { session }                         -> { checkouts }   what the dashboard shows
 *   /admin/remind     { session, keys: [..], test: true } -> a sample to the signed-in admin only
 */
import { SALAMU } from './salamu.js';

const PAYSTACK = 'https://api.paystack.co';
const BREVO = 'https://api.brevo.com/v3';
const SITE = 'https://thetechhut.co';
const MIN = 60 * 1000, DAY = 24 * 60 * MIN;
export const WINDOW_DAYS = 14, WAIT_MIN = 60, MAX_PER_SEND = 25;
export const AUTO_MIN_HOURS = 2, AUTO_MAX_HOURS = 72;     // remind after 2 hours, never after 3 days

// Where each product is bought, so the reminder takes people straight back to its button.
export const PAGES = {
  'remote-list': '/remote/', 'ats-pass': '/ats-pass/', bundle: '/shop/#bundle', 'early-monthly': '/early-access/',
  'early-quarter': '/early-access/', 'early-annual': '/early-access/', 'cv-blueprint': '/cv.html', communities: '/communities/', 'seo-kit': '/seo.html',
};

const events = (env, body) => env.EVENTS.get(env.EVENTS.idFromName('v1')).fetch('https://do/', { method: 'POST', body: JSON.stringify(body) }).then((r) => r.json());
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function paystackList(env, status, fromIso) {
  const r = await fetch(PAYSTACK + '/transaction?perPage=100&status=' + status + '&from=' + encodeURIComponent(fromIso),
    { headers: { Authorization: 'Bearer ' + env.PAYSTACK_SECRET_KEY } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.status === false) throw new Error(j.message || 'Paystack HTTP ' + r.status);
  return j.data || [];
}

/** What a Paystack transaction was for: { key, name, link }. */
function describe(t, products) {
  const m = t.metadata || {};
  if (m.kind === 'market') {
    const f = (m.custom_fields || []).find((x) => x.variable_name === 'prompt');
    return { key: 'market:' + m.pid, name: f ? 'the prompt "' + f.value + '"' : 'a prompt', link: SITE + '/prompts/p/' + encodeURIComponent(m.pid || '') + '/' };
  }
  const p = products[m.product];
  return { key: m.product || 'other', name: (p && p.name) || m.product_name || 'your order', link: SITE + (PAGES[m.product] || '/shop/') };
}

export async function abandonedList(env, products, now) {
  if (!env.PAYSTACK_SECRET_KEY) throw new Error('PAYSTACK_SECRET_KEY is not set');
  const from = new Date(now - WINDOW_DAYS * DAY).toISOString();
  const [gone, paid, marks] = await Promise.all([paystackList(env, 'abandoned', from), paystackList(env, 'success', from),
    events(env, { op: 'marks' }).then((r) => r.marks || {})]);
  const paidAt = {};
  for (const t of paid) {
    const email = String((t.customer && t.customer.email) || '').toLowerCase();
    const k = email + '|' + describe(t, products).key;
    paidAt[k] = Math.max(paidAt[k] || 0, Date.parse(t.paid_at || t.created_at) || 0);
  }
  const out = {};
  for (const t of gone) {
    const email = String((t.customer && t.customer.email) || '').toLowerCase();
    const at = Date.parse(t.created_at || t.createdAt) || 0;
    if (!email || now - at < WAIT_MIN * MIN) continue;
    if (t.metadata && t.metadata.product === SALAMU) continue;
    const d = describe(t, products);
    const key = email + '|' + d.key;
    if ((paidAt[key] || 0) >= at) continue;                 // paid for it afterwards
    if (out[key] && out[key].at >= at) continue;            // keep the latest attempt only
    const m = t.metadata || {};
    out[key] = { key, ref: t.reference, at, email, name: String(m.customer_name || '').slice(0, 80), product: d.name, link: d.link,
      kes: (t.amount || 0) / 100, reminded: marks['remind:' + key] || null };
  }
  return Object.values(out).sort((a, b) => b.at - a.at);
}

export function reminderEmail(c) {
  const first = (c.name || '').split(' ')[0];
  const hi = first ? 'Hi ' + first + ',' : 'Hi,';
  const link = c.link + (c.link.includes('?') ? '&' : '?') + 'utm_source=email&utm_campaign=checkout_reminder';
  const day = new Date(c.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'Africa/Nairobi' });
  const price = 'KSh ' + Number(c.kes).toLocaleString('en');
  const html = '<div style="font-family:\'Source Sans 3\',Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#073B4C;line-height:1.55">'
    + '<p style="font-family:Georgia,serif;font-weight:700;font-size:22px;margin:0 0 18px">The Tech Hut<span style="color:#06D6A0">.</span></p>'
    + '<p style="font-size:17px">' + esc(hi) + '</p>'
    + '<p style="font-size:17px">On ' + esc(day) + ' you started paying for <b>' + esc(c.product) + '</b> (' + esc(price) + '), but the payment did not go through.</p>'
    + '<p style="font-size:17px">If you still want it, you can pick up where you left off:</p>'
    + '<p style="margin:24px 0"><a href="' + esc(link) + '" style="background:#073B4C;color:#fff;padding:13px 22px;border-radius:3px;text-decoration:none;font-weight:700">Finish your order</a></p>'
    + '<p style="font-size:15px">Did M-PESA or your card give you trouble? Reply to this email and we will sort it out with you.</p>'
    + '<p style="font-size:13px;color:#5B6B7B">You are getting this one email because you started a checkout on thetechhut.co. If you changed your mind, ignore it: we will not remind you again.</p></div>';
  const text = hi + '\n\nOn ' + day + ' you started paying for ' + c.product + ' (' + price + '), but the payment did not go through.\n\n'
    + 'If you still want it, finish your order here:\n' + link + '\n\nDid M-PESA or your card give you trouble? Reply to this email and we will help.\n\n'
    + 'You are getting this one email because you started a checkout on thetechhut.co. If you changed your mind, ignore it: we will not remind you again.\n';
  return { subject: 'Your ' + c.product.replace(/^(the|a) /i, '') + ' is still waiting', html, text };
}

async function send(env, to, mail) {
  const r = await fetch(BREVO + '/smtp/email', {
    method: 'POST', headers: { 'api-key': env.BREVO_API_KEY, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ sender: { name: env.BREVO_SENDER_NAME || 'The Tech Hut', email: env.BREVO_SENDER_EMAIL }, to: [{ email: to }],
      replyTo: { email: 'info@thetechhut.co' }, subject: mail.subject, htmlContent: mail.html, textContent: mail.text, tags: ['checkout-reminder'] }),
  }).catch(() => null);
  return !!(r && r.ok);
}

/** Sends reminders for the chosen checkouts. With testTo, sends the first one's email to that address only and records nothing. */
export async function sendReminders(env, products, now, keys, testTo) {
  if (!env.BREVO_API_KEY || !env.BREVO_SENDER_EMAIL) return { error: 'Reminders need BREVO_API_KEY and BREVO_SENDER_EMAIL.' };
  const want = new Set((Array.isArray(keys) ? keys : []).map(String));
  if (!want.size) return { error: 'Pick at least one checkout.' };
  // Re-read Paystack rather than trust the page: anyone who has paid since is dropped here.
  const list = (await abandonedList(env, products, now)).filter((c) => want.has(c.key));
  if (testTo) {
    if (!list[0]) return { error: 'That checkout is no longer abandoned.' };
    return (await send(env, testTo, reminderEmail(list[0]))) ? { test: true, sent: 1 } : { error: 'Could not send the test.' };
  }
  const res = { sent: 0, skipped: want.size - list.length, failed: 0 };
  for (const c of list.slice(0, MAX_PER_SEND)) {
    if (c.reminded) { res.skipped++; continue; }
    const m = await events(env, { op: 'mark', k: 'remind:' + c.key });         // claim it first: never twice
    if (m.error) { res.skipped++; continue; }
    if (await send(env, c.email, reminderEmail(c))) res.sent++;
    else { res.failed++; await events(env, { op: 'unmark', k: 'remind:' + c.key }); }
  }
  return res;
}


/** The cron's job: remind every checkout abandoned 2 to 72 hours ago, once each. */
export async function autoRemind(env, products, now) {
  if (String(env.CHECKOUT_REMINDERS || '').toLowerCase() === 'off') return { off: true };
  if (!env.PAYSTACK_SECRET_KEY || !env.BREVO_API_KEY || !env.BREVO_SENDER_EMAIL || !env.EVENTS) return { error: 'not configured' };
  const admins = String(env.SITE_ADMINS || env.EVENTS_ADMINS || 'info@thetechhut.co').toLowerCase().split(',').map((x) => x.trim());
  const due = (await abandonedList(env, products, now)).filter((c) => !c.reminded && !admins.includes(c.email)
    && now - c.at >= AUTO_MIN_HOURS * 60 * MIN && now - c.at <= AUTO_MAX_HOURS * 60 * MIN);
  const res = { sent: 0, skipped: 0, failed: 0 };
  for (const c of due.slice(0, MAX_PER_SEND)) {
    const m = await events(env, { op: 'mark', k: 'remind:' + c.key });
    if (m.error) { res.skipped++; continue; }
    if (await send(env, c.email, reminderEmail(c))) res.sent++;
    else { res.failed++; await events(env, { op: 'unmark', k: 'remind:' + c.key }); }   // retried on the next run
  }
  return res;
}
