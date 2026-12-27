/*
 * Jobs board stats: tells our own server (api.thetechhut.co/jobs/hit) that a
 * jobs page was viewed, an Apply button was pressed, or a search or filter was
 * used, so the admin dashboard can show what people look for. No cookies and
 * nothing is stored in the browser. Skipped when the browser asks not to be
 * tracked (Global Privacy Control or Do Not Track). See worker/src/jobstats.js.
 *
 *   <script src="/assets/js/jobs-stats.js" data-page="board|role|hub"
 *           data-role="<slug>" data-co="<company>" data-title="<title>" defer></script>
 *   Apply links: <a data-apply data-role=".." data-co=".." data-title="..">
 *   From page code: TTHJobStats.search(words, { region, level, cat, type, days })
 *   TTHJobStats.step(name)  one step from the two questions in "For you" to an account (STEPS in worker/src/jobstats.js).
 *   A role opened from someone's matches has #match in its address, so Apply there also counts as 'match-apply'.
 *   A partner's board adds data-board="gmc" (GOMYCODE): its numbers are kept apart
 *   from ours, and TTHJobStats.hired(form) sends its "I got the job" form.
 */
(function () {
  var API = 'https://api.thetechhut.co/jobs/hit';
  var me = document.currentScript;
  var board = me && me.dataset.board || '';
  var off = navigator.globalPrivacyControl === true || navigator.doNotTrack === '1' || window.doNotTrack === '1' ||
    navigator.webdriver || !/(^|\.)thetechhut\.co$/.test(location.hostname);

  function send(o) {
    if (off) return;
    if (board) o.b = board;
    try {
      var body = JSON.stringify(o);
      if (navigator.sendBeacon && navigator.sendBeacon(API, new Blob([body], { type: 'text/plain' }))) return;
      fetch(API, { method: 'POST', body: body, keepalive: true, mode: 'cors', credentials: 'omit', headers: { 'Content-Type': 'text/plain' } }).catch(function () {});
    } catch (e) {}
  }
  function role(d) { return d && (d.co || d.title) ? { s: d.role || '', c: d.co || '', n: d.title || '' } : undefined; }

  function view(page, r) {
    var p = new URLSearchParams(location.search), src;
    if (p.get('utm_source')) src = { s: p.get('utm_source'), m: p.get('utm_medium') || '', c: p.get('utm_campaign') || '' };
    var ref = '';
    try { ref = document.referrer ? new URL(document.referrer).hostname : ''; } catch (e) {}
    send({ t: 'view', p: page, r: r, src: src, ref: ref });
  }
  function apply(r) { send({ t: 'apply', r: r }); }

  var sent = {}, matched = {};
  function step(name) { if (!sent[name]) { sent[name] = 1; send({ t: 'step', s: name }); } }
  function match(id) { matched[id] = 1; }      // a match read on the board itself, without a page of its own

  // Searches are sent once typing stops, and only when something changed.
  var timer = null, last = '';
  function search(q, f) {
    clearTimeout(timer);
    timer = setTimeout(function () {
      f = f || {};
      var words = String(q || '').trim().replace(/\s+/g, ' ').slice(0, 60);
      var clean = {};
      Object.keys(f).forEach(function (k) { if (f[k] && f[k] !== '0' && f[k] !== 0) clean[k] = String(f[k]); });
      if (words.length < 2 && !Object.keys(clean).length) return;
      var sig = words.toLowerCase() + '|' + JSON.stringify(clean);
      if (sig === last) return;
      last = sig;
      send({ t: 'search', q: words, f: clean });
    }, 1500);
  }

  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[data-apply]');
    if (!a) return;
    apply(role(a.dataset));
    if (location.hash === '#match' || matched[a.dataset.id]) step('match-apply');
  }, true);

  // The "I got the job" form is sent whatever the privacy settings: the person chose to send it.
  function hired(form) {
    form.b = board;
    return fetch(API.replace(/hit$/, 'hired'), { method: 'POST', mode: 'cors', credentials: 'omit',
      headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(form) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { j._ok = r.ok; return j; }); });
  }

  window.TTHJobStats = { view: view, apply: apply, search: search, step: step, match: match, hired: hired };
  if (me && me.dataset.page) view(me.dataset.page, me.dataset.page === 'role' ? role(me.dataset) : undefined);
})();
