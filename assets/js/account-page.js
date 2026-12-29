/* /account/: what a member wants, has saved and can take away. Needs account.js, places.js, match.js and jobs-feeds.js. */
(function () {
  var A = null, M = window.TTHMatch, F = window.TTHFeeds, board = null, filled = false;
  var $ = function (id) { return document.getElementById(id); };
  function nameHome() { var c = $('country').value; $('homeName').textContent = c ? window.TTHPlaces.name(c) : 'In my country'; }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function status(id, text, bad) { $(id).textContent = text; $(id).className = 'status' + (bad ? ' bad' : ''); }
  function checked(f, name) { return [].filter.call(f.elements[name], function (x) { return x.checked; }).map(function (x) { return x.value; }); }
  function tick(f, name, values) { [].forEach.call(f.elements[name], function (x) { x.checked = values.indexOf(x.value) >= 0; }); }

  /* ---------- one section at a time, named in the address so Back and links work ---------- */
  var VIEWS = ['overview', 'matches', 'saved', 'applied', 'jobs', 'sell', 'mine', 'bought', 'payouts', 'games', 'emails', 'details'], S = window.TTHStudio, PER = 8, at = { match: 1, saved: 1, applied: 1, mine: 1, bought: 1, order: 1 }, extra = null;
  function show(move) {
    var v = location.hash.slice(1); if (v === 'prompts') v = 'mine'; if (VIEWS.indexOf(v) < 0) v = 'overview';      // #prompts: its name before the prompts had pages of their own
    [].forEach.call(document.querySelectorAll('[data-view]'), function (s) { s.hidden = s.getAttribute('data-view') !== v; });
    [].forEach.call(document.querySelectorAll('[data-go]'), function (x) {
      if (x.getAttribute('data-go') !== v) { x.removeAttribute('aria-current'); return; }
      x.setAttribute('aria-current', 'page');
      var strip = x.closest('ul'); if (strip.scrollWidth > strip.clientWidth) strip.scrollLeft = x.offsetLeft - (strip.clientWidth - x.offsetWidth) / 2;
    });
    if (move && (v === 'games' || v === 'overview')) load();      // play time and sales move while the page is open
    S.shown(v);
    if (move) { window.scrollTo(0, 0); $('h-' + v).focus({ preventScroll: true }); }
  }
  // A page of a list, with numbered buttons under it when there is more than one.
  function pageOf(key, list, draw) {
    var n = Math.max(1, Math.ceil(list.length / PER)), box = $(key + 'Pages');
    at[key] = Math.min(at[key], n); box.hidden = n < 2; box.innerHTML = '';
    function add(label, to, name) {
      var b = el('button', null, label); b.type = 'button'; b.setAttribute('aria-label', name || 'Page ' + to); b.disabled = to < 1 || to > n;
      if (!name && to === at[key]) b.setAttribute('aria-current', 'page');
      b.onclick = function () { at[key] = to; draw(); box.closest('.view').scrollIntoView({ block: 'start' }); $('h-' + box.closest('.view').getAttribute('data-view')).focus({ preventScroll: true }); };
      box.appendChild(b);
    }
    if (n > 1) {
      add('\u2190', at[key] - 1, 'Previous page');
      for (var i = 1, last = 0; i <= n; i++) if (i === 1 || i === n || Math.abs(i - at[key]) < 2) { if (i - last > 1) box.appendChild(el('span', null, '\u2026')); add(String(i), i); last = i; }
      add('\u2192', at[key] + 1, 'Next page');
    }
    return list.slice((at[key] - 1) * PER, at[key] * PER);
  }
  function count(id, n) { $('n-' + id).textContent = n; $('n-' + id).hidden = !n; }
  function tile(n, label, href) { var t = el(href ? 'a' : 'div'); if (href) t.href = href; t.appendChild(el('b', null, String(n))); t.appendChild(document.createTextNode(label)); return t; }
  function dur(s) { var m = Math.floor((s || 0) / 60); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + (m % 60) + ' m'; }

  function draw() {
    var me = A.me(), on = A.signedIn();
    document.body.classList.toggle('on', !!me);
    $('intro').hidden = !!me; $('out').hidden = $('outBody').hidden = on; $('in').hidden = !on; $('inBody').hidden = !me;
    if (!me) { if (filled || !on) S.gone(); filled = false; extra = null; return; }
    $('face').textContent = me.user.name.charAt(0).toUpperCase(); $('myName').textContent = me.user.name; $('myEmail').textContent = me.user.email;
    $('email').textContent = 'You sign in with ' + me.user.email + '.';
    var old = A.oldArcade(); $('oldArcade').hidden = !old;
    if (old) $('oldArcade').querySelector('p').textContent = 'This browser has play time saved as \u201c' + old.name + '\u201d.' + (me.profile.nick ? '' : ' Adding it puts you on the leaderboard with that name.');
    if (!filled) {                       // once: never overwrite what someone is typing
      filled = true;
      var p = me.profile, f = $('jobForm');
      tick(f, 'cats', p.cats); tick(f, 'regions', p.regions); tick(f, 'level', [p.level === 'entry' ? 'graduate' : p.level]);      // the two find the same roles (match.js)
      f.skills.value = p.skills.join(', '); f.alert.checked = p.alert;
      window.TTHPlaces.show(); f.country.value = p.country || window.TTHPlaces.here(); f.country.onchange = nameHome; nameHome();
      if (!M.wants(p)) tick(f, 'regions', f.country.value ? ['Home', 'Remote'] : ['Remote']);      // a start, saved only when they press the button
      tick($('gameForm'), 'likes', p.likes); $('nick').value = p.nick; $('name').value = me.user.name;
      later(); S.ready(); show();
    }
    var fits = board && M.wants(me.profile) ? M.jobs(me.profile, board) : null;
    $('mFollow').checked = me.emails ? me.emails.follow : true; $('mNews').checked = !!(me.emails && me.emails.news); $('mDaily').checked = !!me.profile.alert;
    drawSaved(me); drawApplied(me); drawMatches(me, fits); drawOverview(me, fits); drawGames(me); drawOrders();
  }
  function drawOverview(me, fits) {
    var hour = new Date().getHours(), g = extra && extra.games, pr = extra && extra.prompts, sold = pr ? pr.mine.reduce(function (n, p) { return n + (p.price > 0 ? p.sales : 0); }, 0) : 0, box = $('tiles');
    $('h-overview').textContent = (hour < 12 ? 'Good morning, ' : hour < 17 ? 'Good afternoon, ' : 'Good evening, ') + me.user.name;
    $('helloSub').textContent = me.profile.alert ? 'Your daily email of new matches is on.' : 'Here is where things stand.';
    box.innerHTML = '';
    box.appendChild(tile(fits ? fits.length : '\u2013', fits || !M.wants(me.profile) ? 'open roles that fit you' : 'reading the jobs board', M.wants(me.profile) ? '#matches' : '#jobs'));
    box.appendChild(tile(me.saved.length, me.saved.length === 1 ? 'saved job' : 'saved jobs', '#saved'));
    box.appendChild(tile(g && g.rank ? '#' + g.rank : '\u2013', g && g.rank ? 'on this month\u2019s leaderboard' : me.profile.nick ? 'no games played this month' : 'not on the leaderboard yet', '#games'));
    box.appendChild(tile(pr ? (pr.mine.length ? sold : pr.bought.length + ((extra && extra.orders) || []).length) : '\u2013', pr && pr.mine.length ? (sold === 1 ? 'prompt sold' : 'prompts sold') : 'things bought', pr && pr.mine.length ? '#mine' : '#bought'));
    var todo = [[!M.wants(me.profile), 'jobs', 'Choose the roles you want'], [M.wants(me.profile) && !me.profile.alert, 'jobs', 'Get new matches by email'], [!me.saved.length, 'matches', 'Save a role to come back to'], [!me.profile.nick, 'games', 'Pick a leaderboard name'], [pr && !pr.mine.length, 'sell', 'Share a prompt you rely on']].filter(function (x) { return x[0]; });
    $('setup').hidden = !todo.length; $('todo').innerHTML = '';
    todo.forEach(function (x) { var li = el('li'), a = el('a', null, x[2]); a.href = '#' + x[1]; li.appendChild(a); $('todo').appendChild(li); });
    var ul = $('topList'); ul.innerHTML = '';
    $('topNote').textContent = !M.wants(me.profile) ? 'Tell us the roles you want and the best ones appear here.' : !board ? 'Reading the jobs board\u2026' : fits.length ? '' : 'No open role fits your choices today.';
    (fits || []).slice(0, 4).forEach(function (m) { ul.appendChild(row(m.job, m.why)); }); $('topAll').hidden = !fits || fits.length <= 4;
  }
  /* What they bought from the shop. The links come fresh from the server each time, so an old one never lingers. */
  function drawOrders() {
    var list = (extra && extra.orders) || [], ul = $('orderList'); ul.innerHTML = ''; $('orderPanel').hidden = !list.length;
    pageOf('order', list, drawOrders).forEach(function (o) {
      var li = el('li'), d = el('div'), acts = el('div', 'ps-acts'); d.appendChild(el('b', null, o.name));
      d.appendChild(el('small', null, 'Bought ' + new Date(o.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) + ' \u00b7 Reference ' + o.ref));
      if (o.renew) d.appendChild(el('span', 'fitwhy', 'The time you paid for has ended.'));
      (o.links || []).concat(o.renew ? [{ label: 'Join again', url: o.renew }] : []).forEach(function (x, i) {
        var a = el('a', i ? 'btn ghost' : 'btn buy', x.label); a.href = x.url; a.setAttribute('aria-label', x.label + ': ' + o.name);
        if (/^https:/.test(x.url)) { a.target = '_blank'; a.rel = 'noopener noreferrer'; } acts.appendChild(a);
      });
      li.appendChild(d); li.appendChild(acts); ul.appendChild(li);
    });
    S.bought();                          // the count and the empty message cover prompts and purchases together
  }
  function drawGames(me) {
    var g = extra && extra.games, box = $('gameTiles'); box.innerHTML = '';
    if (!g) return;
    [[g.rank ? '#' + g.rank : '\u2013', 'rank this month'], [dur(g.secs), 'played this month'], [g.all.rank ? '#' + g.all.rank : '\u2013', 'rank of all time'], [dur(g.best), 'longest sitting this month']].forEach(function (x) { box.appendChild(tile(x[0], x[1])); });
  }
  function row(j, why, remove) {
    var li = el('li'), d = el('div'), a = el('a', null, j.title);
    a.href = j.page ? '/jobs/role/' + encodeURIComponent(j.page) + '/' : j.url || '/jobs/'; if (!j.page) { a.target = '_blank'; a.rel = 'noopener'; }
    d.appendChild(a); d.appendChild(el('small', null, [j.company, j.location].filter(Boolean).join(' · ')));
    if (why && why.length) d.appendChild(el('span', 'fitwhy', 'Matches: ' + why.slice(0, 4).join(', ')));
    li.appendChild(d);
    var on = A.isSaved(j.id), b = el('button', 'jsave', remove ? 'Remove' : on ? 'Saved' : 'Save'); b.type = 'button';
    if (!remove) b.setAttribute('aria-pressed', String(on));
    b.setAttribute('aria-label', (remove ? 'Remove ' : on ? 'Saved: ' : 'Save ') + j.title);
    b.onclick = function () { b.disabled = true; A.job(slim(j), !(remove || on)).catch(function (e) { b.disabled = false; A.note(e.message, true); }); };
    li.appendChild(b); return li;
  }
  function slim(j) { return { id: String(j.id), title: j.title, company: j.company, location: j.location, url: j.url, page: j.page }; }
  function drawSaved(me) {
    var ul = $('savedList'); ul.innerHTML = ''; count('saved', me.saved.length);
    $('savedNote').textContent = me.saved.length ? 'Roles close without warning, so apply early.' : 'Nothing saved yet. Press Save on any role on the jobs board.';
    ul.closest('.panel').hidden = !me.saved.length;
    var open = board && board.length ? board.reduce(function (o, j) { o[String(j.id)] = 1; return o; }, {}) : null;
    pageOf('saved', me.saved, function () { drawSaved(A.me()); }).forEach(function (j) { var li = row(j, null, true); if (open && !open[j.id]) li.firstChild.appendChild(el('span', 'fitwhy', 'No longer on our board. It may have closed.')); ul.appendChild(li); });
  }
  var SAID = [['', 'Waiting to hear'], ['interview', 'I have an interview'], ['offer', 'I got it'], ['none', 'No reply'], ['skip', 'I did not apply']];
  function drawApplied(me) {
    var list = me.applied || [], ul = $('appliedList'); ul.innerHTML = '';
    count('applied', list.filter(function (x) { return !x.status; }).length);
    $('appliedNote').textContent = list.length ? 'Roles you pressed Apply on while signed in. Only you see this.' : 'Nothing here yet. Press Apply on a role while you are signed in and it is added for you.';
    ul.closest('.panel').hidden = !list.length;
    pageOf('applied', list, function () { drawApplied(A.me()); }).forEach(function (j) {
      var li = row(j, null, true), old = li.querySelector('.jsave'), sel = el('select', 'said'), x = el('button', 'jsave', 'Remove');
      li.firstChild.appendChild(el('small', null, 'Applied ' + new Date(j.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })));
      SAID.forEach(function (s) { var o = el('option', null, s[1]); o.value = s[0]; sel.appendChild(o); }); sel.value = j.status || ''; sel.setAttribute('aria-label', 'How it went: ' + j.title);
      function set(v, node) { node.disabled = true; A.applied(j.id, v).catch(function (e) { node.disabled = false; A.note(e.message, true); }); }
      sel.onchange = function () { set(sel.value, sel); if (sel.value === 'offer') A.note('Hongera! Would you tell others how you did it?', false, 'Tell my story', function () { location.href = '/stories/'; }); };
      x.type = 'button'; x.setAttribute('aria-label', 'Remove ' + j.title); x.onclick = function () { set('gone', x); };
      old.remove(); var box = el('div', 'saidbox'); box.appendChild(sel); box.appendChild(x); li.appendChild(box); ul.appendChild(li);
    });
  }
  function drawMatches(me, fits) {
    var ul = $('matchList'); ul.innerHTML = ''; count('matches', fits ? fits.length : 0);
    ul.closest('.panel').hidden = !fits || !fits.length;
    var note = $('matchNote'); note.textContent = !M.wants(me.profile) ? 'Tell us what you want first. ' : !board ? 'Reading the jobs board\u2026' : fits.length ? 'Best matches first. ' : 'No open role fits all of that today. Try fewer choices. ';
    if (board || !M.wants(me.profile)) { var a = el('a', null, M.wants(me.profile) ? 'Change my choices' : 'Choose my roles'); a.href = '#jobs'; note.appendChild(a); }
    pageOf('match', fits || [], function () { drawMatches(A.me(), fits); }).forEach(function (m) { ul.appendChild(row(m.job, m.why)); });
  }
  function form(id, msg, build, done) {
    $(id).addEventListener('submit', function (e) {
      e.preventDefault(); var f = e.target, b = f.querySelector('[type=submit]');
      b.disabled = true; status(msg, 'Saving…');
      A.save(build(f)).then(function (me) { b.disabled = false; status(msg, done(me)); }, function (x) { b.disabled = false; status(msg, x.message, true); });
    });
  }
  /* Someone who pressed "Sell your prompt" before signing in goes on to it afterwards, also when the emailed link opens in
     another tab. Set by prompts/index.html and below; good for an hour. */
  var GOTO = 'tthGoTo';
  function later() {
    var g = null; try { g = JSON.parse(localStorage.getItem(GOTO) || 'null'); localStorage.removeItem(GOTO); } catch (e) {}
    if (g && Date.now() - g.t < 36e5 && VIEWS.indexOf(g.v) >= 0 && !location.hash) history.replaceState(null, '', '#' + g.v);
  }
  function askFor() {
    var v = location.hash.slice(1); if (A.signedIn() || ['sell', 'mine', 'bought', 'payouts'].indexOf(v) < 0) return;
    try { localStorage.setItem(GOTO, JSON.stringify({ t: Date.now(), v: v })); } catch (e) {}
    history.replaceState(null, '', location.pathname + location.search);
    A.open({ next: v === 'bought' ? '/account/#bought' : '/account/', why: v === 'sell' ? 'Sign in to post your prompt. It takes one email and one click.' : v === 'bought' ? 'Sign in to see what you bought. Use the email address you paid with.' : 'Sign in to see your prompts.' });
  }
  function load() { if (A.signedIn()) A.dashboard().then(function (x) { extra = x; draw(); }).catch(function () {}); }
  function start() {
    A = window.TTHAccount;
    document.querySelector('[data-signin]').addEventListener('click', function () { A.open({ next: '/account/' }); });
    form('jobForm', 'jobMsg', function (f) { if (f.country.value) window.TTHPlaces.set(f.country.value); return { profile: { country: f.country.value, cats: checked(f, 'cats'), regions: checked(f, 'regions'), level: f.elements.level.value, skills: f.skills.value.split(','), alert: f.alert.checked } }; },
      function (me) { at.match = 1; draw(); $('skills').value = me.profile.skills.join(', '); return me.profile.alert && !M.wants(me.profile) ? 'Saved. Pick at least one field, place or skill so we know what to email you.' : 'Saved. ' + (board ? M.jobs(me.profile, board).length : 'Your') + ' open roles fit.'; });
    form('gameForm', 'gameMsg', function (f) { return { profile: { nick: f.nick.value.replace(/\s+/g, ' ').trim(), likes: checked(f, 'likes') } }; },
      function (me) { load(); return me.profile.nick ? 'Saved. You are on the leaderboard as ' + me.profile.nick + '.' : 'Saved. You are not on the leaderboard.'; });
    form('nameForm', 'nameMsg', function (f) { return { name: f.elements.name.value }; }, function () { return 'Saved.'; });
    $('bring').onclick = function () { var b = this; b.disabled = true; A.bringArcade().then(function (me) { b.disabled = false; $('nick').value = me.profile.nick; load(); status('gameMsg', 'Done. Your play time is on your account.'); }, function (x) { b.disabled = false; status('gameMsg', x.message, true); }); };
    function mailSwitch(id, save, done) {
      $(id).addEventListener('change', function () {
        var box = this, on = box.checked; box.disabled = true; status('mailMsg', 'Saving\u2026');
        save(on).then(function (me) { box.disabled = false; draw(); status('mailMsg', done(on, me)); }, function (x) { box.disabled = false; box.checked = !on; status('mailMsg', x.message, true); });
      });
    }
    mailSwitch('mFollow', function (on) { return A.emails({ follow: on }); }, function (on) { return on ? 'Follow-ups are on.' : 'Follow-ups are off. Tips and news are off too.'; });
    mailSwitch('mNews', function (on) { return A.emails({ news: on }); }, function (on) { return on ? 'Tips and news are on.' : 'Tips and news are off.'; });
    mailSwitch('mDaily', function (on) { return A.save({ profile: { alert: on } }); }, function (on, me) { $('jobForm').alert.checked = on; return !on ? 'The daily email is off.' : M.wants(me.profile) ? 'You will get new matches in the morning.' : 'On. Now choose your roles under Job choices, so we know what to send.'; });
    // The two newsletters are kept with our email service, so their switches wait for its answer.
    var LETTER = { mWeek: 'daily', mAll: 'jobs' };
    Object.keys(LETTER).forEach(function (id) { mailSwitch(id, function (on) { return A.letter(LETTER[id], on); }, function (on) { return on ? 'Done. It comes to the address you sign in with.' : 'Off. You will not get it again.'; }); });
    if (A.me()) A.letters().then(function (l) { if (l) Object.keys(LETTER).forEach(function (id) { $(id).checked = l[LETTER[id]]; $(id).disabled = false; }); else status('mailMsg', 'We could not check your newsletters just now. Open this page again in a minute.', true); }).catch(function () {});
    function out() { S.wipe(); A.signOut(); history.replaceState(null, '', location.pathname); window.scrollTo(0, 0); }
    $('signOut').onclick = out; document.querySelector('[data-signout]').onclick = out;
    window.addEventListener('hashchange', function () { if (A.me() && !/signin=/.test(location.hash)) show(true); });
    $('download').onclick = function () {
      status('dataMsg', 'Preparing your file…');
      A.download().then(function (j) {
        var a = el('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(j, null, 2)], { type: 'application/json' })); a.download = 'my-tech-hut-data.json'; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000); status('dataMsg', 'Downloaded.');
      }, function (x) { status('dataMsg', x.message, true); });
    };
    $('closeBtn').onclick = function () { $('confirm').value = ''; $('closeMsg').textContent = ''; $('closeDlg').showModal(); };
    $('closeNo').onclick = function () { $('closeDlg').close(); };
    $('closeForm').addEventListener('submit', function (e) {
      e.preventDefault();
      if ($('confirm').value.trim() !== 'DELETE') { $('closeMsg').textContent = 'Type DELETE in capital letters.'; return; }
      A.close().then(function () { S.wipe(); $('closeDlg').close(); window.scrollTo(0, 0); history.replaceState(null, '', location.pathname); A.note('Your account and its data are deleted.'); }, function (x) { $('closeMsg').textContent = x.message; });
    });
    S.init({ A: A, el: el, status: status, tile: tile, count: count, pageOf: pageOf, orders: function () { return extra && extra.orders ? extra.orders.length : 0; } });
    document.addEventListener('tth:account', draw); draw(); load(); askFor();
    fetch('/data/jobs-board.json').then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
      board = ((d && d.jobs) || []).map(function (j) { j.cats = j.cats || []; j.stage = F.stageOf(j.title, j.level); return j; }); draw();
    }).catch(function () { board = []; draw(); $('matchNote').textContent = $('topNote').textContent = 'Could not read the jobs board. Reload to try again.'; });
  }
  if (window.TTHAccount) start(); else document.addEventListener('tth:account', start, { once: true });
})();
