#!/usr/bin/env node
/*
 * One static, indexable page per role: /jobs/role/<slug>/, plus
 * /jobs/role/sitemap.xml. /jobs/ itself is built in the browser and its detail
 * view lives behind a #hash, which search engines ignore, so before this no job
 * had a URL of its own and none could appear in Google for Jobs.
 *
 * Reads data/jobs-board.json (scripts/build_jobs_board.js, which must run first)
 * and writes into jobs/role/, which is built on GitHub Actions and deployed,
 * never committed (see .gitignore).
 *
 * Which roles get a page:
 *   - read straight from the employer's own hiring system. Jobicy and Remote OK
 *     rows are left out: their terms ask for a credit and a link to their own
 *     listing, so those roles stay in the list and link there.
 *   - open to Kenya, remote, or elsewhere in Africa. A page for a role a Kenyan
 *     cannot take would be thin and would not help the visitor.
 *
 * Only roles whose feed gives a real description are indexed (indexable, in the
 * sitemap, with JobPosting markup): Google requires a description and a page
 * with none is thin. The rest still get a page, marked noindex, so a link to
 * them works; most feeds do not send a description yet (jobs-feeds.js drops it
 * to keep jobs-board.json small), which is the next thing to fix.
 *
 * Each role's slug is also written back to jobs-board.json as `page`, so the
 * list on /jobs/ links to its page instead of the in-page #job= view.
 *
 * Every page links to the employer's own posting as the way to apply, and says
 * so. The description is the short excerpt the feed gives; no salary or closing
 * date is published unless a feed supplies one (none do yet), so none is made up.
 *
 *   node scripts/build_job_pages.js
 */
'use strict';
var fs = require('fs');
var path = require('path');

var ROOT = path.join(__dirname, '..');
var BOARD = path.join(ROOT, 'data', 'jobs-board.json');
var OUT = path.join(ROOT, 'jobs', 'role');
var SITE = 'https://thetechhut.co';
var AGGREGATORS = /^(rok|jobicy)-/;
var REGIONS = { Kenya: 1, Remote: 1, 'Rest of Africa': 1 };
var cards = require('./job_card.js');
var REGION_TAG = { Kenya: 'Kenya', Remote: 'Remote', 'Rest of Africa': 'Africa' };
var MIN_PAGES = 20;
var BODIES = path.join(ROOT, '.job-bodies.json');   // written by build_jobs_board.js
var FIRST_SEEN = path.join(ROOT, 'data', 'first-seen.json');   // fetch_jobs_snapshot.py: url -> [first, last]
var MAX_BODY = 20000;
var GONE = path.join(ROOT, 'data', 'jobs-gone.json');   // build_jobs_board.js: roles that left the board

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

// Employer text is untrusted markup: keep a short allow-list of tags, drop every
// attribute (so no links, images, styles or handlers survive), and escape the rest.
var KEEP_TAGS = { p: 1, br: 1, ul: 1, ol: 1, li: 1, strong: 1, b: 1, em: 1, i: 1, h3: 1 };
function cleanBody(raw, id) {
  var h = String(raw || '');
  if (/^gh-/.test(id)) h = h.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
  h = h.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style|iframe|object|embed)[\s\S]*?<\/\1>/gi, '');
  h = h.replace(/<\/?([a-z][a-z0-9]*)\b[^>]*>/gi, function (m, tag) {
    tag = tag.toLowerCase();
    if (/^h[1-6]$/.test(tag)) tag = 'h3';
    if (/^(div|section|article|tr)$/.test(tag)) tag = 'p';
    if (!KEEP_TAGS[tag]) return ' ';
    return tag === 'br' ? '<br>' : (m.charAt(1) === '/' ? '</' + tag + '>' : '<' + tag + '>');
  });
  h = h.replace(/<(?![a-z\/])/gi, '&lt;').replace(/&(?!(?:[a-z]+|#\d+|#x[0-9a-f]+);)/gi, '&amp;');
  h = h.replace(/&nbsp;/g, ' ').replace(/<(p|li|h3)>\s*(<br>\s*)*<\/\1>/g, '').replace(/[ \t\r\n]+/g, ' ').trim();
  return h.length > MAX_BODY ? '' : h;   // a runaway feed is skipped rather than cut mid-tag
}

// A body from the feed is raw employer markup; one held over from the last build
// ({ clean }, scripts/build_jobs_board.js) was cleaned when its page was built.
function bodyOf(b, id) {
  if (!b) return '';
  return typeof b === 'object' ? (String(b.clean || '').length > MAX_BODY ? '' : String(b.clean || '')) : cleanBody(b, id);
}

function slugOf(j) {
  var base = (j.title + ' ' + j.company).toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70).replace(/-+$/, '');
  var tail = j.id.replace(/[^a-z0-9]/gi, '').toLowerCase().slice(-8);
  return base + '-' + tail;
}

function employmentType(types) {
  var t = (types || []).join(' ').toLowerCase();
  if (/part/.test(t)) return 'PART_TIME';
  if (/contract|freelance/.test(t)) return 'CONTRACTOR';
  if (/intern/.test(t)) return 'INTERN';
  if (/full/.test(t)) return 'FULL_TIME';
  return null;
}

// ISO 3166 code for the role's country, or null when the text does not name one.
// Kenya roles are Kenya by definition; elsewhere only a country named in the
// location text counts ("Cape Town" alone says nothing), so none is guessed.
var COUNTRIES = {
  'south africa': 'ZA', nigeria: 'NG', egypt: 'EG', ghana: 'GH', tanzania: 'TZ', uganda: 'UG', rwanda: 'RW',
  ethiopia: 'ET', morocco: 'MA', tunisia: 'TN', botswana: 'BW', angola: 'AO', zambia: 'ZM', zimbabwe: 'ZW',
  senegal: 'SN', 'ivory coast': 'CI', "cote d'ivoire": 'CI', mauritius: 'MU', namibia: 'NA', algeria: 'DZ', kenya: 'KE'
};
function countryOf(j) {
  if (j.region === 'Kenya') return 'KE';
  var loc = String(j.location || '').toLowerCase();
  for (var name in COUNTRIES) if (loc.indexOf(name) !== -1) return COUNTRIES[name];
  var iso = /(?:^|[\s,])(ZA|NG|EG|GH|TZ|UG|RW|ET|MA|TN|BW|AO|ZM|ZW|SN|NA|DZ)(?=$|[\s,])/.exec(String(j.location || ''));
  return iso ? iso[1] : null;
}
// JobPosting needs datePosted. Feeds with no posting date (Pinpoint, so Sun
// King) use the day the role first appeared in our snapshots (j.seen), which
// the page also shows; with neither, the page gets no markup (null) rather
// than an invented date.
function postedOn(j) {
  if (/^\d{4}-\d{2}-\d{2}/.test(j.date || '')) return j.date.slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(j.seen || '')) return j.seen;
  return '';
}
function jsonLd(j, url, body) {
  if (!postedOn(j)) return null;
  var d = {
    '@context': 'https://schema.org',
    '@type': 'JobPosting',
    title: j.title,
    description: body || '<p>' + esc(j.excerpt) + '</p>',
    identifier: { '@type': 'PropertyValue', name: j.company, value: j.id },
    hiringOrganization: { '@type': 'Organization', name: j.company },
    url: url,
    directApply: false
  };
  d.datePosted = postedOn(j);
  if (/^\d{4}-\d{2}-\d{2}$/.test(j.deadline || '')) d.validThrough = j.deadline;
  var et = employmentType(j.types);
  if (et) d.employmentType = et;
  // "Remote" here only means the location text says remote/anywhere/worldwide;
  // nothing says a Kenyan may take it. JobPosting needs the countries a remote
  // role is open to, so those pages get no markup rather than a guessed country.
  if (j.location) {
    var address = { '@type': 'PostalAddress', addressLocality: j.location };
    var country = countryOf(j);
    if (country) address.addressCountry = country;
    d.jobLocation = { '@type': 'Place', address: address };
  }
  return JSON.stringify(d).replace(/</g, '\\u003c');
}

function page(j, slug, body, hasCard) {
  var url = SITE + '/jobs/role/' + slug + '/';
  var where = j.region === 'Remote' ? 'Remote' + (j.location ? ' · ' + j.location : '') : (j.location || j.region);
  var title = j.title + ' at ' + j.company + ' — ' + where;
  var desc = j.title + ' at ' + j.company + ' (' + where + '). Apply on ' + j.company + '’s own careers page. Listed by The Tech Hut.';
  var image = hasCard ? url + 'card.png' : SITE + '/assets/img/social/jobs.jpg';
  // Internship and fellowship programmes (prog-...) are not job adverts: no JobPosting markup for them.
  var ld = j.excerpt && j.region !== 'Remote' && !/^prog-/.test(j.id || '') ? jsonLd(j, url, body) : null;
  var posted = j.date ? new Date(j.date).toISOString().slice(0, 10) : '';
  var listed = !posted && j.seen ? 'First listed here ' + j.seen : '';
  var meta = [where, (j.types || [])[0], posted && 'Posted ' + posted, listed].filter(Boolean);
  return '<!DOCTYPE html>\n<html lang="en">\n<head>\n' +
    '  <meta charset="UTF-8">\n  <meta name="viewport" content="width=device-width, initial-scale=1.0">\n' +
    '  <title>' + esc(title) + ' | The Tech Hut</title>\n' +
    '  <meta name="description" content="' + esc(desc) + '">\n' +
    '  <meta name="robots" content="' + (j.excerpt && j.region !== 'Remote' ? 'index, follow, max-snippet:-1' : 'noindex, follow') + '">\n' +
    '  <link rel="canonical" href="' + url + '">\n' +
    '  <meta property="og:type" content="website">\n  <meta property="og:site_name" content="The Tech Hut">\n' +
    '  <meta property="og:title" content="' + esc(title) + '">\n  <meta property="og:description" content="' + esc(desc) + '">\n' +
    '  <meta property="og:url" content="' + url + '">\n' +
    '  <meta property="og:image" content="' + image + '">\n  <meta property="og:image:width" content="1200">\n  <meta property="og:image:height" content="630">\n' +
    '  <meta name="twitter:card" content="summary_large_image">\n  <meta name="twitter:image" content="' + image + '">\n' +
    '  <link rel="stylesheet" href="/assets/css/thh.css?v=5">\n  <script src="/assets/js/motion.js?v=11"></script>\n' +
    (ld ? '  <script type="application/ld+json">' + ld + '</script>\n' : '') +
    '</head>\n<body>\n<a class="skip" href="#main">Skip to content</a>\n' +
    '<header class="masthead"><div class="wrap masthead-main"><a class="wordmark" href="/"><span>THE TECH HUT<small>A home for tech people.</small></span></a>' +
    '<nav class="sitenav" aria-label="Site"><a href="/blog/daily/">Daily</a><a href="/jobs/" aria-current="page">Jobs</a><a href="/hackathons/">Hackathons</a><a href="/remote/">Remote</a><a href="/cv-pack/">CV Pack</a><a href="/blog/">Blog</a></nav></div></header>\n' +
    '<main id="main"><div class="wrap" style="max-width:760px;padding:40px 0 64px">\n' +
    '  <p><a href="/jobs/">&larr; All jobs</a></p>\n' +
    '  <h1>' + esc(j.title) + '</h1>\n' +
    '  <p class="lede">' + esc(j.company) + '</p>\n' +
    '  <p>' + meta.map(esc).join(' &middot; ') + '</p>\n' +
    (body ? '  <div class="role-body">' + body + '</div>\n' : j.excerpt ? '  <p>' + esc(j.excerpt) + '</p>\n' : '') +
    '  <p><a class="btn" href="' + esc(j.url) + '" target="_blank" rel="noopener nofollow" data-apply data-id="' + esc(String(j.id)) + '" data-loc="' + esc(j.location || '') + '" data-role="' + esc(slug) + '" data-co="' + esc(j.company) + '" data-title="' + esc(j.title) + '">Apply on ' + esc(j.company) + '’s careers page</a></p>\n' +
    '  <p style="font-size:14px">' + (body ? 'Description as published by ' + esc(j.company) + ' on its own careers page. The application form is there. ' : 'The full description and the application form are on ' + esc(j.company) + '’s own site. ') +
    (j.region === 'Remote' ? 'Remote roles often limit which countries can apply: check the list of eligible countries there. ' : '') +
    'The Tech Hut does not take applications, and no employer pays to be listed here. Check the closing date there before you apply.</p>\n' +
    // Up to the main lists, so each role page passes readers and search engines on to them.
    '  <p style="font-size:14px">Not the right fit? See all <a href="/jobs/">tech jobs in Kenya, across Africa and remote</a>, or the <a href="/remote/">remote jobs you can do from Kenya</a>. ' +
    'Before you apply, check your CV against the <a href="/cv-pack/">free CV Pack</a>.</p>\n' +
    '</div></main>\n' +
    '<script src="/assets/js/jobs-stats.js?v=20261211" data-page="role" data-role="' + esc(slug) + '" data-co="' + esc(j.company) + '" data-title="' + esc(j.title) + '" defer></script>\n' +
    '</body>\n</html>\n';
}

// A role that has left the board keeps a page at its old address, so a link
// shared on WhatsApp or elsewhere still says what it was and where to check it.
// noindex, never in the sitemap. `open`: up to five open roles to suggest.
function gonePage(g, open) {
  var url = SITE + '/jobs/role/' + g.page + '/';
  var day = String(g.gone || '').slice(0, 10);
  var title = g.title + ' at ' + g.company + ' is no longer on our board';
  var more = open.map(function (j) {
    return '    <li><a href="/jobs/role/' + j.page + '/">' + esc(j.title) + '</a> <span style="color:var(--dim);font-size:14px">' + esc(j.company) + '</span></li>';
  }).join('\n');
  return '<!DOCTYPE html>\n<html lang="en">\n<head>\n' +
    '  <meta charset="UTF-8">\n  <meta name="viewport" content="width=device-width, initial-scale=1.0">\n' +
    '  <title>' + esc(title) + ' | The Tech Hut</title>\n' +
    '  <meta name="description" content="' + esc(title + '. See the employer\u2019s own posting, or open tech roles in Kenya and remote.') + '">\n' +
    '  <meta name="robots" content="noindex, follow">\n' +
    '  <link rel="canonical" href="' + url + '">\n' +
    '  <meta property="og:title" content="' + esc(title) + '">\n  <meta property="og:url" content="' + url + '">\n' +
    '  <meta property="og:image" content="' + SITE + '/assets/img/social/jobs.jpg">\n' +
    '  <link rel="stylesheet" href="/assets/css/thh.css?v=5">\n  <script src="/assets/js/motion.js?v=11"></script>\n' +
    '</head>\n<body>\n<a class="skip" href="#main">Skip to content</a>\n' +
    '<header class="masthead"><div class="wrap masthead-main"><a class="wordmark" href="/"><span>THE TECH HUT<small>A home for tech people.</small></span></a>' +
    '<nav class="sitenav" aria-label="Site"><a href="/blog/daily/">Daily</a><a href="/jobs/" aria-current="page">Jobs</a><a href="/hackathons/">Hackathons</a><a href="/remote/">Remote</a><a href="/cv-pack/">CV Pack</a><a href="/blog/">Blog</a></nav></div></header>\n' +
    '<main id="main"><div class="wrap" style="max-width:760px;padding:40px 0 64px">\n' +
    '  <p><a href="/jobs/">&larr; All jobs</a></p>\n' +
    '  <p class="eyebrow" style="font-family:var(--mono);font-size:12px;text-transform:uppercase;letter-spacing:.06em">No longer on our board' + (day ? ' since ' + esc(day) : '') + '</p>\n' +
    '  <h1>' + esc(g.title) + '</h1>\n' +
    '  <p class="lede">' + esc(g.company) + (g.location ? ' &middot; ' + esc(g.location) : '') + '</p>\n' +
    '  <p>This role has left our board: the employer may have filled it or taken the posting down, or its listing may have changed. ' +
    (/^https:\/\//.test(g.url || '') ? 'Check <a href="' + esc(g.url) + '" target="_blank" rel="noopener nofollow">' + esc(g.company) + '’s own posting</a> to see if it is still open.' : '') + '</p>\n' +
    (more ? '  <h2 style="font-size:20px;margin-top:32px">Open now</h2>\n  <ul>\n' + more + '\n  </ul>\n' : '') +
    '  <p><a class="btn" href="/jobs/">See all open tech jobs</a></p>\n' +
    '  <p style="font-size:14px">Get new roles by email every morning with the <a href="/jobs/daily/">daily job alert</a>, or follow our <a href="https://whatsapp.com/channel/0029Va1RgQyFCCoV2JA0PL1H" rel="noopener">WhatsApp channel</a>.</p>\n' +
    '</div></main>\n' +
    '<script src="/assets/js/jobs-stats.js?v=20261211" data-page="hub" defer></script>\n' +
    '</body>\n</html>\n';
}

// /jobs/role/: every role page, grouped by employer, as plain links. /jobs/ builds
// its list in the browser, and links that only exist after JavaScript runs are
// found late by search engines (Search Console: "Discovered - currently not
// indexed"). This page gives every role page an ordinary link.
var REGION_ORDER = { Kenya: 0, 'Rest of Africa': 1, Remote: 2 };
function hub(rows, updated) {
  var byCo = {};
  rows.forEach(function (j) { (byCo[j.company] = byCo[j.company] || []).push(j); });
  var cos = Object.keys(byCo).sort(function (a, b) { return a.toLowerCase() < b.toLowerCase() ? -1 : 1; });
  var url = SITE + '/jobs/role/';
  var title = 'Open tech roles by employer';
  var desc = rows.length + ' open tech roles at ' + cos.length + ' employers in Kenya, across Africa and remote, read from the employers’ own hiring systems. Updated every few hours.';
  var day = String(updated || '').slice(0, 10);
  var sections = cos.map(function (c) {
    var list = byCo[c].sort(function (a, b) { return (REGION_ORDER[a.region] - REGION_ORDER[b.region]) || (a.title < b.title ? -1 : 1); });
    return '  <section class="hub-co"><h2>' + esc(c) + ' <span class="n">' + list.length + '</span></h2>\n  <ul>\n' + list.map(function (j) {
      var where = j.region === 'Remote' ? 'Remote' : (j.location || j.region);
      return '    <li><a href="/jobs/role/' + j.page + '/">' + esc(j.title) + '</a> <span class="where">' + esc(where) + '</span></li>';
    }).join('\n') + '\n  </ul></section>';
  }).join('\n');
  var jump = cos.map(function (c, i) { return '<a href="#co-' + i + '">' + esc(c) + '</a>'; }).join(' ');
  sections = sections.replace(/<section class="hub-co">/g, (function () { var i = 0; return function () { return '<section class="hub-co" id="co-' + (i++) + '">'; }; })());
  return '<!DOCTYPE html>\n<html lang="en">\n<head>\n' +
    '  <meta charset="UTF-8">\n  <meta name="viewport" content="width=device-width, initial-scale=1.0">\n' +
    '  <title>' + esc(title) + ' | The Tech Hut</title>\n' +
    '  <meta name="description" content="' + esc(desc) + '">\n' +
    '  <meta name="robots" content="index, follow">\n' +
    '  <link rel="canonical" href="' + url + '">\n' +
    '  <meta property="og:type" content="website">\n  <meta property="og:site_name" content="The Tech Hut">\n' +
    '  <meta property="og:title" content="' + esc(title) + '">\n  <meta property="og:description" content="' + esc(desc) + '">\n' +
    '  <meta property="og:url" content="' + url + '">\n  <meta property="og:image" content="' + SITE + '/assets/img/social/jobs.jpg">\n' +
    '  <link rel="stylesheet" href="/assets/css/thh.css?v=5">\n  <script src="/assets/js/motion.js?v=11"></script>\n' +
    '  <style>.hub-jump{font-size:14px;line-height:1.9;margin:0 0 28px}.hub-jump a{margin-right:12px;white-space:nowrap}' +
    '.hub-co{border-top:2px solid var(--ink);padding-top:10px;margin-bottom:26px}.hub-co h2{font-size:22px;margin:0 0 8px}' +
    '.hub-co .n{font-family:var(--mono);font-size:13px;color:var(--dim);font-weight:400}.hub-co ul{list-style:none;padding:0;margin:0}' +
    '.hub-co li{padding:7px 0;border-bottom:1px solid var(--rule);font-size:16px}.hub-co .where{color:var(--dim);font-size:14px;margin-left:6px}</style>\n' +
    '</head>\n<body>\n<a class="skip" href="#main">Skip to content</a>\n' +
    '<header class="masthead"><div class="wrap masthead-main"><a class="wordmark" href="/"><span>THE TECH HUT<small>A home for tech people.</small></span></a>' +
    '<nav class="sitenav" aria-label="Site"><a href="/blog/daily/">Daily</a><a href="/jobs/" aria-current="page">Jobs</a><a href="/remote/">Remote</a><a href="/cv-pack/">CV Pack</a><a href="/blog/">Blog</a></nav></div></header>\n' +
    '<main id="main"><div class="wrap" style="max-width:860px;padding:40px 0 64px">\n' +
    '  <p><a href="/jobs/">&larr; Search and filter on the jobs board</a></p>\n' +
    '  <h1>' + esc(title) + '</h1>\n' +
    '  <p class="lede">' + esc(desc) + (day ? ' Last updated ' + esc(day) + '.' : '') + '</p>\n' +
    '  <p class="hub-jump">' + jump + '</p>\n' + sections + '\n' +
    '  <p style="font-size:14px">Each role links to the employer’s own posting to apply. The Tech Hut does not take applications, and no employer pays to be listed. Get new roles by email every morning with the <a href="/jobs/daily/">daily job alert</a>.</p>\n' +
    '</div></main>\n<script src="/assets/js/jobs-stats.js?v=20261211" data-page="hub" defer></script>\n</body>\n</html>\n';
}

async function main() {
  var board = JSON.parse(fs.readFileSync(BOARD, 'utf8'));
  var bodies = {};
  try { bodies = JSON.parse(fs.readFileSync(BODIES, 'utf8')); } catch (e) { /* none: pages fall back to the excerpt */ }
  var firstSeen = {};
  try { firstSeen = JSON.parse(fs.readFileSync(FIRST_SEEN, 'utf8')); } catch (e) { /* none: undated roles get no markup */ }
  var rows = board.jobs.filter(function (j) {
    return !AGGREGATORS.test(j.id) && REGIONS[j.region] && j.title && j.company && /^https:\/\//.test(j.url || '');
  });
  if (rows.length < MIN_PAGES) {
    console.error('only %d eligible roles; leaving jobs/role untouched', rows.length);
    process.exit(1);
  }
  var drawCard = cards.cardWriter();   // null without sharp: pages then keep the generic share image
  if (!drawCard) console.log('job pages: sharp is not installed, share images fall back to the generic one');
  fs.rmSync(OUT, { recursive: true, force: true });
  var urls = [];
  for (var r = 0; r < rows.length; r++) {
    var j = rows[r];
    var slug = slugOf(j);
    j.page = slug;   /* the list links here (jobs/index.html card) */
    var seen = !j.date && firstSeen[j.url];
    var pageJob = seen ? Object.assign({}, j, { seen: seen[0] }) : j;   // seen stays out of jobs-board.json
    var dir = path.join(OUT, slug);
    fs.mkdirSync(dir, { recursive: true });
    var indexable = j.excerpt && j.region !== 'Remote';
    var hasCard = false;
    if (drawCard) {   // every role page gets one: noindex pages are still shared from the list
      try {
        fs.writeFileSync(path.join(dir, 'card.png'), await drawCard({
          title: j.title, company: j.company, tag: REGION_TAG[j.region], where: (j.location || '').replace(/\s*;\s*/g, ' \u00b7 ')
        }));
        hasCard = true;
      } catch (e) { console.error('job pages: no card for %s: %s', slug, e.message); }
    }
    fs.writeFileSync(path.join(dir, 'index.html'), page(pageJob, slug, bodyOf(bodies[j.id], j.id), hasCard));
    if (indexable) urls.push({ loc: SITE + '/jobs/role/' + slug + '/', lastmod: (postedOn(pageJob) || board.updated).slice(0, 10) });
  }
  // Pages for roles that have left the board, at their old addresses.
  var gone = [];
  try { gone = JSON.parse(fs.readFileSync(GONE, 'utf8')).gone || []; } catch (e) { /* none yet */ }
  var written = 0, fresh = rows.slice().sort(function (a, b) { return (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0); });
  gone.forEach(function (g) {
    if (!g || !/^[a-z0-9-]+$/.test(g.page || '') || !g.title || !g.company) return;
    var dir = path.join(OUT, g.page);
    if (fs.existsSync(dir)) return;              // the role is open again under the same address
    var same = fresh.filter(function (j) { return j.company === g.company; });
    var open = same.concat(fresh.filter(function (j) { return j.company !== g.company && j.region === (/remote/i.test(g.location || '') ? 'Remote' : j.region); }))
      .slice(0, 5);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'index.html'), gonePage(g, open));
    written++;
  });
  if (written) console.log('job pages: %d pages for roles no longer listed', written);
  fs.writeFileSync(path.join(OUT, 'index.html'), hub(rows, board.updated));
  urls.unshift({ loc: SITE + '/jobs/role/', lastmod: String(board.updated || '').slice(0, 10) });
  fs.writeFileSync(path.join(OUT, 'sitemap.xml'),
    '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    urls.map(function (u) { return '  <url><loc>' + u.loc + '</loc><lastmod>' + u.lastmod + '</lastmod></url>'; }).join('\n') +
    '\n</urlset>\n');
  fs.writeFileSync(BOARD, JSON.stringify(board));
  // The new roles again, now that each has its page address (the daily email links to them).
  try { require('./build_jobs_board.js').writeNew(board.jobs, new Date(board.updated)); } catch (e) { console.log('jobs-new.json not refreshed: ' + e.message); }
  console.log('job pages: %d written to %s', rows.length, path.relative(ROOT, OUT));
}

if (require.main === module) main().catch(function (e) { console.error(e); process.exit(1); });
module.exports = { cleanBody: cleanBody, bodyOf: bodyOf, slugOf: slugOf, gonePage: gonePage };
