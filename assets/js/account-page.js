/* /account/: what a member wants, has saved and can take away. Needs account.js, match.js and jobs-feeds.js. */
(function () {
  var A = null, M = window.TTHMatch, F = window.TTHFeeds, board = null, filled = false;
  var $ = function (id) { return document.getElementById(id); };
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function status(id, text, bad) { $(id).textContent = text; $(id).className = 'status' + (bad ? ' bad' : ''); }
  function checked(f, name) { return [].filter.call(f.elements[name], function (x) { return x.checked; }).map(function (x) { return x.value; }); }
  function tick(f, name, values) { [].forEach.call(f.elements[name], function (x) { x.checked = values.indexOf(x.value) >= 0; }); }

  function draw() {
    var me = A.me(), on = A.signedIn();
    $('out').hidden = $('outBody').hidden = on; $('in').hidden = !on; $('inBody').hidden = !me;
    if (!me) { filled = false; if (on) $('hello').textContent = 'Opening your account…'; return; }
    $('hello').textContent = 'Welcome, ' + me.user.name + '.';
    $('who').textContent = me.profile.cats.length || me.profile.skills.length || me.profile.regions.length || me.profile.level ? 'Your matches update every time the jobs board does.' : 'Start with the roles you want. It takes under a minute.';
    $('email').textContent = 'You sign in with ' + me.user.email + '.';
    var old = A.oldArcade(); $('oldArcade').hidden = !old;
    if (old) $('oldArcade').querySelector('p').textContent = 'This browser has play time saved as “' + old.name + '”.' + (me.profile.nick ? '' : ' Adding it puts you on the leaderboard with that name.');
    if (!filled) {                       // once: never overwrite what someone is typing
      filled = true;
      var p = me.profile, f = $('jobForm');
      tick(f, 'cats', p.cats); tick(f, 'regions', p.regions); tick(f, 'level', [p.level]); f.skills.value = p.skills.join(', '); f.alert.checked = p.alert;
      tick($('gameForm'), 'likes', p.likes); $('nick').value = p.nick; $('name').value = me.user.name;
      if (/^#(jobs|saved|games|prompts|details)$/.test(location.hash)) setTimeout(function () { $(location.hash.slice(1)).scrollIntoView(); }, 80);
    }
    drawSaved(me); drawMatches(me);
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
    var ul = $('savedList'); ul.innerHTML = '';
    $('savedNote').textContent = me.saved.length ? 'Roles close without warning, so apply early.' : 'Nothing saved yet. Press Save on any role on the jobs board.';
    var open = board && board.reduce(function (o, j) { o[String(j.id)] = 1; return o; }, {});
    me.saved.forEach(function (j) { var li = row(j, null, true); if (open && !open[j.id]) li.firstChild.appendChild(el('span', 'fitwhy', 'No longer on our board. It may have closed.')); ul.appendChild(li); });
  }
  function drawMatches(me) {
    var ul = $('matchList'); ul.innerHTML = ''; $('matchMore').hidden = true;
    if (!M.wants(me.profile)) { $('matchNote').textContent = 'Save your choices above and the roles that fit appear here.'; return; }
    if (!board) { $('matchNote').textContent = 'Reading the jobs board…'; return; }
    var fits = M.jobs(me.profile, board);
    $('matchNote').textContent = fits.length ? fits.length + (fits.length === 1 ? ' open role fits' : ' open roles fit') + ' what you asked for.' : 'No open role fits all of that today. Try fewer choices, or turn on the email and we will tell you when one appears.';
    fits.slice(0, 5).forEach(function (m) { ul.appendChild(row(m.job, m.why)); });
    $('matchMore').hidden = fits.length <= 5;
  }
  function form(id, msg, build, done) {
    $(id).addEventListener('submit', function (e) {
      e.preventDefault(); var f = e.target, b = f.querySelector('[type=submit]');
      b.disabled = true; status(msg, 'Saving…');
      A.save(build(f)).then(function (me) { b.disabled = false; status(msg, done(me)); }, function (x) { b.disabled = false; status(msg, x.message, true); });
    });
  }
  function start() {
    A = window.TTHAccount;
    document.querySelector('[data-signin]').addEventListener('click', function () { A.open({ next: '/account/' }); });
    form('jobForm', 'jobMsg', function (f) { return { profile: { cats: checked(f, 'cats'), regions: checked(f, 'regions'), level: f.elements.level.value, skills: f.skills.value.split(','), alert: f.alert.checked } }; },
      function (me) { $('skills').value = me.profile.skills.join(', '); return me.profile.alert && !M.wants(me.profile) ? 'Saved. Pick at least one field, place or skill so we know what to email you.' : 'Saved. Your matches are below.'; });
    form('gameForm', 'gameMsg', function (f) { return { profile: { nick: f.nick.value.replace(/\s+/g, ' ').trim(), likes: checked(f, 'likes') } }; },
      function (me) { return me.profile.nick ? 'Saved. You are on the leaderboard as ' + me.profile.nick + '.' : 'Saved. You are not on the leaderboard.'; });
    form('nameForm', 'nameMsg', function (f) { return { name: f.elements.name.value }; }, function () { return 'Saved.'; });
    $('bring').onclick = function () { var b = this; b.disabled = true; A.bringArcade().then(function (me) { b.disabled = false; $('nick').value = me.profile.nick; status('gameMsg', 'Done. Your play time is on your account.'); }, function (x) { b.disabled = false; status('gameMsg', x.message, true); }); };
    $('signOut').onclick = function () { A.signOut(); window.scrollTo(0, 0); };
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
      A.close().then(function () { $('closeDlg').close(); window.scrollTo(0, 0); A.note('Your account and its data are deleted.'); }, function (x) { $('closeMsg').textContent = x.message; });
    });
    document.addEventListener('tth:account', draw); draw();
    fetch('/data/jobs-board.json').then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
      board = ((d && d.jobs) || []).map(function (j) { j.cats = j.cats || []; j.stage = F.stageOf(j.title, j.level); return j; }); draw();
    }).catch(function () { board = []; $('matchNote').textContent = 'Could not read the jobs board. Reload to try again.'; });
  }
  if (window.TTHAccount) start(); else document.addEventListener('tth:account', start, { once: true });
})();
