/* One Tech Hut account, in the browser. Loaded on every page with the site header (motion.js).
 *
 *   TTHAccount.me()            { user, profile, saved } or null. Drawn from this browser first, then refreshed.
 *   TTHAccount.open({ why, next, title, from, alert })   the sign-in window: Google, or a link by email. from: the button, for the counts
 *   TTHAccount.guest()  .choose(profile)  .keepJob(job, on)    what someone picks and saves before they sign in. Kept in this
 *                              browser for 30 days, and moved into the account when they do
 *   TTHAccount.letters()  .letter('daily' | 'jobs' | 'cv-pack', on, { role, country })    our newsletters, without typing an address
 *   TTHAccount.save({ profile, name })  .job(job, on)  .isSaved(id)  .applied(id, status)  .emails({ follow, news })  .bringArcade()  .signOut()
 *   <a data-apply data-id data-title data-co data-loc data-page>   a job's Apply link: remembered for members (not hackathons, which have no data-id)
 *   document 'tth:account'     fires whenever the member or their choices change
 *   <a href="/account/" data-join="why" data-next="/account/#jobs">   opens the sign-in window; without this script it is a link
 *   data-guests                 on anything only for people who have not signed in (html.member hides it)
 *
 * The session is the prompt marketplace's (localStorage tthMarketSession), so its members are
 * already signed in here. The copy of the profile kept in this browser (tthAccount) is removed on
 * sign-out. Server side: worker/src/account.js.
 */
(function () {
  if (window.TTHAccount) return;
  var API = 'https://api.thetechhut.co/account/', KEY = 'tthMarketSession', COPY = 'tthAccount', ARCADE = 'tthArcadePlayer';
  var GOOGLE = '789355539846-91igvf3r339pv2k7acvvj0au6r4gtfc4.apps.googleusercontent.com';   // the same id as wrangler.toml
  var FRESH = 5 * 60 * 1000;
  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function set(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} }
  function parse(s) { try { return JSON.parse(s || 'null'); } catch (e) { return null; } }
  var copy = parse(get(COPY)), me = get(KEY) && copy && copy.me ? copy.me : null;

  function post(path, body) {
    return fetch(API + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (r.status === 401 && j.error === 'signin') { forget(); throw new Error('Your sign-in has ended. Sign in again.'); }
        if (!r.ok) { var e = new Error(j.error && j.error !== 'not found' ? j.error : 'That did not work. Try again in a minute.'); e.status = r.status; e.field = j.field; e.emailDown = !!j.emailDown; throw e; }
        return j;
      });
    }, function () { throw new Error('Could not reach the server. Check your connection.'); });
  }
  function step(name) { try { window.TTHJobStats.step(name); } catch (e) {} }      // counted on the jobs pages only (jobs-stats.js)
  function authed(path, body) { body = body || {}; body.session = get(KEY); return post(path, body); }
  function tell() { drawNav(); document.dispatchEvent(new CustomEvent('tth:account', { detail: me })); }
  function keep(j) {
    me = { user: j.user, profile: j.profile, saved: j.saved, applied: j.applied || [], emails: j.emails || { follow: true, news: false }, arcade: j.arcade,
      letters: j.letters || (me && me.user && j.user && me.user.email === j.user.email ? me.letters : undefined) };
    set(COPY, JSON.stringify({ t: Date.now(), me: me }));
    // On the leaderboard as this member. A nickname this browser had before stays until they choose to bring it along.
    var p = parse(get(ARCADE));
    if (me.arcade && (!p || p.kind === 'account')) set(ARCADE, JSON.stringify({ pid: me.arcade.pid, sig: me.arcade.sig, name: me.arcade.name, kind: 'account' }));
    if (!me.arcade && p && p.kind === 'account') set(ARCADE, null);
    tell(); return me;
  }
  function forget() {
    set(KEY, null); set(COPY, null); me = null;
    var p = parse(get(ARCADE)); if (p && p.kind === 'account') set(ARCADE, null);
    tell();
  }
  function refresh() { return get(KEY) ? authed('me').then(keep) : Promise.resolve(null); }

  /* ---------- before they sign in: the roles they want and the ones they saved ---------- */
  var GUEST = 'tthGuest', GUEST_FOR = 30 * 864e5, MAX_JOBS = 20;
  function chose(p) { return !!(p && ((p.cats || []).length || (p.skills || []).length || (p.regions || []).length || p.level)); }
  function guest() { var g = parse(get(GUEST)); return g && Date.now() - g.t < GUEST_FOR ? g : { jobs: [] }; }
  function setGuest(g) { g.t = Date.now(); set(GUEST, chose(g.profile) || g.jobs.length ? JSON.stringify(g) : null); }
  function has(list, id) { return (list || []).some(function (x) { return x.id === String(id); }); }
  // Sent with a request for an emailed link, which often opens in another browser. Roles go as ids only.
  function bundle() {
    var g = guest(), o = {};
    if (chose(g.profile)) { o.profile = g.profile; if (opts.alert) o.alert = true; }
    if (g.jobs.length) o.jobs = g.jobs.map(function (j) { return j.id; });
    return o.profile || o.jobs ? o : undefined;
  }
  // Signed in, in the browser they started in: move it all into the account. Never over choices the account already has.
  function settle() {
    var g = guest(), did = {}; if (!me || !(chose(g.profile) || g.jobs.length)) return Promise.resolve(did);
    var p = Promise.resolve(), had = me.profile;
    if (chose(g.profile) && !chose(had)) p = authed('save', { profile: { cats: g.profile.cats, regions: g.profile.regions, country: g.profile.country, level: g.profile.level || '' } }).then(function (j) { keep(j); did.choices = true; });
    else if (chose(g.profile) && had.cats.join() + had.regions.join() !== g.profile.cats.join() + g.profile.regions.join()) { did.had = true; did.noAlert = !!g.alert && !had.alert; }
    if (g.alert && chose(g.profile)) p = p.then(function () { if (did.had || me.profile.alert) return; return authed('save', { profile: { alert: true } }).then(function (j) { keep(j); did.alert = true; }); });
    g.jobs.slice().reverse().forEach(function (job) {
      p = p.then(function () { if (has(me.saved, job.id)) return; return authed('job', { job: job, on: true }).then(function (j) { me.saved = j.saved; keep(me); did.jobs = (did.jobs || 0) + 1; did.title = job.title; },
        function (x) { if (!/^Could not save/.test(x.message)) throw x; }); });
    });
    return p.then(function () { set(GUEST, null); return did; });
  }

  /* ---------- the button in the header ---------- */
  function initial() { return ((me && me.user && me.user.name) || 'M').charAt(0).toUpperCase(); }
  var PERSON = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c.6-4.300 3.700-6.500 8-6.500s7.400 2.200 8 6.500"/></svg>';
  function drawNav() {
    var bar = document.querySelector('.masthead.hut-ready .masthead-main'), menu = document.getElementById('hut-destinations');
    if (!bar) return;
    var on = !!get(KEY); document.documentElement.classList.toggle('member', on);
    var a = bar.querySelector('.hut-user');
    if (!a) {
      a = document.createElement('a'); a.className = 'hut-user';
      var s = bar.querySelector('.hut-search'); if (s) s.after(a); else bar.appendChild(a);
      a.addEventListener('click', press);
    }
    a.href = '/account/'; a.innerHTML = on ? '<b aria-hidden="true">' + (me ? '' : PERSON) + '</b>' : PERSON + '<span>Sign in</span>';
    if (on && me) a.querySelector('b').textContent = initial();
    a.classList.toggle('on', on); a.setAttribute('aria-label', on ? 'My account' + (me ? ', signed in as ' + me.user.name : '') : 'Sign in');
    if (location.pathname === '/account/') a.setAttribute('aria-current', 'page');
    if (menu) {
      var m = menu.querySelector('.hut-user-link');
      if (!m) { m = document.createElement('a'); m.className = 'hut-user-link'; m.addEventListener('click', press); }
      if (menu.firstChild !== m) menu.insertBefore(m, menu.firstChild);
      m.href = '/account/'; m.textContent = on ? 'My account' : 'Sign in or join';
    }
  }
  function press(e) {
    if (get(KEY) || location.pathname === '/account/' || e.metaKey || e.ctrlKey) return;
    e.preventDefault(); open();
  }

  /* ---------- the sign-in window ---------- */
  var dlg = null, opts = {};
  var WHY = 'Stop starting over on every visit. One free account keeps the Hut set up for you.';
  function build() {
    dlg = document.createElement('dialog'); dlg.className = 'acc-dlg'; dlg.setAttribute('aria-labelledby', 'accTitle');
    dlg.innerHTML = '<button class="acc-x" type="button" aria-label="Close">&times;</button><p class="acc-kick">Your Tech Hut account</p><h2 id="accTitle">Sign in or join</h2><p class="acc-why"></p><ul class="acc-get"><li>Jobs that fit your field, level and location</li><li>Saved roles on every device</li><li>Your name on the arcade leaderboard</li></ul>' +
      '<label class="acc-news"><input type="checkbox" id="accNews"><span>Also send me tips and news now and then</span></label>' +
      '<div class="acc-google"></div><p class="acc-paused" hidden>Email sign-in is paused while our email service is down. It comes back by itself. Already joined? Use the Google account with the same address.</p><div class="acc-or"><span>or use your email</span></div>' +
      '<form novalidate><label for="accEmail">Email</label><input id="accEmail" type="email" name="email" autocomplete="email" placeholder="you@email.com" required>' +
      '<input type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true" class="acc-hp"><button class="btn buy" type="submit">Email me a sign-in link</button></form>' +
      '<p class="acc-msg" role="status"></p><p class="acc-fine">No password. New here? This creates your account. We may email you about things you do here, like a role you saved. You can stop that in one click. <a href="/data_privacy_policy/#account">How we use your data</a>.</p>';
    document.body.appendChild(dlg);
    dlg.querySelector('.acc-x').onclick = function () { dlg.close(); };
    dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });
    var f = dlg.querySelector('form'), b = f.querySelector('button');
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var email = f.email.value.trim(), to = dest(), g = guest();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { say('Enter your email address.'); f.email.focus(); return; }
      b.disabled = true; b.textContent = 'Sending…'; say('');
      if (chose(g.profile)) { g.alert = !!opts.alert; setGuest(g); }
      post('login', { email: email, website: f.website.value, news: dlg.querySelector('#accNews').checked, next: to.next, view: to.view, keep: bundle() })
        .then(function () { step('link'); b.textContent = 'Link sent'; say('Check your inbox. We sent a link to ' + email + '. It works once, for 20 minutes. Check spam if you do not see it.', true); })
        .catch(function (x) { b.disabled = false; b.textContent = 'Email me a sign-in link'; say(x.message); if (x.emailDown && window.google) { say(''); emailOff(true); } });
    });
  }
  function say(t, ok) { var m = dlg.querySelector('.acc-msg'); m.textContent = t; m.className = 'acc-msg' + (t ? (ok ? ' ok' : ' bad') : ''); }
  function here() { return location.pathname + (location.pathname === '/games/play/' ? location.search : ''); }
  // Where to go afterwards: a page, and the part of it to open (`view`), which an emailed link carries apart from the page.
  function dest() { var n = (opts.next || here()).split('#'); return { next: n[0], view: n[1] || '' }; }
  function open(o) {
    opts = o || {};
    if (!dlg) build();
    if (!get(KEY)) step('signin-' + (/^(save|alert|keep|apply)$/.test(opts.from || '') ? opts.from : 'other'));
    dlg.querySelector('#accTitle').textContent = opts.title || 'Sign in or join'; dlg.querySelector('.acc-get').hidden = !!opts.title;
    var b = dlg.querySelector('form button'); b.disabled = false; b.textContent = 'Email me a sign-in link';
    dlg.querySelector('.acc-why').textContent = opts.why || WHY; say('');
    if (!dlg.open) dlg.showModal();
    google(); ways();
  }
  // While Brevo is down the Worker turns email sign-in off, and this window offers Google alone.
  var off = false, blocked = false;
  function emailOff(x) {
    off = x;
    dlg.querySelector('form').hidden = x; dlg.querySelector('.acc-paused').hidden = !x;
    dlg.querySelector('.acc-or').hidden = x || dlg.querySelector('.acc-google').hidden;
    if (x && blocked) say(NO_GOOGLE);
  }
  var NO_GOOGLE = 'Google did not load. Check your connection or ad blocker, then open this window again.';
  function ways() {
    fetch(API + 'ways', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { if (j && typeof j.email === 'boolean') emailOff(!j.email); }).catch(function () {});      // no answer: leave it as it is
  }
  function google() {
    var box = dlg.querySelector('.acc-google'), or = dlg.querySelector('.acc-or');
    function draw() {
      if (!window.google || !window.google.accounts) return;
      window.google.accounts.id.initialize({ client_id: GOOGLE, callback: function (r) {
        say('Signing you in…', true);
        var to = dest(), g = guest(); if (chose(g.profile)) { g.alert = !!opts.alert; setGuest(g); }
        post('google', { credential: r.credential, news: dlg.querySelector('#accNews').checked, next: to.next, view: to.view, keep: bundle() }).then(function (j) {
          if (j.check) { say('One quick check: we sent a link to ' + j.email + '. Open it to finish. After that, Google signs you in straight away.', true); return; }
          set(KEY, j.session); arrive(j);
        }).catch(function (x) { say(x.message); });
      } });
      box.innerHTML = '';
      window.google.accounts.id.renderButton(box, { theme: 'outline', size: 'large', text: 'continue_with', shape: 'pill', width: Math.min(340, box.clientWidth || 300) });
      box.hidden = false; or.hidden = off;
    }
    if (window.google && window.google.accounts) { draw(); return; }
    box.hidden = or.hidden = true;                        // email alone until Google's button is ready
    if (document.getElementById('gsi')) return;
    var s = document.createElement('script'); s.id = 'gsi'; s.src = 'https://accounts.google.com/gsi/client'; s.async = true; s.onload = function () { blocked = false; draw(); };
    s.onerror = function () { s.remove(); blocked = true; if (off) say(NO_GOOGLE); };
    document.head.appendChild(s);
  }
  // Signed in: every part of the page starts again knowing who this is.
  function arrive(j) {
    set(COPY, null); try { sessionStorage.setItem('tthHello', JSON.stringify(j.kept || {})); } catch (e) {}
    if (typeof j.fresh === 'boolean') step(j.fresh ? 'joined' : 'back');
    var to = dest();
    if (to.next !== here()) { location.href = opts.next; return; }
    if (to.view) history.replaceState(null, '', location.pathname + location.search + '#' + to.view);      // a new #part alone would not load the page again
    location.reload();
  }

  /* ---------- their address, already filled in ---------- */
  // Someone signed in is never asked for their email again. On the newsletter forms one press is enough: signing in
  // proved the address, so there is no confirmation email either. On every other form it is typed in for them to check.
  var FORMS = [['.subscribe form', 'daily'], ['.newsbox form', 'daily'], ['.jd-form', 'jobs'], ['form.signup#signupForm', 'cv-pack']];
  var YES = { daily: 'You are on the list. The next roundup comes on Sunday morning.', jobs: 'You are on the list. New roles come in the morning, on days there are any.', 'cv-pack': 'Done. The checklist is on its way.' };
  function letter(name, on, more) {
    var b = more || {}; b.set = name; b.on = on !== false;
    return authed('letters', b).then(function (j) { if (me) { me.letters = j.letters; keep(me); } return j; });
  }
  function part(el) { var p = el.parentNode; return p.tagName === 'LABEL' ? p : el; }
  function dress(fresh) {
    fresh = typeof fresh === 'string' ? fresh : '';
    var mail = me && get(KEY) ? me.user.email : '';
    FORMS.forEach(function (f) { [].forEach.call(document.querySelectorAll(f[0]), function (form) { member(form, f[1], mail, fresh === f[1]); }); });
    [].forEach.call(document.querySelectorAll('form input[type="email"]'), function (i) {
      if (i.id === 'accEmail' || i.form.hasAttribute('data-letter') || i.form.querySelector('[type="password"]')) return;
      if (mail && !i.value) { i.value = mail; i.setAttribute('data-ours', mail); }
      else if (!mail && i.value && i.value === i.getAttribute('data-ours')) i.value = '';
    });
  }
  function member(form, name, mail, fresh) {
    var top = form.querySelector('.acc-to'), input = form.elements.email, wrap = form.closest('.subscribe, .newsbox, .capture') || form.parentNode;
    if (form.getAttribute('data-letter') === 'other' && mail) return;                  // they chose to use another address
    if (top && top.getAttribute('data-for') === mail + (me && me.letters && me.letters[name])) return;
    if (top) top.remove();
    var hide = [part(input)].concat(form.elements.name ? [part(form.elements.name)] : [], [].slice.call(form.querySelectorAll('label[for]')),
      [].filter.call(wrap.querySelectorAll('.sub-note, .nb-f, .lede, .formnote'), function (n) { return /confirm/.test(n.textContent); }));
    hide.forEach(function (n) { n.classList.toggle('acc-off', !!mail); });
    if (!mail) { if (form.hasAttribute('data-letter')) { form.removeAttribute('data-letter'); input.value = ''; form.classList.remove('acc-got'); } return; }
    var got = !!(me.letters && me.letters[name]);
    form.setAttribute('data-letter', name); form.classList.toggle('acc-got', got); input.value = mail;
    top = document.createElement('p'); top.className = 'acc-to'; top.setAttribute('data-for', mail + (me.letters && me.letters[name])); top.setAttribute('role', 'status');
    var b = document.createElement('b'); b.textContent = mail;
    top.append(fresh ? YES[name] + ' It goes to ' : got ? 'You already get this, at ' : 'We will send it to ', b, '. ');
    if (got) { var a = document.createElement('a'); a.href = '/account/#emails'; a.textContent = 'Change your emails'; top.append(a); }
    else { var o = document.createElement('button'); o.type = 'button'; o.textContent = 'Use another address';
      o.onclick = function () { form.setAttribute('data-letter', 'other'); top.remove(); hide.forEach(function (n) { n.classList.remove('acc-off'); }); input.value = ''; input.focus(); }; top.append(o); }
    form.insertBefore(top, form.firstChild);
  }
  document.addEventListener('submit', function (e) {
    var form = e.target, name = form.getAttribute && form.getAttribute('data-letter'); if (!name || name === 'other' || !me || !get(KEY)) return;
    e.preventDefault(); e.stopImmediatePropagation();                                  // instead of the page's own confirm-by-email sign-up
    var btn = form.querySelector('[type="submit"]'), was = btn.innerHTML, el = form.elements;
    btn.disabled = true; btn.textContent = 'Adding you\u2026';
    letter(name, true, { role: el.role ? el.role.value : '', country: el.country ? el.country.value : '' }).then(function (j) {
      btn.innerHTML = was; btn.disabled = false; [].forEach.call(document.querySelectorAll('.acc-to'), function (n) { n.remove(); }); dress(j.already ? '' : name);
    }, function (x) {
      btn.innerHTML = was; btn.disabled = false; if (!me) { note(x.message, true); return; }
      // An older Worker without /account/letters: the page's own sign-up, which emails a link to confirm.
      if (x.status === 404) { form.setAttribute('data-letter', 'other'); el.email.value = me.user.email; form.requestSubmit(); return; }
      var bad = form.querySelector('.acc-bad') || form.appendChild(document.createElement('p')); bad.className = 'acc-bad'; bad.setAttribute('role', 'alert'); bad.textContent = x.message;
    });
  }, true);
  document.addEventListener('tth:account', dress);
  document.addEventListener('tth:open', dress);                                        // the blog bar draws its form when it is opened

  /* ---------- coming back from the email ---------- */
  function note(text, bad, label, press) {
    var n = document.createElement('p'); n.className = 'acc-note' + (bad ? ' bad' : ''); n.setAttribute('role', 'status'); n.textContent = text;
    if (label) { var b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.onclick = function () { n.remove(); press(); }; n.appendChild(b); }
    document.body.appendChild(n);
    setTimeout(function () { n.remove(); }, label ? 15000 : 7000);
  }
  function link() {
    var m = /[#&]signin=([A-Za-z0-9._-]+)/.exec(location.hash || '');
    if (!m) return false;
    var view = /^#([a-z]+)&/.exec(location.hash);
    history.replaceState(null, '', location.pathname + location.search + (view ? '#' + view[1] : ''));      // never leave the link in the address bar
    post('session', { t: m[1] }).then(function (j) { set(KEY, j.session); opts = {}; arrive(j); }).catch(function (x) { note(x.message, true); refresh().catch(function () {}); });
    return true;
  }
  window.addEventListener('hashchange', link);

  /* ---------- roles they press Apply on: kept in the account, so we can ask how it went ---------- */
  var LATER = 'tthApplied';                       // a guest's last Apply, for one day, in case they sign in to keep it
  function applied(job) { return authed('apply', { job: job }).then(function (j) { if (me && j.applied) { me.applied = j.applied; keep(me); } }); }
  function once(key) { try { if (sessionStorage.getItem(key)) return false; sessionStorage.setItem(key, '1'); } catch (e) {} return true; }
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[data-apply][data-id]'); if (!a) return;
    var d = a.dataset, job = { id: d.id, title: d.title, company: d.co, location: d.loc || '', url: a.href, page: d.page || d.role || '' };
    if (get(KEY)) { applied(job).then(function () { if (once('tthApplyNote')) note('Added to your applications. We will ask how it went in two weeks.'); }).catch(function () {}); return; }
    set(LATER, JSON.stringify({ t: Date.now(), job: job }));
    if (!document.querySelector('.gd-card') && once('tthApplyNote')) note('Applying? Keep track of it, and we will check in after two weeks.', false, 'Keep it', function () {
      open({ from: 'apply', why: 'We keep this application on your list and ask how it went in two weeks. The employer never sees it.', next: here() });
    });
  });
  function catchUp() {                             // signed in after pressing Apply as a guest
    var p = parse(get(LATER)); if (!p || !get(KEY)) return;
    set(LATER, null); if (Date.now() - p.t < 864e5) applied(p.job).catch(function () {});
  }
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('[data-join]'); if (!a || get(KEY) || e.metaKey || e.ctrlKey) return;
    e.preventDefault(); open({ from: 'other', why: a.getAttribute('data-join') || '', next: a.getAttribute('data-next') || '' });
  });

  window.TTHAccount = {
    signedIn: function () { return !!get(KEY); },
    me: function () { return get(KEY) ? me : null; },
    open: open, refresh: refresh, note: note,
    save: function (x) { return authed('save', x).then(keep); },
    job: function (job, on) { return authed('job', { job: job, on: on !== false }).then(function (j) { if (me) { me.saved = j.saved; keep(me); } return j.saved; }); },
    applied: function (id, status) { return authed('applied', { id: id, status: status }).then(function (j) { if (me) { me.applied = j.applied; keep(me); } return j.applied; }); },
    letters: function () { return authed('letters').then(function (j) { if (me && j.letters) { me.letters = j.letters; keep(me); } return j.letters; }); },
    letter: letter,
    emails: function (x) { return authed('emails', { emails: x }).then(keep); },
    isSaved: function (id) { return get(KEY) ? !!(me && has(me.saved, id)) : has(guest().jobs, id); },
    guest: guest,
    choose: function (p) { var g = guest(); g.profile = p; if (!p) delete g.alert; setGuest(g); },
    keepJob: function (job, on) {
      var g = guest(); g.jobs = g.jobs.filter(function (x) { return x.id !== String(job.id); });
      if (on !== false) g.jobs = [job].concat(g.jobs).slice(0, MAX_JOBS);
      setGuest(g);
    },
    // Play time recorded in this browser before they had an account.
    oldArcade: function () { var p = parse(get(ARCADE)); return p && p.pid && p.kind !== 'account' ? p : null; },
    bringArcade: function () {
      var p = this.oldArcade(); if (!p) return Promise.resolve(me);
      return authed('arcade', { pid: p.pid, sig: p.sig, name: p.name }).then(function (j) { set(ARCADE, null); return keep(j); });
    },
    dashboard: function () { return authed('me', { full: true }).then(function (j) { keep(j); return { games: j.games, prompts: j.prompts, orders: j.orders || [] }; }); },
    download: function () { return authed('export'); },
    close: function () { return authed('close', { confirm: 'DELETE' }).then(function () { forget(); }); },
    signOut: function () { forget(); if (window.google && window.google.accounts) window.google.accounts.id.disableAutoSelect(); }
  };

  function start() {
    tell();
    if (link()) return;
    catchUp();
    if (get(GUEST) && !guest().t) set(GUEST, null);      // more than 30 days old
    var hello = null; try { hello = parse(sessionStorage.getItem('tthHello')); sessionStorage.removeItem('tthHello'); } catch (e) {}
    if (get(KEY) && (hello || !me || !copy || get(GUEST) || Date.now() - copy.t > FRESH || location.pathname === '/account/'))
      refresh().then(settle).then(function (did) { if (hello && me) greet(hello, did); }).catch(function () {});
  }
  // What came with them, whether the emailed link carried it (kept, from the server) or this browser did (did).
  function greet(kept, did) {
    var n = (kept.jobs || 0) + (did.jobs || 0), title = kept.title || did.title, lost = did.jobs ? 0 : kept.missed || 0;
    note('Signed in as ' + me.user.name + '.' + (n === 1 ? ' \u201c' + title + '\u201d is saved in your account.' : n ? ' ' + n + ' roles are saved in your account.' : '') +
      (kept.alert || did.alert ? ' We will email you when a new role fits.' : '') + (kept.had || did.had ? ' We kept the job choices your account already had' + (kept.noAlert || did.noAlert ? ', and its new-role email is still off' : '') + '.' : '') +
      (lost ? ' We could not bring ' + (lost === 1 ? 'a role' : lost + ' roles') + ' you saved. Open the site in the browser you started in to add ' + (lost === 1 ? 'it' : 'them') + '.' : ''),
      false, n ? 'See saved roles' : '', function () { location.href = '/account/#saved'; });
  }
  start();
  window.addEventListener('storage', function (e) {     // signed in or out in another tab
    if (e.key !== KEY && e.key !== COPY) return;
    copy = parse(get(COPY)); me = get(KEY) && copy ? copy.me : null; tell();
  });
})();
