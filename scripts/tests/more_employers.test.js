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
  await t('Boards dropped on 23 Dec are gone', async function () {
    ['Cellulant', 'Wasoko', 'Gebeya'].forEach(function (n) { assert.ok(!F.COMPANIES.some(function (x) { return x.name === n; }), n); });
  });
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  if (fail) process.exit(1);
})();
