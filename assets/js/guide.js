/* The Tech Hut's guide: a walkthrough for people who have not seen this site (or this look) before, and a small
 * card that invites readers to our free WhatsApp channel. Loaded by motion.js, only while one of the two may still
 * have something to say to this visitor. Styles: assets/css/guide.css.
 *
 * THE WALKTHROUGH
 *   Offered in a small card; it never starts by itself. "No thanks" ends the offers at once, and someone who ignores
 *   it is asked one more time on another visit. "Take the tour" in the menu starts it whenever they like.
 *   Someone who arrives on an article, a job or a hackathon came for that page, so the offer waits until they open
 *   a second one. The arcade has its own short walkthrough, offered the first time someone is inside.
 *
 * THE WHATSAPP CARD
 *   Three times per person at most: the second at least 4 days after the first, the third at least 14 days after
 *   that, and then never again. It waits until someone is really reading, and never shows
 *     - on the shop and product pages, the arcade, pages for employers and sponsors, and account, legal and thank-you pages
 *     - on the same page as the offer of a tour, or while someone is typing, signing in or has a menu open
 *     - in a visit that came from WhatsApp (most of those people are in the channel already)
 *     - ever again after "Join", "I'm already in", or a press on any link to the channel anywhere on the site (motion.js)
 *   The copy is in SAY, below. Every number in it is real: the hackathons and jobs are counted from today's lists,
 *   and left out if they cannot be read. Keep it that way.
 *
 * THE ACCOUNT CARD
 *   Asks people who have not signed in to create an account. Same manners as the WhatsApp card, and only one of the two
 *   in any visit. Its copy and limits are in JOIN, below.
 *
 * To look at them: add ?show=tour, ?show=account, ?show=whatsapp, ?show=whatsapp2 or ?show=whatsapp3 to any page's address.
 * That counts as nothing. What this file remembers stays in the visitor's own browser: tthGuide, tthWa, tthJoin, tthVisit.
 */
(function () {
  'use strict';
  if (window.TTHGuide || !window.HTMLDialogElement) return;      // browsers from before 2022 go without

  var CHANNEL = 'https://whatsapp.com/channel/0029Va1RgQyFCCoV2JA0PL1H';
  var PEOPLE = 'Over 9,000 people';                    // the channel's public page said 9.3K followers on 24 December 2026
  var OFFERS = 2;                                      // times the tour is offered to someone who does not answer
  var GAPS = [0, 4, 14];                               // days before the first, second and third WhatsApp card
  var SAY = {                                          // t: the problem. d: what others already do about it, and what waiting costs. {n}: a sentence with today's number
    jobs: { t: 'Ever found the perfect job the day after it closed?',
      d: '{n}' + PEOPLE + ' get opportunities from us on WhatsApp every day. Don’t hear about yours too late.' },
    hacks: { t: 'Heard about a hackathon after entries closed?',
      d: '{n}' + PEOPLE + ' get the next ones from us on WhatsApp. Don’t find out last.' },
    read: { t: 'Don’t be the last one to hear.',
      d: PEOPLE + ' get the day’s tech news, jobs and deadlines from us on WhatsApp. See them when they do.' },
    any: { t: 'Good opportunities don’t wait for you to check.',
      d: '{n}' + PEOPLE + ' get jobs, events and hackathons from us on WhatsApp. Don’t miss yours.' },
    back: { t: 'We kept posting while you were away.',
      d: 'Jobs, events and hackathons go out every day, and some close within days. ' + PEOPLE + ' get them on WhatsApp. Don’t leave yours to luck.' },
    last: { t: 'Last time we’ll ask.',
      d: 'If you’d hate to miss the right job, event or hackathon, join over 9,000 people on our WhatsApp channel. We won’t show you this again.' }
  };

  // The account card, for people who have not signed in: twice at most, at least 10 days apart, and never within two days of
  // the WhatsApp card. jobs: problem, agitate, solve. read: before, after, bridge. any: attention, interest, desire, action.
  var JOIN_GAPS = [0, 10], APART = 2;
  var JOIN = {
    jobs: { t: 'Still searching from scratch every time?', d: 'Same filters, same roles, and the one that fits can close while you look. Answer two questions and see the ones that fit, no account needed.', b: 'Show me my matches', next: '/jobs/#foryou' },
    read: { t: 'You read about tech. Now let it find you.', d: 'Today you hunt for the next role between articles. Imagine opening the Hut to the ones that fit you. A free account gets you there in about a minute.', b: 'Set up my account', next: '/account/#jobs' },
    any: { t: 'New: make the Hut yours.', d: 'You can now sign in. See jobs that fit you, keep the ones you like, and hold your place on the arcade leaderboard. It’s free, and there’s no password.', b: 'Create my account', next: '/account/' }
  };

  /* ------------------------------------------------------------------ what we remember */
  function read(store, key) { try { return JSON.parse(window[store].getItem(key)) || {}; } catch (e) { return {}; } }
  function save(store, key, v) { try { window[store].setItem(key, JSON.stringify(v)); return true; } catch (e) { return false; } }
  function guide() { return read('localStorage', 'tthGuide'); }
  function wa() { return read('localStorage', 'tthWa'); }
  function never() { var w = wa(); w.off = 1; save('localStorage', 'tthWa', w); }

  var path = location.pathname.replace(/index\.html$/, ''), arc = document.querySelector('.arc');
  var show = (/[?&]show=(tour|whatsapp[23]?|account)\b/.exec(location.search) || [])[1] || '';
  var quiet = /^\/(admin|account|games\/play|gomycodecasestudy|data_privacy_policy|terms|data-deletion|communities\/db|remote\/list|maintenance|advertise|recruiters|jobs-for-your-community)(\/|\.|$)|\/welcome\/?$/.test(path);
  var sells = document.body.classList.contains('sell'), buying = sells || /^\/(shop|jobs\/daily)\//.test(path);
  var deep = /^\/(blog\/(daily|reading)\/\d|blog\/(?!daily\/?$|reading\/?$)[^\/]+|jobs\/role\/|hackathons\/event\/)/.test(path);

  var visit = read('sessionStorage', 'tthVisit');      // p: pages opened, wa: came from WhatsApp, g: when the tour was last offered, c: card shown
  if (!visit.p) { visit.p = 0; visit.wa = /whatsapp|\bwl\.co/i.test(document.referrer + ' ' + ((/[?&]utm_source=([^&]*)/.exec(location.search) || [])[1] || '')) ? 1 : 0; }
  visit.p++;
  // A browser that keeps nothing (some private windows) would be asked on every page, so it is never asked.
  var keeps = save('sessionStorage', 'tthVisit', visit) && save('localStorage', 'tthGuide', guide());

  /* ------------------------------------------------------------------ one small card at a time */
  var card = null, offered = false;
  function el(sel) { return document.querySelector(sel); }
  function busy() {
    var a = document.activeElement;
    return document.hidden || innerHeight < 420 ||     // a phone on its side has no room to spare
      !!document.fullscreenElement || !!card ||
      !!el('dialog[open],.hut-menu:not([hidden]),.newsbox:not([hidden]),.acc-note,.arc-ask,.arc-toast,.boarded') ||
      !!(a && a.matches && a.matches('input,textarea,select,iframe,[contenteditable="true"]')) || String(window.getSelection ? getSelection() : '').length > 0;
  }
  function put(cls, label, html, stay, ignored) {
    var c = document.createElement('aside'), left = stay;
    c.className = 'gd-card ' + cls; c.setAttribute('aria-label', label); c.innerHTML = html;
    document.body.appendChild(c); void c.offsetWidth; c.classList.add('in'); card = c;
    var timer = setInterval(function () {              // seconds on screen, not counting the ones it is being read or used
      if (!document.hidden && !c.matches(':hover,:focus-within') && --left <= 0) { c.shut(); if (ignored) ignored(); }
    }, 1000);
    var from = 0, by = 0;                              // on a phone, a swipe down puts it away
    c.addEventListener('touchstart', function (e) { from = e.touches[0].clientY; by = 0; c.style.transition = 'none'; }, { passive: true });
    c.addEventListener('touchmove', function (e) { by = Math.max(0, e.touches[0].clientY - from); c.style.transform = by > 4 ? 'translateY(' + by + 'px)' : ''; }, { passive: true });
    c.addEventListener('touchend', function () { c.style.transition = ''; if (by > 60) { c.shut(); c.style.transform = 'translateY(120%)'; } else c.style.transform = ''; });
    c.shut = function () { clearInterval(timer); if (card === c) card = null; c.classList.remove('in'); c.inert = true; setTimeout(function () { c.remove(); }, 420); };
    return c;
  }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && card && !el('dialog[open]')) card.shut(); });
  document.addEventListener('tth:open', function () { if (card) card.shut(); });           // the newsletter sign-up opened (blogbar.js)

  /* ------------------------------------------------------------------ the walkthrough */
  var wide = window.matchMedia('(min-width: 1160px)'), coarse = window.matchMedia('(pointer: coarse)').matches;
  function link(p) { return function () { return [].filter.call(document.querySelectorAll('.masthead .sitenav a'), function (a) { return a.pathname === p; })[0]; }; }
  function at(sel) { return function () { return el(sel); }; }
  function extras() {                                  // what is in the menu besides the main sections
    var main = ['/', '/jobs/', '/apprenticeship/', '/communities/', '/blog/', '/games/', '/shop/'];
    return [].filter.call(document.querySelectorAll('#hut-destinations > a'), function (a) { return a.protocol !== 'mailto:' && !a.classList.contains('hut-user-link') && main.indexOf(a.pathname) < 0; });
  }
  function site() {
    var w = wide.matches, inMenu = !w, phone = innerWidth <= 730;      // on phones and tablets the sections are inside the menu
    var list = [                                       // in the order of the menu
      { on: link('/communities/'), menu: inMenu, t: 'Find your people', d: '50+ active tech groups across Africa, checked by us, with direct links to join. One payment, lifetime access.' },
      { on: link('/apprenticeship/'), menu: inMenu, t: 'Learn by building', d: 'Eight weeks on a real team project, with mentors. Software, marketing, design or content.' },
      { on: link('/jobs/'), menu: inMenu, t: 'Find work', d: 'Opportunities is our jobs board: roles, internships and graduate programmes, read from employers’ own hiring pages.' },
      { on: link('/games/'), menu: inMenu, t: 'Take a break', d: 'The Hut Arcade. Free games in your browser, and a leaderboard to climb.' },
      { on: link('/blog/'), menu: inMenu, t: 'Read up', d: 'Guides and explainers, plus the Daily Savannah: Kenya’s tech news in one short read.' },
      { on: link('/shop/'), menu: inMenu, t: 'Move faster', d: 'Free tools like the CV Pack, and paid lists, guides and CV help.' },
      { on: w ? at('#hut-destinations') : extras, menu: true, t: 'And everything else', d: w ? 'Press More for hackathons, events, remote jobs, tools and AI prompts.' : 'Hackathons, events, remote jobs, tools and AI prompts are here too.' },
      { on: at(phone ? '.hut-user-link' : '.hut-user'), menu: phone, t: 'Your account', d: (el('.hut-user.on') ? '' : 'Sign in with Google or your email. ') + 'Your matched jobs, saved roles and game scores are kept here.' },
      { on: at('.hut-join'), t: 'Don’t miss one', d: 'No time to keep checking? Opportunities go out every day on our free WhatsApp channel.' }
    ];
    if (!w) list.unshift({ on: at('.hut-toggle'), t: 'It’s all in this menu', d: 'Tap it on any page to get around. Here’s what you’ll find inside.' });
    return list.concat({ end: true, t: 'That’s the Hut. Where to first?', d: 'You can take this tour again from the menu.' });
  }
  function shelves() {                                 // the ones in view, without the empty end of the row
    var t = box(el('.arc-tabs'));
    return t ? [].filter.call(el('.arc-tabs').children, function (b) { return b.getBoundingClientRect().right <= t.right + 2; }) : null;
  }
  function arcade() {
    return [
      { on: shelves, t: 'Shelves', d: 'Each icon is a kind of game: shooters, racing, puzzles and more. ' + (coarse ? 'Tap one to open its shelf.' : 'Click one, or press the up and down arrows.') },
      { on: at('.arc-rail'), t: 'Pick a game', d: (coarse ? 'Swipe left or right.' : 'Use the left and right arrows.') + ' The whole screen changes to show you that game.' },
      { on: at('.arc-play'), t: 'Play', d: 'Games marked “Plays here” open on this site. The others open on their maker’s own site.' },
      { on: at('.arc-luck'), t: 'Can’t decide?', d: '“Surprise me” spins the shelves and picks one for you.' },
      { on: at('.arc-cup'), t: 'Get on the leaderboard', d: 'Join it, and the time you play counts. Every game has a leader to beat.' },
      { on: at('.masthead'), nav: true, t: 'The rest of the site', d: 'This menu hides so the games get the whole screen. ' + (coarse ? 'Tap the top edge to bring it back.' : 'Move your pointer to the top edge to bring it back.') }
    ];
  }

  var dlg = null, steps = [], now = 0, kind = 'site';
  function lenis() { return window.TTHMotion && window.TTHMotion.lenis; }
  function menu(open) {
    var b = el('.masthead .hut-toggle'), m = el('#hut-destinations');
    if (b && m && m.hidden === open) b.click();
  }
  function box(x) {                                    // one element, or several as one box; null if none of them shows
    var r = null;
    [].concat(x || []).forEach(function (n) {
      if (!n || !n.getClientRects().length) return;
      var b = n.getBoundingClientRect(); if (!b.width || !b.height) return;
      r = r ? { left: Math.min(r.left, b.left), top: Math.min(r.top, b.top), right: Math.max(r.right, b.right), bottom: Math.max(r.bottom, b.bottom) } : { left: b.left, top: b.top, right: b.right, bottom: b.bottom };
    });
    return r;
  }
  function ready(s) { menu(!!s.menu); return s.end || box(s.on()); }
  function build() {
    dlg = document.createElement('dialog'); dlg.className = 'gd-tour'; dlg.setAttribute('aria-labelledby', 'gdT'); dlg.setAttribute('aria-describedby', 'gdD');
    dlg.innerHTML = '<div class="gd-hole"></div><div class="gd-tip"><i class="gd-arrow"></i><div class="gd-top"><img src="/assets/img/favicon-192.png" alt="" width="42" height="42"><span class="gd-n"></span>' +
      '<button type="button" class="gd-skip">Skip</button></div><div aria-live="polite"><p class="gd-t" id="gdT"></p><p class="gd-d" id="gdD"></p></div>' +
      '<div class="gd-go"><a href="/jobs/">Find a job</a><a href="/apprenticeship/">Learn to build</a><a href="/blog/daily/">Read the news</a><a href="/games/">Play a game</a></div>' +
      '<div class="gd-foot"><span class="gd-dots" aria-hidden="true"></span><button type="button" class="gd-back">Back</button><button type="button" class="gd-next" autofocus>Next</button></div></div>';
    document.body.appendChild(dlg);
    dlg.querySelector('.gd-skip').addEventListener('click', stop);
    dlg.querySelector('.gd-back').addEventListener('click', function () { step(-1); });
    dlg.querySelector('.gd-next').addEventListener('click', function () { step(1); });
    dlg.addEventListener('keydown', function (e) { if (e.key === 'ArrowRight') step(1); else if (e.key === 'ArrowLeft') step(-1); else return; e.preventDefault(); });
    // The site's menu closes itself on any click or focus outside it. Ours are not meant for it.
    dlg.addEventListener('focusin', function (e) { e.stopPropagation(); });
    dlg.addEventListener('click', function (e) {
      e.stopPropagation();
      if (e.target.closest('.gd-tip')) return;
      // A press on the lit thing itself does what it would normally do; anywhere else moves on.
      var s = steps[now], x = s.end ? null : s.on(), r = box(x);
      if (r && x.click && x.matches('a[href],.arc-play') && e.clientX > r.left && e.clientX < r.right && e.clientY > r.top && e.clientY < r.bottom) { stop(); x.click(); } else step(1);
    });
    dlg.addEventListener('close', function () {
      menu(false); document.documentElement.classList.remove('nav-show'); if (lenis()) lenis().start();
      removeEventListener('resize', place); removeEventListener('scroll', place, true);
    });
  }
  function stop() { if (dlg && dlg.open) dlg.close(); }
  function step(d) {
    var n = now + d;
    while (steps[n] && !ready(steps[n])) n += d;       // a section this screen does not show is passed over
    if (!steps[n]) { if (d > 0) stop(); else ready(steps[now]); return; }
    now = n; draw();
  }
  function draw() {
    var s = steps[now], shown = steps.filter(function (x) { return !x.end && !x.skip; }), q = function (c) { return dlg.querySelector(c); };
    document.documentElement.classList.toggle('nav-show', !!s.nav);
    dlg.classList.toggle('end', !!s.end);
    q('.gd-n').textContent = s.end ? '' : (shown.indexOf(s) + 1) + ' of ' + shown.length;
    q('.gd-t').textContent = s.t; q('.gd-d').textContent = s.d;
    q('.gd-dots').innerHTML = shown.map(function (x) { return '<i' + (x === s ? ' class="on"' : '') + '></i>'; }).join('');
    q('.gd-back').hidden = shown[0] === s;
    q('.gd-next').textContent = s.end ? 'Done' : kind === 'arcade' && s === shown[shown.length - 1] ? 'Let’s play' : 'Next';
    q('.gd-skip').hidden = !!s.end;
    place(); if (s.nav) setTimeout(place, 340);        // the navbar takes a moment to slide in
  }
  function place() {
    if (!dlg || !dlg.open) return;
    var s = steps[now], hole = dlg.querySelector('.gd-hole'), tip = dlg.querySelector('.gd-tip'), arrow = dlg.querySelector('.gd-arrow');
    var W = dlg.clientWidth, H = dlg.clientHeight, m = el('#hut-destinations'), x = s.end ? null : s.on(), r = box(x);
    if (r && s.menu && !Array.isArray(x) && m && m.scrollHeight > m.clientHeight) { m.scrollTop = x.offsetTop - m.clientHeight / 2; r = box(x); }
    dlg.classList.toggle('whole', !r);
    if (!r) { hole.style.cssText = 'left:' + W / 2 + 'px;top:' + H / 2 + 'px;width:0;height:0'; tip.style.left = (W - tip.offsetWidth) / 2 + 'px'; tip.style.top = Math.max(12, (H - tip.offsetHeight) / 2) + 'px'; arrow.hidden = true; return; }
    var L = Math.max(5, r.left - 9), T = Math.max(5, r.top - 5), R = Math.min(W - 5, r.right + 9), B = Math.min(H - 5, r.bottom + 5);
    hole.style.cssText = 'left:' + L + 'px;top:' + T + 'px;width:' + (R - L) + 'px;height:' + (B - T) + 'px';
    var w = tip.offsetWidth, h = tip.offsetHeight, gap = 17, all = s.menu && !wide.matches ? box(m) : null, top, near = true;
    if (all && H - all.bottom - gap - 10 >= h) { top = all.bottom + gap; near = Math.abs(all.bottom - r.bottom) < 30; }      // below the whole menu, if it fits
    else if (H - B - gap - 10 >= h) top = B + gap;
    else if (T - gap - 10 >= h) top = T - gap - h;
    else { top = Math.max(12, Math.min(H - h - 12, T)); near = false; }
    var mid = (L + R) / 2, left = Math.max(12, Math.min(W - w - 12, mid - w / 2));
    if (!near && top < B && top + h > T) {             // no room above or below (a phone on its side): beside it, if that fits
      if (L - gap - w >= 6) left = L - gap - w; else if (W - R - gap - w >= 6) left = R + gap; else top = H - h - 12;
    }
    tip.style.left = left + 'px'; tip.style.top = top + 'px';
    arrow.hidden = !near; arrow.className = 'gd-arrow' + (top < T ? ' down' : ''); arrow.style.left = Math.max(26, Math.min(w - 26, mid - left)) + 'px';
  }
  function tour(which) {
    kind = which; if (card) card.shut();
    var g = guide(); g[kind] = 1; save('localStorage', 'tthGuide', g); visit.g = Date.now(); save('sessionStorage', 'tthVisit', visit); offered = true;
    if (!dlg) build();
    steps = kind === 'arcade' ? arcade() : site();
    steps.forEach(function (s) { s.skip = !ready(s); });          // so "3 of 8" counts only what this screen has
    now = -1; if (lenis()) lenis().stop();
    dlg.showModal(); addEventListener('resize', place); addEventListener('scroll', place, true);
    step(1);
  }
  wide.addEventListener('change', function () { if (dlg && dlg.open && kind === 'site') { steps = site(); steps.forEach(function (s) { s.skip = !ready(s); }); now = -1; step(1); } });

  var styled = false;
  function asked() {                                   // "Take the tour" in the menu
    if (!styled) { window.TTHTourAsked = true; return; }
    if (!arc) return tour('site');
    if (arc.dataset.state === 'open') return tour('arcade');
    var skip = arc.querySelector('.arc-skip'); if (skip) skip.click(); setTimeout(function () { tour('arcade'); }, 700);
  }
  document.addEventListener('tth:tour', asked);

  function offer() {
    var k = arc ? 'arcade' : 'site', g = guide();
    if (!show) { g[k + 'N'] = (g[k + 'N'] || 0) + 1; save('localStorage', 'tthGuide', g); visit.g = Date.now(); save('sessionStorage', 'tthVisit', visit); }
    offered = true;
    var c = put('gd-hello' + (arc ? ' gd-arc' : ''), 'Take a tour', '<img src="/assets/img/favicon-192.png" alt="" width="60" height="60"><div><p class="gd-t">' + (arc ? 'First time in the arcade?' : 'Karibu! Welcome to the Hut.') + '</p><p class="gd-d">' +
      (arc ? 'Here’s how to find your way around it. It takes 30 seconds.' : 'The site has a new look, and you can now sign in. Take a quick tour, and you’ll know where everything is.') +
      '</p></div><div class="gd-acts"><button type="button" class="gd-yes">Show me around</button><button type="button" class="gd-no">No thanks</button></div>', 25);
    var rail = arc && innerWidth < 768 && box(el('.arc-rail'));
    if (rail) { c.style.top = rail.bottom + 14 + 'px'; c.style.bottom = 'auto'; }      // under the games, clear of the Play button
    c.querySelector('.gd-yes').addEventListener('click', function () { tour(k); });
    c.querySelector('.gd-no').addEventListener('click', function () { var n = guide(); n[k] = 1; save('localStorage', 'tthGuide', n); c.shut(); });
  }
  function mayOffer() {
    var k = arc ? 'arcade' : 'site', g = guide();
    if (!keeps || g[k] || (g[k + 'N'] || 0) >= OFFERS || quiet || sells) return false;
    if ((visit.g || visit.c) && !arc) return false;    // once a visit, and not in one that has had the WhatsApp card
    return arc ? true : !deep || visit.p > 1;
  }

  /* ------------------------------------------------------------------ the WhatsApp card */
  var DAY = 864e5, active = 0, deepest = 0;
  function calm(at, days) { return Date.now() - (at || 0) >= days * DAY; }
  function mayJoin() {
    var j = read('localStorage', 'tthJoin'), n = j.n || 0;
    return keeps && window.TTHAccount && !window.TTHAccount.signedIn() && !j.off && n < JOIN_GAPS.length && calm(j.at, JOIN_GAPS[n]) && calm(wa().at, APART) &&
      !(visit.c || quiet || buying || arc || offered);
  }
  function mayAsk() {
    var w = wa(), n = w.n || 0;
    return !(!keeps || !calm(read('localStorage', 'tthJoin').at, APART) || w.off || n >= GAPS.length || Date.now() - (w.at || 0) < GAPS[n] * DAY || visit.c || visit.wa || quiet || buying || arc || offered);
  }
  function engaged() {                                 // reading this page properly, or moving around the site
    return Date.now() - (visit.g || 0) > 9e4 && ((active >= 45 && deepest >= .5) || (visit.p === 2 && active >= 25) || (visit.p > 2 && active >= 15));
  }
  function json(u) {
    return Promise.race([fetch(u).then(function (r) { return r.ok ? r.json() : null; }), new Promise(function (ok) { setTimeout(ok, 2500); })])
      .then(function (d) { return d && Date.now() - Date.parse(d.updated) < 3 * DAY ? d : null; }).catch(function () { return null; });      // old numbers are no numbers
  }
  function number(k) {
    var bold = function (n, s) { return n > 1 ? '<b>' + n + ' ' + s + '</b> ' : ''; };
    if (k === 'jobs' && path === '/jobs/') return json('/data/jobs-board.json').then(function (d) {      // the page has just read this file, so it is free
      return d ? bold(d.jobs.filter(function (j) { var t = Date.parse(j.date); return t <= Date.now() && t > Date.now() - 7 * DAY; }).length, 'roles went up in the last 7 days.') : '';
    });
    if (k !== 'hacks' && k !== 'any') return Promise.resolve('');
    return json('/data/hackathons.json').then(function (d) {
      var a = new Date(Date.now() + 3 * 36e5).toISOString().slice(0, 10), b = new Date(Date.now() + 3 * 36e5 + 7 * DAY).toISOString().slice(0, 10);
      return d ? bold(d.hackathons.filter(function (h) { return h.deadline >= a && h.deadline <= b; }).length, 'hackathons close in the next 7 days.') : '';
    });
  }
  function ask(nth) {
    var w = wa(), n = nth || (w.n || 0) + 1;
    var k = n === 3 ? 'last' : n === 2 ? 'back' : /^\/jobs\//.test(path) ? 'jobs' : /^\/hackathons\//.test(path) ? 'hacks' : /^\/blog\//.test(path) ? 'read' : 'any';
    if (!nth) { visit.c = 1; save('sessionStorage', 'tthVisit', visit); }
    return number(k).then(function (line) {
      if (!nth) {
        if (busy() || wa().off) { visit.c = 0; save('sessionStorage', 'tthVisit', visit); return; }      // something came up meanwhile: another time
        w.n = n; w.at = Date.now(); save('localStorage', 'tthWa', w);
      }
      var chat = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11.500a8 7.500 0 0 1-11.600 6.700L4 19.500l1.400-3.900A7.500 7.500 0 1 1 20 11.500z"/><path d="M9 11.500h.01M12.200 11.500h.01M15.400 11.500h.01"/></svg>';
      var c = put('gd-wa', 'Join our WhatsApp community', '<div class="gd-pic"><img src="/assets/img/favicon-192.png" alt="" width="54" height="54"><i>' + chat + '</i></div><p class="gd-t">' + SAY[k].t + '</p>' +
        '<div class="gd-in"><p class="gd-d">' + SAY[k].d.replace('{n}', line) + '</p><div class="gd-acts"><a class="gd-yes" href="' + CHANNEL + '" target="_blank" rel="noopener">Join on WhatsApp</a>' +
        '<button type="button" class="gd-no">I’m already in</button></div><p class="gd-f">Free. Your number stays private.</p></div><button type="button" class="gd-x" aria-label="Not now">&times;</button>', 30);
      c.querySelector('.gd-x').addEventListener('click', c.shut);
      c.querySelector('.gd-yes').addEventListener('click', function () { if (!nth) never(); c.shut(); });
      c.querySelector('.gd-no').addEventListener('click', function () { if (!nth) never(); c.shut(); });
    });
  }

  function join(looking) {
    var j = read('localStorage', 'tthJoin'), x = JOIN[/^\/jobs\//.test(path) ? 'jobs' : /^\/blog\//.test(path) ? 'read' : 'any'], matches = x.next === '/jobs/#foryou';
    if (!looking) { j.n = (j.n || 0) + 1; j.at = Date.now(); if (j.n >= JOIN_GAPS.length) j.off = 1; save('localStorage', 'tthJoin', j); visit.c = 1; save('sessionStorage', 'tthVisit', visit); }
    var c = put('gd-wa gd-join', 'Create an account', '<div class="gd-pic"><img src="/assets/img/favicon-192.png" alt="" width="54" height="54"><i><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4.500 20c.7-4 3.500-6 7.500-6s6.800 2 7.500 6"/></svg></i></div>' +
      '<p class="gd-t">' + x.t + '</p><div class="gd-in"><p class="gd-d">' + x.d + '</p><div class="gd-acts"><a class="gd-yes" href="' + (matches ? x.next : '/account/') + '">' + x.b + '</a><button type="button" class="gd-no">Not now</button></div><p class="gd-f">' + (matches ? 'Join later if you want to keep them.' : 'Google or email. Delete it any time.') + '</p></div><button type="button" class="gd-x" aria-label="Not now">&times;</button>', 30);
    c.querySelector('.gd-x').addEventListener('click', c.shut); c.querySelector('.gd-no').addEventListener('click', c.shut);
    c.querySelector('.gd-yes').addEventListener('click', function (e) {
      if (matches) { c.shut(); return; }                 // the jobs board shows matches before it asks for an account
      if (!window.TTHAccount || e.metaKey || e.ctrlKey) return;
      e.preventDefault(); c.shut(); window.TTHAccount.open({ why: x.next === '/account/' ? '' : 'Pick the roles you want once, and see only the ones that fit.', next: x.next });
    });
  }

  /* ------------------------------------------------------------------ once a second: is it time for either? */
  function depth() { var h = document.documentElement.scrollHeight; deepest = Math.max(deepest, (scrollY + innerHeight) / h); }
  addEventListener('scroll', depth, { passive: true }); depth();
  var touched = Date.now(); ['pointermove', 'pointerdown', 'keydown', 'scroll', 'touchmove'].forEach(function (t) { addEventListener(t, function () { touched = Date.now(); }, { passive: true }); });
  var since = 0, waits = arc ? 3 : deep ? 3 : 1;       // seconds before the tour is offered
  function second() {
    if (document.hidden) return;
    if (Date.now() - touched < 3e4) active++;
    if (arc && arc.dataset.state !== 'open') { since = 0; return; }
    since++;
    // On the home page the card would cover the search box, so it waits until they have gone past it.
    if (path === '/' && scrollY < innerHeight * .8) return;
    if (since >= waits && !offered && mayOffer() && !busy()) { offer(); return; }
    if (active < 15 || !engaged() || busy()) return;
    // Whichever has been shown less goes first; on the jobs board, that is the account when they are level.
    var a = mayAsk(), b = mayJoin(), more = (wa().n || 0) - (read('localStorage', 'tthJoin').n || 0);
    if (b && (!a || more > 0 || (more === 0 && /^\/jobs\//.test(path)))) join(); else if (a) ask();
  }

  window.TTHGuide = { tour: asked };
  var css = document.createElement('link'); css.rel = 'stylesheet'; css.href = '/assets/css/guide.css?v=2';
  css.onload = function () {
    styled = true;
    if (window.TTHTourAsked) { asked(); setInterval(second, 1000); return; }
    if (show === 'tour') setTimeout(offer, 600); else if (show === 'account') setTimeout(function () { join(true); }, 600); else if (show) setTimeout(function () { ask(+show.slice(8) || 1); }, 600);
    if (!show) setInterval(second, 1000);
  };
  document.head.appendChild(css);
})();
