/* The Tech Hut games: the arcade section on /games/ (leaderboards, the
 * player card, badges and "playing now" chips on game cards).
 * Needs games-data.js and games-live.js on the page first.
 *
 * Signing in is the whole site's (assets/js/account.js): a member's leaderboard name and play
 * time live on their account. A nickname with no account still works, in one browser.
 */
(function () {
  var A = window.TTHArcade, D = window.TTHGames;
  var root = document.getElementById('arcade');
  if (!A || !D || !root) return;
  var NAMES = {}; D.GAMES.forEach(function (g) { NAMES[g.slug] = g; });
  var board = null;
  var period = 'month';                       // 'month' or 'all': which boards are on screen
  try { if (localStorage.getItem('tthArcadePeriod') === 'all') period = 'all'; } catch (e) {}
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  function monthName(m) { var x = /^(\d{4})-(\d\d)$/.exec(m || ''); return x ? MONTHS[Number(x[2]) - 1] + ' ' + x[1] : ''; }
  function nextMonth(m) { var x = /^(\d{4})-(\d\d)$/.exec(m || ''); return x ? MONTHS[Number(x[2]) % 12] : 'next month'; }

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function dur(s) {
    s = Math.round(s || 0);
    if (s < 60) return s + ' s';
    var m = Math.floor(s / 60);
    return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + (m % 60) + ' min';
  }
  function gname(slug) { return NAMES[slug] ? NAMES[slug].name : slug; }
  function tick(v) { return v ? ' <span class="ver" title="Signed-in member">&#10003;</span>' : ''; }
  function $(id) { return document.getElementById(id); }

  /* ---- leaderboards ------------------------------------------------------ */
  function list(el, rows, fmt, empty) {
    el.innerHTML = rows.length
      ? rows.map(function (r, i) { return '<li><span class="rk r' + (i + 1) + '">' + (i + 1) + '</span>' + fmt(r) + '</li>'; }).join('')
      : '<li class="empty">' + empty + '</li>';
  }
  function drawBoards() {
    if (!board) return;
    var all = period === 'all';
    document.querySelectorAll('.aperiod [data-period]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-period') === period)); });
    $('aweek').textContent = all ? 'All time · never resets'
      : monthName(board.month) + ' · resets 1 ' + nextMonth(board.month) + ', 00:00 Nairobi time';
    var when = all ? 'yet' : 'yet this month';
    var games = (all ? board.allTime || [] : board.games).filter(function (g) { return NAMES[g.slug] && g.secs > 0; }).slice(0, 5);
    list($('agames'), games, function (g) {
      return '<a href="/games/play/?g=' + encodeURIComponent(g.slug) + '">' + esc(gname(g.slug)) + '</a>' +
        '<span class="v">' + dur(g.secs) + ' · ' + g.plays + (g.plays === 1 ? ' play' : ' plays') + '</span>';
    }, 'Nothing played ' + when + '. Open any game marked Plays here.');
    list($('aplayers'), (all ? board.playersAll || [] : board.players).slice(0, 5), function (p) {
      return '<b>' + esc(p.name) + tick(p.verified) + (mine(p) ? ' <i class="you">you</i>' : '') + '</b><span class="v">' + dur(p.secs) +
        (p.top && NAMES[p.top] ? ' · mostly ' + esc(gname(p.top)) : '') + '</span>';
    }, 'No one on the board ' + when + '. Join below and play to take first place.');
    list($('asessions'), (all ? board.sessionsAll || [] : board.sessions).slice(0, 5), function (s) {
      return '<b>' + esc(s.name) + tick(s.verified) + '</b><span class="v">' + dur(s.secs) + ' of ' + esc(gname(s.slug)) + '</span>';
    }, all ? 'The longest single sitting ever goes here.' : 'The longest single sitting this month goes here.');
    root.hidden = false;
    marks(); leads();
  }
  document.querySelectorAll('.aperiod [data-period]').forEach(function (b) {
    b.addEventListener('click', function () {
      period = b.getAttribute('data-period');
      try { localStorage.setItem('tthArcadePeriod', period); } catch (e) {}
      drawBoards(); drawCard();
    });
  });
  // Is this row the player on this screen? The name and the rank both have to match.
  function mine(row) {
    var p = A.player(), me = (A.last() || {}).me, all = period === 'all', s = all ? me && me.all : me, rows = all ? board.playersAll || [] : board.players;
    return !!(p && s && s.rank && p.name === row.name && rows.indexOf(row) === s.rank - 1);
  }
  // "Playing now" and "Top 3 this month" chips on the game cards below.
  function marks() {
    if (!board) return;
    var top = board.games.filter(function (g) { return g.secs > 0; }).slice(0, 3).map(function (g) { return g.slug; });
    document.querySelectorAll('[data-arcade-slug]').forEach(function (el) {
      var slug = el.getAttribute('data-arcade-slug'), n = (board.liveBySlug || {})[slug] || 0, i = top.indexOf(slug), h = '';
      if (i >= 0) h += '<span class="atop">#' + (i + 1) + ' this month</span>';
      // Every game that plays here shows its live count, 0 included; games that open on
      // their own site can't report players back, so they show none.
      if (NAMES[slug] && NAMES[slug].embed) h += '<span class="anow' + (n ? '' : ' zero') + '"><i></i>' + n + ' playing</span>';
      el.innerHTML = h; el.hidden = !h;
    });
  }
  // Who leads the game on the console's screen (arcade.js leaves an empty chip for it).
  function leads() {
    document.querySelectorAll('[data-leader]').forEach(function (el) {
      var slug = el.getAttribute('data-leader'), m = board && (board.leaders || {})[slug], a = board && (board.leadersAll || {})[slug], w = m || a, p = A.player();
      if (!board || !board.leaders) { el.hidden = true; return; }           // an older Worker sends no leaders
      var me = w && p && p.name === w.name;
      el.lastChild.textContent = !w ? 'No leader yet: first place is open' : m ? (me ? 'You lead this month with ' : w.name + ' leads this month with ') + dur(w.secs) : (me ? 'Your record: ' : 'Record: ' + w.name + ', ') + dur(w.secs);
      el.hidden = false;
    });
  }
  document.addEventListener('tth:grid', leads);
  function offline() {
    // The Worker didn't answer (not deployed yet, or down). Show the section anyway so
    // "Join the leaderboard" links land somewhere useful; a nickname is still saved here.
    if (board) return;
    var msg = 'The leaderboards are switching on. Join now and your play time counts as soon as they are live.';
    ['agames', 'aplayers', 'asessions'].forEach(function (id) { $(id).innerHTML = '<li class="empty">' + msg + '</li>'; msg = ''; });
    $('aweek').textContent = 'Monthly and all-time boards';
    root.hidden = false;
  }
  function refresh() {
    return A.board().then(function (b) { if (b && (b.month || b.week)) { board = b; drawBoards(); } else offline(); }).catch(offline);
  }

  /* ---- the player card --------------------------------------------------- */
  var BADGES = [
    ['First play', 'Play any game here for a minute', function (m) { return m.secs >= 60; }],
    ['Explorer', 'Play 5 different games in a month', function (m) { return m.games >= 5; }],
    ['Marathon', 'Play one game for 30 minutes in one sitting', function (m) { return m.best >= 1800; }],
    ['Regular', 'Play on 3 different days in a month', function (m) { return m.days >= 3; }],
    ['Top 10', 'Be in the top 10 players this month', function (m) { return m.rank && m.rank <= 10 && m.secs >= 60; }],
    ['Hall of fame', 'Be in the top 10 players of all time', function (m) { return m.all && m.all.rank && m.all.rank <= 10 && m.all.secs >= 60; }],
    ['Made in Africa', 'Play Matatu Manager', function (m) { return (m.played || []).indexOf('matatu-manager') >= 0; }]
  ];
  window.TTHBadges = BADGES;                 // arcade.js celebrates a new one
  var editing = false;

  function acc() { return window.TTHAccount; }
  function member() { return acc() && acc().signedIn() ? acc().me() : null; }
  // What they played before joining goes on the boards with them.
  function offer() { var g = A.guest && A.guest(); return g ? '<b>Join and the ' + dur(g.secs) + ' you just played' + (g.games === 1 ? ' of ' + esc(gname(g.slug)) : '') + ' go on the board.</b> ' : ''; }
  function joinForm(prefill, msg) {
    return '<form class="ajoin" id="ajoin" novalidate>' +
      '<label for="anick">Nickname</label>' +
      '<div class="arow"><input id="anick" maxlength="20" autocomplete="nickname" placeholder="e.g. Wanjiku254" value="' + esc(prefill || '') + '">' +
      '<button class="btn" type="submit">' + (A.player() ? 'Save' : 'Join') + '</button></div>' +
      '<p class="amsg" id="amsg" role="status">' + (msg || '2 to 20 letters, numbers, spaces, dots or dashes. Keep it friendly.') + '</p></form>';
  }
  function drawCard() {
    var el = $('ame'), p = A.player(), d = A.last(), m = d && d.me;
    if (!p || editing) {
      el.innerHTML = '<span class="akick">Your arcade card</span>' +
        '<h3>' + (p ? 'Change your nickname' : 'Get on the leaderboard') + '</h3>' +
        (p ? '' : '<p>' + offer() + (member() ? 'Pick the name everyone sees. It counts on every device you sign in on.' : 'With only a nickname, your scores live in this browser. Clear it or change phones and they are gone. Sign in and your rank follows you to every device, with a tick beside your name.') + '</p>') +
        (!p && !member() ? '<button type="button" class="btn" id="asignin">Keep my scores</button><div class="aor"><span>or</span></div>' : '') +
        joinForm(p ? p.name : member() ? member().user.name.slice(0, 20) : '') +
        '<p class="apriv">The boards show your nickname and play time, never your email.</p>' +
        (p ? '<button type="button" class="alink" id="acancel">Cancel</button>' : '');
      bindForm();
      if ($('asignin')) $('asignin').onclick = signIn;
      if (p) $('acancel').onclick = function () { editing = false; drawCard(); };
      return;
    }
    var badges = BADGES.map(function (b) {
      var got = m ? b[2](m) : false;
      return '<li class="' + (got ? 'got' : '') + '" title="' + esc(b[1]) + '">' + esc(b[0]) + '</li>';
    }).join('');
    var s = period === 'all' ? (m && m.all) || null : m;     // the card follows the boards on screen
    el.innerHTML = '<span class="akick">Your arcade card &middot; ' + (period === 'all' ? 'all time' : 'this month') + '</span>' +
      '<h3>' + esc(p.name) + tick(p.kind === 'google' || p.kind === 'account') + '</h3>' +
      '<dl class="astats">' +
        '<div><dt>Rank</dt><dd>' + (s && s.rank ? '#' + s.rank : '&ndash;') + '</dd></div>' +
        '<div><dt>' + (period === 'all' ? 'All time' : 'This month') + '</dt><dd>' + dur(s ? s.secs : 0) + '</dd></div>' +
        '<div><dt>Games</dt><dd>' + (s ? s.games : 0) + '</dd></div>' +
        '<div><dt>Best sitting</dt><dd>' + dur(s ? s.best : 0) + '</dd></div>' +
      '</dl>' +
      '<ul class="abadges" aria-label="Badges">' + badges + '</ul>' +
      '<p class="amsg">' + (m && m.secs ? 'Keep playing: time counts in any game marked Plays here.' : 'Open any game marked Plays here and your time starts counting.') + '</p>' +
      (p.kind === 'account' ? '' : '<button type="button" class="btn" id="akeep">' + (member() ? 'Add this play time to my account' : 'Sign in to keep this on every device') + '</button>') +
      '<div class="aacts"><button type="button" class="alink" id="aedit">Change nickname</button>' +
      '<button type="button" class="alink" id="aleave">Leave the leaderboard</button></div>';
    $('aedit').onclick = function () { editing = true; drawCard(); };
    if ($('akeep')) $('akeep').onclick = function () {
      if (!member()) { signIn(); return; }
      this.disabled = true; acc().bringArcade().then(function () { drawCard(); refresh(); }, function (e) { drawCard(); $('ame').querySelector('.amsg').textContent = e.message; });
    };
    $('aleave').onclick = function () {
      if (!window.confirm('Remove your nickname and all your play time, this month’s and all time, from the leaderboards?')) return;
      (p.kind === 'account' ? acc().save({ profile: { nick: '' } }) : A.leave()).then(function () { editing = false; drawCard(); refresh(); }, function (e) { $('ame').querySelector('.amsg').textContent = e.message; });
    };
  }
  function bindForm() {
    var f = $('ajoin'); if (!f) return;
    f.onsubmit = function (e) {
      e.preventDefault();
      var v = $('anick').value.replace(/\s+/g, ' ').trim();
      if (v.length < 2 || v.length > 20 || !/^[\p{L}\p{N} _.'-]+$/u.test(v)) {
        $('amsg').textContent = 'Use 2 to 20 letters, numbers, spaces, dots or dashes.'; $('amsg').className = 'amsg bad'; return;
      }
      $('amsg').textContent = 'Saving…'; $('amsg').className = 'amsg';
      // A member's name is kept on their account; the Worker says no to names that can't go on a public board.
      if (member() && (!A.player() || A.player().kind === 'account')) {
        acc().save({ profile: { nick: v } }).then(function () { editing = false; drawCard(); refresh(); },
          function (e) { $('amsg').textContent = e.message; $('amsg').className = 'amsg bad'; });
        return;
      }
      A.setNickname(v).then(function (d) {
        if (d && d.nameOk === false) {
          editing = !!A.player(); drawCard();
          $('amsg').textContent = 'That nickname can\u2019t go on a public board. Try another.'; $('amsg').className = 'amsg bad';
          return;
        }
        editing = false; drawCard(); refresh();
      });
    };
  }

  function signIn() {
    if (acc()) acc().open({ why: 'Your rank and play time, on every device you use.' });
    else location.href = '/account/';
  }
  // Four games to try: kinds they said they like, then kinds they play, never one they have played.
  function tryNext() {
    var box = $('foryou'), M = window.TTHMatch; if (!box || !M) return;
    var me = member(), m = (A.last() || {}).me, likes = me ? me.profile.likes : [];
    var picks = M.games(D.GAMES, { likes: likes, played: (m && m.played) || [], phone: matchMedia('(pointer: coarse)').matches, popular: board ? board.games.map(function (g) { return g.slug; }) : [] }, 4);
    box.hidden = !picks.length; if (!picks.length) return;
    var cat = {}; D.CATS.forEach(function (c) { cat[c[0]] = c[1]; });
    $('foryouList').innerHTML = picks.map(function (x) {
      var g = x.game; return '<a href="' + (g.embed ? '/games/play/?g=' + encodeURIComponent(g.slug) : esc(g.url) + '" target="_blank" rel="noopener') + '"><b>' + esc(g.name) + '</b>' + esc(g.line) +
        '<span>' + (x.liked ? 'You like ' : 'You have played ') + esc(cat[g.cat] || g.cat) + '</span></a>';
    }).join('');
  }
  document.addEventListener('tth:account', function () { if (!editing) drawCard(); tryNext(); });
  A.onUpdate(function () { if (!editing && !(document.activeElement && document.activeElement.id === 'anick')) drawCard(); tryNext(); });
  document.addEventListener('tth:grid', marks);
  drawCard();
  root.hidden = false;                       // visible from the start; boards fill in when they load
  if (location.hash === '#arcade' && !document.documentElement.classList.contains('arc-only')) setTimeout(function () { root.scrollIntoView({ block: 'start' }); }, 50);
  refresh();
  setInterval(function () { if (!document.hidden) refresh(); }, 30000);
})();
