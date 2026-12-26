#!/usr/bin/env node
/*
 * Employer scout: finds new employers for the jobs board, watches them for a few
 * weeks, and adds the ones that keep hiring in Africa or remotely.
 *
 *   node scripts/scout_employers.js              one weekly run (network)
 *   node scripts/scout_employers.js --dry-run    same, but writes nothing
 *
 * 1. Discover: company names from the job aggregators (Jobicy, Remote OK and
 *    Himalayas' search for Kenya and, in turn, every other African country, with
 *    HIMALAYAS_API_KEY if set), keeping only tech
 *    roles open to Africa or remote. Names already on the board are skipped.
 * 2. Find a board: a few slugs are guessed from each name and tried on Greenhouse,
 *    Lever, Ashby, Workable and SmartRecruiters. A board only counts if its own name
 *    matches the company (Greenhouse, Workable and SmartRecruiters give one) or,
 *    where the API gives no name (Lever, Ashby), if the slug is exactly the name.
 * 3. Probation: every found board is read once a week with the board's own code
 *    (assets/js/jobs-feeds.js: tech titles, Africa and remote roles only). A week
 *    with at least one such role adds 1 to its streak; a week with none resets it
 *    to 0. A board that did not answer leaves the streak as it was.
 * 4. Add: at STREAK_TO_ADD weeks in a row (3) the employer is written into the
 *    COMPANIES list in jobs-feeds.js and the remote scan's FEEDS list, with a
 *    dated comment, at most MAX_ADD a run. The workflow (employer-scout.yml) runs
 *    the tests, then commits straight to chore/redesign.
 *
 * Everything it knows lives in data/employer-scout.json: candidates on probation,
 * names with no board (tried again after RETRY_DAYS), and what it added. To keep
 * an employer off for good, put its name in that file's "blocked" list.
 */
'use strict';
var fs = require('fs');
var path = require('path');

var ROOT = path.join(__dirname, '..');
var FEEDS_JS = path.join(ROOT, 'assets/js/jobs-feeds.js');
var SNAPSHOT_PY = path.join(ROOT, 'scripts/fetch_jobs_snapshot.py');
var STATE = path.join(ROOT, 'data/employer-scout.json');

var STREAK_TO_ADD = 3;        // weekly checks in a row with roles
var MIN_DAYS_BETWEEN = 5;     // a second run in the same week does not count twice
var MAX_NEW_PER_RUN = 30;     // new names tried per run (up to 5 platforms x 3 slugs each)
var MAX_ADD = 5;              // employers added per run
var RETRY_DAYS = 56;          // a name with no board is tried again after 8 weeks
var DROP_DAYS = 70;           // a board with no roles for 10 weeks leaves probation
var MAX_MISSES = 4;           // ...and so does one that stops answering 4 weeks running
var GAP_MS = 400;             // between board probes
var UA = 'TheTechHutBot/1.0 (+https://thetechhut.co/jobs/)';
var ATS = ['greenhouse', 'lever', 'ashby', 'workable', 'smartrecruiters'];

// --- names -----------------------------------------------------------------
var SUFFIX = /\b(inc|llc|ltd|limited|plc|gmbh|sas|sa|bv|co|corp|corporation|company|group|holdings|technologies|technology|labs|hq|io|app)\b/g;
function norm(name) {
  return String(name || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, ' and ').replace(/\(.*?\)/g, ' ').replace(/['\u2019]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
}
function core(name) { return norm(name).replace(SUFFIX, ' ').replace(/\s+/g, ' ').trim(); }
function compact(name) { return core(name).replace(/ /g, ''); }
function key(name) { return compact(name) || norm(name).replace(/ /g, ''); }
// The slugs a board is likely to use, best first: "lemonio", "lemon", "lemon-io".
function slugGuesses(name) {
  var n = norm(name).replace(/ and /g, ' '), c = core(name);
  var out = [n.replace(/ /g, ''), c.replace(/ /g, ''), n.replace(/ /g, '-'), c.replace(/ /g, '-')];
  return out.filter(function (s, i) { return s.length >= 3 && out.indexOf(s) === i; }).slice(0, 3);
}
function sameCompany(a, b) {
  var x = compact(a), y = compact(b);
  return !!x && !!y && (x === y || (x.length >= 5 && y.indexOf(x) === 0) || (y.length >= 5 && x.indexOf(y) === 0));
}

// --- what is already on the board --------------------------------------------
function knownEmployers(F) {
  var names = {}, slugs = {};
  F.COMPANIES.forEach(function (co) {
    names[key(co.name)] = 1;
    String(co.name).split(/[\/(),]/).forEach(function (p) { if (key(p).length >= 3) names[key(p)] = 1; });
    if (co.slug) slugs[co.ats + ':' + String(co.slug).toLowerCase()] = 1;
  });
  return { names: names, slugs: slugs };
}

// --- discovery -------------------------------------------------------------
function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
function getJSON(url, headers) {
  return fetch(url, { headers: Object.assign({ 'User-Agent': UA, Accept: 'application/json' }, headers || {}) })
    .then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
}
// [{ name, source }] from one aggregator answer: tech roles Africa or remote can take.
function namesFrom(source, d, F) {
  var rows = [];
  if (source === 'Jobicy') rows = (d && d.jobs || []).map(function (j) { return { name: j.companyName, title: j.jobTitle, where: j.jobGeo || 'Anywhere' }; });
  if (source === 'Remote OK') rows = (Array.isArray(d) ? d.slice(1) : []).map(function (j) { return { name: j && j.company, title: j && j.position, where: (j && j.location) || 'Worldwide' }; });
  if (source === 'Himalayas') rows = (d && d.jobs || []).map(function (j) { return { name: j.companyName, title: j.title, where: 'Kenya' }; });  // searched by African country
  return rows.filter(function (r) { return r.name && r.title && F.isTechRole(String(r.title)) && F.regionOf(String(r.where)) !== 'Elsewhere'; })
    .map(function (r) { return { name: F.clean(String(r.name)), source: source }; });
}
// Eight other African countries a week, so all 53 are searched about every seven weeks.
function countriesThisWeek(now) {
  var all = require('../assets/js/places.js').COUNTRIES.map(function (c) { return c[0]; }).filter(function (c) { return c !== 'KE'; });
  var from = Math.floor(now.getTime() / 6048e5) * 8, out = [];
  for (var i = 0; i < 8; i++) out.push(all[(from + i) % all.length]);
  return out;
}
async function discover(F) {
  var found = [];
  found = found.concat(namesFrom('Jobicy', await getJSON('https://jobicy.com/api/v2/remote-jobs?count=50&geo=anywhere'), F));
  found = found.concat(namesFrom('Jobicy', await getJSON('https://jobicy.com/api/v2/remote-jobs?count=50&geo=emea'), F));
  found = found.concat(namesFrom('Remote OK', await getJSON('https://remoteok.com/api'), F));
  var hk = process.env.HIMALAYAS_API_KEY, hh = hk ? { Authorization: 'Bearer ' + hk } : {};
  var ask = ['KE'].concat(countriesThisWeek(new Date()));
  for (var p = 0; p < ask.length; p++) {
    var d = await getJSON('https://himalayas.app/jobs/api/search?country=' + ask[p] + '&limit=20&page=1', hh);
    if (!d) break;
    found = found.concat(namesFrom('Himalayas', d, F));
    await sleep(1000);
  }
  return found;
}

// --- finding a board ---------------------------------------------------------
// The board's own name; '' when there is a board but its API gives no name; null when none.
async function boardName(ats, slug) {
  if (ats === 'greenhouse') { var g = await getJSON('https://boards-api.greenhouse.io/v1/boards/' + slug); return g && g.name ? g.name : null; }
  if (ats === 'workable') { var w = await getJSON('https://apply.workable.com/api/v1/widget/accounts/' + slug); return w && w.name ? w.name : null; }
  if (ats === 'smartrecruiters') {
    var s = await getJSON('https://api.smartrecruiters.com/v1/companies/' + slug + '/postings?limit=1');
    return s && s.content && s.content[0] && s.content[0].company ? s.content[0].company.name : null;
  }
  if (ats === 'lever') { var l = await getJSON('https://api.lever.co/v0/postings/' + slug + '?mode=json&limit=1'); return Array.isArray(l) && l.length ? '' : null; }
  if (ats === 'ashby') { var a = await getJSON('https://api.ashbyhq.com/posting-api/job-board/' + slug); return a && a.jobs && a.jobs.length ? '' : null; }
  return null;
}
function boardMatches(name, slug, found) {
  if (found === null || found === undefined) return false;
  if (found) return sameCompany(found, name);
  return slug === compact(name) && slug.length >= 4;     // no name to compare: exact slug only
}
async function findBoard(name, known, probe) {
  probe = probe || boardName;
  var guesses = slugGuesses(name);
  for (var i = 0; i < ATS.length; i++) {
    for (var j = 0; j < guesses.length; j++) {
      var ats = ATS[i], slug = guesses[j];
      if (known.slugs[ats + ':' + slug]) return null;      // on the board already, under another name
      var got = await probe(ats, slug);
      if (probe === boardName) await sleep(GAP_MS);
      if (boardMatches(name, slug, got)) return { ats: ats, slug: slug };
    }
  }
  return null;
}
// Roles the board itself would show (Africa and remote tech roles); null if it did not answer.
async function rolesOn(F, c) {
  var jobs = await F._loadOne({ name: c.name, ats: c.ats, slug: c.slug, africa: true });
  var st = F.feedStatus()[c.name];
  if (!st || !st.answered) return null;
  return jobs.length;
}

// --- probation ---------------------------------------------------------------
function days(a, b) { return (Date.parse(b) - Date.parse(a)) / 864e5; }
// One weekly check of one candidate. roles: a number, or null when the board did not answer.
function step(c, roles, today) {
  if (c.lastChecked && days(c.lastChecked, today) < MIN_DAYS_BETWEEN) return c;   // counted this week already
  if (roles === null) { c.misses = (c.misses || 0) + 1; return c; }
  c.lastChecked = today; c.roles = roles; c.misses = 0;
  if (roles > 0) { c.streak = (c.streak || 0) + 1; c.lastRoles = today; }
  else c.streak = 0;
  return c;
}
function stale(c, today) { return days(c.lastRoles || c.firstSeen, today) > DROP_DAYS || (c.misses || 0) >= MAX_MISSES; }

// --- writing the employer in -------------------------------------------------
function q(s) { return "'" + String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'"; }
function jsEntry(c) {
  return '{ name: ' + (q(c.name) + ',').padEnd(19) + ' ats: ' + (q(c.ats) + ',').padEnd(12) + ' slug: ' + q(c.slug) + ', africa: true }';
}
var JS_END = '\n  ];\n  var IN_BROWSER';
function addToFeedsJs(text, list, today) {
  var end = text.indexOf(JS_END);
  if (end < 0) throw new Error('end of the COMPANIES list not found in jobs-feeds.js');
  var add = ',\n    // Added by the employer scout (scripts/scout_employers.js) on ' + today + ': ' +
    STREAK_TO_ADD + ' weeks in a row with Africa or remote tech roles.\n' +
    list.map(function (c) { return '    ' + jsEntry(c); }).join(',\n');
  return text.slice(0, end) + add + text.slice(end);
}
function addToSnapshotPy(text, list, today) {
  var start = text.indexOf('\nFEEDS = [');
  var end = start < 0 ? -1 : text.indexOf('\n]\n', start);
  if (end < 0) throw new Error('FEEDS list not found in fetch_jobs_snapshot.py');
  var add = '\n    # Added by the employer scout on ' + today + '.\n' + list.map(function (c) {
    return '    (' + (q(c.name) + ',').padEnd(22) + ' ' + (q(c.ats) + ',').padEnd(13) + ' ' + q(c.slug) + '),';
  }).join('\n');
  return text.slice(0, end) + add + text.slice(end);
}

// --- one run -----------------------------------------------------------------
function loadState(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (e) { return {}; }
}
async function run(opts) {
  var today = opts.today || new Date().toISOString().slice(0, 10);
  var F = opts.F || require(FEEDS_JS);
  var state = opts.state || loadState(STATE);
  state.candidates = state.candidates || {}; state.noBoard = state.noBoard || {};
  state.added = state.added || []; state.blocked = state.blocked || [];
  var blocked = {}; state.blocked.forEach(function (n) { blocked[key(n)] = 1; });
  var known = knownEmployers(F), log = [];

  // 1-2. New names, the ones with the most roles across the aggregators first.
  var seen = opts.found || await discover(F), count = {}, label = {}, src = {};
  seen.forEach(function (r) {
    var k = key(r.name); if (k.length < 3) return;
    count[k] = (count[k] || 0) + 1; label[k] = label[k] || r.name;
    (src[k] = src[k] || {})[r.source] = 1;
  });
  var fresh = Object.keys(count).filter(function (k) {
    if (known.names[k] || blocked[k] || state.candidates[k]) return false;
    return !state.noBoard[k] || days(state.noBoard[k], today) >= RETRY_DAYS;
  }).sort(function (a, b) { return count[b] - count[a] || a.localeCompare(b); }).slice(0, MAX_NEW_PER_RUN);
  for (var i = 0; i < fresh.length; i++) {
    var k = fresh[i], board = await (opts.findBoard || findBoard)(label[k], known);
    if (!board) { state.noBoard[k] = today; continue; }
    delete state.noBoard[k];
    state.candidates[k] = { name: label[k], ats: board.ats, slug: board.slug, firstSeen: today, streak: 0, sources: Object.keys(src[k]) };
    log.push('found ' + label[k] + ' on ' + board.ats + ' (' + board.slug + ')');
  }

  // 3. This week's check of every candidate.
  var keys = Object.keys(state.candidates);
  for (var j = 0; j < keys.length; j++) {
    var c = state.candidates[keys[j]];
    if (known.names[keys[j]] || known.slugs[c.ats + ':' + c.slug] || blocked[keys[j]]) { delete state.candidates[keys[j]]; continue; }
    step(c, await (opts.rolesOn || rolesOn)(F, c), today);
    if (stale(c, today)) { log.push('dropped ' + c.name + ' (no Africa or remote roles, or no answer, for weeks)'); delete state.candidates[keys[j]]; }
  }

  // 4. Add the ones that kept hiring.
  var ready = Object.keys(state.candidates).map(function (k) { return [k, state.candidates[k]]; })
    .filter(function (e) { return e[1].streak >= STREAK_TO_ADD; })
    .sort(function (a, b) { return b[1].roles - a[1].roles || a[1].name.localeCompare(b[1].name); }).slice(0, MAX_ADD);
  var list = ready.map(function (e) { return e[1]; });
  if (list.length) {
    opts.writeFeeds(addToFeedsJs(opts.readFeeds(), list, today));
    opts.writeSnapshot(addToSnapshotPy(opts.readSnapshot(), list, today));
    ready.forEach(function (e) {
      state.added.push({ name: e[1].name, ats: e[1].ats, slug: e[1].slug, date: today, roles: e[1].roles });
      log.push('ADDED ' + e[1].name + ' (' + e[1].ats + ' ' + e[1].slug + ', ' + e[1].roles + ' roles this week)');
      delete state.candidates[e[0]];
    });
  }
  state.updated = today;
  return { state: state, added: list, log: log };
}

function summary(res) {
  var c = res.state.candidates, rows = Object.keys(c).map(function (k) { return c[k]; })
    .sort(function (a, b) { return (b.streak || 0) - (a.streak || 0) || a.name.localeCompare(b.name); });
  var md = ['## Employer scout, ' + res.state.updated, ''];
  md.push(res.added.length ? '**Added to the jobs board:** ' + res.added.map(function (a) { return a.name + ' (' + a.ats + ')'; }).join(', ')
    : 'No employer reached ' + STREAK_TO_ADD + ' weeks in a row this run.');
  if (rows.length) {
    md.push('', '| On probation | Board | Weeks in a row with roles | Roles this week |', '|---|---|---|---|');
    rows.forEach(function (r) { md.push('| ' + r.name + ' | ' + r.ats + ' `' + r.slug + '` | ' + (r.streak || 0) + '/' + STREAK_TO_ADD + ' | ' + (r.roles == null ? '?' : r.roles) + ' |'); });
  }
  if (res.log.length) md.push('', res.log.map(function (l) { return '- ' + l; }).join('\n'));
  return md.join('\n') + '\n';
}

if (require.main === module) {
  var dry = process.argv.indexOf('--dry-run') >= 0;
  var plain = global.fetch;
  global.fetch = function (url, init) {           // say who is asking, on every request
    init = Object.assign({}, init || {});
    init.headers = Object.assign({ 'User-Agent': UA }, init.headers || {});
    return plain(url, init);
  };
  run({
    readFeeds: function () { return fs.readFileSync(FEEDS_JS, 'utf8'); },
    readSnapshot: function () { return fs.readFileSync(SNAPSHOT_PY, 'utf8'); },
    writeFeeds: function (t) { if (!dry) fs.writeFileSync(FEEDS_JS, t); },
    writeSnapshot: function (t) { if (!dry) fs.writeFileSync(SNAPSHOT_PY, t); }
  }).then(function (res) {
    if (!dry) fs.writeFileSync(STATE, JSON.stringify(res.state, null, 1) + '\n');
    var md = summary(res);
    process.stdout.write(md);
    if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
    if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, 'added=' + res.added.length + '\n');
  }).catch(function (e) { console.error(e && e.stack || e); process.exit(1); });
}

module.exports = { countriesThisWeek: countriesThisWeek,
  norm: norm, compact: compact, key: key, slugGuesses: slugGuesses, sameCompany: sameCompany,
  boardMatches: boardMatches, findBoard: findBoard, namesFrom: namesFrom, step: step, stale: stale,
  addToFeedsJs: addToFeedsJs, addToSnapshotPy: addToSnapshotPy, knownEmployers: knownEmployers,
  run: run, summary: summary, STREAK_TO_ADD: STREAK_TO_ADD
};
