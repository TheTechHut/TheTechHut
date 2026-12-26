/* "Open right now" on the home page, for the visitor's own country. The page itself carries roles from
 * across the board; data/home-roles.json (scripts/build_home.js, every deploy) has each country's. Needs places.js. */
(function () {
  'use strict';
  var P = window.TTHPlaces, ul = document.querySelector('.lp-roles'), note = document.getElementById('jobs-note'), data = null;
  if (!P || !ul || !note) return;
  var first = ul.innerHTML, said = note.textContent, all = [].map.call(document.querySelectorAll('[data-roles]'), function (e) { return [e, e.textContent]; });
  function add(parent, tag, text) { var e = document.createElement(tag); e.textContent = text; parent.appendChild(e); return e; }
  function draw() {
    var c = P.here(), d = data && data.by[c], roles = d ? d.jobs : data && c ? data.any : null, n = d ? d.n : 0;
    if (!roles || roles.length < 3) { ul.innerHTML = first; note.textContent = said; all.forEach(function (x) { x[0].textContent = x[1]; }); return; }
    ul.innerHTML = '';
    roles.forEach(function (j) {
      var li = document.createElement('li'), a = add(li, 'a', ''); a.href = '/jobs/role/' + encodeURIComponent(j.p) + '/';
      add(a, 'b', j.t); add(a, 'span', j.c); add(a, 'small', j.l + ' \u00b7 ' + j.d); ul.appendChild(li);
    });
    note.textContent = (n ? (n === 1 ? '1 role' : n + ' roles') + ' in ' + P.from(c) + ' and ' : 'Nothing is open in ' + P.from(c) + ' itself today, but there are ') + data.anywhere + ' remote or open across Africa that you can take from there.';
    all.forEach(function (x) { x[0].textContent = 'See all ' + (n + data.anywhere) + ' for ' + P.from(c); });
  }
  document.addEventListener('tth:place', draw);
  fetch('/data/home-roles.json').then(function (r) { return r.ok ? r.json() : null; }).then(function (d) { if (d && d.by && d.any) { data = d; draw(); } }).catch(function () { /* the roles in the page stay */ });
})();
