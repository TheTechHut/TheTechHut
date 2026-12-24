/*
 * Hackathons that have left the list (/hackathons/), kept for ENDED_DAYS so
 * their old addresses, shared on WhatsApp and found on Google, open a short
 * "this hackathon has ended" page (noindex, never in the sitemap) with links
 * to open ones, instead of a 404.
 *
 * scripts/build_hackathons.js calls update() each day and writes
 * data/hackathons-ended.json (committed with the rest of data/);
 * scripts/build_hackathon_pages.js writes the pages from it with endedPage().
 */
'use strict';
var ENDED_DAYS = 60;
var KEEP = ['page', 'title', 'host', 'place', 'starts', 'ends', 'deadline', 'url', 'source', 'themes'];

// prev: yesterday's hackathons; prevEnded: the ended list so far; current: today's
// hackathons; answered: { sourceName: true } for the sources that replied today.
// A hackathon whose source did not answer today is not marked ended unless its
// entry deadline has passed: it is probably still open and back tomorrow.
function update(prev, prevEnded, current, answered, today) {
  var live = {}, out = [], seen = {};
  (current || []).forEach(function (h) { live[h.page] = 1; });
  var cutoff = new Date(Date.parse(today + 'T00:00:00Z') - ENDED_DAYS * 864e5).toISOString().slice(0, 10);
  (prevEnded || []).forEach(function (g) {
    if (!g || !g.page || live[g.page] || seen[g.page] || String(g.ended) < cutoff) return;
    seen[g.page] = 1; out.push(g);
  });
  (prev || []).forEach(function (h) {
    if (!h || !h.page || live[h.page] || seen[h.page]) return;
    if (!answered[h.source] && !(h.deadline && h.deadline < today)) return;
    var g = { ended: today };
    KEEP.forEach(function (k) { if (h[k]) g[k] = h[k]; });
    seen[h.page] = 1; out.push(g);
  });
  return out.sort(function (a, b) { return a.ended < b.ended ? 1 : a.ended > b.ended ? -1 : (a.page < b.page ? -1 : 1); });
}

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}
var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function day(d) { var p = String(d || '').split('-'); return p.length === 3 ? +p[2] + ' ' + MONTHS[+p[1] - 1] + ' ' + p[0] : ''; }

// g: an ended hackathon; open: a few open ones ({ page, title, deadline, place }).
function endedPage(g, open, site) {
  var url = site + '/hackathons/event/' + g.page + '/';
  var title = g.title + ' has ended';
  var when = g.starts && g.ends ? (g.starts === g.ends ? day(g.ends) : day(g.starts) + ' – ' + day(g.ends)) : '';
  var more = (open || []).map(function (h) {
    return '    <li><a href="/hackathons/event/' + h.page + '/">' + esc(h.title) + '</a> <span style="color:var(--dim);font-size:14px">' +
      esc([h.place, h.deadline ? 'enter by ' + day(h.deadline) : ''].filter(Boolean).join(' · ')) + '</span></li>';
  }).join('\n');
  return '<!DOCTYPE html>\n<html lang="en">\n<head>\n' +
    '  <meta charset="UTF-8">\n  <meta name="viewport" content="width=device-width, initial-scale=1.0">\n' +
    '  <title>' + esc(title) + ' | The Tech Hut</title>\n' +
    '  <meta name="description" content="' + esc(title + '. See the hackathons you can still enter from Kenya.') + '">\n' +
    '  <meta name="robots" content="noindex, follow">\n' +
    '  <link rel="canonical" href="' + url + '">\n' +
    '  <meta property="og:title" content="' + esc(title) + '">\n  <meta property="og:url" content="' + url + '">\n' +
    '  <meta property="og:image" content="' + site + '/assets/img/social/hackathons.jpg">\n' +
    '  <link rel="stylesheet" href="/assets/css/thh.css?v=5">\n  <script src="/assets/js/motion.js?v=10"></script>\n' +
    '</head>\n<body>\n<a class="skip" href="#main">Skip to content</a>\n' +
    '<header class="masthead"><div class="wrap masthead-main"><a class="wordmark" href="/"><span>THE TECH HUT<small>A home for tech people.</small></span></a>' +
    '<nav class="sitenav" aria-label="Site"><a href="/blog/daily/">Daily</a><a href="/jobs/">Jobs</a><a href="/hackathons/" aria-current="page">Hackathons</a><a href="/remote/">Remote</a><a href="/blog/">Blog</a></nav></div></header>\n' +
    '<main id="main"><div class="wrap" style="max-width:760px;padding:40px 0 64px">\n' +
    '  <p><a href="/hackathons/">&larr; All hackathons</a></p>\n' +
    '  <p class="eyebrow" style="font-family:var(--mono);font-size:12px;text-transform:uppercase;letter-spacing:.06em">Entries closed' + (g.deadline ? ' on ' + esc(day(g.deadline)) : '') + '</p>\n' +
    '  <h1>' + esc(g.title) + '</h1>\n' +
    (g.host || when ? '  <p class="lede">' + esc([g.host, g.place, when].filter(Boolean).join(' · ')) + '</p>\n' : '') +
    '  <p>This hackathon is no longer taking entries, so it has left our list. ' +
    (/^https:\/\//.test(g.url || '') ? 'Results and winners, if any, are on <a href="' + esc(g.url) + '" target="_blank" rel="noopener nofollow">the organiser’s page' + (g.source ? ' on ' + esc(g.source) : '') + '</a>.' : '') + '</p>\n' +
    (more ? '  <h2 style="font-size:20px;margin-top:32px">You can still enter</h2>\n  <ul>\n' + more + '\n  </ul>\n' : '') +
    '  <p><a class="btn" href="/hackathons/">See all open hackathons</a></p>\n' +
    '  <p style="font-size:14px">New hackathons go out on our <a href="https://whatsapp.com/channel/0029Va1RgQyFCCoV2JA0PL1H" rel="noopener">WhatsApp channel</a> as soon as we find them.</p>\n' +
    '</div></main>\n' +
    '<script src="/assets/js/jobs-stats.js?v=20261215" data-board="hk" data-page="hub" defer></script>\n' +
    '</body>\n</html>\n';
}

module.exports = { update: update, endedPage: endedPage, ENDED_DAYS: ENDED_DAYS };
