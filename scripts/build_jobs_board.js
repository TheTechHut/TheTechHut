#!/usr/bin/env node
/*
 * Build /data/jobs-board.json: every role the jobs board shows, read from all
 * its feeds in one go, so a visitor's browser downloads one small file instead
 * of making ~45 requests for several megabytes of JSON (Pinpoint, Lever and
 * Ashby send full job descriptions the board never shows).
 *
 * The feeds, parsers and filters are the page's own (assets/js/jobs-feeds.js),
 * so the file holds exactly what the page would have built live.
 *
 * Runs on GitHub Actions every few hours (.github/workflows/jobs-board.yml)
 * and before the daily snapshot's deploy. The file is not committed: it is
 * written into the checkout and deployed with it. If it is missing or stale,
 * the page reads the feeds live, as it always did.
 *
 *   node scripts/build_jobs_board.js            writes data/jobs-board.json
 *
 * Exits non-zero, writing nothing, when too few roles came back (a network
 * problem), so a bad run never replaces a good file.
 *
 * An employer whose hiring system does not answer (a timeout, an outage) would
 * otherwise vanish from the board, and every link already shared to its role
 * pages would break. So when an employer returns nothing, its roles from the
 * previous build (read from the live site, or PREV_BOARD for a local file) are
 * kept for up to HOLD_DAYS since the employer last confirmed them, unless their
 * closing date has passed. Each role carries `checked`, the last time its
 * employer's feed listed it. Held roles keep their description: it is read back
 * from their live role page. The same holds for the remote boards (We Work Remotely,
 * Jobicy, Remote OK) when one returns nothing.
 *
 * A role that leaves the board still has a page people have been sent to (the
 * WhatsApp channel shares role links). Its page is no longer built, so the board
 * remembers it for GONE_DAYS in data/jobs-gone.json ({ updated, gone: [{ page, title,
 * company, location, url, gone }] }, kept apart so /jobs/ does not download it), and scripts/build_job_pages.js writes a "no longer on our board" page
 * at the same address, linking to the employer's own posting.
 */
'use strict';
var fs = require('fs');
var path = require('path');
var F = require('../assets/js/jobs-feeds.js');
var PLACES = require('../assets/js/places.js');

var ROOT = path.join(__dirname, '..');
var OUT = path.join(ROOT, 'data', 'jobs-board.json');
// Full descriptions for the role pages (scripts/build_job_pages.js). Dot-prefixed
// so firebase.json's "**/.*" keeps it off the site and .gitignore keeps it out of git.
var BODIES = path.join(ROOT, '.job-bodies.json');
var MIN_ROLES = 50;
var HOLD_DAYS = 3;
// Workday rate-limits GitHub's machines (HTTP 429) when its employers are read on
// every build (every 3 hours plus each push). After a good read, a Workday
// employer is left alone for REST_HOURS and its roles carried over from the board.
var REST_HOURS = 20, REST_ATS = { workday: 1 };   // about once a day (was 6 h until 23 Dec 2026: still 429s)
var GONE_DAYS = 60;
var GONE_OUT = path.join(ROOT, 'data', 'jobs-gone.json');
var GONE_URL = 'https://thetechhut.co/data/jobs-gone.json';
var PREV_URL = 'https://thetechhut.co/data/jobs-board.json';
// Each employer's feed, for the admin dashboard's check: what it did this run and
// when it last answered, last gave any openings and last gave tech roles. The
// dates carry over from the copy on the live site (or PREV_STATUS, a local file).
var STATUS_OUT = path.join(ROOT, 'data', 'feeds-status.json');
var STATUS_URL = 'https://thetechhut.co/data/feeds-status.json';
var UA = 'TheTechHutBot/1.0 (+https://thetechhut.co/jobs/)';
// salary (free text, e.g. "USD 160,000 – 200,000/year"), deadline (ISO date the
// posting closes) and workplace ("On-site", "Hybrid" or "Remote") are present only
// when the source states them; the WhatsApp channel posts read them from here.
var KEEP = ['id', 'title', 'company', 'logo', 'location', 'where', 'types', 'cats', 'level', 'excerpt', 'url', 'date',
            'salary', 'deadline', 'workplace', 'source', 'region', '_tags', 'checked', 'page', 'added'];

function slim(j) {
  var o = {};
  KEEP.forEach(function (k) {
    var v = j[k];
    if (v === undefined || v === '' || (Array.isArray(v) && !v.length)) return;
    o[k] = v;
  });
  return o;
}

// SmartRecruiters and Workable list their openings without any text. For the
// roles that get a page (open to Kenya, remote or Africa) fetch the one posting
// for its description, a few at a time. A posting that does not answer just keeps
// no description: the page falls back to the title and the apply link.
var PAGE_REGIONS = { Kenya: 1, Remote: 1, 'Rest of Africa': 1 };
function detailBody(url, d) {
  if (/smartrecruiters/.test(url)) {
    var sec = (d && d.jobAd && d.jobAd.sections) || {};
    return ['companyDescription', 'jobDescription', 'qualifications', 'additionalInformation']
      .map(function (k) { return sec[k] && sec[k].text ? (sec[k].title ? '<h3>' + sec[k].title + '</h3>' : '') + sec[k].text : ''; }).join('');
  }
  return [d && d.description, d && d.requirements, d && d.benefits].filter(Boolean).join('');
}
async function addDetails(jobs) {
  var todo = jobs.filter(function (j) { return j.detail && !j.body && PAGE_REGIONS[j.region]; });
  var got = 0, next = 0;
  async function worker() {
    while (next < todo.length) {
      var j = todo[next++];
      try {
        var r = await fetch(j.detail, { headers: { 'User-Agent': 'TheTechHutBot/1.0 (+https://thetechhut.co/jobs/)', Accept: 'application/json' }, signal: AbortSignal.timeout(15000) });
        if (!r.ok) continue;
        var d = await r.json();
        j.body = detailBody(j.detail, d);
        // Workable's list only flags remote roles; the posting says "on_site" or "hybrid" too
        if (!j.workplace && d && d.workplace) j.workplace = F.workplaceOf(d.workplace);
        if (j.body) { j.excerpt = F.clean(j.body, 190); got++; }
      } catch (e) { /* keep the role without a description */ }
    }
  }
  await Promise.all([worker(), worker(), worker(), worker()]);
  console.log('role descriptions fetched one by one: %d of %d', got, todo.length);
}

// The board as last deployed: { jobs: [...] }, or null if it cannot be read.
async function previousBoard() {
  try {
    if (process.env.PREV_BOARD) return JSON.parse(fs.readFileSync(process.env.PREV_BOARD, 'utf8'));
    var r = await fetch(PREV_URL + '?t=' + Date.now(), { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(20000) });
    return r.ok ? await r.json() : null;
  } catch (e) { return null; }
}

// The description already published on a held role's page, so it is not lost
// while its employer is not answering. Already cleaned by build_job_pages.js.
async function heldBody(slug) {
  if (!slug || process.env.PREV_BOARD) return '';
  try {
    var r = await fetch('https://thetechhut.co/jobs/role/' + slug + '/', { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15000) });
    if (!r.ok) return '';
    var m = /<div class="role-body">([\s\S]*?)<\/div>\n  <p><a class="btn"/.exec(await r.text());
    return m ? m[1] : '';
  } catch (e) { return ''; }
}

// Roles of employers that returned nothing this run, carried over from the last
// build while recent enough. `silent` is the employers with no roles this run.
function heldRoles(prev, silent, now) {
  if (!prev || !Array.isArray(prev.jobs)) return [];
  var quiet = {}, today = now.toISOString().slice(0, 10), oldest = now.getTime() - HOLD_DAYS * 864e5;
  silent.forEach(function (n) { quiet[n] = 1; });
  return prev.jobs.filter(function (j) {
    if (!j || !quiet[j.source] || !j.id || !j.title || !/^https:\/\//.test(j.url || '')) return false;
    if (j.deadline && String(j.deadline).slice(0, 10) < today) return false;
    var checked = Date.parse(j.checked || prev.updated || '');
    return checked >= oldest;
  }).map(function (j) {
    var o = Object.assign({}, j);
    if (!o.checked) o.checked = prev.updated;
    return o;
  });
}

async function previousStatus() {
  try {
    if (process.env.PREV_STATUS) return JSON.parse(fs.readFileSync(process.env.PREV_STATUS, 'utf8'));
    var r = await fetch(STATUS_URL + '?t=' + Date.now(), { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(20000) });
    return r.ok ? await r.json() : null;
  } catch (e) { return null; }
}
// companies: F.COMPANIES; status: F.feedStatus(); kept/held: roles per employer name.
function feedsStatus(companies, status, kept, held, prev, now) {
  var at = now.toISOString(), before = {};
  ((prev && prev.feeds) || []).forEach(function (f) { before[f.name] = f; });
  return {
    updated: at,
    feeds: companies.map(function (c) {
      var s = status[c.name] || { answered: false, raw: 0 }, p = before[c.name] || {};
      var n = kept[c.name] || 0;
      if (s.rested) return {
        name: c.name, ats: c.ats, answered: true, rested: true, raw: p.raw || 0, kept: held[c.name] || 0, held: held[c.name] || 0,
        lastAnswered: p.lastAnswered || null, lastRead: p.lastRead || null, lastRoles: p.lastRoles || null, since: p.since || at,
      };
      return {
        name: c.name, ats: c.ats, answered: !!s.answered, raw: s.raw || 0, kept: n, held: held[c.name] || 0,
        why: s.answered ? undefined : s.why,          // e.g. HTTP 403, or timed out after 25s
        lastAnswered: s.answered ? at : p.lastAnswered || null,
        lastRead: s.raw > 0 ? at : p.lastRead || null,
        lastRoles: n > 0 ? at : p.lastRoles || null,
        since: p.since || at,                    // when this employer was first checked
      };
    }),
  };
}

// Employers to leave alone this run: on a rate-limited system, with a good read
// (it answered and gave openings) less than REST_HOURS ago.
function restingFeeds(prevStatus, now) {
  var out = {}, cutoff = now.getTime() - REST_HOURS * 3600e3;
  ((prevStatus && prevStatus.feeds) || []).forEach(function (f) {
    if (REST_ATS[f.ats] && f.answered && !f.rested && Date.parse(f.lastRead || '') >= cutoff) out[f.name] = 1;
    // a feed already resting keeps resting until REST_HOURS after its last real read
    if (REST_ATS[f.ats] && f.rested && Date.parse(f.lastRead || '') >= cutoff) out[f.name] = 1;
  });
  return out;
}

// Roles with a page on the last board that are not on this one, plus those already
// remembered, for GONE_DAYS. A role that comes back is dropped from the list.
async function previousGone() {
  try {
    if (process.env.PREV_GONE) return JSON.parse(fs.readFileSync(process.env.PREV_GONE, 'utf8'));
    var r = await fetch(GONE_URL + '?t=' + Date.now(), { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(20000) });
    return r.ok ? await r.json() : null;
  } catch (e) { return null; }
}
// prev: the last board; prevGone: the last jobs-gone.json.
function goneRoles(prev, prevGone, jobs, now) {
  if (!prev && !prevGone) return [];
  prev = prev || {};
  var live = {}, out = [], seen = {}, at = now.toISOString(), oldest = now.getTime() - GONE_DAYS * 864e5;
  jobs.forEach(function (j) { if (j.page) live[j.page] = 1; live['id:' + j.id] = 1; });
  (prev.jobs || []).forEach(function (j) {
    if (!j || !j.page || live['id:' + j.id] || live[j.page] || seen[j.page]) return;
    seen[j.page] = 1;
    out.push({ page: j.page, title: j.title, company: j.company, location: j.location, url: j.url, gone: at });
  });
  ((prevGone && prevGone.gone) || []).forEach(function (g) {
    if (!g || !g.page || live[g.page] || seen[g.page] || !(Date.parse(g.gone) >= oldest)) return;
    seen[g.page] = 1;
    out.push(g);
  });
  return out;
}

// When a role first appeared on the board. Only roles the last board did not have get a
// date, so nothing already there is ever announced as new.
function markSeen(prev, jobs, now) {
  if (!prev || !Array.isArray(prev.jobs) || !prev.jobs.length) return;
  var had = {};
  prev.jobs.forEach(function (j) { if (j && j.id) had[j.id] = j.added || 'before'; });
  jobs.forEach(function (j) {
    if (!had[j.id]) j.added = now.toISOString();
    else if (had[j.id] !== 'before') j.added = had[j.id]; else delete j.added;
  });
}
// data/jobs-new.json: roles first seen in the last NEW_HOURS, small enough for the Worker's
// daily email of matches to read (worker/src/account.js runAlerts). Written again by
// build_job_pages.js once each role has its own page address.
var NEW_OUT = path.join(ROOT, 'data', 'jobs-new.json'), NEW_HOURS = 36;
function newRoles(jobs, now) {
  var from = now.getTime() - NEW_HOURS * 36e5;
  return jobs.filter(function (j) { return Date.parse(j.added || '') >= from; }).map(function (j) {
    return { id: j.id, title: j.title, company: j.company, location: j.location, region: j.region, cc: PLACES.of(j.where || j.location), stage: F.stageOf(j.title, j.level) || undefined,
      cats: j.cats, tags: (j._tags || []).slice(0, 12), excerpt: String(j.excerpt || '').slice(0, 160) || undefined, date: j.date, page: j.page, url: j.url };
  });
}
// data/jobs-open.json: every open role in as few words as possible, for the Worker's follow-up
// emails (worker/src/followups.js): is a saved role still open, and what else fits this person?
var OPEN_OUT = path.join(ROOT, 'data', 'jobs-open.json');
function openRoles(jobs) {
  return jobs.map(function (j) {
    return { id: j.id, title: j.title, company: j.company, location: j.location ? String(j.location).slice(0, 80) : undefined, region: j.region, cc: PLACES.of(j.where || j.location), stage: F.stageOf(j.title, j.level) || undefined,
      cats: j.cats, tags: (j._tags || []).slice(0, 6), date: j.date, page: j.page, url: j.page ? undefined : j.url };
  });
}
function writeNew(jobs, now) {
  var list = newRoles(jobs, now);
  fs.writeFileSync(NEW_OUT, JSON.stringify({ updated: now.toISOString(), jobs: list }));
  fs.writeFileSync(OPEN_OUT, JSON.stringify({ updated: now.toISOString(), jobs: openRoles(jobs) }));
  return list.length;
}

async function main() {
  var t0 = Date.now();
  var prev = await previousBoard();
  var prevStatus = await previousStatus();
  var rest = restingFeeds(prevStatus, new Date());
  if (Object.keys(rest).length) console.log('  read recently, carried over this run: ' + Object.keys(rest).join(', '));
  var keepIds = {};
  ((prev && prev.jobs) || []).forEach(function (j) { if (j && /^wwr-/.test(j.id || '')) keepIds[j.id] = 1; });
  var jobs = await F.load({ timeoutMs: 25000, keepIds: keepIds, rest: rest, headers: { 'User-Agent': 'TheTechHutBot/1.0 (+https://thetechhut.co/jobs/)' } });
  jobs = jobs.filter(function (j) { return j.title && /^https:\/\//.test(j.url || ''); });
  // Internships and fellowships taking applications today (data/programmes.json, dates kept by programme_dates.py).
  var progs = require('./programmes.js').cards(new Date().toISOString().slice(0, 10));
  if (progs.length) console.log('  internships & fellowships open today: ' + progs.length);
  jobs = jobs.concat(progs);
  await addDetails(jobs);
  // Adverts that exist only as PDFs: closing date and description from the PDF itself.
  var pdf = await require('./pdf_adverts.js').addPdfDetails(jobs, new Date().toISOString().slice(0, 10), UA);
  if (pdf.closed.length) jobs = jobs.filter(function (j) { return pdf.closed.indexOf(j.id) === -1; });
  var bodies = {};
  jobs.forEach(function (j) { if (j.body) bodies[j.id] = j.body; });
  var now = new Date();
  jobs = jobs.map(function (j) { j.checked = now.toISOString(); return slim(j); });
  var by = {};
  jobs.forEach(function (j) { by[j.source] = (by[j.source] || 0) + 1; });
  var silent = F.COMPANIES.map(function (c) { return c.name; }).concat(F.AGGREGATORS).filter(function (n) { return !by[n]; });
  console.log('jobs board: %d roles from %d sources in %ds', jobs.length, Object.keys(by).length, Math.round((Date.now() - t0) / 1000));
  if (silent.length) console.log('  no tech roles today (or no answer): ' + silent.join(', '));
  var held = heldRoles(prev, silent, now);
  if (held.length) {
    for (var h = 0; h < held.length; h++) {
      var b = await heldBody(held[h].page);
      if (b) bodies[held[h].id] = { clean: b };
    }
    var heldFrom = {};
    held.forEach(function (j) { heldFrom[j.source] = (heldFrom[j.source] || 0) + 1; });
    console.log('  held over from the last build (no answer this time): ' +
      Object.keys(heldFrom).map(function (n) { return n + ' ' + heldFrom[n]; }).join(', '));
    // sorted again, so a change to the rules reaches roles carried over from the last board too
    held.forEach(function (j) { j.cats = F.catsOf(j.title, /^jobicy-/.test(j.id) ? j.cats : null); });
    jobs = jobs.concat(held.map(slim));
  }
  if (jobs.length < MIN_ROLES) {
    console.error('only %d roles came back; not writing %s', jobs.length, path.relative(ROOT, OUT));
    process.exit(1);
  }
  try {
    var heldBy = {};
    held.forEach(function (j) { heldBy[j.source] = (heldBy[j.source] || 0) + 1; });
    var st = feedsStatus(F.COMPANIES.concat(F.AGGREGATORS.map(function (n) { return { name: n, ats: 'remote board' }; })),
                         F.feedStatus(), by, heldBy, prevStatus, now);
    fs.mkdirSync(path.dirname(STATUS_OUT), { recursive: true });
    fs.writeFileSync(STATUS_OUT, JSON.stringify(st));
    var down = st.feeds.filter(function (f) { return !f.answered; }).map(function (f) { return f.name; });
    if (down.length) console.log('  no answer: ' + down.join(', '));
  } catch (e) { console.log('  could not write the feed check: ' + e.message); }
  // Held and fresh roles carry their page slug forward only via the last board, so
  // match on id here; build_job_pages.js rechecks against the pages it writes.
  var prevPage = {};
  ((prev && prev.jobs) || []).forEach(function (j) { if (j && j.page) prevPage[j.id] = j.page; });
  jobs.forEach(function (j) { if (!j.page && prevPage[j.id]) j.page = prevPage[j.id]; });
  markSeen(prev, jobs, now);
  var gone = goneRoles(prev, await previousGone(), jobs, now);
  if (gone.length) console.log('  roles no longer listed, remembered for their links: %d', gone.length);
  fs.mkdirSync(path.dirname(GONE_OUT), { recursive: true });
  fs.writeFileSync(GONE_OUT, JSON.stringify({ updated: now.toISOString(), gone: gone }));
  var out = { updated: new Date().toISOString(), count: jobs.length, jobs: jobs };
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(out));
  console.log('  new in the last %d hours: %d', NEW_HOURS, writeNew(jobs, now));
  fs.writeFileSync(BODIES, JSON.stringify(bodies));
  console.log('wrote %s (%d KB)', path.relative(ROOT, OUT), Math.round(fs.statSync(OUT).size / 1024));
}

if (require.main === module) main().catch(function (e) { console.error(e); process.exit(1); });
module.exports = { markSeen: markSeen, newRoles: newRoles, writeNew: writeNew, openRoles: openRoles, restingFeeds: restingFeeds, REST_HOURS: REST_HOURS, heldRoles: heldRoles, HOLD_DAYS: HOLD_DAYS, feedsStatus: feedsStatus, goneRoles: goneRoles, GONE_DAYS: GONE_DAYS };
