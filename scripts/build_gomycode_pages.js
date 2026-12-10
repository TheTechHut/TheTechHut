#!/usr/bin/env node
/*
 * Role pages for the GOMYCODE demo board: /gomycodecasestudy/role/<slug>/, one
 * for each role the board shows (assets/js/gomycode-board.js decides which),
 * in GOMYCODE's look, with the description, their track, level and country
 * tags, and the employer's own link to apply.
 *
 * Reads data/jobs-board.json after scripts/build_job_pages.js has written each
 * role's `page` slug into it, and .job-bodies.json for descriptions. The same
 * slug as /jobs/role/ is used, so the two pages always match. Built on GitHub
 * Actions and deployed, never committed (.gitignore). Every page is noindex
 * (also sent as a header by firebase.json) and canonical to /jobs/role/.
 *
 *   node scripts/build_gomycode_pages.js
 */
'use strict';
var fs = require('fs');
var path = require('path');
var G = require('../assets/js/gomycode-board.js');
var JP = require('./build_job_pages.js');

var ROOT = path.join(__dirname, '..');
var BOARD = path.join(ROOT, 'data', 'jobs-board.json');
var BODIES = path.join(ROOT, '.job-bodies.json');
var OUT = process.env.GMC_OUT || path.join(ROOT, 'gomycodecasestudy', 'role');   // GMC_OUT: test builds elsewhere
var SITE = 'https://thetechhut.co';

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

/** The board page's own styles, so role pages always look like the board. */
function boardStyles() {
  var html = fs.readFileSync(path.join(ROOT, 'gomycodecasestudy', 'index.html'), 'utf8');
  var m = /<style>([\s\S]*?)<\/style>/.exec(html);
  return m ? m[1] : '';
}
var EXTRA_CSS =
  '.crumb { font-size: 14px; margin: 0 0 18px; } .crumb a { color: var(--red); font-weight: 700; text-decoration: none; }' +
  '.role { padding: 34px 0 30px; } .role h1 { max-width: 24ch; font-size: clamp(28px, 4.4vw, 44px); }' +
  '.role .meta { font-size: 16px; margin: 0 0 12px; } .role .tags { margin: 0 0 22px; }' +
  '.cols { display: grid; grid-template-columns: minmax(0, 1fr) 300px; gap: 28px; align-items: start; }' +
  '.body { background: #fff; border: 1px solid var(--line); border-radius: 14px; padding: 22px 24px; font-size: 16.5px; }' +
  '.body h3 { font-size: 18px; margin: 18px 0 6px; } .body p { margin: 0 0 12px; } .body ul, .body ol { padding-left: 22px; }' +
  '.side { position: sticky; top: 16px; background: #fff; border: 1px solid var(--line); border-radius: 14px; padding: 18px; }' +
  '.side .apply { display: block; text-align: center; margin: 4px 0 12px; } .side p { font-size: 14px; color: var(--dim); margin: 0 0 10px; }' +
  '.side dl { margin: 0 0 12px; font-size: 14.5px; } .side dt { color: var(--dim); font-size: 12.5px; text-transform: uppercase; letter-spacing: .05em; margin-top: 8px; } .side dd { margin: 0; font-weight: 700; }' +
  '.similar { margin-top: 26px; } .similar h2 { font-size: 20px; margin: 0 0 10px; } .similar ul { list-style: none; padding: 0; margin: 0; display: grid; gap: 8px; }' +
  '.similar li a { display: block; background: #fff; border: 1px solid var(--line); border-radius: 12px; padding: 12px 14px; text-decoration: none; }' +
  '.similar li a:hover b { color: var(--red); } .similar span { display: block; font-size: 14px; color: var(--dim); }' +
  '@media (max-width: 860px) { .cols { grid-template-columns: 1fr; } .side { position: static; } }';

function page(j, body, similar, css) {
  var where = j.region === 'Remote' ? 'Remote' + (j.location ? ' · ' + j.location : '') : (j.location || j.region);
  var posted = /^\d{4}-\d{2}-\d{2}/.test(j.date || '') ? j.date.slice(0, 10) : '';
  var tags = j._t.map(function (t) { return '<span class="tag">' + esc(G.TAG_NAMES[t]) + '</span>'; }).join('') +
    (j._l === 'entry' ? '<span class="tag entry">Entry-level</span>' : '') +
    j._c.map(function (c) { return '<span class="tag ke">' + esc(c) + '</span>'; }).join('');
  var desc = body ? body : (j.excerpt ? '<p>' + esc(j.excerpt) + '</p>' : '');
  return '<!DOCTYPE html>\n<html lang="en">\n<head>\n' +
    '    <meta charset="UTF-8">\n    <meta name="viewport" content="width=device-width, initial-scale=1.0">\n' +
    '    <title>' + esc(j.title + ' at ' + j.company) + ' | GOMYCODE graduate opportunities (demo)</title>\n' +
    '    <meta name="description" content="' + esc(j.title + ' at ' + j.company + ' (' + where + '). Apply on ' + j.company + '’s own careers page.') + '">\n' +
    '    <meta name="robots" content="noindex, nofollow">\n' +
    '    <link rel="canonical" href="' + SITE + '/jobs/role/' + esc(j.page) + '/">\n' +
    '    <link rel="icon" href="/favicon.ico" sizes="any">\n' +
    '    <link rel="preconnect" href="https://fonts.googleapis.com">\n    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n' +
    '    <link href="https://fonts.googleapis.com/css2?family=DM+Sans:opsz,wght@9..40,400;9..40,500;9..40,700;9..40,800&amp;display=swap" rel="stylesheet">\n' +
    '    <style>' + css + EXTRA_CSS + '</style>\n</head>\n<body>\n' +
    '    <div class="demo"><div class="wrap"><span><b>Demo</b> prepared by The Tech Hut for GOMYCODE. Not an official GOMYCODE page.</span><a href="/jobs-for-your-community/">How these boards work</a></div></div>\n' +
    '    <header class="top"><div class="wrap"><a class="mark" href="/gomycodecasestudy/" style="text-decoration:none">GOMYCODE <span>Africa</span></a><span class="pill">Graduate opportunities</span></div></header>\n' +
    '    <section class="role"><div class="wrap">\n' +
    '        <p class="crumb"><a href="/gomycodecasestudy/">&larr; All graduate opportunities</a></p>\n' +
    '        <p class="kicker">' + esc(j.company) + '</p>\n' +
    '        <h1>' + esc(j.title) + '</h1>\n' +
    '        <p class="meta">' + esc(where) + (posted ? ' · posted ' + posted : '') + '</p>\n' +
    '        <div class="tags">' + tags + '</div>\n' +
    '        <div class="cols">\n' +
    '            <div>\n' +
    (desc ? '                <div class="body">' + desc + '</div>\n'
          : '                <div class="body"><p>The full description is on ' + esc(j.company) + '’s own careers page.</p></div>\n') +
    (similar.length ? '                <div class="similar"><h2>More ' + esc(G.TAG_NAMES[j._t[0]]) + ' roles</h2><ul>' + similar.map(function (s) {
      return '<li><a href="' + G.rolePath(s) + '"><b>' + esc(s.title) + '</b><span>' + esc(s.company) + ' · ' + esc(s.location || s.region) + '</span></a></li>';
    }).join('') + '</ul></div>\n' : '') +
    '            </div>\n' +
    '            <aside class="side">\n' +
    '                <a class="apply" href="' + esc(j.url) + '" target="_blank" rel="noopener nofollow" data-apply data-role="' + esc(j.page) + '" data-co="' + esc(j.company) + '" data-title="' + esc(j.title) + '">Apply on ' + esc(j.company) + '’s site</a>\n' +
    '                <dl><dt>Track</dt><dd>' + esc(j._t.map(function (t) { return G.TAG_NAMES[t]; }).join(', ')) + '</dd>' +
    '<dt>Level</dt><dd>' + esc(G.LEVEL_NAMES[j._l]) + '</dd><dt>Where</dt><dd>' + esc(where) + '</dd></dl>\n' +
    '                <p>' + (body ? 'Description as published by ' + esc(j.company) + '. ' : '') + 'You apply on the employer’s own site. Check the closing date there, and never pay anyone to apply for a job.</p>\n' +
    '                <p><a href="/gomycodecasestudy/?hired=' + encodeURIComponent(j.page) + '#hired" style="color:var(--red);font-weight:700">Got this job? Tell us</a></p>\n' +
    '            </aside>\n' +
    '        </div>\n' +
    '    </div></section>\n' +
    '    <footer><div class="wrap"><p>A demo built by <a href="/">The Tech Hut</a> for GOMYCODE. Listings are read from employers’ own hiring systems; The Tech Hut does not take applications and no employer pays to be listed.</p></div></footer>\n' +
    '<script src="/assets/js/jobs-stats.js?v=20261211" data-page="role" data-board="gmc" data-role="' + esc(j.page) + '" data-co="' + esc(j.company) + '" data-title="' + esc(j.title) + '" defer></script>\n' +
    '</body>\n</html>\n';
}

function main() {
  var board = JSON.parse(fs.readFileSync(BOARD, 'utf8'));
  var bodies = {};
  try { bodies = JSON.parse(fs.readFileSync(BODIES, 'utf8')); } catch (e) { /* none: pages use the excerpt */ }
  var rows = (board.jobs || []).map(G.prepare).filter(function (j) { return j && j.page && /^[a-z0-9-]+$/.test(j.page); });
  var css = boardStyles();
  fs.rmSync(OUT, { recursive: true, force: true });
  rows.forEach(function (j) {
    var similar = rows.filter(function (s) { return s !== j && s._t.indexOf(j._t[0]) >= 0; })
      .sort(function (a, b) { return (a._l === j._l ? 0 : 1) - (b._l === j._l ? 0 : 1); }).slice(0, 4);
    var dir = path.join(OUT, j.page);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'index.html'), page(j, JP.bodyOf(bodies[j.id], j.id), similar, css));
  });
  console.log('GOMYCODE role pages: %d', rows.length);
}

if (require.main === module) main();
module.exports = { page: page };
