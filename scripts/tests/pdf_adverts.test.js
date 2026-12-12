// node scripts/tests/pdf_adverts.test.js
// Reading PDF-only job adverts: the closing date and the description.
'use strict';
var assert = require('assert');
var P = require('../pdf_adverts.js');
var tests = 0;
function t(name, fn) { fn(); tests++; console.log('ok - ' + name); }
t('finds the closing date after the usual cues, in the usual formats', function () {
  assert.strictEqual(P.closingDate('Interested applicants should apply on or before 19th December 2026 via email.'), '2026-12-19');
  assert.strictEqual(P.closingDate('Closing date: 05/01/2027'), '2027-01-05');
  assert.strictEqual(P.closingDate('DEADLINE: January 9, 2027'), '2027-01-09');
  assert.strictEqual(P.closingDate('Applications should be received by 3rd of February 2027.'), '2027-02-03');
  assert.strictEqual(P.closingDate('not later than Friday, 15 January 2027 at 5pm'), '2027-01-15');
});
t('never guesses a closing date from any other date', function () {
  assert.strictEqual(P.closingDate('Posted on 1 December 2026. Start date 5 January 2027.'), '');
});
t('turns the text into escaped paragraphs, bullets and page numbers removed', function () {
  var b = P.bodyFrom('STUDENT ATTACHMENT - ICT\n\nRequirements:\n• Student in <ICT>\n- Three months\n\nPage 1 of 2');
  assert.strictEqual(b, '<p>STUDENT ATTACHMENT - ICT</p>\n<p>Requirements:</p>\n<p>Student in &lt;ICT&gt;</p>\n<p>Three months</p>');
});
console.log('%d tests passed', tests);
