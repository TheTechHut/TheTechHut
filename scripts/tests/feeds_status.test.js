#!/usr/bin/env node
/*
 * The employer feed check (feedsStatus in scripts/build_jobs_board.js and the
 * per-feed status in assets/js/jobs-feeds.js): dates carry over between runs,
 * a feed that does not answer is told apart from one with no tech roles.
 *
 *   node scripts/tests/feeds_status.test.js
 */
'use strict';
var assert = require('assert');
var B = require('../build_jobs_board.js');
var F = require('../../assets/js/jobs-feeds.js');
var pass = 0, fail = 0;
async function t(name, fn) {
  try { await fn(); console.log('  ok   ' + name); pass++; }
  catch (e) { console.log('  FAIL ' + name + '\n       ' + String(e.stack || e).split('\n').slice(0, 3).join('\n       ')); fail++; }
}
var COS = [{ name: 'A', ats: 'greenhouse' }, { name: 'B', ats: 'taleo' }, { name: 'C', ats: 'html' }, { name: 'D', ats: 'lever' }];
(async function () {
  await t('this run: answered, openings read and tech roles kept; dates set only when true', async function () {
    var now = new Date('2026-12-11T09:00:00Z');
    var s = B.feedsStatus(COS, { A: { answered: true, raw: 12 }, B: { answered: false, raw: 0 }, C: { answered: true, raw: 0 }, D: { answered: true, raw: 5 } },
      { A: 3 }, { B: 2 }, null, now);
    var by = {}; s.feeds.forEach(function (f) { by[f.name] = f; });
    assert.deepStrictEqual([by.A.answered, by.A.raw, by.A.kept, by.A.lastRoles], [true, 12, 3, now.toISOString()]);
    assert.deepStrictEqual([by.B.answered, by.B.held, by.B.lastAnswered], [false, 2, null]);
    assert.deepStrictEqual([by.C.answered, by.C.raw, by.C.lastRead], [true, 0, null]);
    assert.deepStrictEqual([by.D.kept, by.D.lastRead, by.D.lastRoles], [0, now.toISOString(), null]);
    assert.strictEqual(by.A.since, now.toISOString());
  });
  await t('dates carry over from the last run when this one has nothing', async function () {
    var prev = { feeds: [{ name: 'B', lastAnswered: '2026-12-08T09:00:00.000Z', lastRead: '2026-12-08T09:00:00.000Z', lastRoles: '2026-12-07T09:00:00.000Z', since: '2026-12-01T00:00:00.000Z' }] };
    var s = B.feedsStatus(COS, {}, {}, {}, prev, new Date('2026-12-11T09:00:00Z'));
    var b = s.feeds.find(function (f) { return f.name === 'B'; });
    assert.deepStrictEqual([b.answered, b.lastAnswered, b.lastRoles, b.since], [false, '2026-12-08T09:00:00.000Z', '2026-12-07T09:00:00.000Z', '2026-12-01T00:00:00.000Z']);
  });
  await t('jobs-feeds.js records a failed request as no answer, and openings read before the filter', async function () {
    global.fetch = function (url) {
      if (url.indexOf('boards-api.greenhouse.io/v1/boards/good') >= 0) return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve({ jobs: [
        { id: 1, title: 'Software Engineer', location: { name: 'Nairobi' }, absolute_url: 'https://x/1' }, { id: 2, title: 'Driver', location: { name: 'Nairobi' }, absolute_url: 'https://x/2' }] }); } });
      return Promise.resolve({ ok: false, status: 500, json: function () { return Promise.resolve(null); }, text: function () { return Promise.resolve(''); } });
    };
    await F._loadOne({ name: 'Good', ats: 'greenhouse', slug: 'good' });
    await F._loadOne({ name: 'Down', ats: 'greenhouse', slug: 'down' });
    var st = F.feedStatus();
    assert.deepStrictEqual(st.Good, { answered: true, raw: 2 });
    assert.deepStrictEqual(st.Down, { answered: false, raw: 0, why: 'HTTP 500' });
  });
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  if (fail) process.exit(1);
})();
