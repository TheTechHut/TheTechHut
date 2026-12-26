#!/usr/bin/env node
/**
 * Puts today's roles, counts and news on the home page, between the markers in index.html.
 *
 * Runs at the end of build_hackathon_pages.js, so every deploy (each push, and the jobs board every
 * three hours) has them in the page itself: nothing for a phone to wait for, and Google reads them.
 * The result is deployed, not committed. Without a jobs board (feeds down) the category links that
 * are committed stay. Run it alone with: node scripts/build_home.js
 */
'use strict';
var fs = require('fs'), path = require('path');
var ROOT = path.join(__dirname, '..');
var SHOW = 6, FRESH_DAYS = 30, TECH = /engineer|developer|data|analyst|software|devops|cyber|security (?:engineer|analyst|architect|specialist)|(?:information|cloud|application) security|design|\bproduct\b|cloud|machine learning|\bai\b|\bit\b|qa\b|(?:technical|it|application) support/i;

function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function unesc(s) { return String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;|&rsquo;/g, '\u2019').replace(/&amp;/g, '&'); }
function day(iso) { return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'Africa/Nairobi' }); }

// Newest first, one per employer, roles in Kenya before remote and the rest of Africa.
function pick(jobs, now) {
  var from = now - FRESH_DAYS * 864e5, used = {}, rank = { Kenya: 0, Remote: 1, 'Rest of Africa': 1 };
  var ok = jobs.filter(function (j) {
    var t = Date.parse(j.date || '');
    return j.page && /^[a-z0-9-]+$/.test(j.page) && j.region in rank && t >= from && t <= now + 864e5 && TECH.test(j.title) && !(j.deadline && String(j.deadline).slice(0, 10) < new Date(now).toISOString().slice(0, 10));
  }).sort(function (a, b) { return Date.parse(b.date) - Date.parse(a.date); });
  function take(list, n) { var out = []; list.forEach(function (j) { var c = j.company.toLowerCase(); if (out.length < n && !used[c]) { used[c] = 1; out.push(j); } }); return out; }
  var kenya = take(ok.filter(function (j) { return j.region === 'Kenya'; }), 4);
  var out = kenya.concat(take(ok.filter(function (j) { return j.region !== 'Kenya'; }), SHOW - kenya.length));
  return out.concat(take(ok, SHOW - out.length));       // a day with nothing outside Kenya still fills the list
}
function role(j) {
  var where = String(j.location || j.region).split(/\s*;\s*/), at = where[0].slice(0, 42) + (where.length > 1 ? ' and ' + (where.length - 1) + ' more' : '');
  return '<li><a href="/jobs/role/' + j.page + '/"><b>' + esc(j.title.length > 74 ? j.title.slice(0, 72).replace(/\s+\S*$/, '') + '\u2026' : j.title) + '</b><span>' + esc(j.company) + '</span><small>' + esc(at) + ' &middot; ' + day(j.date) + '</small></a></li>';
}
function editions(n) {
  var dir = path.join(ROOT, 'blog', 'daily'), slugs = fs.readdirSync(dir).filter(function (f) { return /^\d{4}-\d{2}-\d{2}-/.test(f); }).sort().reverse(), out = [], days = {};
  slugs.forEach(function (s) {
    if (out.length >= n || days[s.slice(0, 10)]) return;
    var h = ''; try { h = fs.readFileSync(path.join(dir, s, 'index.html'), 'utf8'); } catch (e) { return; }
    var t = /<h1[^>]*>([\s\S]*?)<\/h1>/.exec(h), img = /<meta property="og:image" content="([^"]+)"/.exec(h); if (!t) return;
    days[s.slice(0, 10)] = 1; out.push({ url: '/blog/daily/' + s + '/', title: unesc(t[1].replace(/<[^>]+>/g, '')).trim(), img: img ? unesc(img[1]) : '', date: s.slice(0, 10) });
  });
  return out;
}
function story(e) {
  var img = e.img.replace(/([?&])w=\d+/, '$1w=600').replace(/([?&])h=\d+/, '$1h=375').replace(/([?&])q=\d+/, '$1q=70');
  return '<article class="article">' + (img ? '<img src="' + esc(img) + '" alt="" width="600" height="375" loading="lazy" decoding="async">' : '') + '<div class="story-body"><small>' +
    new Date(e.date + 'T12:00:00+03:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Africa/Nairobi' }) + '</small><h3><a href="' + e.url + '">' + esc(e.title) + '</a></h3></div></article>';
}
function between(html, name, body) {
  var re = new RegExp('(<!-- ' + name + ':START[^>]*-->)[\\s\\S]*?(<!-- ' + name + ':END -->)');
  return re.test(html) ? html.replace(re, function (m, a, b) { return a + body + b; }) : html;
}
function render(html, d) {
  if (d.jobs) {
    var list = pick(d.jobs, d.now), n = d.jobs.length;
    if (list.length >= 3) html = between(html, 'HOME-JOBS', '\n<ul class="lp-roles">' + list.map(role).join('\n') + '</ul>\n');
    if (n >= 50) html = between(html, 'HOME-ROLES', '<b>' + n.toLocaleString('en-KE') + '</b> open roles').replace(/(data-roles>)[^<]*/g, function (m, a) { return a + 'See all ' + n.toLocaleString('en-KE') + ' roles'; });
  }
  if (d.hackathons >= 3) html = between(html, 'HOME-HACKS', '<b>' + d.hackathons + '</b> hackathons').replace(/(data-hacks>)[^<]*/g, function (m, a) { return a + d.hackathons + ' open now'; });
  if (d.news && d.news.length >= 3) html = between(html, 'HOME-DAILY', '\n' + d.news.map(story).join('\n') + '\n');
  return html;
}
function main() {
  var file = path.join(ROOT, 'index.html'), read = function (f) { try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'data', f), 'utf8')); } catch (e) { return null; } };
  var board = read('jobs-board.json'), hk = read('hackathons.json'), news = [];
  try { news = editions(4); } catch (e) { /* keep what is there */ }
  var before = fs.readFileSync(file, 'utf8'), after = render(before, { jobs: board && board.jobs, hackathons: hk ? (hk.hackathons || []).length : 0, news: news, now: Date.now() });
  if (after !== before) fs.writeFileSync(file, after);
  console.log('home page: %s roles, %s hackathons, news up to %s', board ? board.jobs.length : 'no', hk ? hk.hackathons.length : 'no', news[0] ? news[0].date : 'none');
}
module.exports = { render: render, pick: pick, main: main };
if (require.main === module) main();
