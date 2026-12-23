#!/usr/bin/env node
/* Internship and fellowship cards on the jobs board (scripts/programmes.js). No network.
   node scripts/tests/programmes.test.js */
'use strict';
var assert = require('assert');
var P = require('../programmes.js');

var DATA = { programmes: [
  { id: 'season-of-kde', org: 'KDE', kind: 'internship', title: 'Season of KDE remote open-source mentorship (unpaid internship)',
    url: 'https://mentorship.kde.org/sok/', pay: 'Unpaid', who: 'Anyone', location: 'Remote',
    window: { opens: '2026-12-15', closes: '2027-01-14', checked: '2026-12-23' } },
  { id: 'gsoc', org: 'Google', kind: 'internship', title: 'GSoC', url: 'https://summerofcode.withgoogle.com/', location: 'Remote',
    window: { opens: '2027-03-15', closes: '2027-03-30' } },
  { id: 'old', org: 'X', kind: 'fellowship', title: 'Old', url: 'https://x.org/', location: 'Remote', window: { closes: '2026-12-18' } },
  { id: 'nodates', org: 'Y', kind: 'internship', title: 'No dates', url: 'https://y.org/', location: 'Remote' },
  { id: 'codeforafrica', org: 'Code for Africa', kind: 'fellowship', title: 'Code for Africa fellowship', location: 'Africa (remote)',
    url: 'https://opportunities.codeforafrica.org/category/fellowship/', pay: 'Stipend-based',
    calls: [{ id: 'data-fellowship', title: 'Code for Africa: Data Fellowship in Kenya', closes: '2027-01-15', url: 'https://opportunities.codeforafrica.org/2026/12/01/data/' },
            { id: 'gone', title: 'Code for Africa: Gone', closes: '2026-11-01', url: 'https://opportunities.codeforafrica.org/2026/10/01/gone/' }] }
] };

var c = P.cards('2026-12-23', DATA);
assert.deepStrictEqual(c.map(function (x) { return x.id; }), ['prog-season-of-kde', 'prog-codeforafrica-data-fellowship'],
  'only open windows: not yet open, closed and undated ones are left out');
var kde = c[0];
assert.strictEqual(kde.deadline, '2027-01-14'); assert.strictEqual(kde.date, '2026-12-15');
assert.strictEqual(kde.region, 'Remote'); assert.strictEqual(kde.source, P.SOURCE);
assert.ok(/Applications close 14 January 2027/.test(kde.excerpt));
assert.deepStrictEqual(kde.types, ['Internship']);
assert.strictEqual(c[1].region, 'Rest of Africa'); assert.strictEqual(c[1].url, 'https://opportunities.codeforafrica.org/2026/12/01/data/');
assert.strictEqual(P.cards('2027-03-20', DATA).map(function (x) { return x.id; }).join(), 'prog-gsoc', 'GSoC shows once its window opens');
assert.deepStrictEqual(P.cards('2027-04-01', DATA), [], 'and goes when it closes');
var real = P.cards('2026-12-23');
assert.ok(Array.isArray(real), 'reads data/programmes.json');
console.log('  ok   programme cards: open windows only, dates and regions right\n\n1 passed, 0 failed');
