#!/usr/bin/env node
/*
 * Every game on /games/ as plain links, grouped by kind, in the page's own HTML (between GAMES:START and GAMES:END).
 *
 * The game cards are drawn by JavaScript from assets/js/games-data.js, so a reader or an AI crawler that does not run
 * it saw a page with no games on it. The page's script replaces this list with the cards, so it is not seen twice.
 *
 * Run it after changing games-data.js:   node scripts/build_games_list.js
 * With --check it only says whether the page is up to date (scripts/tests/games_list.test.js runs that).
 */
'use strict';
var fs = require('fs');
var path = require('path');
var D = require('../assets/js/games-data.js');
var FILE = path.join(__dirname, '..', 'games', 'index.html');
var START = '<!-- GAMES:START written by scripts/build_games_list.js, do not edit by hand -->', END = '<!-- GAMES:END -->';

function esc(s) {
  return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
}
function list() {
  return '<div class="gplain">' + D.CATS.map(function (c) {
    var games = D.GAMES.filter(function (g) { return g.cat === c[0]; });
    if (!games.length) return '';
    return '<h2>' + esc(c[1]) + '</h2>\n<ul>\n' + games.map(function (g) {
      var to = g.embed ? '/games/play/?g=' + encodeURIComponent(g.slug) : g.url;
      return '<li><a href="' + esc(to) + '"' + (g.embed ? '' : ' rel="noopener"') + '>' + esc(g.name) + '</a>: ' + esc(g.line) + '</li>\n';
    }).join('') + '</ul>\n';
  }).join('') + '</div>';
}
function render(page) {
  var a = page.indexOf(START), b = page.indexOf(END);
  if (a < 0 || b < a) throw new Error('no GAMES markers in games/index.html');
  return page.slice(0, a + START.length) + list() + page.slice(b);
}

module.exports = { render: render, list: list, FILE: FILE };
if (require.main === module) {
  var now = fs.readFileSync(FILE, 'utf8'), next = render(now);
  if (process.argv.indexOf('--check') > -1) {
    console.log(now === next ? 'games list: up to date' : 'games list: out of date, run node scripts/build_games_list.js');
    process.exit(now === next ? 0 : 1);
  }
  fs.writeFileSync(FILE, next);
  console.log('games list: %d games written', D.GAMES.length);
}
