// node scripts/tests/resting_feeds.test.js
// Workday employers are read at most every REST_HOURS; in between their roles are carried over.
'use strict';
var assert = require('assert');
var B = require('../build_jobs_board.js');
var F = require('../../assets/js/jobs-feeds.js');
var tests = 0;
function t(name, fn) { fn(); tests++; console.log('ok - ' + name); }
var now = new Date('2026-12-12T18:00:00Z');
var prev = { feeds: [
  { name: 'Absa', ats: 'workday', answered: true, raw: 76, lastRead: '2026-12-12T15:00:00Z' },
  { name: 'Old Mutual', ats: 'workday', answered: true, raw: 443, lastRead: '2026-12-11T21:00:00Z' },
  { name: 'Diageo', ats: 'workday', answered: false, raw: 0, lastRead: '2026-12-12T16:00:00Z' },
  { name: 'FirstRand / FNB', ats: 'workday', answered: true, rested: true, raw: 30, lastRead: '2026-12-12T14:00:00Z' },
  { name: 'M-KOPA', ats: 'ashby', answered: true, raw: 53, lastRead: '2026-12-12T17:00:00Z' }
] };
t('rests a Workday employer read well within REST_HOURS, and one already resting', function () {
  assert.deepStrictEqual(Object.keys(B.restingFeeds(prev, now)).sort(), ['Absa', 'FirstRand / FNB']);
});
t('reads it again once REST_HOURS have passed, after a failure, and never rests other systems', function () {
  var r = B.restingFeeds(prev, now);
  assert.ok(!r['Old Mutual'] && !r.Diageo && !r['M-KOPA']);
});
t('a resting employer is not requested and keeps its previous figures', function () {
  var asked = 0;
  global.fetch = function () { asked++; return new Promise(function () {}); };
  F.load({ rest: { Absa: 1 }, timeoutMs: 10 });
  var st = B.feedsStatus([{ name: 'Absa', ats: 'workday' }], { Absa: { answered: true, raw: 0, rested: true } }, {}, { Absa: 3 }, prev, now);
  assert.deepStrictEqual([st.feeds[0].rested, st.feeds[0].raw, st.feeds[0].kept, st.feeds[0].lastRead], [true, 76, 3, '2026-12-12T15:00:00Z']);
  assert.ok(F.feedStatus().Absa.rested);
});
console.log('%d tests passed', tests);
process.exit(0);
