/**
 * The words of every follow-up email (followups.js decides who gets which, and when).
 *
 * House rules: say why they are getting it in the first line, one main button, no made-up numbers,
 * no "just checking in". Each builder returns { subject, html, text } from plain data, so the
 * dashboard can send a sample of any of them (SAMPLES at the bottom).
 */
const SITE = 'https://thetechhut.co';
export const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const FONT = "font-family:'Plus Jakarta Sans',Inter,Arial,sans-serif;";
const DIM = '#526579', INK = '#102c4f', GREEN = '#0c7d62';
/** Links carry the email's key, so the dashboard's Campaigns tables show what people open. */
export const tagged = (path, key) => { const [p, h] = path.split('#'); return SITE + p + (p.includes('?') ? '&' : '?') + 'utm_source=email&utm_medium=email&utm_campaign=' + key + (h ? '#' + h : ''); };
export const dayName = (t) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'Africa/Nairobi' });
const kes = (n) => 'KSh ' + Number(n).toLocaleString('en');

/** blocks: strings are paragraphs; { b: [href, label] } a button; { l: [[href, label]] } links; { li: [...] } a list; { job, actions } a role; { quote } text to copy. */
function mail({ subject, hi, blocks, why, unsub, manage, preview }) {
  const html = [], text = [];
  const rich = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>'), plain = (s) => String(s).replace(/\*\*/g, '');
  const p = (s, size) => '<p style="margin:0 0 16px;font-size:' + (size || 17) + 'px;line-height:1.55">' + s + '</p>';
  if (hi) { html.push(p(rich(hi))); text.push(plain(hi), ''); }
  for (const x of blocks.filter(Boolean)) {
    if (typeof x === 'string') { html.push(p(rich(x))); text.push(plain(x), ''); }
    else if (x.b) {
      html.push('<p style="margin:24px 0"><a href="' + esc(x.b[0]) + '" style="display:inline-block;background:' + GREEN + ';color:#ffffff;padding:14px 26px;border-radius:30px;text-decoration:none;font-weight:700;font-size:16px">' + esc(x.b[1]) + '</a></p>');
      text.push(x.b[1] + ': ' + x.b[0], '');
    } else if (x.li) {
      html.push('<ul style="margin:0 0 18px;padding-left:22px">' + x.li.map((s) => '<li style="margin:0 0 10px;font-size:16px;line-height:1.5">' + rich(s) + '</li>').join('') + '</ul>');
      text.push(...x.li.map((s) => '- ' + plain(s)), '');
    } else if (x.l) {
      html.push(p(x.l.map(([h, t]) => '<a href="' + esc(h) + '" style="color:' + GREEN + ';font-weight:700">' + esc(t) + '</a>').join('<span style="color:#b9c9c5"> &nbsp;|&nbsp; </span>'), 16));
      text.push(...x.l.map(([h, t]) => t + ': ' + h), '');
    } else if (x.quote) {
      html.push('<div style="margin:0 0 18px;background:#eef6f3;border-radius:14px;padding:16px 18px;font-size:16px;line-height:1.55">' + esc(x.quote).replace(/\n/g, '<br>') + '</div>');
      text.push(...x.quote.split('\n').map((s) => '> ' + s), '');
    } else if (x.job) {
      const j = x.job, sub = [j.company, j.location].filter(Boolean).join(' · ');
      html.push('<div style="border:1px solid #d5e3df;border-radius:14px;padding:15px 17px;margin:0 0 12px">'
        + (x.href ? '<a href="' + esc(x.href) + '" style="color:' + INK + ';font-weight:700;font-size:17px;text-decoration:none">' + esc(j.title) + '</a>' : '<span style="font-weight:700;font-size:17px">' + esc(j.title) + '</span>')
        + (sub ? '<div style="font-size:15px;color:' + DIM + '">' + esc(sub) + '</div>' : '') + (x.note ? '<div style="font-size:15px;color:' + GREEN + ';margin-top:2px">' + esc(x.note) + '</div>' : '')
        + (x.actions ? '<div style="margin-top:12px">' + x.actions.map(([h, t]) => '<a href="' + esc(h) + '" style="display:inline-block;border:1px solid ' + GREEN + ';color:' + GREEN + ';border-radius:20px;padding:8px 14px;margin:0 6px 6px 0;font-size:15px;font-weight:700;text-decoration:none">' + esc(t) + '</a>').join('') + '</div>' : '') + '</div>');
      text.push('* ' + j.title + (sub ? ', ' + sub : '') + (x.note ? ' (' + x.note + ')' : ''), ...(x.href ? ['  ' + x.href] : []), ...(x.actions || []).map(([h, t]) => '  ' + t + ': ' + h), '');
    }
  }
  const foot = esc(why) + (unsub ? ' <a href="' + esc(unsub) + '" style="color:' + DIM + '">Stop these emails</a>' + (manage ? ' or <a href="' + esc(manage) + '" style="color:' + DIM + '">choose which ones you get</a>' : '') + '.' : '');
  return { subject: String(subject).replace(/\s+/g, ' ').slice(0, 140),
    html: (preview ? '<div style="display:none;max-height:0;overflow:hidden;opacity:0">' + esc(preview) + '</div>' : '')
      + '<div style="' + FONT + 'max-width:580px;margin:0 auto;padding:28px 22px;color:' + INK + '"><table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 26px"><tr><td><img src="' + SITE + '/assets/img/favicon-192.png" width="40" height="40" alt="" style="display:block;border-radius:10px"></td><td style="padding-left:11px;font-weight:800;font-size:15px;line-height:1.25;' + FONT + 'color:' + INK + '">THE TECH HUT<br><span style="font-weight:500;font-size:13px;color:' + DIM + '">A home for tech people.</span></td></tr></table>'
      + html.join('') + '<p style="margin:30px 0 0;padding-top:16px;border-top:1px solid #d5e3df;font-size:13px;line-height:1.55;color:' + DIM + '">' + foot + '</p></div>',
    text: text.join('\n') + '\n--\n' + why + (unsub ? '\nStop these emails: ' + unsub : '') + (manage ? '\nChoose which ones you get: ' + manage : '') + '\n' };
}
const hiTo = (n) => (n ? 'Hi ' + String(n).split(' ')[0] + ',' : 'Hi,');
const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
const FOLLOW = SITE + '/account/#emails';
const onceFor = (d) => 'You get this once, because you bought ' + ALIAS[d.key] + ' on ' + dayName(d.at) + '.';
export const jobHref = (j, key) => (j.page ? tagged('/jobs/role/' + encodeURIComponent(j.page) + '/', key) : j.url);

/** The end of every email to a shop buyer. Answers go to info@thetechhut.co (Reply-To in brevo()). */
const anytime = (about) => ['You are free to email me any time, about ' + about + '. Reply to this email or write to **info@thetechhut.co**.', '**Robi**, The Tech Hut'];

/* ------------------------------------------------------------ job seekers */

export const MAILS = {
  /** Two days in, no job choices yet. */
  setup: (d) => mail({ subject: 'One minute, and the board sorts itself for you', hi: hiTo(d.name), unsub: d.unsub, manage: FOLLOW,
    preview: 'Pick your field, level and place once.',
    blocks: ['You opened a Tech Hut account ' + (d.joined ? 'on ' + dayName(d.joined) : 'this week') + ', but it does not know what you are looking for yet. Without that, you see every role we have, including the ones that are nothing to do with you.',
      'Pick your field, your level and where you can work. It takes about a minute, and the roles that fit then wait for you at the top.', { b: [tagged('/account/#jobs', 'setup'), 'Choose my roles'] },
      'Looking for something we did not list? Reply and tell us.'],
    why: 'You get this once, because you opened an account and have not set it up.' }),

  /** Knows what they want, has never tried the daily email. */
  alerts: (d) => mail({ subject: plural(d.count, 'open role fits', 'open roles fit') + ' what you told us', hi: hiTo(d.name), unsub: d.unsub, manage: FOLLOW,
    blocks: ['You told us what you are looking for. Today ' + plural(d.count, 'open role fits', 'open roles fit') + ' it. Here ' + (d.jobs.length === 1 ? 'is one' : 'are ' + d.jobs.length) + ' to start with:',
      ...d.jobs.map((m) => ({ job: m.job, href: jobHref(m.job, 'alerts'), note: m.why.length ? 'Matches: ' + m.why.slice(0, 3).join(', ') : '' })),
      'Good roles close quickly. We can email you new ones on the morning they appear, at most once a day, and nothing on days with nothing new.', { b: [tagged('/account/#jobs', 'alerts'), 'Turn on the daily email'] }],
    why: 'You get this once, because you saved job choices in your Tech Hut account.' }),

  /** Saved roles: still open and not applied for, or gone. */
  saved: (d) => {
    const o = d.open, c = d.closed;
    return mail({ subject: o.length ? (o.length === 1 ? 'Still open: ' + o[0].title : plural(o.length, '', 'roles you saved are still open').trim()) : (c.length === 1 ? 'Closed: ' + c[0].title : c.length + ' roles you saved have closed'),
      hi: hiTo(d.name), unsub: d.unsub, manage: FOLLOW,
      blocks: [o.length ? 'You saved ' + (o.length === 1 ? 'this role' : 'these roles') + ' a few days ago. ' + (o.length === 1 ? 'It was' : 'They were') + ' still on our board this morning:' : null,
        ...o.map((j) => ({ job: j, href: jobHref(j, 'saved') })),
        o.length ? 'If you want ' + (o.length === 1 ? 'it' : 'one') + ', this week is better than next week. Many adverts do not say when they close.' : null,
        c.length ? (o.length ? 'And ' : 'You saved ') + (c.length === 1 ? (o.length ? 'this one is' : 'a role that is') : (o.length ? 'these are' : 'roles that are')) + ' no longer on our board, so ' + (c.length === 1 ? 'it has' : 'they have') + ' probably closed:' : null,
        ...c.map((j) => ({ job: j })),
        d.similar.length ? 'Open now, and close to what you are looking for:' : null,
        ...d.similar.map((m) => ({ job: m.job, href: jobHref(m.job, 'saved'), note: m.why.length ? 'Matches: ' + m.why.slice(0, 3).join(', ') : '' })),
        { b: [tagged('/account/#saved', 'saved'), 'Open my saved jobs'] }],
      why: 'You get this because you saved ' + (o.length + c.length === 1 ? 'this role' : 'these roles') + '. We mention each one once while it is open and once if it closes.' });
  },

  /** Two weeks after Apply: the quiet part of the journey. */
  applied: (d) => mail({ subject: d.roles.length === 1 ? 'Did ' + (d.roles[0].job.company || 'they') + ' get back to you?' : 'Did you hear back?', hi: hiTo(d.name), unsub: d.unsub, manage: FOLLOW,
    preview: 'One tap to tell us, and we help with the next step.',
    blocks: ['About two weeks ago you pressed Apply on ' + (d.roles.length === 1 ? 'this role' : 'these roles') + '. Did you hear back? One tap is enough.',
      ...d.roles.map((r) => ({ job: r.job, actions: [[r.link + '&a=interview', 'I have an interview'], [r.link + '&a=offer', 'I got it'], [r.link + '&a=none', 'No reply yet'], [r.link + '&a=skip', 'I did not apply']] })),
      'If nobody has replied, that is common, and it says little about you. A short, polite message at the two-week mark is normal. You can copy this one:',
      { quote: 'Hello, I applied for the ' + d.roles[0].job.title + ' role on ' + dayName(d.roles[0].job.at) + '. I am still very interested. Is the role still open, and is there anything else you need from me? Thank you.' },
      { b: [tagged('/account/#matches', 'applied'), 'See roles that fit me today'] }],
    why: 'You get this because you pressed Apply on our jobs board while signed in. We ask once for each role. The employer never sees your answer.' }),

  /** Optional tips: applying a lot, hearing nothing. */
  cvhelp: (d) => mail({ subject: 'Applying a lot and hearing nothing?', hi: hiTo(d.name), unsub: d.unsub, manage: FOLLOW,
    blocks: ['You have sent out a few applications. If you are not hearing back, check one thing before you send the next one: can the employer’s software read your CV?',
      { li: ['**Copy your CV into a plain text file.** If the order is jumbled or parts are missing, that is what the software sees.', '**Use one column.** Tables, text boxes and icons are the usual cause.', '**Use the advert’s own words** for skills you really have.'] },
      'The free CV Pack shows which system each big Kenyan tech employer uses, with rules that work in all of them.', { b: [tagged('/cv-pack/', 'cvhelp'), 'Get the free CV Pack'] },
      'Prefer someone to do it for you? With **ATS Pass** we rewrite your CV for one role you choose, within 24 hours on a working day, for KSh 1,000. If your CV already reads well, we tell you and refund you.', { l: [[tagged('/ats-pass/', 'cvhelp'), 'How ATS Pass works']] }],
    why: 'You get this because you asked for tips and news from The Tech Hut.' }),

  /** Optional news: away for three weeks. */
  comeback: (d) => mail({ subject: d.count ? plural(d.count, 'open role fits', 'open roles fit') + ' you today' : 'What is new in the Hut', hi: hiTo(d.name), unsub: d.unsub, manage: FOLLOW,
    blocks: [d.count ? 'It has been a few weeks. Your job choices are still saved, and today ' + plural(d.count, 'open role fits', 'open roles fit') + ' them:' : 'It has been a few weeks, so here is a quick look at what is open today.',
      ...d.jobs.map((m) => ({ job: m.job, href: jobHref(m.job, 'comeback'), note: m.why.length ? 'Matches: ' + m.why.slice(0, 3).join(', ') : '' })),
      { b: [tagged(d.count ? '/account/#matches' : '/jobs/', 'comeback'), d.count ? 'See all my matches' : 'Open the jobs board'] },
      { l: [[tagged('/hackathons/', 'comeback'), 'Hackathons you can enter'], [tagged('/blog/daily/', 'comeback'), 'The Daily Savannah']] },
      'Found a job already? Tell us, and we stop suggesting them. We would love to hear how it went.'],
    why: 'You get this because you asked for tips and news. We send at most two while you are away, then go quiet.' }),

  /* ------------------------------------------------------ prompt marketplace */

  /** Tried to post a paid prompt without a payout account. */
  payout: (d) => mail({ subject: 'Your prompt is one step from being on sale', hi: hiTo(d.name), unsub: d.unsub, manage: FOLLOW,
    blocks: ['You started posting a paid prompt and stopped where we ask for a bank account. Fair enough. Here is why we ask:',
      { li: ['**It is where your money goes.** You keep 90% of every sale and Paystack pays it straight into that account. It never sits with us.', '**We do not keep the full number.** Paystack does. We see the bank and the last four digits.', '**You can change it any time** in My account on the marketplace.'] },
      { b: [tagged('/prompts/#sell', 'payout'), 'Finish my prompt'] }, 'Not ready to add a bank account? Post it for free first and set a price later.'],
    why: 'You get this once, because you started a paid prompt on the marketplace.' }),

  /** Listed for two weeks, no sale. Only advice that applies to their own listing. */
  unsold: (d) => mail({ subject: d.prompts.length === 1 ? 'Getting “' + d.prompts[0].title + '” its first buyer' : 'Getting your prompts their first buyer', hi: hiTo(d.name), unsub: d.unsub, manage: FOLLOW,
    blocks: [(d.prompts.length === 1 ? '“' + d.prompts[0].title + '” has' : 'These prompts have') + ' been on the marketplace for over two weeks without a sale. That is common for a new listing. Here is what would help ' + (d.prompts.length === 1 ? 'it' : 'them') + ' most:',
      ...d.prompts.flatMap((p) => [d.prompts.length > 1 ? '**' + p.title + '**' : null, { li: p.tips }]),
      { b: [tagged('/prompts/#account', 'unsold'), 'Edit my ' + (d.prompts.length === 1 ? 'prompt' : 'prompts')] }],
    why: 'You get this because you have a prompt on sale. We write about each prompt once.' }),

  /** A few days after the first sale, with only one prompt up. */
  second: (d) => mail({ subject: 'One prompt sold. What else do you use?', hi: hiTo(d.name), unsub: d.unsub, manage: FOLLOW,
    blocks: ['Someone paid for “' + d.title + '”. That is the hardest sale, and you have made it.', 'Look at the last week of your own AI chats. If you typed the same kind of request twice, that is a prompt somebody else needs.',
      { b: [tagged('/prompts/#sell', 'second'), 'Post another prompt'] }],
    why: 'You get this once, after your first sale on the marketplace.' }),

  /** Bought a prompt a few days ago. */
  promptcheck: (d) => mail({ subject: 'Did “' + d.title + '” work for you?', hi: hiTo(d.name), unsub: d.unsub, manage: FOLLOW,
    blocks: ['You bought “' + d.title + '” a few days ago. Did it do what you needed?', { li: ['**Not quite right?** Tell your AI what was wrong with the answer and ask it to try again before you change the prompt.', '**Lost it?** It is in your account, under Prompts, on any device.', '**Does not do what the page said?** Reply to this email and a person will sort it out with you.'] },
      { b: [SITE + d.path, 'Open my prompt'] }],
    why: 'You get this once for each prompt you buy.' }),

  /* ----------------------------------------------------------- shop buyers */

  /** Five days after a payment in the shop. */
  bought: (d) => mail({ subject: d.copy.subject, hi: hiTo(d.name), unsub: d.unsub, blocks: [...d.copy.blocks('bought'), ...anytime(CHECKIN[d.key].about)], why: onceFor(d) }),

  /** The morning after a purchase: catch anything that never arrived. d.parts: { main: [url, label] or null, more: [[url, label]] }, made fresh by partsFor() in index.js. */
  arrived: (d) => { const c = CHECKIN[d.key], x = d.parts || {}; return mail({ subject: c.arrived.subject, hi: hiTo(d.name), unsub: d.unsub,
    blocks: [c.arrived.first, ...(x.main ? [{ b: x.main }, c.arrived.linked] : [c.arrived.lost]), ...((x.more || []).length ? [{ l: x.more }] : []), ...c.arrived.then, ...anytime(c.about)], why: onceFor(d) }); },

  /** Three weeks after a purchase: did it help? */
  heard: (d) => { const c = CHECKIN[d.key]; return mail({ subject: c.heard.subject, hi: hiTo(d.name), unsub: d.unsub,
    blocks: [c.heard.first, { li: c.heard.li }, c.heard.b && { b: [tagged(c.heard.b[0], 'heard'), c.heard.b[1]] }, ...anytime(c.about)], why: onceFor(d) }); },

  /** Early Access is about to end. */
  renew: (d) => mail({ subject: 'Your Early Access ends on ' + dayName(d.ends), hi: hiTo(d.name), unsub: d.unsub,
    blocks: ['Your Early Access ends on **' + dayName(d.ends) + '**. Nothing renews by itself, so you will not be charged.', 'If it has been useful and you are still looking, pay again and keep your place in the group:', { b: [tagged('/early-access/', 'renew'), 'Keep my place'] },
      { li: ['One month: KSh 250', 'Three months: KSh 600', 'One year: KSh 2,000'] },
      d.first ? 'If your first month did not put anything useful in front of you, reply and say so. You get your money back.' : 'Found a job? Reply and tell us. That is the best reason to leave.'],
    why: 'You get this once, a few days before your Early Access ends.' }),

  /* --------------------------------------------- employers and communities */

  /** Straight after the form. */
  'lead-ack': (d) => mail({ subject: d.kind === 'community' ? 'We have your list of employers' : 'We have your enquiry' + (d.org ? ', ' + d.org : ''), hi: hiTo(d.name),
    blocks: d.kind === 'community'
      ? ['Thank you for asking about a jobs board for ' + (d.org || 'your community') + '. Here is what happens now:', { li: ['We open the careers page of each employer you sent and test whether our board can read it.', 'You get a written answer within two working days: which ones work, which do not, and why.', 'There is no call and no obligation. If the answer is “not many”, we will say so.'] }, 'While you wait, open the live board, pick a role and check that it is on the employer’s own site. Yours would work the same way.', { b: [tagged('/jobs/', 'lead_ack'), 'See the live board'] }, 'Forgot an employer? Reply with the name.']
      : ['Thank you for asking about advertising with The Tech Hut. Here is what happens now:', { li: ['A person reads your message and replies the same working day.', 'We write the post and send it to you. Nothing goes out until you approve it.', 'You pay by M-Pesa or bank transfer, on an invoice.', 'After the campaign you get the post as it ran, the channel’s view count and the clicks on your link.'] }, 'To save a day, reply now with the link to the job advert and the date it closes.', { b: [tagged('/advertise/', 'lead_ack'), 'Look at the rates again'] }],
    why: 'You get this because you filled in the form on thetechhut.co. If it was not you, ignore it.' }),

  /** We replied, then nothing for four days. */
  'lead-check': (d) => mail({ subject: d.kind === 'community' ? 'Any questions about the board?' : 'Is the role still open?', hi: hiTo(d.name), unsub: d.unsub,
    blocks: d.kind === 'community'
      ? ['We wrote to you a few days ago about a jobs board for ' + (d.org || 'your community') + '.', 'A fair question is who pays the KSh 2,500 a month. One answer: once employers see their roles on your board, a featured slot is something you can sell. We charge KSh 8,000 a week for a featured role on ours, so one a quarter would cover the fee.', 'If it is a no, that is fine. A one-word reply helps us stop bothering you.', { b: [tagged('/jobs-for-your-community/', 'lead_check'), 'See what is included'] }]
      : ['We wrote to you a few days ago about advertising' + (d.org ? ' for ' + d.org : '') + '. Is the role still open?', 'If it is, reply with “go” and the link to the advert. A job blast can be on the channel within 24 hours of booking, and it stays pinned to the top of our jobs board for 7 days.', 'If it is filled, or not for you, a one-word reply is enough and we will not write again.', { b: [tagged('/advertise/', 'lead_check'), 'See the rates'] }],
    why: 'You get this once, because you sent us an enquiry on ' + dayName(d.at) + '.' }),

  /** The campaign is over: numbers typed in on the dashboard. */
  'lead-results': (d) => mail({ subject: 'Your results: ' + (d.pkg || 'your campaign') + ' on The Tech Hut', hi: hiTo(d.name), unsub: d.unsub,
    blocks: ['Your campaign has finished. Here is what it did:', { li: ['**' + Number(d.views).toLocaleString('en') + '** views on the WhatsApp channel', '**' + Number(d.clicks).toLocaleString('en') + '** clicks on your link', ...(d.note ? [d.note] : [])] },
      'Clicks are people who opened your advert. Your own system shows how many of them applied, and we would like to know how good they were. Reply with a line or two?',
      'Hiring again? Tell us the role and the date and we will do the rest.', { b: [tagged('/advertise/#adForm', 'lead_results'), 'Book another role'] }, 'More than one role a month? The hiring partner package covers every job blast that month for KSh 25,000.'],
    why: 'You get this because you ran a campaign with us.' }),

  /** To us: enquiries nobody has answered for a day. */
  'lead-nudge': (d) => mail({ subject: plural(d.leads.length, 'enquiry is', 'enquiries are') + ' waiting for your reply',
    blocks: ['These came in more than a day ago and are still marked New:', { li: d.leads.map((l) => '**' + (l.org || l.name || l.email) + '** (' + (l.kind === 'community' ? 'community board' : l.pkg || 'advertising') + '), ' + dayName(l.at) + ', ' + l.email) }, 'Reply to them, then press **I replied** on the dashboard. If they go quiet, the site follows up for you after four days.', { b: [SITE + '/admin/#enquiries', 'Open enquiries'] }],
    why: 'Sent to the site’s admins, once for each enquiry.' }),

  /** A partner's own board, once a month. */
  'partner-month': (d) => mail({ subject: 'Your board in ' + d.month + ': ' + Number(d.visitors).toLocaleString('en') + ' visitors', hi: 'Hello,', unsub: d.unsub,
    blocks: ['Here is how the ' + d.partner + ' graduate board did in the last 30 days:', { li: ['**' + Number(d.visitors).toLocaleString('en') + '** visitors', '**' + Number(d.applies).toLocaleString('en') + '** presses of Apply', ...(d.top.length ? ['Most applied for: ' + d.top.join('; ')] : [])] }, { b: [d.page, 'Open the dashboard'] }, 'Is there an employer your graduates ask about that is not on the board? Reply with the name.'],
    why: 'You get this once a month because you are on the ' + d.partner + ' board’s team.' }),
};

/** What to say to a buyer, for each product in the shop (keys as in PRODUCTS, index.js). */
const early = { subject: 'Is Early Access working for you?', blocks: (k) => ['You joined Early Access a few days ago. Two ways to get the most from it:', { li: ['**Apply the day a role lands in the group.** It reaches the public channel 24 hours later.', '**Ask in the group** about pay or how a company hires. Someone there may have been through it.'] }, 'Not added to the group yet, or not what you expected? Reply to this email and I will fix it.', { b: [tagged('/account/#jobs', k), 'Get matches by email too'] }] };
export const AFTERCARE = {
  'remote-list': { subject: 'Three quick wins from your remote list', blocks: (k) => ['You bought the Remote-From-Kenya List a few days ago. To get more from it:', { li: ['**Start with the newest roles.** Remote roles get applicants from everywhere, so early matters more than perfect.', '**Say it in the first lines of your CV:** where you live, that your time zone is EAT (UTC+3), and which of their working hours you can cover.', '**Come back often.** The list is rebuilt from live job boards, so filled roles drop off.'] }, '**Have you applied to any yet?** Reply yes or no. If something is stopping you, tell me what it is.', { b: [tagged('/tools/', k), 'How to get paid from abroad'] }] },
  'ats-pass': { subject: 'Did your new CV go out?', blocks: (k) => ['You bought an ATS Pass a few days ago. By now you should have your CV as .docx and .pdf, and the keywords for the role.', { li: ['**Not received it?** Reply now and I will sort it out today.', '**Something not right?** One round of changes is included. Tell me what to fix.', '**Sent it already?** Save the role in your account, and you get a reminder to follow up.'] }, { b: [tagged('/account/#saved', k), 'Open my saved jobs'] }] },
  bundle: { subject: 'Have you used everything in your bundle?', blocks: (k) => ['Your Job Hunt Bundle has five parts, and it is easy to miss one:', { li: ['**The Remote-From-Kenya List:** the link in your receipt.', '**ATS Pass:** send me your CV and one job advert, and it is rewritten for that role.', '**The CV Blueprint** and **the community database.**', '**Three months of Early Access** on WhatsApp.'] }, 'Missing any of them? Reply with which one and I will send it today.', { b: [tagged('/shop/#bundle', k), 'See what is in the bundle'] }] },
  'early-monthly': early, 'early-quarter': early, 'early-annual': early,
  'cv-blueprint': { subject: 'How is the new CV coming along?', blocks: (k) => ['You bought the CV Blueprint a few days ago. If you have not started, do only this today: write one line for each job or project, with what you did and a number that shows it worked. The rest is layout.', 'Not received it, or stuck on a section? Reply and tell me where.', { b: [tagged('/cv-checker/', k), 'Check it against an advert, free'] }] },
  communities: { subject: 'Found your people yet?', blocks: (k) => ['You bought the community database a few days ago. A tip: pick two groups, not ten. Introduce yourself in both, then answer one question before you ask one.', 'If a link is dead or a group has gone quiet, reply and tell me which. The links are checked every two weeks.', { b: [tagged('/events/', k), 'See what is on near you'] }] },
  'seo-kit': { subject: 'Have you shipped the first fix?', blocks: () => ['You bought the SEO Automation Kit a few days ago. If you have not started, this order works well:', { li: ['**Run the Search Console checklist** on one site.', '**Put one JSON-LD template** on one page, and test it before you copy it to the rest.', '**Note today’s numbers,** so you can see what changed later.'] }, 'Not in the private builder group yet, or stuck on a module? Reply and tell me which.'] },
};
export const ALIAS = { 'seo-kit': 'the SEO Automation Kit', bundle: 'the Job Hunt Bundle', 'cv-blueprint': 'the CV Blueprint', 'ats-pass': 'an ATS Pass', 'remote-list': 'the Remote-From-Kenya List', communities: 'the community database', 'early-monthly': 'Early Access', 'early-quarter': 'Early Access', 'early-annual': 'Early Access' };

/** Advice that fits one listing: only what is actually missing, two or three points. */
export function promptTips(p) {
  const tips = [];
  if (!p.media) tips.push('**Add a picture of the result.** A screenshot of what the prompt makes answers the buyer’s first question. You can add up to three.');
  if ((p.desc || 0) < 200) tips.push('**Say who it is for and what they get,** in the first line of the description. Yours is short, so there is room.');
  if (p.price > 300) tips.push('**Try a lower price for the first buyers.** ' + kes(p.price) + ' is a lot to risk on a seller they do not know yet. You can raise it later.');
  tips.push('**Share the link where your buyers already are,** with one line on what it did for you. Its page has the share buttons.');
  return tips.slice(0, 3);
}

/** The morning after, and three weeks later, for each product in the shop. `linked` goes under the button, `lost` in its place when we have no link to give. */
const RESEND = 'If it does not open, reply and I will fix it.', STORY = '**An interview or an offer?** Please tell me. If you are happy for me to share your story, say so. You will see it before anyone else does.';
const NOREPLY = '**Applied, but no reply?** Tell me which roles. It also helps to check your CV against each advert before you send it.', CHECKER = ['/cv-checker/', 'Check my CV against an advert, free'];
const JOBTALK = 'your CV, a role or an interview coming up';
const earlyIn = {
  about: JOBTALK,
  arrived: { subject: 'Are you in the Early Access group?', first: 'Thank you for joining Early Access. Roles go to the group 24 hours before the free channel, so let us make sure you are in.', lost: 'We add you on WhatsApp, on the number you gave when you paid. Not in yet? Reply and I will sort it out.',
    linked: 'Ask to join from the WhatsApp number you gave when you paid. Requests are usually approved the same day. Already in? Then you are set.',
      then: ['What kind of role are you after? Reply with one line, so I know what to look out for.'] },
  heard: { subject: 'Has Early Access helped yet?', first: 'You joined Early Access three weeks ago. How is it going? One line is enough:', li: [STORY, '**Nothing that fits you?** Tell me the role and the level you want.', '**Not what you expected?** Tell me why. That helps me fix it.'], b: ['/jobs/', 'Open the jobs board'] },
};
export const CHECKIN = {
  'remote-list': {
    about: 'the list, your CV or an interview coming up',
    arrived: { subject: 'Did your remote list open?', first: 'Thank you for buying the Remote-From-Kenya List. Did it open for you?', lost: 'Your link is in the receipt we emailed you. If you cannot find it, reply and I will send it again.',
      linked: 'Bookmark it on your phone and your computer. ' + RESEND,
      then: ['What kind of role are you after? Reply with one line and I will point you to a few on the list to start with.'] },
    heard: { subject: 'Did you hear back from anyone?', first: 'It has been three weeks since you bought the Remote-From-Kenya List. How is it going? One line is enough:', li: [STORY, NOREPLY, '**Not applied yet?** Tell me what is in the way.'], b: CHECKER },
  },
  bundle: {
    about: 'the list, your CV or an interview coming up',
    arrived: { subject: 'Has everything in your bundle arrived?', first: 'Thank you for buying the Job Hunt Bundle. It has five parts, so let us make sure you have them all. Start with the remote list:', lost: 'Your links are in the receipt we emailed you. If you cannot find it, reply and I will send them again.',
      then: ['**Your ATS Pass:** send me your CV and the advert for one role, by replying to this email or on WhatsApp. It comes back within 24 hours on a working day.', 'Anything missing, or not opening? Reply with which part and I will send it.'] },
    heard: { subject: 'Did you hear back from anyone?', first: 'It has been three weeks since you bought the Job Hunt Bundle. How is it going? One line is enough:', li: [STORY, NOREPLY, '**Not used your ATS Pass yet?** Send me your CV and one advert. It is already paid for.'], b: CHECKER },
  },
  'ats-pass': {
    about: JOBTALK,
    arrived: { subject: 'Have you sent me your CV?', first: 'Thank you for booking an ATS Pass. To start, I need two things: your CV, in any format, and the link to the role you want.', lost: 'Reply to this email with both.',
      linked: 'You can also reply to this email with both.',
      then: ['Your new CV comes back within 24 hours on a working day.', 'Sent them already and still waiting? Reply and I will check.'] },
    heard: { subject: 'Did the new CV get you a reply?', first: 'It has been three weeks since you booked an ATS Pass. What happened with that application? One line is enough:', li: [STORY, '**No reply yet?** Send the recruiter one short, polite message. Tell me the role and I will help you word it.', '**Did not apply in the end?** Tell me why. The CV still works for similar roles.'], b: ['/jobs/', 'Find another role like it'] },
  },
  'cv-blueprint': {
    about: JOBTALK,
    arrived: { subject: 'Did your CV Blueprint open?', first: 'Thank you for buying the CV Blueprint. Did it open for you?', lost: 'If it did not, reply and I will send it.',
      linked: 'The templates are plain text, so you can paste them into Google Docs or Word. ' + RESEND,
      then: ['What role is this CV for? Reply with one line and I will tell you which part to work on first.'] },
    heard: { subject: 'Did your new CV get a reply?', first: 'It has been three weeks since you bought the CV Blueprint. How is it going? One line is enough:', li: [STORY, '**Stuck on a part?** Paste it in a reply and I will tell you what I would change.', '**Not started yet?** Tell me what is in the way.'], b: CHECKER },
  },
  communities: {
    about: 'the database, or which group to join first',
    arrived: { subject: 'Did your community database open?', first: 'Thank you for buying the African Tech Community Database. Did it open for you?', lost: 'Your link is in the receipt we emailed you. If you cannot find it, reply and I will send it again.',
      linked: 'Bookmark it: the same link always opens the latest version. ' + RESEND,
      then: ['Where are you, and what do you work on? Reply with one line and I will suggest two groups to start with.'] },
    heard: { subject: 'Which group has been worth it?', first: 'It has been three weeks since you bought the community database. How is it going? One line is enough:', li: ['**Found a good group?** Tell me which, so I can point other people to it.', '**A dead link, or a group that has gone quiet?** Tell me which and I will fix it.', '**Not joined one yet?** Tell me your city and what you do, and I will suggest two.'], b: ['/events/', 'See what is on near you'] },
  },
  'early-monthly': earlyIn, 'early-quarter': earlyIn, 'early-annual': earlyIn,
  'seo-kit': {
    about: 'the kit or your site',
    arrived: { subject: 'Did your SEO kit open?', first: 'Thank you for buying the SEO Automation Kit. Did the playbook open for you?', lost: 'The link is in the receipt we emailed you. If you cannot find it, reply and I will send it again.',
      linked: 'Not had the templates, the checklist or the builder group yet? Reply and I will sort it out today.',
      then: ['Which site are you working on? Reply with its address and I will tell you which module to start with.'] },
    heard: { subject: 'Is your site moving in search yet?', first: 'It has been three weeks since you bought the SEO Automation Kit. Search is slow, so small signs count. How is it going?', li: ['**More pages indexed, or more impressions?** Tell me what you changed. I would like to hear it.', '**No change yet?** Send me the page and what Search Console says about it.', '**Not started?** Tell me what is in the way.'] },
  },
};

/* -------------------------------------------------------------- samples */

const J = (title, company, location, page) => ({ id: page, title, company, location, page, at: Date.now() - 15 * 864e5 });
/** Made-up data for "Send me a sample" on the dashboard. */
export function sample(key, name) {
  const unsub = SITE + '/account/#emails', m = (j, ...why) => ({ job: j, why });
  const a = J('Junior Data Analyst', 'Example Ltd', 'Nairobi', 'example'), b = J('Data Engineering Intern', 'Sample Labs', 'Mombasa', 'example'), now = Date.now();
  const data = {
    setup: { joined: now - 2 * 864e5 }, alerts: { count: 12, jobs: [m(a, 'SQL', 'Data & AI'), m(b, 'Python')] },
    saved: { open: [a], closed: [b], similar: [m(J('Graduate BI Analyst', 'Example Bank', 'Nairobi', 'example'), 'Data & AI')] },
    applied: { roles: [{ job: a, link: SITE + '/account/?sample=1' }] }, cvhelp: {}, comeback: { count: 8, jobs: [m(a, 'SQL'), m(b, 'Python')] }, payout: {},
    unsold: { prompts: [{ title: 'Cover letter in ten minutes', tips: promptTips({ media: 0, desc: 90, price: 500 }) }] }, second: { title: 'Cover letter in ten minutes' },
    promptcheck: { title: 'Cover letter in ten minutes', path: '/prompts/' }, bought: { copy: AFTERCARE['remote-list'], key: 'remote-list', at: now - 5 * 864e5 }, arrived: { key: 'remote-list', at: now - 864e5, parts: { main: [SITE + '/remote/', 'Open my list'] } }, heard: { key: 'remote-list', at: now - 21 * 864e5 }, renew: { ends: now + 3 * 864e5, first: true },
    'lead-ack': { kind: 'advertise', org: 'Example Ltd' }, 'lead-check': { kind: 'advertise', org: 'Example Ltd', at: now - 5 * 864e5 }, 'lead-results': { pkg: 'Job blast', views: 1200, clicks: 85 },
    'lead-nudge': { leads: [{ org: 'Example Ltd', kind: 'advertise', pkg: 'Job blast', at: now - 2 * 864e5, email: 'someone@example.com' }] },
    'partner-month': { partner: 'Example', month: 'December', visitors: 320, applies: 41, top: ['Junior Data Analyst at Example Ltd'], page: SITE + '/' },
  }[key];
  if (!data || !MAILS[key]) return null;
  const x = MAILS[key]({ name, unsub, ...data });
  return { ...x, subject: '[Sample] ' + x.subject };
}
