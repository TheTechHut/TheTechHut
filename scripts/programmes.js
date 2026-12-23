/*
 * Internships and fellowships for the jobs board, from data/programmes.json.
 *
 * scripts/programme_dates.py fills in each programme's application dates every week
 * from its own page. Here a programme becomes a card only while today is inside a
 * window it checked (opened, not yet closed), so nobody has to take a closed round
 * off by hand. Used by build_jobs_board.js.
 */
'use strict';
var fs = require('fs');
var path = require('path');
var F = require('../assets/js/jobs-feeds.js');

var DATA = path.join(__dirname, '..', 'data', 'programmes.json');
var SOURCE = 'Internships & fellowships';
var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function human(d) { return +d.slice(8, 10) + ' ' + MONTHS[+d.slice(5, 7) - 1] + ' ' + d.slice(0, 4); }
function isDate(d) { return /^\d{4}-\d{2}-\d{2}$/.test(d || ''); }
function open(w, today) { return !!w && isDate(w.closes) && w.closes >= today && (!isDate(w.opens) || w.opens <= today); }

function card(p, w, today) {
  var id = 'prog-' + p.id + (w.id ? '-' + w.id : '');
  return {
    id: id,
    title: w.title || p.title,
    company: p.org,
    location: p.location || 'Remote',
    types: [p.kind === 'fellowship' ? 'Fellowship' : 'Internship'],
    cats: [SOURCE],
    excerpt: [p.pay, p.who, 'Applications close ' + human(w.closes)].filter(Boolean).join(' · '),
    url: w.url || p.url,
    date: isDate(w.opens) ? w.opens : (w.checked || p.checked || today),
    deadline: w.closes,
    workplace: 'Remote',
    source: SOURCE,
    region: F.regionOf(p.location || 'Remote')
  };
}

// Cards for every programme (or call) taking applications today.
function cards(today, data) {
  today = today || new Date().toISOString().slice(0, 10);
  if (!data) { try { data = JSON.parse(fs.readFileSync(DATA, 'utf8')); } catch (e) { return []; } }
  var out = [];
  (data.programmes || []).forEach(function (p) {
    var wins = p.calls ? p.calls : (p.window ? [p.window] : []);
    wins.forEach(function (w) { if (open(w, today) && /^https:\/\//.test(w.url || p.url)) out.push(card(p, w, today)); });
  });
  return out;
}

module.exports = { cards: cards, SOURCE: SOURCE, human: human };
