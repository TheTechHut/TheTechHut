// node scripts/tests/games_list.test.js
'use strict';
var assert = require('assert');
var fs = require('fs');
var B = require('../build_games_list.js');
var D = require('../../assets/js/games-data.js');
var pass = 0;
function t(name, fn) { fn(); pass++; console.log('  ok   ' + name); }
var page = fs.readFileSync(B.FILE, 'utf8');

t('games/index.html lists every game in games-data.js (else run node scripts/build_games_list.js)', function () {
  assert.strictEqual(B.render(page), page);
  D.GAMES.forEach(function (g) { assert(B.list().indexOf('>' + g.name.replace(/&/g, '&amp;').replace(/'/g, '&#39;') + '</a>') > -1, g.name); });
});
t('the number in the title and the pill is the number of games', function () {
  var n = String(D.GAMES.length);
  assert.strictEqual(/<title>[^<]*?(\d+) to play/.exec(page)[1], n);
  assert.strictEqual(/arc-pill">(\d+) free/.exec(page)[1], n);
});
t('games that play here open in the player, the rest on their own site', function () {
  D.GAMES.forEach(function (g) {
    assert(B.list().indexOf(g.embed ? 'href="/games/play/?g=' + g.slug + '"' : 'href="' + g.url.replace(/&/g, '&amp;') + '" rel="noopener"') > -1, g.slug);
  });
});
console.log(pass + ' passed');
