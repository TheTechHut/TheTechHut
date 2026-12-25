/**
 * Season's greetings: one email to everyone who has an account or is on one of our email lists,
 * sent from /admin/ → Marketplace → Announcements (test to yourself first, then send).
 *
 * Unlike the marketplace announcements in market.js, the audience is members plus the Brevo lists,
 * one email per address. Left out: anyone who stopped our emails (the follow-ups' "stop", the
 * marketplace's unsubscribe) or who unsubscribed in Brevo. Who has had it is kept in the Market
 * object as an:<id> { <SHA-256 of the address>: time }, never the address. Nothing is for sale in
 * a greeting: the lists were joined for something else, so this is a card and no more.
 */
import { sign, call, brevo, nameFromEmail } from './market.js';
import { sha256Hex } from './payguard.js';
import { esc } from './followup-mails.js';

const SITE = 'https://thetechhut.co', API = 'https://api.thetechhut.co', DAY = 864e5;

export const GREETINGS = {
  'christmas-2026': {
    label: 'Merry Christmas and a happy new year (members and all email lists)',
    until: Date.UTC(2027, 0, 2, 21),            // midnight on 2 January in Nairobi: after that it is late
    build({ name }, unsub) {
      const link = 'https://christmas.thetechhut.co/?utm_source=email&utm_medium=email&utm_campaign=christmas_2026';
      const F = "font-family:'Plus Jakarta Sans',Inter,Arial,sans-serif;", hi = 'Merry Christmas' + (name ? ', ' + name : '') + '!';
      const body = ['Thank you for being part of The Tech Hut this year. Whatever 2026 looked like for you, you kept going, and that counts.',
        'We made you a small card. Type your first name and open it.'];
      const after = ['Then rest, eat well and enjoy your people. We can’t wait to walk the tech journey with you again in 2027.', 'Happy New Year!'];
      const p = (s) => '<p style="margin:0 0 16px;font-size:17px;line-height:1.6">' + esc(s) + '</p>';
      const why = 'You get this once, because you have a Tech Hut account or get one of our emails. It is only a greeting.';
      return { subject: 'Merry Christmas' + (name ? ', ' + name : '') + '. We made you a card',
        html: '<div style="display:none;max-height:0;overflow:hidden;opacity:0">Open it when you have a quiet minute.</div>'
          + '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#042a52;border-collapse:collapse"><tr><td align="center" style="padding:32px 14px">'
          + '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:540px;background:#f9ab10;border-radius:10px;border-collapse:separate;' + F + 'color:#042a52"><tr><td style="padding:26px 28px 0">'
          + '<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td valign="top" style="' + F + 'font-size:15px;line-height:1.4;font-weight:600;color:#042a52">The Tech Hut<br>Nairobi</td>'
          + '<td align="right" valign="top"><img src="' + SITE + '/assets/img/favicon-192.png" width="70" height="70" alt="The Tech Hut" style="display:inline-block;border:5px solid #ffffff"></td></tr></table></td></tr>'
          + '<tr><td style="padding:26px 28px 30px"><h1 style="margin:0 0 18px;' + F + 'font-size:32px;line-height:1.15;letter-spacing:-.6px;color:#042a52">' + esc(hi) + '</h1>' + body.map(p).join('')
          + '<p style="margin:24px 0"><a href="' + esc(link) + '" style="display:inline-block;background:#042a52;color:#ffffff;padding:15px 28px;border-radius:8px;text-decoration:none;font-weight:700;font-size:17px">Open my card</a></p>'
          + after.map(p).join('') + '<p style="margin:0;font-size:17px;line-height:1.6">With love,<br><b>Robi</b><br>The Tech Hut</p></td></tr></table>'
          + '<p style="max-width:540px;margin:20px auto 0;' + F + 'font-size:13px;line-height:1.6;color:#c9d6e4;text-align:center">' + why + ' <a href="' + esc(unsub) + '" style="color:#ffffff">Stop emails like this</a>.</p></td></tr></table>',
        text: hi + '\n\n' + body.join('\n\n') + '\n\nOpen my card: ' + link + '\n\n' + after.join('\n\n') + '\n\nWith love,\nRobi\nThe Tech Hut\n\n--\n' + why + '\nStop emails like this: ' + unsub + '\n' };
    },
  },
};
export const openGreetings = (now) => Object.entries(GREETINGS).filter(([, g]) => now < g.until);

/** Everyone on the Brevo lists. Throws if a list cannot be read, so nobody is left out silently. */
async function subscribers(env) {
  const out = [], blocked = [];
  for (const key of ['BREVO_LIST_ID', 'BREVO_LIST_ID_DAILY', 'BREVO_LIST_ID_JOBS']) {
    const id = String(env[key] || '').trim(); if (!id) continue;
    for (let offset = 0; offset < 5000; offset += 500) {
      const r = await fetch('https://api.brevo.com/v3/contacts/lists/' + encodeURIComponent(id) + '/contacts?limit=500&offset=' + offset, { headers: { 'api-key': env.BREVO_API_KEY, Accept: 'application/json' }, signal: AbortSignal.timeout(8000) }).catch(() => null);
      const j = r && r.ok ? await r.json().catch(() => null) : null;
      if (!j || !Array.isArray(j.contacts)) throw new Error('Could not read the email lists from Brevo. Try again in a minute.');
      for (const c of j.contacts) {
        const email = String(c.email || '').trim().toLowerCase(); if (!email) continue;
        if (c.emailBlacklisted) blocked.push(email); else out.push({ email, name: String((c.attributes || {}).FIRSTNAME || '').trim().slice(0, 40) });
      }
      if (j.contacts.length < 500) break;
    }
  }
  return { out, blocked };
}
const audience = async (env, aid, limit) => { const s = await subscribers(env); return call(env, { op: 'greet', aid, list: s.out, blocked: s.blocked, limit }); };

/** Inside the Market object. null if `b.op` is not one of these. */
export async function greetOp(st, b, now) {
  if (b.op === 'greeted') { const a = (await st.get('an:' + b.aid)) || {}; a[b.eh] = now; await st.put('an:' + b.aid, a); return { ok: true }; }
  if (b.op !== 'greet') return null;
  const had = (await st.get('an:' + b.aid)) || {}, all = new Map(), blocked = new Set(b.blocked);
  for (const c of b.list) if (!all.has(c.email) || (c.name && !all.get(c.email).name)) all.set(c.email, { email: c.email, name: c.name });
  for (const u of (await st.list({ prefix: 'u:' })).values()) {
    const email = String(u.email || '').toLowerCase(); if (!email) continue;
    // A name we guessed from their address is not a name to greet someone with.
    const own = u.name && u.name !== nameFromEmail(email) ? u.name : '';
    all.set(email, { email, name: own || (all.get(email) || {}).name || '', off: !!u.noNews });
  }
  const due = []; let off = 0, sent = 0;
  for (const p of all.values()) {
    const eh = await sha256Hex(p.email);
    if (had[eh]) { sent++; continue; }
    if (p.off || blocked.has(p.email) || ((await st.get('ml:' + eh)) || {}).off) { off++; continue; }
    due.push({ email: p.email, name: p.name, eh });
  }
  return { due: due.slice(0, b.limit || 0), remaining: due.length, off, sent, total: all.size };
}

/** The next `batch` people, or only `testTo`. The dashboard repeats it until nobody is left. */
export async function sendGreeting(env, aid, { testTo, batch }, now = Date.now()) {
  const g = GREETINGS[aid];
  const unsub = async (eh) => API + '/account/stop?t=' + (await sign({ k: 'fs', h: eh, x: now + 400 * DAY }, env.MARKET_SECRET));
  if (!env.BREVO_API_KEY || !env.BREVO_SENDER_EMAIL) return { error: 'Brevo is not set up.' };
  if (testTo) return (await brevo(env, testTo, g.build({ name: '' }, SITE + '/account/#emails'), aid + '-test')) ? { sent: 1, test: true } : { error: 'Brevo did not accept the test email.' };
  if (now >= g.until) return { error: 'It is too late to send this one.' };
  let aud; try { aud = await audience(env, aid, batch); } catch (e) { return { error: e.message }; }
  let sent = 0;
  for (const p of aud.due) {
    const stop = await unsub(p.eh);
    if (!(await brevo(env, p.email, g.build(p, stop), aid, { 'List-Unsubscribe': '<' + stop + '>', 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' }))) continue;
    await call(env, { op: 'greeted', aid, eh: p.eh }); sent++;          // marked one by one, so a run that dies half way repeats nobody
  }
  return { sent, failed: aud.due.length - sent, remaining: aud.remaining - sent, total: aud.total, off: aud.off, already: aud.sent + sent };
}
export async function greetingStatus(env, now = Date.now()) {
  return Promise.all(openGreetings(now).map(async ([id, g]) => {
    try { const a = await audience(env, id, 0); return { id, label: g.label, sent: a.sent, remaining: a.remaining, total: a.total, off: a.off, everyone: true }; }
    catch (e) { return { id, label: g.label, sent: 0, remaining: 0, total: 0, off: 0, everyone: true, error: e.message }; }
  }));
}
