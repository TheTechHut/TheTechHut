/**
 * Partner dashboards: a partner's own view of the board we run for them, in
 * their branding, with only their numbers. Today one partner: GOMYCODE
 * (thetechhut.co/gomycodecasestudy/admin/).
 *
 * Sign-in is by emailed link, like our own dashboard, with its own token kinds
 * ('pl' link, 'ps' session) that carry the board, so a partner session opens
 * nothing else and a site session is not a partner session. Allowed: the
 * addresses in the partner's secret (GMC_ADMINS for GOMYCODE, comma-separated)
 * and our own SITE_ADMINS, so we can see what they see. Anyone else gets the
 * same "check your inbox" answer and no email.
 *
 * Routes (mounted at /partner/ in index.js), all POST JSON:
 *   /partner/login    { board, email }   send a sign-in link
 *   /partner/session  { board, t }       link token -> session
 *   /partner/stats    { board, session, days }  the board's stats and job reports
 *
 * Read-only: removing a job report stays in our own dashboard.
 */
import { sign, unsign } from './market.js';
import { LIMITS, guard, emailDomainOk, sha256Hex } from './payguard.js';
import { siteAdmins } from './admin.js';
import { jobStatsSummary } from './jobstats.js';

const SITE = 'https://thetechhut.co';
const BREVO = 'https://api.brevo.com/v3';
const MIN = 60 * 1000, DAY = 24 * 60 * MIN;
const LINK_TTL = 20 * MIN, SESSION_TTL = 30 * DAY;

export const PARTNERS = {
  gmc: { name: 'GOMYCODE', page: SITE + '/gomycodecasestudy/admin/', secret: 'GMC_ADMINS', color: '#E60A14' },
};
const list = (s) => String(s || '').toLowerCase().split(',').map((x) => x.trim()).filter(Boolean);
export const partnerAdmins = (env, board) => [...new Set(list(env[PARTNERS[board].secret]).concat(siteAdmins(env)))];
/** Each partner's own people (never us), for the monthly numbers in followups.js. */
export const partnerTeams = (env) => Object.entries(PARTNERS).map(([board, p]) => ({ board, name: p.name, page: p.page, team: list(env[p.secret]) }));
const rid = (n) => { const a = new Uint8Array(n); crypto.getRandomValues(a); return [...a].map((x) => 'abcdefghijkmnpqrstuvwxyz23456789'[x % 32]).join(''); };

export function partnerLoginEmail(p, link) {
  const html = '<div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#171717;line-height:1.55">'
    + '<p style="font-weight:800;font-size:22px;margin:0 0 18px">' + p.name + ' <span style="color:' + p.color + '">graduate board</span></p>'
    + '<p style="font-size:17px">Press the button to open the ' + p.name + ' graduate board dashboard: visits, apply clicks, what graduates search for, and the jobs they report.</p>'
    + '<p style="margin:24px 0"><a href="' + link + '" style="background:' + p.color + ';color:#fff;padding:13px 22px;border-radius:999px;text-decoration:none;font-weight:700">Open the dashboard</a></p>'
    + '<p style="font-size:13px;color:#5d5d66">The link works once, for 20 minutes, and keeps you signed in on that browser for 30 days. If you did not ask for it, ignore this email and nothing happens. The board is run by The Tech Hut.</p></div>';
  const text = 'Open the ' + p.name + ' graduate board dashboard (works once, for 20 minutes):\n\n' + link + '\n\nIf you did not ask for it, ignore this email. The board is run by The Tech Hut.\n';
  return { subject: 'Your sign-in link for the ' + p.name + ' graduate board dashboard', html, text };
}

/** Returns a Response for /partner/*. */
export async function handlePartner(req, env, url, origin, deps) {
  const { json, allowedOrigins } = deps;
  const route = url.pathname.slice('/partner/'.length);
  const now = Date.now();
  if (req.method !== 'POST') return json({ error: 'not found' }, 404, origin);
  if (!allowedOrigins.includes(origin)) return json({ error: 'forbidden' }, 403, origin);
  if (!env.MARKET_SECRET || !env.EVENTS) return json({ error: 'Not set up yet.' }, 503, origin);
  const b = await req.json().catch(() => ({}));
  const board = typeof b.board === 'string' && PARTNERS[b.board] ? b.board : '';
  if (!board) return json({ error: 'Unknown board.' }, 400, origin);
  const P = PARTNERS[board];
  const ip = req.headers.get('CF-Connecting-IP') || '';

  if (route === 'login') {
    const email = typeof b.email === 'string' ? b.email.trim().toLowerCase() : '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 200) return json({ error: 'Enter a valid email address.' }, 400, origin);
    const g = await guard(env, { op: 'hit', keys: [
      { k: 'ptb:' + ip, limit: LIMITS.ipBurst.limit, window: LIMITS.ipBurst.window },
      { k: 'pte:' + (await sha256Hex(email)), limit: LIMITS.emailDay.limit, window: LIMITS.emailDay.window },
    ] });
    if (g && g.ok === false) return json({ error: 'Too many sign-in emails. Wait a few minutes and try again.' }, 429, origin);
    if (!partnerAdmins(env, board).includes(email) || !(await emailDomainOk(email))) return json({ ok: true }, 200, origin);
    if (!env.BREVO_API_KEY || !env.BREVO_SENDER_EMAIL) return json({ error: 'Sign-in emails are not set up yet.' }, 503, origin);
    const t = await sign({ k: 'pl', b: board, e: email, n: rid(16), x: now + LINK_TTL }, env.MARKET_SECRET);
    const mail = partnerLoginEmail(P, P.page + '#login=' + t);
    const r = await fetch(BREVO + '/smtp/email', {
      method: 'POST', headers: { 'api-key': env.BREVO_API_KEY, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ sender: { name: env.BREVO_SENDER_NAME || 'The Tech Hut', email: env.BREVO_SENDER_EMAIL }, to: [{ email }],
        subject: mail.subject, htmlContent: mail.html, textContent: mail.text, tags: ['partner-login'] }),
    });
    if (!r.ok) return json({ error: 'Could not send the email. Try again in a minute.' }, 502, origin);
    return json({ ok: true }, 200, origin);
  }

  if (route === 'session') {
    const p = await unsign(b.t, env.MARKET_SECRET, 'pl', now);
    if (!p || p.b !== board || !partnerAdmins(env, board).includes(p.e)) return json({ error: 'That sign-in link has expired or is not valid. Ask for a new one.' }, 400, origin);
    const r = await env.EVENTS.get(env.EVENTS.idFromName('v1')).fetch('https://do/', { method: 'POST', body: JSON.stringify({ op: 'nonce', n: 'partner:' + p.n }) }).then((x) => x.json());
    if (r.error) return json({ error: 'That sign-in link was already used. Ask for a new one.' }, 400, origin);
    return json({ session: await sign({ k: 'ps', b: board, e: p.e, x: now + SESSION_TTL }, env.MARKET_SECRET), email: p.e }, 200, origin);
  }

  // Checked against the list every time, so removing an address locks it out at once.
  const s = await unsign(b.session, env.MARKET_SECRET, 'ps', now);
  if (!s || s.b !== board || !partnerAdmins(env, board).includes(s.e)) return json({ error: 'signin' }, 401, origin);

  if (route === 'stats') {
    const days = [7, 30, 90].includes(Number(b.days)) ? Number(b.days) : 30;
    const r = await jobStatsSummary(env, now, days, board);
    return json({ ...r, partner: P.name, email: s.e, at: now }, r.error ? 503 : 200, origin);
  }
  return json({ error: 'not found' }, 404, origin);
}
