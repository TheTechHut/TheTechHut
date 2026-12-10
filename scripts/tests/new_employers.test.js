#!/usr/bin/env node
/*
 * Checks the employers added from the December 2026 employer check (JazzHR boards,
 * Sidian Bank's vacancy feed, Diageo's Workday site searched country by country)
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
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  if (fail) process.exit(1);
})();
