// node scripts/tests/gone_roles.test.js
// Shared role links keep working: WWR roles already on the board survive the cap,
// remote boards are held like employers, and roles that leave the board get a page.
'use strict';
var assert = require('assert');
var F = require('../../assets/js/jobs-feeds.js');
var B = require('../build_jobs_board.js');
var P = require('../build_job_pages.js');

var tests = 0;
function t(name, fn) { fn(); tests++; console.log('ok - ' + name); }
function wwr(id, company, date) {
  return { id: 'wwr-' + id, company: company, title: 'Engineer ' + id, location: 'Remote (anywhere)', date: date };
}

t('a WWR role already on the board stays, even past the per-company cap', function () {
  var list = [wwr('new1', 'Datadog', '2026-12-10'), wwr('new2', 'Datadog', '2026-12-09'), wwr('old', 'Datadog', '2026-11-01')];
  var ids = F._capWWR([list], { 'wwr-old': 1 }).map(function (j) { return j.id; });
  assert.ok(ids.indexOf('wwr-old') !== -1);
  assert.strictEqual(ids.filter(function (i) { return /new/.test(i); }).length, 1);   // 2 per company in all
});
t('a kept WWR role that the feed no longer lists is not invented', function () {
  var ids = F._capWWR([[wwr('a', 'X', '2026-12-10')]], { 'wwr-gone': 1 }).map(function (j) { return j.id; });
  assert.deepStrictEqual(ids, ['wwr-a']);
});
t('remote boards are named so a silent one is held', function () {
  assert.deepStrictEqual(F.AGGREGATORS, ['We Work Remotely', 'Jobicy', 'Remote OK']);
  var prev = { updated: '2026-12-11T09:00:00Z', jobs: [{ id: 'wwr-1', title: 'Dev', source: 'We Work Remotely', url: 'https://x.test/1', checked: '2026-12-11T09:00:00Z' }] };
  assert.strictEqual(B.heldRoles(prev, ['We Work Remotely'], new Date('2026-12-11T12:00:00Z')).length, 1);
});

var now = new Date('2026-12-11T12:00:00Z');
var prev = { jobs: [
  { id: 'wwr-1', title: 'Senior Sales Engineer', company: 'Datadog', location: 'Remote (anywhere)', url: 'https://x.test/1', page: 'senior-sales-engineer-datadog-1' },
  { id: 'gh-2', title: 'Still open', company: 'M-KOPA', url: 'https://x.test/2', page: 'still-open-m-kopa-2' },
  { id: 'rok-3', title: 'No page', company: 'Y', url: 'https://x.test/3' }
] };
var prevGone = { gone: [
  { page: 'older-role-x-9', title: 'Older', company: 'X', url: 'https://x.test/9', gone: '2026-11-30T00:00:00Z' },
  { page: 'ancient-role-x-8', title: 'Ancient', company: 'X', url: 'https://x.test/8', gone: '2026-09-01T00:00:00Z' },
  { page: 'still-open-m-kopa-2', title: 'Still open', company: 'M-KOPA', url: 'https://x.test/2', gone: '2026-12-01T00:00:00Z' }
] };
var jobs = [{ id: 'gh-2', title: 'Still open', company: 'M-KOPA', page: 'still-open-m-kopa-2' }];

t('a role with a page that left the board is remembered', function () {
  var g = B.goneRoles(prev, prevGone, jobs, now);
  var pages = g.map(function (x) { return x.page; });
  assert.ok(pages.indexOf('senior-sales-engineer-datadog-1') !== -1);
  assert.ok(pages.indexOf('older-role-x-9') !== -1);
});
t('open roles, page-less roles and ones past GONE_DAYS are not', function () {
  var pages = B.goneRoles(prev, prevGone, jobs, now).map(function (x) { return x.page; });
  assert.ok(pages.indexOf('still-open-m-kopa-2') === -1);
  assert.ok(pages.indexOf('ancient-role-x-8') === -1);
  assert.strictEqual(pages.length, 2);
});
t('the gone page names the role, links the posting and is noindex', function () {
  var html = P.gonePage({ page: 'p-1', title: 'Dev <b>', company: 'Acme', url: 'https://acme.test/job', gone: '2026-12-11T00:00:00Z' },
    [{ page: 'open-1', title: 'Open role', company: 'Acme' }]);
  assert.ok(/noindex/.test(html));
  assert.ok(html.indexOf('Dev &lt;b&gt;') !== -1);
  assert.ok(html.indexOf('href="https://acme.test/job"') !== -1);
  assert.ok(html.indexOf('/jobs/role/open-1/') !== -1);
  assert.ok(/since 2026-12-11/.test(html));
});
console.log('%d tests passed', tests);
