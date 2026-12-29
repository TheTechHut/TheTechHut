/* The live parts of the home page (scripts/build_home.js).   node scripts/tests/build_home.test.js */
var assert = require('assert'), fs = require('fs'), path = require('path');
var H = require('../build_home.js'), html = fs.readFileSync(path.join(__dirname, '..', '..', 'index.html'), 'utf8');
var now = Date.parse('2026-12-26T12:00:00Z'), n = 0;
function t(name, f) { f(); n++; console.log('  ok   ' + name); }
function job(o) { n; return Object.assign({ id: 'x', title: 'Data Analyst', company: 'Co', location: 'Nairobi, Kenya', region: 'Kenya', page: 'data-analyst-co', date: '2026-12-25T00:00:00Z' }, o); }
t('one role per employer, newest first, Kenya before the rest', function () {
  var p = H.pick([job({ company: 'A', date: '2026-12-20' }), job({ company: 'A', title: 'Engineer', date: '2026-12-24' }), job({ company: 'R', region: 'Remote', date: '2026-12-26' }), job({ company: 'B', date: '2026-12-25' })], now);
  assert.deepEqual(p.map(function (j) { return j.company; }), ['B', 'A', 'R']); assert.equal(p[1].title, 'Engineer');
});
t('leaves out old, closed, page-less, far-away and non-tech roles', function () {
  assert.equal(H.pick([job({ date: '2026-10-01' }), job({ deadline: '2026-12-20' }), job({ page: undefined }), job({ page: '../x' }), job({ region: 'Elsewhere' }), job({ title: 'Legal Counsel' }), job({ title: 'Agronomist, Crop Production' }), job({ title: 'KBL Security Manager' }), job({ title: 'Learning and Development Intern' }), job({ date: undefined })], now).length, 0);
});
var jobs = []; for (var i = 0; i < 60; i++) jobs.push(job({ company: 'Co ' + i, title: i ? 'Engineer ' + i : 'Engineer <b>"$&"</b>', page: 'r-' + i, date: '2026-12-25T00:00:0' + (9 - Math.min(9, i)) + 'Z' }));
var news = [1, 2, 3].map(function (d) { return { url: '/blog/daily/2026-12-2' + d + '-x/', title: 'News ' + d, img: 'https://images.unsplash.com/p?q=80&w=1200&h=750', date: '2026-12-2' + d }; });
t('fills every marker, escapes titles, and running it twice changes nothing', function () {
  var d = { jobs: jobs, hackathons: 83, news: news, now: now }, a = H.render(html, d);
  assert.ok(a.includes('<b>60</b> open roles') && a.includes('See all 60 roles') && a.includes('<b>83</b> hackathons') && a.includes('83 open now'));
  assert.ok(a.includes('Engineer &lt;b&gt;&quot;$&amp;&quot;&lt;/b&gt;')); assert.equal((a.match(/href="\/jobs\/role\/r-/g) || []).length, 6); assert.ok(a.includes('w=600&amp;h=375')); assert.equal(H.render(a, d), a);
});
t('with no board the page keeps its own links', function () { assert.equal(H.render(html, { jobs: null, hackathons: 0, news: [], now: now }), html); assert.ok(html.includes('/jobs/?search=data')); });
t('each country gets its own roles, then ones anyone in Africa can take, and never another country\u2019s', function () {
  var b = H.byCountry([job({ company: 'A' }), job({ company: 'B', location: 'Lagos, Nigeria', region: 'Rest of Africa' }), job({ company: 'C', location: 'Accra, Ghana', region: 'Rest of Africa' }), job({ company: 'D', location: 'Anywhere', region: 'Remote' }), job({ company: 'E', location: 'Africa', region: 'Rest of Africa' })], now);
  var who = function (l) { return l.map(function (j) { return j.c; }).sort().join(''); };
  assert.equal(H.byCountry([job({ location: 'Nairobi; Lagos; Accra' })], now).by.NG.jobs[0].l, 'Lagos and 2 more');
  assert.equal(b.anywhere, 2); assert.equal(b.by.NG.n, 1); assert.equal(who(b.by.NG.jobs), 'BDE'); assert.equal(who(b.any), 'DE'); assert.ok(!b.by.ZM && b.by.KE.n === 1);
});
t('the remote page carries today\u2019s counts and company names, and stays as it is without them', function () {
  var page = fs.readFileSync(path.join(__dirname, '..', '..', 'remote', 'index.html'), 'utf8');
  var d = { updated: '2026-12-31', roles_scanned: 8001, role_count: 602, local_role_count: 41, company_count: 2, companies: [{ company: 'Canonical', eligible: 600, locations: ['Home based - EMEA'] }, { company: 'A <b>', eligible: 2, locations: [] }] };
  var a = H.remote(page, d);
  assert.ok(a.includes('id="nScanned">8,001<') && a.includes('id="hGlobal">602<') && a.includes('last counted 31 December 2026'));
  assert.ok(a.includes('A &lt;b&gt;') && !a.includes('Loading today')); assert.equal(a.split('Canonical had 600 of the 602 eligible roles').length, 3, 'in the answer and in its JSON-LD');
  assert.equal(H.remote(a, d), a); assert.equal(H.remote(page, null), page); assert.equal(H.remote(page, { role_count: 0 }), page);
});
console.log(n + ' passed');
