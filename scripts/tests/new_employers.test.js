#!/usr/bin/env node
/*
 * Checks the employers added from the December 2026 employer check (JazzHR boards,
 * Sidian Bank's vacancy feed, Diageo's Workday site searched country by country,
 * Access Bank and Renmoney on Workable, and We Work Remotely's feeds)
 * against saved copies of their markup. No network.
 *
 *   node scripts/tests/new_employers.test.js
 */
'use strict';
var assert = require('assert');
var F = require('../../assets/js/jobs-feeds.js');

function jazzRow(code, slug, title, place) {
  return '<li class="list-group-item"><h3 class="list-group-item-heading">' +
    '<a href="https://burnmanufacturing.applytojob.com/apply/' + code + '/' + slug + '">\n   ' + title + '   </a></h3>' +
    '<ul class="list-inline list-group-item-text"><li><i class="fa fa-map-marker"></i>' + place + '</li></ul></li>';
}
var NOW = new Date().toUTCString();
var OLD = new Date(Date.now() - 90 * 864e5).toUTCString();
function item(title, slug, when) {
  return '<item><title>' + title + '</title><link>https://sidianbank.co.ke/vacancy/' + slug + '/</link>' +
    '<pubDate>' + when + '</pubDate><guid>https://sidianbank.co.ke/?post_type=vacancy&amp;p=' + slug.length + '</guid></item>';
}
var PAGES = {
  'https://burnmanufacturing.applytojob.com/apply': '<ul class="list-group">' +
    jazzRow('rrnO1tDAq3', 'Data-Analyst-Nairobi', 'Data Analyst - Nairobi', 'Nairobi, Kenya') +
    jazzRow('aaaaaa1111', 'Software-Engineer', 'Software Engineer', 'Ruiru, Kenya') +
    jazzRow('bbbbbb2222', 'Software-Engineer', 'Software Engineer', 'Lagos, Nigeria') +
    jazzRow('cccccc3333', 'Call-Center-Manager-Ghana', 'Call Center Manager - Ghana', 'Accra, Ghana') +
    '</ul><a href="https://burnmanufacturing.applytojob.com/apply/jobs/">All jobs</a>',
  'https://sidianbank.co.ke/vacancy/feed/': '<rss><channel>' +
    item('ICT Support Officer', 'ict-support-officer', NOW) +
    item('Branch Manager &#8211; Narok', 'branch-manager-narok', NOW) +
    item('ICT Risk and Data Protection Analyst', 'ict-risk-analyst', OLD) + '</channel></rss>'
};
function wwrItem(title, region, days) {
  var slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  return '<item><media:content url="https://wwr-pro.s3.amazonaws.com/logos/1/logo.gif" type="image/png"/>' +
    '<title>' + title + '</title><region>' + region + '</region><category>Back-End Programming</category>' +
    '<description>&lt;p&gt;Build things.&lt;/p&gt;</description><pubDate>' + new Date(Date.now() - days * 864e5).toUTCString() + '</pubDate>' +
    '<guid>https://weworkremotely.com/remote-jobs/' + slug + '</guid>' +
    '<link>https://weworkremotely.com/remote-jobs/' + slug + '?utm_source=rss</link></item>';
}
var WWR_XML = '<rss><channel>' +
  wwrItem('Elvoro: Backend Engineer', 'Anywhere in the World', 2) +
  wwrItem('Sezzle: Senior Data Engineer, Credit Reporting', 'EMEA Only', 3) +
  wwrItem('Acme: Software Engineer', 'Africa Only', 1) +
  wwrItem('Initech: Senior Developer', 'USA Only', 1) +
  wwrItem('Globex: Account Executive', 'Anywhere in the World', 1) +
  wwrItem('Hooli: Frontend Engineer', 'Anywhere in the World', 120) + '</channel></rss>';
PAGES['https://apply.workable.com/api/v1/widget/accounts/access-bank'] = JSON.stringify({ name: 'Access Bank PLC', jobs: [
  { title: 'IT Security Analyst', shortcode: 'AB1', city: 'Lagos', country: 'Nigeria', url: 'https://apply.workable.com/j/AB1', published_on: '2026-12-01' },
  { title: 'Relationship Manager, Commercial Banking Division', shortcode: 'AB2', city: 'Benin', country: 'Nigeria', url: 'https://apply.workable.com/j/AB2' }] });
PAGES['https://apply.workable.com/api/v1/widget/accounts/renmoney'] = JSON.stringify({ name: 'Renmoney', jobs: [
  { title: 'Site Reliability Engineer (SRE)', shortcode: 'RM1', city: 'Lagos', country: 'Nigeria', url: 'https://apply.workable.com/j/RM1' },
  { title: 'Head Of Fraud', shortcode: 'RM2', city: 'Lagos', country: 'Nigeria', url: 'https://apply.workable.com/j/RM2' }] });
var WD = 'https://diageo.wd3.myworkdayjobs.com/wday/cxs/diageo/Diageo_Careers';
var SEARCH = {
  Kenya: [{ title: 'Internship Program- Information Technology', externalPath: '/job/Nairobi/IT-Intern_JR1' },
          { title: 'Brand Manager', externalPath: '/job/Nairobi/Brand_JR2' }],
  Nigeria: [{ title: 'Data Analyst', externalPath: '/job/Lagos/Data-Analyst_JR3' },
            { title: 'Internship Program- Information Technology', externalPath: '/job/Nairobi/IT-Intern_JR1' }]
};
var DETAIL = {
  '/job/Nairobi/IT-Intern_JR1': { title: 'Internship Program- Information Technology', jobReqId: 'JR1', location: 'Nairobi', country: { descriptor: 'Kenya' } },
  '/job/Lagos/Data-Analyst_JR3': { title: 'Data Analyst', jobReqId: 'JR3', location: 'Lagos', country: { descriptor: 'Nigeria' } }
};
var asked = [];
function reply(body) {
  return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve(typeof body === 'string' ? JSON.parse(body) : body); },
    text: function () { return Promise.resolve(typeof body === 'string' ? body : JSON.stringify(body)); } });
}
global.fetch = function (url, opts) {
  if (url === WD + '/jobs') {
    var q = JSON.parse(opts.body); asked.push(q.searchText);
    var rows = SEARCH[q.searchText] || [];
    return reply({ total: rows.length, jobPostings: rows });
  }
  if (url.indexOf(WD) === 0) return reply({ jobPostingInfo: DETAIL[url.slice(WD.length)] });
  if (url.indexOf('britam.taleo.net/careersection/rest/jobboard/searchjobs') >= 0) {
    if (!(opts.headers && opts.headers.tz)) return Promise.resolve({ ok: false, status: 500, json: function () { return Promise.resolve(null); }, text: function () { return Promise.resolve('An Error Occurred in TEE'); } });
    return reply({ pagingData: { totalCount: 3 }, requisitionList: [
      { jobId: '1', contestNo: '26000075', column: ['Backend Developer Intern', '["Kenya-Nairobi"]', '10-12-2026'] },
      { jobId: '2', contestNo: '2600007F', column: ['Claims Assistant', '["Kenya-Nairobi"]', '10-12-2026'] },
      { jobId: '3', contestNo: '2600003B', column: ['IT Support Officer', '["Tanzania, United Republic of-Dar es Salaam"]', '21-06-2026'] }] });
  }
  if (PAGES[url] !== undefined) return reply(PAGES[url]);
  return Promise.resolve({ ok: false, status: 404, json: function () { return Promise.resolve(null); }, text: function () { return Promise.resolve(''); } });
};
function co(name) { var c = F.COMPANIES.find(function (x) { return x.name === name; }); assert.ok(c, name + ' is listed'); return c; }
var pass = 0, fail = 0;
async function t(name, fn) {
  try { await fn(); console.log('  ok   ' + name); pass++; }
  catch (e) { console.log('  FAIL ' + name + '\n       ' + String(e.stack || e).split('\n').slice(0, 3).join('\n       ')); fail++; }
}
(async function () {
  await t('JazzHR (BURN): tech titles kept, place from the map-marker line, one id per opening code', async function () {
    var j = await F._loadOne(co('BURN'));
    assert.deepStrictEqual(j.map(function (x) { return x.title; }).sort(), ['Data Analyst - Nairobi', 'Software Engineer', 'Software Engineer']);
    var places = j.map(function (x) { return x.location; }).sort();
    assert.deepStrictEqual(places, ['Lagos, Nigeria', 'Nairobi, Kenya', 'Ruiru, Kenya']);
    assert.strictEqual(new Set(j.map(function (x) { return x.id; })).size, 3, 'same title in two towns stays two roles');
    assert.ok(j.every(function (x) { return /^https:\/\/burnmanufacturing\.applytojob\.com\/apply\/[A-Za-z0-9]+\//.test(x.url); }));
  });
  await t('JazzHR: Living Goods is read from its own board', async function () {
    assert.strictEqual(co('Living Goods').sub, 'livinggoods');
  });
  await t('Sidian Bank: tech roles from the vacancy feed; branch roles and old posts left out', async function () {
    var j = await F._loadOne(co('Sidian Bank'));
    assert.deepStrictEqual(j.map(function (x) { return x.title; }), ['ICT Support Officer']);
    assert.strictEqual(j[0].region, 'Kenya');
  });
  await t('Diageo: searched country by country, duplicates merged, non-tech roles dropped', async function () {
    asked = [];
    var j = await F._loadOne(co('Diageo'));
    assert.deepStrictEqual(asked, co('Diageo').search);
    assert.deepStrictEqual(j.map(function (x) { return x.title; }).sort(), ['Data Analyst', 'Internship Program- Information Technology']);
    var lagos = j.find(function (x) { return x.title === 'Data Analyst'; });
    assert.strictEqual(lagos.location, 'Lagos, Nigeria');
  });
  await t('Workday without `search` still lists everything (one empty search)', async function () {
    asked = [];
    await F._loadOne({ name: 'X', ats: 'workday', host: 'diageo.wd3.myworkdayjobs.com', site: 'Diageo_Careers' });
    assert.deepStrictEqual(asked, ['']);
  });
  await t('Access Bank and Renmoney (Workable): tech roles only, placed in Africa', async function () {
    var a = await F._loadOne(co('Access Bank'));
    assert.deepStrictEqual(a.map(function (x) { return x.title; }), ['IT Security Analyst']);
    assert.strictEqual(a[0].region, 'Rest of Africa');
    var r = await F._loadOne(co('Renmoney'));
    assert.deepStrictEqual(r.map(function (x) { return x.title; }), ['Site Reliability Engineer (SRE)']);
  });
  await t('We Work Remotely: only roles open to Africa (anywhere, EMEA, Africa only), tech titles, recent', async function () {
    var j = F._fromWWR(WWR_XML);
    assert.deepStrictEqual(j.map(function (x) { return x.company + ' / ' + x.title; }).sort(),
      ['Acme / Software Engineer', 'Elvoro / Backend Engineer', 'Sezzle / Senior Data Engineer, Credit Reporting']);
    var acme = j.find(function (x) { return x.company === 'Acme'; });
    assert.strictEqual(acme.location, 'Remote (Africa only)');
    assert.strictEqual(acme.region, 'Remote');
    assert.strictEqual(acme.url, 'https://weworkremotely.com/remote-jobs/acme-software-engineer');
    assert.strictEqual(acme.source, 'We Work Remotely');
    assert.strictEqual(j.find(function (x) { return x.company === 'Sezzle'; }).location, 'Remote (EMEA)');
  });
  await t('We Work Remotely: "anywhere" roles whose title names a market elsewhere are dropped', async function () {
    var xml = wwrItem('Datadog: Senior Sales Engineer - FED', 'Anywhere in the World', 1) +
      wwrItem('Sezzle: Senior Software Engineer (Mexico)', 'Anywhere in the World', 1) +
      wwrItem('Grafana Labs: Backend Engineer | US | Remote', 'Anywhere in the World', 1) +
      wwrItem('GitLab: Associate Backend Engineer', 'Anywhere in the World', 1);
    assert.deepStrictEqual(F._fromWWR(xml).map(function (x) { return x.title; }), ['Associate Backend Engineer']);
  });
  await t('We Work Remotely: Africa-only roles first, two per company, forty at most', async function () {
    var xml = '';
    for (var i = 0; i < 30; i++) xml += wwrItem('Co' + i + ': Software Engineer ' + i, 'Anywhere in the World', 1) + wwrItem('Co' + i + ': Data Engineer ' + i, 'Anywhere in the World', 2) + wwrItem('Co' + i + ': QA Engineer ' + i, 'Anywhere in the World', 3);
    xml += wwrItem('Acme: Software Engineer', 'Africa Only', 40);
    var j = F._capWWR([F._fromWWR(xml)]);
    assert.strictEqual(j.length, 40);
    assert.strictEqual(j[0].company, 'Acme');
    assert.ok(!j.some(function (x) { return /^QA Engineer/.test(x.title); }), 'third role per company dropped');
  });
  await t('Britam (Taleo): the time-zone header Taleo needs is sent; tech roles kept, places read town first', async function () {
    var j = await F._loadOne(co('Britam'));
    assert.deepStrictEqual(j.map(function (x) { return x.title; }), ['Backend Developer Intern', 'IT Support Officer']);
    assert.strictEqual(j[0].location, 'Nairobi, Kenya'); assert.strictEqual(j[0].region, 'Kenya');
    assert.strictEqual(j[1].location, 'Dar es Salaam, Tanzania');
    assert.strictEqual(j[0].date, '2026-12-10');
    assert.ok(/britam\.taleo\.net\/careersection\/ke\/jobdetail\.ftl\?job=26000075/.test(j[0].url));
  });
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  if (fail) process.exit(1);
})();
