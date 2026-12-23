#!/usr/bin/env node
/*
 * Checks the employers added on 23 Dec 2026 (SunCulture's JSON feed, Amazon, Microsoft,
 * Mogo on Sage HR, and the Africa-only filter for big global boards) against saved
 * copies of their answers. No network.   node scripts/tests/more_employers.test.js
 */
'use strict';
var assert = require('assert');
var F = require('../../assets/js/jobs-feeds.js');
var soon = new Date(Date.now() + 30 * 864e5).toISOString(), past = new Date(Date.now() - 3 * 864e5).toISOString();
var ANSWERS = {
  'https://hrms.sunculture.io/careers/jobs/jobs.json': { jobs: [
    { id: 'a1', title: 'Senior Software Engineer', url: 'https://hrms.sunculture.io/careers/jobs/jobs/a1', location: { name: 'Nairobi', city: 'Nairobi', country: 'KE' }, employmentType: 'FULL_TIME', workMode: 'ON_SITE', datePosted: '2026-12-20T07:00:00Z', validThrough: soon },
    { id: 'a2', title: 'Data Analyst', url: 'https://hrms.sunculture.io/careers/jobs/jobs/a2', location: { name: 'Kampala', region: 'Kampala', country: 'UG' }, validThrough: past },
    { id: 'a3', title: 'Telesales Agent', url: 'https://hrms.sunculture.io/careers/jobs/jobs/a3', location: { name: 'Nairobi', country: 'KE' } }] },
  'https://www.amazon.jobs/en/search.json?normalized_country_code%5B%5D=KEN&result_limit=100&sort=recent': { hits: 1, jobs: [
    { id_icims: '301', title: 'Cloud Support Engineer, AWS', city: 'Nairobi', country_code: 'KEN', job_path: '/en/jobs/301/cloud-support-engineer' }] },
  'https://www.amazon.jobs/en/search.json?normalized_country_code%5B%5D=ZAF&result_limit=100&sort=recent': { hits: 1, jobs: [
    { id_icims: '302', title: 'Software Development Engineer', city: 'Cape Town', country_code: 'ZAF', job_path: '/en/jobs/302/sde' },
    { id_icims: '303', title: 'Warehouse Associate', city: 'Cape Town', country_code: 'ZAF', job_path: '/en/jobs/303/wa' }] },
  'https://apply.careers.microsoft.com/api/pcsx/search?domain=microsoft.com&query=&location=Egypt&start=0&sort_by=distance': { data: { count: 1, positions: [
    { id: 19, name: 'Senior Cloud Solution Architect', locations: ['Ireland, Dublin, Dublin', 'Egypt, Cairo, Cairo'], postedTs: 1797323546, positionUrl: '/careers/job/19', workLocationOption: 'onsite' }] } },
  'https://talent.sage.hr/31eacf63-d744-4422-9045-e015f302b895/vacancies':
    "<ul><li><a href='/jobs/44cfdcd1-6797-4ece-9225-9c120cfcd22d'>Business Analyst (Device Financing)</a></li>" +
    "<li><a href='/jobs/11111111-2222-3333-4444-555555555555'>Branch Customer Care Agent - Kakamega</a></li></ul>",
  'https://boards-api.greenhouse.io/v1/boards/anthropic/jobs?content=true': { jobs: [
    { id: 1, title: 'Software Engineer', location: { name: 'San Francisco, CA' }, absolute_url: 'https://job-boards.greenhouse.io/anthropic/jobs/1', updated_at: '2026-12-20T00:00:00Z' },
    { id: 2, title: 'Software Engineer', location: { name: 'Remote' }, absolute_url: 'https://job-boards.greenhouse.io/anthropic/jobs/2', updated_at: '2026-12-20T00:00:00Z' },
    { id: 3, title: 'Data Scientist', location: { name: 'Nairobi, Kenya' }, absolute_url: 'https://job-boards.greenhouse.io/anthropic/jobs/3', updated_at: '2026-12-20T00:00:00Z' }] }
};
function teItem(n, title, country, day) {
  return '<div class="article article--result" id="article--' + n + '"><div class="article__header"><div class="article__header__text">' +
    '<h3 class="article__header__text__title title title--04"><a class="link" href="https://jobs.totalenergies.com/en_US/careers/JobDetail/' +
    title.replace(/[^A-Za-z]+/g, '-') + '/' + (88000 + n) + '"> ' + title + ' </a></h3><ul class="list article__header__text__subtitle">' +
    '<li class="list-item list-item-jobCreationDate">' + day + '</li><li class="list-item list-item-jobCountry">' + country + '</li>' +
    '<li class="list-item list-item-employmentType">Regular position</li></ul></div></div>' +
    '<a href="https://jobs.totalenergies.com/en_US/careers/ApplicationMethods?jobId=' + (88000 + n) + '">Apply</a></div>';
}
var TE = F.COMPANIES.find(function (x) { return x.name === 'TotalEnergies'; });
ANSWERS[TE.url + '&jobOffset=0'] = teItem(1, 'IT Support Officer', 'Uganda', '21-12-2026') + teItem(2, 'Station Manager', 'Kenya', '20-12-2026');
ANSWERS[TE.url + '&jobOffset=20'] = teItem(3, 'Data Analyst', 'Nigeria', '19-12-2026');
ANSWERS[TE.url + '&jobOffset=40'] = '<p>No jobs found</p>';
function sfRow(title, id, loc) {
  return '<tr class="data-row"><td><span><a href="/job/' + title.replace(/ /g, '-') + '/' + id + '/" class="jobTitle-link">' + title + '</a></span></td>' +
    '<td><span class="jobLocation">' + loc + '</span></td><td><span class="jobDate">Dec 20, 2026</span></td></tr>';
}
var VF = 'https://opportunities.vodafone.com/search/?q=&locationsearch=';
var VT = '&sortColumn=referencedate&sortDirection=desc&startrow=0';
ANSWERS[VF + 'EG' + VT] = sfRow('Senior Software Engineer', '901', 'Cairo, EG') + sfRow('Retail Store Manager', '902', 'Giza, EG');
ANSWERS[VF + 'TZ' + VT] = sfRow('Network Engineer', '903', 'Dar es Salaam, TZ');
ANSWERS[VF + 'CD' + VT] = sfRow('Data Analyst', '904', 'CD');
ANSWERS['https://www.odoo.com/jobs?country_id=110'] = '<div class="card"><a class="text-decoration-none" href="/jobs/full-stack-developer-1700"><div class="card-body">' +
  '<h3 class="text-900 mb-0">Full Stack Developer</h3><span>Nairobi, Kenya</span></div></a></div>' +
  '<div class="card"><a href="/jobs/sales-executive-706"><h3 class="text-900 mb-0">Sales Executive</h3></a></div>';
function reply(body) {
  return Promise.resolve({ ok: true, status: 200, headers: { get: function () { return ''; } },
    json: function () { return Promise.resolve(typeof body === 'string' ? JSON.parse(body) : body); },
    text: function () { return Promise.resolve(typeof body === 'string' ? body : JSON.stringify(body)); } });
}
global.fetch = function (url) {
  if (ANSWERS[url] !== undefined) return reply(ANSWERS[url]);
  if (/amazon\.jobs|careers\.microsoft\.com/.test(url)) return reply(/amazon/.test(url) ? { hits: 0, jobs: [] } : { data: { positions: [] } });
  return Promise.resolve({ ok: false, status: 404, headers: { get: function () { return ''; } }, json: function () { return Promise.resolve(null); }, text: function () { return Promise.resolve(''); } });
};
function co(name) { var c = F.COMPANIES.find(function (x) { return x.name === name; }); assert.ok(c, name + ' is listed'); return c; }
var pass = 0, fail = 0;
async function t(name, fn) {
  try { await fn(); console.log('  ok   ' + name); pass++; }
  catch (e) { console.log('  FAIL ' + name + '\n       ' + String(e.stack || e).split('\n').slice(0, 3).join('\n       ')); fail++; }
}
(async function () {
  await t('SunCulture (JSON feed): tech roles only, closed ones dropped, country codes named', async function () {
    var j = await F._loadOne(co('SunCulture'));
    assert.deepStrictEqual(j.map(function (x) { return x.title; }), ['Senior Software Engineer']);
    assert.strictEqual(j[0].location, 'Nairobi, Kenya'); assert.strictEqual(j[0].region, 'Kenya');
    assert.strictEqual(j[0].date, '2026-12-20'); assert.strictEqual(j[0].workplace, 'On-site');
  });
  await t('Amazon: one search per country, tech roles kept', async function () {
    var j = await F._loadOne(co('Amazon (AWS)'));
    assert.deepStrictEqual(j.map(function (x) { return x.title; }).sort(), ['Cloud Support Engineer, AWS', 'Software Development Engineer']);
    var ke = j.find(function (x) { return /Cloud/.test(x.title); });
    assert.strictEqual(ke.location, 'Nairobi, Kenya'); assert.strictEqual(ke.url, 'https://www.amazon.jobs/en/jobs/301/cloud-support-engineer');
  });
  await t('Microsoft: the matching location is shown, town first', async function () {
    var j = await F._loadOne(co('Microsoft'));
    assert.strictEqual(j.length, 1); assert.strictEqual(j[0].location, 'Cairo, Egypt'); assert.strictEqual(j[0].region, 'Rest of Africa');
    assert.strictEqual(j[0].url, 'https://apply.careers.microsoft.com/careers/job/19');
  });
  await t('Mogo (Sage HR page): single-quoted links are read', async function () {
    var j = await F._loadOne(co('Mogo'));
    assert.deepStrictEqual(j.map(function (x) { return x.title; }), ['Business Analyst (Device Financing)']);
    assert.strictEqual(j[0].url, 'https://talent.sage.hr/jobs/44cfdcd1-6797-4ece-9225-9c120cfcd22d');
  });
  await t('Global boards keep only Africa and remote roles', async function () {
    var j = await F._loadOne(co('Anthropic'));
    assert.deepStrictEqual(j.map(function (x) { return x.location; }).sort(), ['Nairobi, Kenya', 'Remote']);
  });
  await t('TotalEnergies: every African country, page after page, country and date from each listing', async function () {
    assert.ok(/3834=%5B[0-9%C]+%5D/.test(TE.url) && (TE.url.match(/%2C/g) || []).length === 42, '43 country ids');
    var j = await F._loadOne(TE);
    assert.deepStrictEqual(j.map(function (x) { return x.title + ' / ' + x.location + ' / ' + x.date; }).sort(),
      ['Data Analyst / Nigeria / 2026-12-19', 'IT Support Officer / Uganda / 2026-12-21']);
  });
  await t('Vodafone: searched for its African markets only, country codes named', async function () {
    var j = await F._loadOne(co('Vodacom / Vodafone'));
    assert.deepStrictEqual(j.map(function (x) { return x.title + ' / ' + x.location; }).sort(),
      ['Data Analyst / DR Congo', 'Network Engineer / Dar es Salaam, Tanzania', 'Senior Software Engineer / Cairo, Egypt']);
  });
  await t('Odoo (Kenya): titles from inside the link, tech roles only', async function () {
    var j = await F._loadOne(co('Odoo'));
    assert.deepStrictEqual(j.map(function (x) { return x.title + ' / ' + x.url; }), ['Full Stack Developer / https://www.odoo.com/jobs/full-stack-developer-1700']);
  });
  await t('MTN and Airtel Africa are read from their Oracle sites', async function () {
    assert.strictEqual(co('MTN').host, 'ehle.fa.em2.oraclecloud.com'); assert.strictEqual(co('Airtel Africa').site, 'CX_1');
  });
  await t('Boards dropped on 23 Dec are gone', async function () {
    ['Cellulant', 'Wasoko', 'Gebeya'].forEach(function (n) { assert.ok(!F.COMPANIES.some(function (x) { return x.name === n; }), n); });
  });
  await t('Flutterwave, BCX (Telkom) and PalmPay boards are configured', async function () {
    assert.strictEqual(co('Flutterwave').ats, 'bamboohr'); assert.strictEqual(co('Flutterwave').slug, 'flutterwavego');
    assert.ok(co('Flutterwave').server, 'BambooHR is read server-side');
    assert.strictEqual(co('BCX (Telkom)').slug, 'BCX'); assert.strictEqual(co('PalmPay').ats, 'smartrecruiters');
  });
  await t('Remote beside a named place is not open to Africa; country codes are read', async function () {
    var R = function (l) { return F.regionOf(l); };
    assert.strictEqual(R('Seattle, San Francisco, Remote'), 'Elsewhere');        // Stripe, Dec 2026
    assert.strictEqual(R('Remote in USA; South San Francisco, California, USA'), 'Elsewhere');
    assert.strictEqual(R('Dublin (remote)'), 'Elsewhere');
    ['Remote', 'Anywhere', 'Home based - Worldwide', 'Remote - Fully remote'].forEach(function (l) { assert.strictEqual(R(l), 'Remote', l); });
    assert.strictEqual(R('Remote, Africa'), 'Rest of Africa'); assert.strictEqual(R('Nairobi, Kenya; Remote'), 'Kenya');
    assert.strictEqual(R('ZA'), 'Rest of Africa'); assert.strictEqual(R('IN'), 'Elsewhere');
  });
  await t('Roles in a named place outside Africa are dropped for every employer, unknown places kept', async function () {
    var saved = ANSWERS['https://boards-api.greenhouse.io/v1/boards/turing/jobs?content=true'];
    ANSWERS['https://boards-api.greenhouse.io/v1/boards/turing/jobs?content=true'] = { jobs: [
      { id: 11, title: 'Senior Backend Engineer', location: { name: 'Mumbai, Maharashtra, India' }, absolute_url: 'https://job-boards.greenhouse.io/turing/jobs/11', updated_at: '2026-12-22T00:00:00Z' },
      { id: 12, title: 'Senior Backend Engineer', location: { name: 'Lagos, Nigeria' }, absolute_url: 'https://job-boards.greenhouse.io/turing/jobs/12', updated_at: '2026-12-22T00:00:00Z' },
      { id: 13, title: 'Data Engineer', location: { name: '' }, absolute_url: 'https://job-boards.greenhouse.io/turing/jobs/13', updated_at: '2026-12-22T00:00:00Z' }] };
    var j = await F._loadOne(co('Turing'));
    ANSWERS['https://boards-api.greenhouse.io/v1/boards/turing/jobs?content=true'] = saved;
    var ids = j.map(function (x) { return x.url.split('/').pop(); }).sort();
    assert.ok(ids.indexOf('11') < 0, 'Mumbai dropped'); assert.ok(ids.indexOf('12') >= 0, 'Lagos kept');
  });
  await t('SimplifyJobs: only active, recent listings, African or open-anywhere places kept', async function () {
    var c = co('SimplifyJobs internships'), now = new Date('2026-12-23T00:00:00Z'), s = now / 1000;
    var rows = F._fromSimplify([
      { active: true, is_visible: true, id: 'a', url: 'https://x/a', title: 'Software Engineering Intern', company_name: 'Acme', locations: ['Remote in USA'], date_posted: s - 86400 },
      { active: true, is_visible: true, id: 'b', url: 'https://x/b', title: 'Data Science Intern', company_name: 'Paystack', locations: ['San Francisco, CA', 'Lagos, Nigeria'], date_posted: s - 86400 },
      { active: true, is_visible: true, id: 'c', url: 'https://x/c', title: 'ML Intern', company_name: 'Old Co', locations: ['Nairobi, Kenya'], date_posted: s - 200 * 86400 },
      { active: false, id: 'd', url: 'https://x/d', title: 'SWE Intern', company_name: 'Closed', locations: ['Nairobi, Kenya'], date_posted: s }], c, now);
    assert.deepStrictEqual(rows.map(function (x) { return x.company + ' / ' + x.location; }), ['Acme / Remote in USA', 'Paystack / Lagos, Nigeria']);
    assert.strictEqual(F.regionOf(rows[0].location), 'Elsewhere', 'US-only remote is dropped by the Africa filter');
    assert.deepStrictEqual(F._simplifyYears(now), [2027, 2026]);
    assert.deepStrictEqual(F._simplifyYears(new Date('2027-03-01T00:00:00Z')), [2027, 2028]);
  });
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  if (fail) process.exit(1);
})();
