// node scripts/tests/hackathons_ended.test.js
'use strict';
var assert = require('assert');
var E = require('../hackathons_ended.js');
var pass = 0;
function t(name, fn) { fn(); pass++; console.log('  ok   ' + name); }
var H = function (page, source, deadline) { return { page: page, title: page.toUpperCase(), source: source || 'Devpost', deadline: deadline || '2027-01-30', url: 'https://x.devpost.com/' }; };

t('a hackathon that leaves the list is kept as ended', function () {
  var out = E.update([H('a'), H('b')], [], [H('a')], { Devpost: true }, '2026-12-15');
  assert.deepStrictEqual(out.map(function (g) { return g.page; }), ['b']);
  assert.strictEqual(out[0].ended, '2026-12-15');
});
t('not when its source did not answer and entries are still open', function () {
  assert.strictEqual(E.update([H('b', 'lablab')], [], [], { Devpost: true }, '2026-12-15').length, 0);
  assert.strictEqual(E.update([H('b', 'lablab', '2026-12-10')], [], [], {}, '2026-12-15').length, 1);   // deadline passed
});
t('kept for 60 days, dropped if it comes back, never twice', function () {
  var old = { page: 'c', ended: '2026-10-01' }, recent = { page: 'd', ended: '2026-12-01' };
  var out = E.update([H('d')], [old, recent, recent], [], { Devpost: true }, '2026-12-15');
  assert.deepStrictEqual(out.map(function (g) { return g.page; }), ['d']);
  assert.strictEqual(E.update([], [recent], [H('d')], {}, '2026-12-15').length, 0);
});
t('the ended page is noindex and links to open hackathons', function () {
  var html = E.endedPage({ page: 'b', title: 'Big <Hack>', url: 'https://b.devpost.com/', source: 'Devpost', deadline: '2026-12-10' },
    [{ page: 'a', title: 'Open One', deadline: '2027-01-30', place: 'Online' }], 'https://thetechhut.co');
  assert.ok(/<meta name="robots" content="noindex, follow">/.test(html));
  assert.ok(html.indexOf('href="/hackathons/event/a/"') > 0);
  assert.ok(html.indexOf('Big &lt;Hack&gt;') > 0 && html.indexOf('<Hack>') < 0);
  assert.ok(html.indexOf('Entries closed on 10 Dec 2026') > 0);
});
console.log(pass + ' passed');
