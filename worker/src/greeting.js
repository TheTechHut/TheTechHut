/**
 * Season's greetings: one email to everyone who has an account or is on one of our email lists,
 * sent from /admin/ → Marketplace → Announcements (test to yourself first, then send).
 *
 * Unlike the marketplace announcements in market.js, the audience is members plus the Brevo lists,
 * one email per address. Left out: anyone who stopped our emails (the follow-ups' "stop", the
 * marketplace's unsubscribe) or who unsubscribed in Brevo. Who has had it is kept in the Market
 * object as an:<id> { <SHA-256 of the address>: time }, never the address. Nothing is for sale in
 * a greeting: the lists were joined for something else, so this is a card and no more.
 *
 * The words follow what the person did here. KINDS is in order: the first one that fits writes the
 * subject, the opening and the wish; up to two others add a sentence. Only say what we know is true.
 */
import { sign, call, brevo, nameFromEmail } from './market.js';
import { sha256Hex } from './payguard.js';
import { esc } from './followup-mails.js';

const SITE = 'https://thetechhut.co', API = 'https://api.thetechhut.co', DAY = 864e5;

const n = (x, one, many) => (x === 1 ? one : many.replace('#', x));
/* p: { prompts, prompt (title, if there is one), sold, bought (titles), applied, offer, lists: ['cv','news','jobs'], member } */
const KINDS = [
  { id: 'offer', label: 'got an offer', is: (p) => p.offer, subject: 'What a year you had',
    open: () => 'You told us you got a job offer. We are still smiling about it. Congratulations again: you earned it.',
    wish: 'May 2027 be the year you settle in and shine.', sample: { applied: 6, offer: true, lists: ['jobs'] } },
  { id: 'seller', label: 'prompt sellers', is: (p) => p.prompts > 0, subject: 'From one maker to another',
    open: (p) => (p.prompts === 1 && p.prompt ? 'You took something you worked out for yourself and shared it with everyone here: your prompt “' + p.prompt + '”.' : 'You took things you worked out for yourself and shared them with everyone here: ' + n(p.prompts, 'a prompt', '# prompts') + ' so far.')
      + (p.sold ? ' ' + n(p.sold, 'Somebody has already paid for your work.', 'People have paid for your work # times.') + ' Be proud of that.' : ' It takes nerve to put your own work out there.'),
    wish: 'May 2027 bring you good ideas, and people happy to pay for them.', sample: { prompts: 3, sold: 4, lists: ['news'] } },
  { id: 'buyer', label: 'prompt buyers', is: (p) => p.bought.length > 0, subject: 'No prompts needed today',
    open: (p) => (p.bought.length === 1 ? 'You bought “' + p.bought[0] + '” from someone in this community.' : 'You bought ' + p.bought.length + ' prompts from people in this community.') + ' That is how makers here keep going. Thank you for backing one of our own.',
    also: 'Thank you too for buying a prompt from someone in this community.',
    wish: 'May 2027 give you more time for the work you love.', sample: { bought: ['Interview coach'] } },
  { id: 'applicant', label: 'job applicants', is: (p) => p.applied > 0, subject: 'You showed up this year',
    open: (p) => 'You put yourself forward for ' + n(p.applied, 'a role', '# roles') + ' through our jobs board. That takes courage, whatever the answers were.',
    also: 'You also put yourself forward for a job, and that takes courage.',
    wish: 'May 2027 bring you the yes you have been working for.', sample: { applied: 6, lists: ['cv'] } },
  { id: 'jobs', label: 'daily job emails', is: (p) => p.lists.includes('jobs'), subject: 'Nothing to apply for in this one',
    open: () => 'You let us into your inbox every morning with new roles. This email has no roles, no links to apply and no deadlines. Only a thank you for trusting us with your job search.',
    also: 'Thank you too for letting us into your inbox every morning with new roles.',
    wish: 'May 2027 open the right door for you.', sample: { lists: ['jobs'] } },
  { id: 'cv', label: 'CV Pack and Monday openings', is: (p) => p.lists.includes('cv'), subject: 'Your CV can wait today',
    open: () => 'You asked for our CV Pack, and you let us into your Mondays with new openings. Working on a CV is quiet, tiring work that nobody claps for. So today, we are clapping.',
    also: 'Thank you too for letting us into your Mondays with new openings.',
    wish: 'May 2027 put your CV in front of the right person.', sample: { lists: ['cv'] } },
  { id: 'news', label: 'Sunday tech news', is: (p) => p.lists.includes('news'), subject: 'The news can wait today',
    open: () => 'You let us into your Sundays with the week’s tech news. Thank you for reading The Daily Savannah. We write it for you.',
    also: 'Thank you too for reading The Daily Savannah on Sundays.',
    wish: 'May 2027 be full of good headlines, and may some of them be about you.', sample: { lists: ['news'] } },
  { id: 'member', label: 'other members', is: () => true, subject: 'We made you a card',
    open: () => 'You made an account with us and became part of The Tech Hut. Whatever 2026 looked like for you, you kept going, and that counts.',
    wish: 'We can’t wait to walk the tech journey with you again in 2027.', sample: {} },
];
const full = (p) => ({ prompts: 0, sold: 0, bought: [], applied: 0, lists: [], ...p });
export const kindOf = (p) => KINDS.find((k) => k.is(full(p)));

export const GREETINGS = {
  'christmas-2026': {
    label: 'Merry Christmas and a happy new year (members and all email lists)',
    until: Date.UTC(2027, 0, 2, 21),            // midnight on 2 January in Nairobi: after that it is late
    build(person, unsub) {
      const who = full(person), name = who.name, kind = kindOf(who);
      const also = KINDS.filter((k) => k !== kind && k.also && k.is(who) && !(kind.id === 'offer' && k.id === 'applicant')).slice(0, 2).map((k) => k.also);
      const link = 'https://christmas.thetechhut.co/?utm_source=email&utm_medium=email&utm_campaign=christmas_2026&utm_content=' + kind.id;
      const F = "font-family:'Plus Jakarta Sans',Inter,Arial,sans-serif;", hi = 'Merry Christmas' + (name ? ', ' + name : '') + '!';
      const body = [kind.open(who), ...(also.length ? [also.join(' ')] : []), 'We made you a small card. Type your first name and open it.'];
      const after = ['Then rest, eat well and enjoy your people. ' + kind.wish, 'Happy New Year!'];
      const para = (s) => '<p style="margin:0 0 16px;font-size:17px;line-height:1.6">' + esc(s) + '</p>';
      const why = 'You get this once, because you have a Tech Hut account or get one of our emails. It is only a greeting.';
      return { subject: 'Merry Christmas' + (name ? ', ' + name : '') + '. ' + kind.subject,
        html: '<div style="display:none;max-height:0;overflow:hidden;opacity:0">Open it when you have a quiet minute.</div>'
          + '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#042a52;border-collapse:collapse"><tr><td align="center" style="padding:32px 14px">'
          + '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:540px;background:#f9ab10;border-radius:10px;border-collapse:separate;' + F + 'color:#042a52"><tr><td style="padding:26px 28px 0">'
          + '<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td valign="top" style="' + F + 'font-size:15px;line-height:1.4;font-weight:600;color:#042a52">The Tech Hut<br>Nairobi</td>'
          + '<td align="right" valign="top"><img src="' + SITE + '/assets/img/favicon-192.png" width="70" height="70" alt="The Tech Hut" style="display:inline-block;border:5px solid #ffffff"></td></tr></table></td></tr>'
          + '<tr><td style="padding:26px 28px 30px"><h1 style="margin:0 0 18px;' + F + 'font-size:32px;line-height:1.15;letter-spacing:-.6px;color:#042a52">' + esc(hi) + '</h1>' + body.map(para).join('')
          + '<p style="margin:24px 0"><a href="' + esc(link) + '" style="display:inline-block;background:#042a52;color:#ffffff;padding:15px 28px;border-radius:8px;text-decoration:none;font-weight:700;font-size:17px">Open my card</a></p>'
          + after.map(para).join('') + '<p style="margin:0;font-size:17px;line-height:1.6">With love,<br><b>Robi</b><br>The Tech Hut</p></td></tr></table>'
          + '<p style="max-width:540px;margin:20px auto 0;' + F + 'font-size:13px;line-height:1.6;color:#c9d6e4;text-align:center">' + why + ' <a href="' + esc(unsub) + '" style="color:#ffffff">Stop emails like this</a>.</p></td></tr></table>',
        text: hi + '\n\n' + body.join('\n\n') + '\n\nOpen my card: ' + link + '\n\n' + after.join('\n\n') + '\n\nWith love,\nRobi\nThe Tech Hut\n\n--\n' + why + '\nStop emails like this: ' + unsub + '\n' };
    },
  },
};
export const openGreetings = (now) => Object.entries(GREETINGS).filter(([, g]) => now < g.until);

/** Everyone on the Brevo lists. Throws if a list cannot be read, so nobody is left out silently. */
async function subscribers(env) {
  const out = [], blocked = [];
  for (const [key, list] of [['BREVO_LIST_ID', 'cv'], ['BREVO_LIST_ID_DAILY', 'news'], ['BREVO_LIST_ID_JOBS', 'jobs']]) {
    const id = String(env[key] || '').trim(); if (!id) continue;
    for (let offset = 0; offset < 5000; offset += 500) {
      const r = await fetch('https://api.brevo.com/v3/contacts/lists/' + encodeURIComponent(id) + '/contacts?limit=500&offset=' + offset, { headers: { 'api-key': env.BREVO_API_KEY, Accept: 'application/json' }, signal: AbortSignal.timeout(8000) }).catch(() => null);
      const j = r && r.ok ? await r.json().catch(() => null) : null;
      if (!j || !Array.isArray(j.contacts)) throw new Error('Could not read the email lists from Brevo. Try again in a minute.');
      for (const c of j.contacts) {
        const email = String(c.email || '').trim().toLowerCase(); if (!email) continue;
        if (c.emailBlacklisted) blocked.push(email); else out.push({ email, list, name: String((c.attributes || {}).FIRSTNAME || '').trim().slice(0, 40) });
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
  for (const c of b.list) {
    const p = all.get(c.email) || { email: c.email, name: '', lists: [] };
    p.name = p.name || c.name; if (!p.lists.includes(c.list)) p.lists.push(c.list); all.set(c.email, p);
  }
  const prompts = [...(await st.list({ prefix: 'p:' })).values()], title = Object.fromEntries(prompts.map((x) => [x.id, String(x.title || '').slice(0, 80)]));
  const buys = [...(await st.list({ prefix: 'b:' })).keys()].map((k) => k.split(':'));
  for (const u of (await st.list({ prefix: 'u:' })).values()) {
    const email = String(u.email || '').toLowerCase(); if (!email || u.auto) continue;      // auto: a buyer who has never signed in (buyers.js)
    // A name we guessed from their address is not a name to greet someone with.
    const own = u.name && u.name !== nameFromEmail(email) ? u.name : '';
    const was = all.get(email) || { lists: [] }, lists = [...was.lists], mine = prompts.filter((x) => x.uid === u.id && !x.hidden);
    if (((await st.get('pf:' + u.id)) || {}).alert && !lists.includes('jobs')) lists.push('jobs');      // daily matches: also a morning of new roles
    const applied = ((await st.get('ap:' + u.id)) || []).filter((x) => x.status !== 'skip');             // 'skip': they told us they did not apply
    all.set(email, { email, name: own || was.name || '', off: !!u.noNews, member: true, lists, prompts: mine.length, prompt: mine.length === 1 ? title[mine[0].id] : '',
      sold: mine.reduce((t, x) => t + (x.sales || 0), 0), bought: buys.filter((k) => k[1] === u.id && title[k[2]]).map((k) => title[k[2]]),
      applied: applied.length, offer: applied.some((x) => x.status === 'offer') });
  }
  const due = [], groups = {}; let off = 0, sent = 0;
  for (const p of all.values()) {
    const eh = await sha256Hex(p.email);
    if (had[eh]) { sent++; continue; }
    if (p.off || blocked.has(p.email) || ((await st.get('ml:' + eh)) || {}).off) { off++; continue; }
    due.push({ ...p, eh }); const g = kindOf(p).label; groups[g] = (groups[g] || 0) + 1;
  }
  return { due: due.slice(0, b.limit || 0), remaining: due.length, off, sent, total: all.size, groups };
}

/** The next `batch` people, or only `testTo`. The dashboard repeats it until nobody is left. */
export async function sendGreeting(env, aid, { testTo, batch }, now = Date.now()) {
  const g = GREETINGS[aid];
  const unsub = async (eh) => API + '/account/stop?t=' + (await sign({ k: 'fs', h: eh, x: now + 400 * DAY }, env.MARKET_SECRET));
  if (!env.BREVO_API_KEY || !env.BREVO_SENDER_EMAIL) return { error: 'Brevo is not set up.' };
  if (testTo) {                                   // one of each version, so all the wording can be read before anyone gets it
    let ok = 0;
    for (const k of KINDS) { const m = g.build({ name: 'Wanjiku', ...k.sample }, SITE + '/account/#emails'); if (await brevo(env, testTo, { ...m, subject: '[' + k.label + '] ' + m.subject }, aid + '-test')) ok++; }
    return ok ? { sent: ok, test: true } : { error: 'Brevo did not accept the test email.' };
  }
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
    try { const a = await audience(env, id, 0); const who = Object.entries(a.groups).map(([k, v]) => v + ' ' + k).join(', '); return { id, label: g.label + (who ? '. Still to send: ' + who : ''), sent: a.sent, remaining: a.remaining, total: a.total, off: a.off, everyone: true }; }
    catch (e) { return { id, label: g.label, sent: 0, remaining: 0, total: 0, off: 0, everyone: true, error: e.message }; }
  }));
}
