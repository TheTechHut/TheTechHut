/*
 * Job adverts published only as PDFs (CMA's Careers page, for one): read the
 * advert's text so the role gets a closing date and a description.
 *
 * The PDF is fetched into memory during the jobs build and its text extracted;
 * nothing is saved or republished, and the board still links to the employer's
 * own copy. Needs the unpdf package (installed by the workflows); without it,
 * or for a scanned PDF with no text layer, the role is left as it was.
 */
'use strict';

var MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
var MAX_BYTES = 8 * 1024 * 1024;

function iso(y, m, d) {
  y = +y; m = +m; d = +d;
  if (y < 100) y += 2000;
  if (!(y >= 2020 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return '';
  return y + '-' + (m < 10 ? '0' : '') + m + '-' + (d < 10 ? '0' : '') + d;
}

// "15th December 2026", "December 15, 2026", "15/12/2026", "15.12.2026", "2026-12-15"
var DATE = '(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?([A-Za-z]{3,9})\\.?,?\\s+(\\d{4})' +
  '|([A-Za-z]{3,9})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})' +
  '|(\\d{1,2})[\\/.-](\\d{1,2})[\\/.-](\\d{4})' +
  '|(\\d{4})-(\\d{2})-(\\d{2})';
function dateFrom(m, at) {
  if (m[at + 1]) { var mo = MONTHS[m[at + 2].slice(0, 3).toLowerCase()]; return mo ? iso(m[at + 3], mo, m[at + 1]) : ''; }
  if (m[at + 4]) { var mo2 = MONTHS[m[at + 4].slice(0, 3).toLowerCase()]; return mo2 ? iso(m[at + 6], mo2, m[at + 5]) : ''; }
  if (m[at + 7]) return iso(m[at + 9], m[at + 8], m[at + 7]);   // day/month/year, as Kenyan adverts write it
  if (m[at + 10]) return iso(m[at + 10], m[at + 11], m[at + 12]);
  return '';
}

// The closing date: a date shortly after "closing date", "deadline", "on or before",
// "not later than" or "applications close". With none of those, no date is guessed.
var CUE = /(closing\s+date|deadline|on\s+or\s+before|not\s+later\s+than|no\s+later\s+than|applications?\s+(?:should\s+be\s+received\s+by|close[sd]?|must\s+reach))/gi;
function closingDate(text) {
  var t = String(text || '').replace(/\s+/g, ' '), m;
  CUE.lastIndex = 0;
  while ((m = CUE.exec(t))) {
    var win = t.slice(m.index, m.index + 160);
    var d = new RegExp(DATE).exec(win);
    if (d) { var day = dateFrom(d, 0); if (day) return day; }
  }
  return '';
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
}
// Plain paragraphs from the PDF's text: lines joined, blank lines and bullets kept as breaks.
function bodyFrom(text) {
  var paras = String(text || '').replace(/\r/g, '').split(/\n\s*\n+/).map(function (p) {
    return p.split('\n').map(function (l) { return l.trim(); }).filter(Boolean)
      .join('\n').replace(/\n(?=[•\-–▪●*]\s|\d+[.)]\s|[a-z][.)]\s)/g, '\u0000').replace(/\n/g, ' ').split('\u0000');
  });
  var out = [];
  [].concat.apply([], paras).forEach(function (p) {
    p = p.replace(/^(?:[•▪●*]|[-–](?=\s))\s*/, '').replace(/\s+/g, ' ').replace(/\s*\bpage \d+( of \d+)?$/i, '').trim();
    if (p.length > 1 && !/^page \d+( of \d+)?$/i.test(p)) out.push('<p>' + esc(p) + '</p>');
  });
  return out.join('\n');
}

// The PDF's text with its line breaks: a new line wherever the text moves down the page.
async function pdfText(buf) {
  var u;
  try { u = await import('unpdf'); } catch (e) { return null; }
  var doc = await u.getDocumentProxy(new Uint8Array(buf));
  var out = [];
  for (var n = 1; n <= Math.min(doc.numPages, 6); n++) {
    var page = await doc.getPage(n), tc = await page.getTextContent(), lines = [], cur = null;
    tc.items.forEach(function (it) {             // text items on the same height make one line
      var y = it.transform ? Math.round(it.transform[5]) : (cur ? cur.y : 0);
      if (!cur || y !== cur.y) { cur = { y: y, t: '' }; lines.push(cur); }
      cur.t += it.str;
    });
    lines = lines.filter(function (l) { return l.t.trim(); });
    var gaps = [];
    for (var k = 1; k < lines.length; k++) { var g = Math.abs(lines[k - 1].y - lines[k].y); if (g) gaps.push(g); }
    var step = gaps.length ? Math.min.apply(null, gaps) : 0;   // the usual line spacing
    lines.forEach(function (l, k) {
      if (k && step && Math.abs(lines[k - 1].y - l.y) > step * 1.5) out.push('');   // more space: a new paragraph
      out.push(l.t.trim());
    });
    out.push('');
  }
  return out.join('\n');
}
async function hasReader() { try { await import('unpdf'); return true; } catch (e) { return false; } }

// jobs: board rows; any whose link is a PDF is read. today: YYYY-MM-DD.
// Returns { read, closed: [ids] }; sets j.body, j.excerpt and j.deadline in place.
async function addPdfDetails(jobs, today, ua) {
  var todo = jobs.filter(function (j) { return /\.pdf(?:$|[?#])/i.test(j.url || ''); });
  var read = 0, closed = [];
  if (!todo.length) return { read: 0, closed: closed };
  if (!(await hasReader())) { console.log('PDF adverts: unpdf is not installed, %d left as they are', todo.length); return { read: 0, closed: closed }; }
  for (var i = 0; i < todo.length; i++) {
    var j = todo[i];
    try {
      var r = await fetch(j.url, { headers: { 'User-Agent': ua, Accept: 'application/pdf' }, signal: AbortSignal.timeout(20000) });
      if (!r.ok) continue;
      var buf = Buffer.from(await r.arrayBuffer());
      if (buf.length > MAX_BYTES || buf.slice(0, 4).toString() !== '%PDF') continue;
      var text = (await pdfText(buf)) || '';
      if (text.replace(/\s/g, '').length < 40) continue;          // a scanned page: no text layer
      read++;
      var closes = closingDate(text);
      if (closes) {
        j.deadline = closes;
        if (closes < today) { closed.push(j.id); continue; }
      }
      j.body = bodyFrom(text);
      j.excerpt = (closes ? 'Applications close ' + new Date(closes + 'T12:00:00Z').toLocaleDateString('en-GB',
        { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) + '. ' : '') +
        String(text).replace(/\s+/g, ' ').trim().slice(0, 160);
    } catch (e) { /* keep the role as it was */ }
  }
  console.log('PDF adverts read: %d of %d (%d closed)', read, todo.length, closed.length);
  return { read: read, closed: closed };
}

module.exports = { addPdfDetails: addPdfDetails, closingDate: closingDate, bodyFrom: bodyFrom };
