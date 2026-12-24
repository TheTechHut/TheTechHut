/* One Tech Hut account, in the browser. Loaded on every page with the site header (motion.js).
 *
 *   TTHAccount.me()            { user, profile, saved } or null. Drawn from this browser first, then refreshed.
 *   TTHAccount.open({ why, next })   the sign-in window: Google, or a link by email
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
        if (!r.ok) { var e = new Error(j.error && j.error !== 'not found' ? j.error : 'That did not work. Try again in a minute.'); e.field = j.field; e.emailDown = !!j.emailDown; throw e; }
        return j;
      });
    }, function () { throw new Error('Could not reach the server. Check your connection.'); });
  }
  function authed(path, body) { body = body || {}; body.session = get(KEY); return post(path, body); }
  function tell() { drawNav(); document.dispatchEvent(new CustomEvent('tth:account', { detail: me })); }
  function keep(j) {
    me = { user: j.user, profile: j.profile, saved: j.saved, applied: j.applied || [], emails: j.emails || { follow: true, news: false }, arcade: j.arcade };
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
      var email = f.email.value.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { say('Enter your email address.'); f.email.focus(); return; }
      b.disabled = true; b.textContent = 'Sending…'; say('');
      post('login', { email: email, website: f.website.value, news: dlg.querySelector('#accNews').checked, next: opts.next || here() })
        .then(function () { b.textContent = 'Link sent'; say('Check your inbox. We sent a link to ' + email + '. It works once, for 20 minutes. Check spam if you do not see it.', true); })
        .catch(function (x) { b.disabled = false; b.textContent = 'Email me a sign-in link'; say(x.message); if (x.emailDown && window.google) { say(''); emailOff(true); } });
    });
  }
  function say(t, ok) { var m = dlg.querySelector('.acc-msg'); m.textContent = t; m.className = 'acc-msg' + (t ? (ok ? ' ok' : ' bad') : ''); }
  function here() { return location.pathname + (location.pathname === '/games/play/' ? location.search : ''); }
  function open(o) {
    opts = o || {};
    if (!dlg) build();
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
        post('google', { credential: r.credential, news: dlg.querySelector('#accNews').checked, next: opts.next || here() }).then(function (j) {
          if (j.check) { say('One quick check: we sent a link to ' + j.email + '. Open it to finish. After that, Google signs you in straight away.', true); return; }
          set(KEY, j.session); arrive();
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
  function arrive() { set(COPY, null); try { sessionStorage.setItem('tthHello', '1'); } catch (e) {} if (opts.next && opts.next !== here()) location.href = opts.next; else location.reload(); }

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
    history.replaceState(null, '', location.pathname + location.search);      // never leave the link in the address bar
    post('session', { t: m[1] }).then(function (j) { set(KEY, j.session); opts = {}; arrive(); }).catch(function (x) { note(x.message, true); refresh().catch(function () {}); });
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
      open({ why: 'We keep this application on your list and ask how it went in two weeks. The employer never sees it.', next: here() });
    });
  });
  function catchUp() {                             // signed in after pressing Apply as a guest
    var p = parse(get(LATER)); if (!p || !get(KEY)) return;
    set(LATER, null); if (Date.now() - p.t < 864e5) applied(p.job).catch(function () {});
  }
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('[data-join]'); if (!a || get(KEY) || e.metaKey || e.ctrlKey) return;
    e.preventDefault(); open({ why: a.getAttribute('data-join') || '', next: a.getAttribute('data-next') || '' });
  });

  window.TTHAccount = {
    signedIn: function () { return !!get(KEY); },
    me: function () { return get(KEY) ? me : null; },
    open: open, refresh: refresh, note: note,
    save: function (x) { return authed('save', x).then(keep); },
    job: function (job, on) { return authed('job', { job: job, on: on !== false }).then(function (j) { if (me) { me.saved = j.saved; keep(me); } return j.saved; }); },
    applied: function (id, status) { return authed('applied', { id: id, status: status }).then(function (j) { if (me) { me.applied = j.applied; keep(me); } return j.applied; }); },
    emails: function (x) { return authed('emails', { emails: x }).then(keep); },
    isSaved: function (id) { return !!(me && (me.saved || []).some(function (x) { return x.id === String(id); })); },
    // Play time recorded in this browser before they had an account.
    oldArcade: function () { var p = parse(get(ARCADE)); return p && p.pid && p.kind !== 'account' ? p : null; },
    bringArcade: function () {
      var p = this.oldArcade(); if (!p) return Promise.resolve(me);
      return authed('arcade', { pid: p.pid, sig: p.sig, name: p.name }).then(function (j) { set(ARCADE, null); return keep(j); });
    },
    dashboard: function () { return authed('me', { full: true }).then(function (j) { keep(j); return { games: j.games, prompts: j.prompts }; }); },
    download: function () { return authed('export'); },
    close: function () { return authed('close', { confirm: 'DELETE' }).then(function () { forget(); }); },
    signOut: function () { forget(); if (window.google && window.google.accounts) window.google.accounts.id.disableAutoSelect(); }
  };

  function start() {
    tell();
    if (link()) return;
    catchUp();
    var hello = false; try { hello = !!sessionStorage.getItem('tthHello'); sessionStorage.removeItem('tthHello'); } catch (e) {}
    if (get(KEY) && (hello || !me || !copy || Date.now() - copy.t > FRESH || location.pathname === '/account/'))
      refresh().then(function (x) { if (hello && x) note('Signed in as ' + x.user.name + '.'); }).catch(function () {});
  }
  start();
  window.addEventListener('storage', function (e) {     // signed in or out in another tab
    if (e.key !== KEY && e.key !== COPY) return;
    copy = parse(get(COPY)); me = get(KEY) && copy ? copy.me : null; tell();
  });
})();
