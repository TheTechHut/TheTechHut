#!/usr/bin/env node
/*
 * Checks the employer scout (scripts/scout_employers.js): slug guesses, board-name
 * matching, the weekly streak, and writing a new employer into jobs-feeds.js and
 * fetch_jobs_snapshot.py. No network.   node scripts/tests/employer_scout.test.js
 */
'use strict';
var assert = require('assert');
var fs = require('fs');
var os = require('os');
var path = require('path');
var S = require('../scout_employers.js');
var F = require('../../assets/js/jobs-feeds.js');
var ROOT = path.join(__dirname, '..', '..');
var FEEDS = fs.readFileSync(path.join(ROOT, 'assets/js/jobs-feeds.js'), 'utf8');
var SNAP = fs.readFileSync(path.join(ROOT, 'scripts/fetch_jobs_snapshot.py'), 'utf8');

var pass = 0, fail = 0;
async function t(name, fn) {
  try { await fn(); console.log('  ok   ' + name); pass++; }
  catch (e) { console.log('  FAIL ' + name + '\n       ' + String(e.stack || e).split('\n').slice(0, 3).join('\n       ')); fail++; }
}
function files() {
  var out = { feeds: FEEDS, snap: SNAP };
  return {
    out: out,
    readFeeds: function () { return out.feeds; }, readSnapshot: function () { return out.snap; },
    writeFeeds: function (x) { out.feeds = x; }, writeSnapshot: function (x) { out.snap = x; }
  };
}

(async function () {
  await t('Slug guesses and name keys', async function () {
    assert.deepStrictEqual(S.slugGuesses('Lemon.io'), ['lemonio', 'lemon', 'lemon-io']);
    assert.deepStrictEqual(S.slugGuesses('Grafana Labs'), ['grafanalabs', 'grafana', 'grafana-labs']);
    assert.strictEqual(S.key('Supabase Inc.'), 'supabase');
    assert.strictEqual(S.key('Sotheby\u2019s'), 'sothebys');
  });
  await t('A board counts only if it is the same company', async function () {
    assert.ok(S.boardMatches('Supabase', 'supabase', 'Supabase Inc'));
    assert.ok(!S.boardMatches('Rain', 'rain', 'Rainforest Trust'), 'short names need an exact match');
    assert.ok(!S.boardMatches('Pencil', 'pencil', 'Other Co'));
    assert.ok(S.boardMatches('Railway', 'railway', ''), 'nameless API: exact slug is enough');
    assert.ok(!S.boardMatches('Railway App', 'railway-app', ''), 'nameless API: no guessing');
    assert.ok(!S.boardMatches('Supabase', 'supabase', null));
  });
  await t('findBoard tries each platform in turn and skips boards already listed', async function () {
    var known = S.knownEmployers(F);
    var tried = [];
    var b = await S.findBoard('Bjak', known, async function (ats, slug) { tried.push(ats + ':' + slug); return ats === 'workable' && slug === 'bjak' ? 'BJAK' : null; });
    assert.deepStrictEqual(b, { ats: 'workable', slug: 'bjak' });
    assert.strictEqual(tried[0], 'greenhouse:bjak');
    var none = await S.findBoard('Anthropic Two', { names: {}, slugs: { 'greenhouse:anthropictwo': 1 } }, async function () { return 'Anthropic Two'; });
    assert.strictEqual(none, null);
  });
  await t('Aggregator rows: tech roles open to Africa or remote only', async function () {
    var r = S.namesFrom('Remote OK', [{ legal: 1 },
      { company: 'Bjak', position: 'Senior Backend Engineer', location: 'Worldwide' },
      { company: 'Shopco', position: 'Store Assistant', location: 'Worldwide' },
      { company: 'Texan', position: 'Software Engineer', location: 'Austin, TX' }], F);
    assert.deepStrictEqual(r, [{ name: 'Bjak', source: 'Remote OK' }]);
  });
  await t('Streak: +1 a week with roles, 0 without, unchanged when the board is down or rechecked the same week', async function () {
    var c = { name: 'X', firstSeen: '2027-01-04', streak: 0 };
    S.step(c, 2, '2027-01-04'); assert.strictEqual(c.streak, 1);
    S.step(c, 5, '2027-01-06'); assert.strictEqual(c.streak, 1, 'same week');
    S.step(c, null, '2027-01-11'); assert.strictEqual(c.streak, 1); assert.strictEqual(c.misses, 1);
    S.step(c, 1, '2027-01-12'); assert.strictEqual(c.streak, 2);
    S.step(c, 0, '2027-01-19'); assert.strictEqual(c.streak, 0);
    assert.ok(!S.stale(c, '2027-02-01'));
    assert.ok(S.stale(c, '2027-04-01'), 'no roles for 10 weeks');
  });
  await t('Written-in employer: jobs-feeds.js still loads and lists it, Africa filter on', async function () {
    var out = S.addToFeedsJs(FEEDS, [{ name: "Bjak's Co", ats: 'workable', slug: 'bjak' }], '2027-01-25');
    var tmp = path.join(os.tmpdir(), 'scout-feeds-' + process.pid + '.js');
    fs.writeFileSync(tmp, out.replace("require('./places.js')", 'require(' + JSON.stringify(path.join(ROOT, 'assets/js/places.js')) + ')'));
    var G = require(tmp);
    var co = G.COMPANIES.find(function (x) { return x.name === "Bjak's Co"; });
    assert.ok(co, 'listed'); assert.strictEqual(co.ats, 'workable'); assert.strictEqual(co.africa, true);
    assert.strictEqual(G.COMPANIES.length, F.COMPANIES.length + 1);
    assert.ok(/employer scout .* on 2027-01-25/.test(out));
  });
  await t('Written-in employer: the remote scan lists it in FEEDS', async function () {
    var out = S.addToSnapshotPy(SNAP, [{ name: 'Bjak', ats: 'workable', slug: 'bjak' }], '2027-01-25');
    var feeds = out.slice(out.indexOf('\nFEEDS = ['), out.indexOf('\n]\n', out.indexOf('\nFEEDS = [')));
    assert.ok(/\('Bjak',\s+'workable',\s+'bjak'\),/.test(feeds));
  });
  await t('Three weeks in a row, then it is added (and never twice)', async function () {
    var state = {}, fs1 = files();
    var weeks = ['2027-01-04', '2027-01-11', '2027-01-18'], res;
    for (var i = 0; i < weeks.length; i++) {
      res = await S.run(Object.assign({ F: F, state: state, today: weeks[i],
        found: [{ name: 'Bjak', source: 'Remote OK' }, { name: 'Anthropic', source: 'Jobicy' }, { name: 'Nowhere Ltd', source: 'Jobicy' }],
        findBoard: async function (name) { return name === 'Bjak' ? { ats: 'workable', slug: 'bjak' } : null; },
        rolesOn: async function () { return 2; } }, fs1));
      assert.strictEqual(res.added.length, i === 2 ? 1 : 0, 'week ' + (i + 1));
    }
    assert.ok(!state.candidates.anthropic, 'already on the board: not a candidate');
    assert.ok(state.noBoard.nowhere, 'no board remembered');
    assert.deepStrictEqual(state.added.map(function (a) { return a.name; }), ['Bjak']);
    assert.ok(fs1.out.feeds.indexOf("slug: 'bjak', africa: true") > 0);
    assert.ok(/## Employer scout, 2027-01-18/.test(S.summary(res)) && /Bjak \(workable\)/.test(S.summary(res)));
  });
  await t('Blocked names are never added', async function () {
    var state = { blocked: ['Bjak'] }, fs1 = files();
    var res = await S.run(Object.assign({ F: F, state: state, today: '2027-01-04', found: [{ name: 'Bjak', source: 'Remote OK' }],
      findBoard: async function () { return { ats: 'workable', slug: 'bjak' }; }, rolesOn: async function () { return 9; } }, fs1));
    assert.strictEqual(Object.keys(res.state.candidates).length, 0);
  });
  await t('Every African country is searched within seven weeks, Kenya every week', async function () {
    var seen = {}, start = Date.parse('2027-01-04');
    for (var w = 0; w < 7; w++) S.countriesThisWeek(new Date(start + w * 6048e5)).forEach(function (c) { seen[c] = 1; });
    assert.strictEqual(Object.keys(seen).length, 53);
    assert.ok(!seen.KE);
  });
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  if (fail) process.exit(1);
})();
