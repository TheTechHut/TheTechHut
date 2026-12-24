/* The Hut Arcade: the console at the top of /games/. Shelves of games along the top, one tile in front, and
   the whole screen turned over to that game. Works with a mouse, a finger, the arrow keys and a gamepad.
   Needs games-data.js, arcade-scenes.js and arcade-launch.js. The plain directory lower down the page is
   untouched, so every game can still be reached without any of this. */
(function () {
  'use strict';
  var D = window.TTHGames, Sc = window.TTHScenes, Snd = window.TTHSound, L = window.TTHLaunch, arc = document.getElementById('main');
  if (!D || !Sc || !L || !arc) return;
  var $ = function (s) { return arc.querySelector(s); };
  var still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var by = {}, catName = {}; D.GAMES.forEach(function (g) { by[g.slug] = g; }); D.CATS.forEach(function (c) { catName[c[0]] = c[1]; });
  var LEGAL = { official: 'Official', 'open-source': 'Open source', shareware: 'Free shareware', indie: 'Free indie' };
  function keep(k, v) { try { if (v === undefined) return sessionStorage.getItem(k); sessionStorage.setItem(k, v); } catch (e) { return null; } }
  function host(u) { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return ''; } }
  function make(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html) e.innerHTML = html; return e; }

  /* ---- pictures ---- */
  var art = {};                                    // slug: promise of a loaded picture from its maker, or null
  function picture(slug) {
    if (art[slug]) return art[slug];
    var u = (D.ART || {})[slug];
    return (art[slug] = !u ? Promise.resolve(null) : new Promise(function (ok) { var i = new Image(); i.referrerPolicy = 'no-referrer'; i.decoding = 'async'; i.onload = function () { ok(i); }; i.onerror = function () { ok(null); }; i.src = u; }));
  }
  var alone = document.documentElement.classList.contains('arc-only');      // nothing below to scroll to
  function css(u) { return u ? 'url("' + u + '")' : 'none'; }

  /* ---- shelves ---- */
  var ICON = {
    show: 'M12 3l2.600 5.600 6.100.7-4.500 4.200 1.200 6L12 16.500 6.600 19.500l1.200-6L3.300 9.300l6.100-.7z', recent: 'M12 7v5l3.500 2M12 3.500a8.500 8.500 0 1 1-7.800 5.100M4 4v4.700h4.700',
    africa: 'M3 16V8.500A1.500 1.500 0 0 1 4.500 7H16l4.500 4.500V16H3zM3 12h17M8 7v5M13 7v5M7.500 18.500a1.700 1.700 0 1 0 0-3.400 1.700 1.700 0 0 0 0 3.400zM16.500 18.500a1.700 1.700 0 1 0 0-3.400 1.700 1.700 0 0 0 0 3.400z',
    code: 'M8.500 7l-5 5 5 5M15.500 7l5 5-5 5M13.500 5l-3 14', shooters: 'M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM12 2v5M12 17v5M2 12h5M17 12h5', strategy: 'M5 21V4M5 5h13l-3 4 3 4H5',
    racing: 'M4 20L10 4M20 20L14 4M12 5v2.500M12 11v3M12 17.500V20', puzzle: 'M4 4h7v7H4zM13 13h7v7h-7zM13 4h7v7h-7zM4 13h7v7H4z', arcade: 'M7 8h10a5 5 0 0 1 5 5.200c0 4-3.500 5-5.300 2.300L15.500 14h-7l-1.200 1.500C5.500 18.200 2 17.200 2 13.200A5 5 0 0 1 7 8zM7 10.500v3M5.500 12h3M16.500 11.500h.01M18.500 13h.01',
    sandbox: 'M12 3l8 4.500v9L12 21l-8-4.500v-9zM12 12l8-4.500M12 12v9M12 12L4 7.500', io: 'M9 14a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM17 20a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM6 20h.01M20 7h.01', retro: 'M4 5h16v11H4zM8 20h8M12 16v4M8 9l2.500 2L8 13M13 13h3', idle: 'M20 14.500A8.500 8.500 0 1 1 9.500 4 7 7 0 0 0 20 14.500z' };
  var SHOW = ['matatu-manager', 'krunker', 'slow-roads', 'shell-shockers', 'narrow-one', 'dashcraft', 'doom', 'lagos-life', 'little-alchemy-2', 'polytrack', 'openfront', 'kour', 'zombs-royale', 'bloxd', 'venge', 'cookie-clicker'];
  function recent() { try { return (JSON.parse(localStorage.getItem('tthRecent') || '[]')).filter(function (s) { return by[s]; }); } catch (e) { return []; } }
  var shelves = [['show', 'Showcase', SHOW]];
  if (recent().length) shelves.push(['recent', 'Jump back in', recent()]);
  D.CATS.forEach(function (c) { shelves.push([c[0], c[1], D.GAMES.filter(function (g) { return g.cat === c[0]; }).map(function (g) { return g.slug; })]); });

  var tabs = $('.arc-tabs'), rail = $('.arc-rail'), track = $('.arc-track'), info = $('.arc-info'), bg = $('.arc-bg'), shelf = 0, at = 0, places = {}, tiles = [], turn = 0, open = false, busy = false;

  var probe = make('i', 'arc-probe'); rail.appendChild(probe);      // as wide as a tile at rest, for the sums in slide()
  shelves.forEach(function (s, i) {
    var b = make('button', '', '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + ICON[s[0]] + '"/></svg><span>' + s[1] + '</span>'); b.type = 'button';
    b.addEventListener('click', function () { toShelf(i); }); tabs.appendChild(b);
  });

  function toShelf(i, slug, quiet) {
    var n = shelves.length; i = (i + n) % n; if (tiles.length) places[shelf] = at;
    shelf = i; var list = shelves[i][2]; [].forEach.call(tabs.children, function (b, j) { b.setAttribute('aria-pressed', String(j === i)); });
    var tb = tabs.children[i]; tabs.scrollTo({ left: tb.offsetLeft - tabs.clientWidth / 2 + tb.offsetWidth / 2, behavior: still ? 'auto' : 'smooth' });
    track.textContent = ''; tiles = list.map(function (s, j) {
      var b = make('button', 'arc-tile'); b.type = 'button'; b.setAttribute('aria-label', by[s].name); b.style.setProperty('--n', Math.min(j, 12)); b.dataset.i = j;
      var pic = make('i'); b.appendChild(pic); track.appendChild(b);
      setTimeout(function () { if (!b.isConnected) return; Sc.url(s, by[s].cat, 360, 360).then(function (u) { if (!pic.dataset.own) pic.style.backgroundImage = css(u); }); picture(s).then(function (im) { if (im) { pic.dataset.own = 1; pic.style.backgroundImage = css(im.src); } }); }, j * 18);
      return b;
    });
    rail.classList.remove('deal'); void rail.offsetWidth; rail.classList.add('deal');
    if (!quiet) Snd.shelf(i);
    var want = slug ? list.indexOf(slug) : (places[i] || 0); to(Math.max(0, want), true);
  }

  function to(i, quiet, hadFocus) {
    var n = tiles.length; if (!n) return; var last = at; i = (i + n) % n; at = i;
    var focus = hadFocus || track.contains(document.activeElement);
    tiles.forEach(function (b, j) { var me = j === i; b.classList.toggle('on', me); b.tabIndex = me ? 0 : -1; if (me) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
    if (focus) tiles[i].focus({ preventScroll: true });
    slide(); if (!quiet && last !== i) { Snd.move(i); if (navigator.vibrate && touched) try { navigator.vibrate(6); } catch (e) {} }
    show(by[shelves[shelf][2][i]]);
  }
  // The tile in front stays near the left edge, as on a console; on a phone it sits in the middle.
  function slide() {
    var css = getComputedStyle(rail), pad = parseFloat(css.paddingLeft), big = rail.clientHeight, step = probe.offsetWidth + parseFloat(getComputedStyle(track).columnGap);
    var x = -at * step; if (rail.clientWidth < 700) x += rail.clientWidth / 2 - big / 2 - pad; track.style.transform = 'translate3d(' + x + 'px,0,0)';
  }

  function show(g) {
    var my = ++turn; arc.style.setProperty('--glow', Sc.accent[g.cat]); glowTo(Sc.accent[g.cat]);
    info.classList.remove('in'); void info.offsetWidth; info.classList.add('in');
    $('.arc-kick').textContent = catName[g.cat]; $('.arc-name').textContent = g.name; $('.arc-by').textContent = g.by; $('.arc-line').textContent = g.line;
    $('.arc-name').classList.toggle('long', g.name.length > 17);
    var tags = $('.arc-tags'); tags.innerHTML = ''; [[g.embed ? 'Plays here' : 'Opens on ' + host(g.url), g.embed ? 'yes' : ''], [g.phone ? 'Phone and desktop' : 'Keyboard'], [LEGAL[g.legal]]].forEach(function (t) { var e = make('span', t[1]); e.textContent = t[0]; tags.appendChild(e); });
    var lv = make('span', 'amark'); lv.hidden = true; lv.setAttribute('data-arcade-slug', g.slug); tags.appendChild(lv);
    if (g.embed) { var ld = make('span', 'lead', '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 18h16M4.500 15L3 7l5 3.500L12 5l4 5.500L21 7l-1.500 8z"/></svg><span></span>'); ld.hidden = true; ld.setAttribute('data-leader', g.slug); tags.appendChild(ld); }
    document.dispatchEvent(new Event('tth:grid'));
    var play = $('.arc-play'); play.href = g.embed ? '/games/play/?g=' + encodeURIComponent(g.slug) : g.url; if (g.embed) { play.removeAttribute('target'); play.removeAttribute('rel'); } else { play.target = '_blank'; play.rel = 'noopener'; }
    play.querySelector('span').textContent = g.embed ? 'Play' : 'Play on ' + host(g.url);
    var word = $('.arc-count'); word.textContent = (at + 1) + ' / ' + tiles.length; keep('tthArcAt', g.slug);
    // The painted world comes up at once; the maker's own picture, when it has one, fades in over it.
    // Fast browsing skips the pictures in between.
    setTimeout(function () {
      if (my !== turn) return;
      var own = (D.ART || {})[g.slug], up = false;
      function put(world, im) { if (my === turn) { up = true; layer(world, im); } }
      function paint() { Sc.url(g.slug, g.cat, 1280, 720).then(function (u) { if (!up) put(u, null); }); }
      if (own) { var late = setTimeout(paint, 350); picture(g.slug).then(function (im) { clearTimeout(late); if (im) put('', im); else paint(); }); } else paint();
        [1, 2, -1].forEach(function (d) { var s = shelves[shelf][2][(at + d + tiles.length) % tiles.length]; picture(s); });
    }, busy ? 200 : 60);
  }
  function layer(world, im) {
    var l = make('div', 'arc-layer' + (im ? ' own' + (im.naturalWidth < 700 ? ' small' : '') : ''));
    if (im) { var soft = make('canvas', 'soft'); soft.width = 24; soft.height = 14; soft.getContext('2d').drawImage(im, 0, 0, 24, 14); l.appendChild(soft); }      // a tiny copy, stretched: a blur that costs nothing
    var sharp = make('div', 'sharp'); sharp.style.backgroundImage = css(im ? im.src : world); l.appendChild(sharp); bg.appendChild(l); void l.offsetWidth; l.classList.add('in');
    var old = [].slice.call(bg.querySelectorAll('.arc-layer')).slice(0, -1); setTimeout(function () { old.forEach(function (o) { o.remove(); }); }, still ? 0 : 750);
  }

  /* ---- drifting pixels in the colour of the game ---- */
  var fx = $('.arc-fx'), fc = fx.getContext('2d'), bits = [], glowC = [255, 157, 46], glowT = [255, 157, 46], inView = true, px = 0, py = 0;
  function glowTo(h) { glowT = [1, 3, 5].map(function (i) { return parseInt(h.substr(i, 2), 16); }); }
  for (var i = 0; i < 44; i++) bits.push({ x: Math.random(), y: Math.random(), s: 2 + Math.random() * 7, v: .012 + Math.random() * .035, w: Math.random() * 6 });
  var sparks = [];
  function burst(x, y, n) { if (still) return; var cols = ['#fbb91e', '#2ecc71', '#f7941d', '#ffffff', '#19af87']; for (var i = 0; i < n; i++) { var a = Math.random() * 6.283, v = 120 + Math.random() * 460; sparks.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 190, s: 5 + Math.random() * 9, c: cols[i % 5], t: 0, r: Math.random() * 6 }); } }
  var lastT = 0; function drift(t) {
    if (!open || still) return; if (!inView || document.hidden) { setTimeout(function () { requestAnimationFrame(drift); }, 300); return; }
    var dt = Math.min(.05, (t - lastT) / 1000 || 0); lastT = t; var w = fx.clientWidth, h = fx.clientHeight; if (fx.width !== w || fx.height !== h) { fx.width = w; fx.height = h; } fc.clearRect(0, 0, w, h);
    glowC = glowC.map(function (v, i) { return v + (glowT[i] - v) * Math.min(1, dt * 4); });
    bits.forEach(function (b) { b.y -= b.v * dt * 2; if (b.y < -.03) { b.y = 1.03; b.x = Math.random(); } var a = .16 + .3 * (.5 + .5 * Math.sin(t / 900 + b.w)); fc.fillStyle = 'rgba(' + glowC.map(Math.round) + ',' + a + ')'; fc.fillRect((b.x + px * b.s * .0022) * w, (b.y + py * b.s * .0022) * h, b.s, b.s); });
    sparks = sparks.filter(function (p) { p.t += dt; p.vy += 900 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.r += dt * 7; if (p.t > 1.5) return false; fc.save(); fc.globalAlpha = 1 - p.t / 1.5; fc.translate(p.x, p.y); fc.rotate(p.r); fc.fillStyle = p.c; fc.fillRect(-p.s / 2, -p.s / 2, p.s, p.s); fc.restore(); return true; });
    pads(t); requestAnimationFrame(drift);
  }

  /* ---- playing ---- */
  function remember(s) { try { localStorage.setItem('tthRecent', JSON.stringify([s].concat(recent().filter(function (x) { return x !== s; })).slice(0, 12))); } catch (e) {} }
  function current() { return by[shelves[shelf][2][at]]; }
  function launchGame(e) {
    var g = current(); remember(g.slug); Snd.play(); if (!g.embed) return;                      // the link itself opens the maker's site
    if (e && (e.ctrlKey || e.metaKey || e.shiftKey || e.button)) return; if (e) e.preventDefault();
    var r = tiles[at].getBoundingClientRect(), z = make('div', 'arc-zoom'), go = function () { location.href = '/games/play/?g=' + encodeURIComponent(g.slug); };
    if (still) return go();
    z.style.cssText = 'left:' + r.left + 'px;top:' + r.top + 'px;width:' + r.width + 'px;height:' + r.height + 'px'; z.style.backgroundImage = tiles[at].firstChild.style.backgroundImage; document.body.appendChild(z);
    picture(g.slug).then(function (im) { if (!im) Sc.url(g.slug, g.cat, 1280, 720).then(function (u) { z.style.backgroundImage = css(u); }); });
    requestAnimationFrame(function () { requestAnimationFrame(function () { z.classList.add('full'); z.style.cssText = 'left:0;top:0;width:100vw;height:100vh;background-image:' + z.style.backgroundImage; }); }); setTimeout(go, 620);
  }
  addEventListener('pageshow', function (e) { if (e.persisted) document.querySelectorAll('.arc-zoom').forEach(function (z) { z.remove(); }); });

  function surprise() {
    if (busy) return; busy = true; var pool = D.GAMES.filter(function (g) { return !touched || g.phone; }), pick = pool[Math.random() * pool.length | 0], sh = shelves.findIndex(function (s) { return s[0] === pick.cat; });
    var end = shelves[sh][2].indexOf(pick.slug), land = function () { busy = false; to(end, true); Snd.win(); var r = tiles[end].getBoundingClientRect(), a = arc.getBoundingClientRect(); burst(r.left - a.left + r.width / 2, r.top - a.top + r.height / 2, 90); };
    toShelf(sh, null, true); if (still || tiles.length < 2) return land();
    var left = 14 + (Math.random() * 6 | 0), step = 0, j = ((end - left) % tiles.length + tiles.length * 9) % tiles.length;
    (function spin() { to(j + step); if (step++ >= left) return land(); setTimeout(spin, 55 + Math.pow(step / left, 3) * 250); })();
  }

  /* ---- hands on: mouse, finger, wheel, keys, gamepad ---- */
  var touched = matchMedia('(pointer: coarse)').matches;
  track.addEventListener('click', function (e) { var b = e.target.closest('.arc-tile'); if (!b || swiped) return; var i = +b.dataset.i; if (i === at) $('.arc-play').click(); else { to(i, false, true); } });
  var from = null, swiped = false; $('.arc-ui').addEventListener('pointerdown', function (e) { swiped = false; if (e.target.closest('.arc-tabs,a')) return; from = { x: e.clientX, y: e.clientY, i: at }; });
  addEventListener('pointermove', function (e) { if (!from) return; var d = e.clientX - from.x; if (Math.abs(d) < 14 || Math.abs(d) < Math.abs(e.clientY - from.y)) return; swiped = true; var n = from.i - Math.round(d / 74); n = Math.max(0, Math.min(tiles.length - 1, n)); if (n !== at) to(n); });
  function drop() { from = null; setTimeout(function () { swiped = false; }, 0); } addEventListener('pointerup', drop); addEventListener('pointercancel', drop);
  var rolled = 0; arc.addEventListener('wheel', function (e) { if (!open || panelOn || Math.abs(e.deltaX) <= Math.abs(e.deltaY) || e.target.closest('.arc-tabs')) return; e.preventDefault(); rolled += e.deltaX; if (Math.abs(rolled) > 46) { to(at + Math.sign(rolled)); rolled = 0; } }, { passive: false });
  if (!touched && !still) arc.addEventListener('pointermove', function (e) { var r = arc.getBoundingClientRect(); px = (e.clientX - r.left) / r.width - .5; py = (e.clientY - r.top) / r.height - .5; bg.style.setProperty('--mx', px.toFixed(3)); bg.style.setProperty('--my', py.toFixed(3)); });
  $('.arc-play').addEventListener('click', launchGame); $('.arc-luck').addEventListener('click', surprise); $('.arc-prev').addEventListener('click', function () { to(at - 1); }); $('.arc-next').addEventListener('click', function () { to(at + 1); });
  addEventListener('keydown', function (e) {
    if (document.querySelector('dialog[open]')) return;                 // a sign-in window has the keys
    if (panelOn) { if (e.key === 'Escape') { e.preventDefault(); board(false); } return; }
    if (e.target.closest && e.target.closest('input,textarea,select,dialog')) return;
    if (!open || busy || e.ctrlKey || e.metaKey || e.altKey || !inView) return; var a = document.activeElement, mine = arc.contains(a);
    if (a && a !== document.body && !mine) return; if (a && a.closest && a.closest('.arc-tabs') && (e.key === 'Enter' || e.key === ' ')) return;
    if (e.key === 'ArrowRight') to(at + 1); else if (e.key === 'ArrowLeft') to(at - 1);
    else if ((mine || alone) && e.key === 'ArrowDown') toShelf(shelf + 1); else if ((mine || alone) && e.key === 'ArrowUp') toShelf(shelf - 1);
    else if (e.key === 'Enter' && track.contains(a)) $('.arc-play').click(); else if (e.key.toLowerCase() === 'r') surprise(); else if (e.key.toLowerCase() === 't') board(true); else return; e.preventDefault(); if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && tiles[at]) tiles[at].focus({ preventScroll: true });
  });
  var held = {}, padded = false;
  function pads(t) {
    var list = navigator.getGamepads ? navigator.getGamepads() : [], p = null; for (var i = 0; i < list.length; i++) if (list[i] && list[i].connected) { p = list[i]; break; } if (!p || document.querySelector('dialog[open]')) return; if (!padded) { padded = true; arc.classList.add('pad'); }
    var b = function (n) { return p.buttons[n] && p.buttons[n].pressed; }, ax = p.axes[0] || 0, ay = p.axes[1] || 0;
    if (panelOn) { if (Math.abs(ay) > .25 || b(12) || b(13)) panel.scrollTop += (b(13) ? 1 : b(12) ? -1 : ay) * 11; var shut = b(1) || b(2); if (shut && !held.x) board(false); held.x = shut; return; }
    if (b(2) && !held.x) { held.x = 1; return board(true); } held.x = b(2);
    [['r', b(15) || ax > .6, function () { to(at + 1); }], ['l', b(14) || ax < -.6, function () { to(at - 1); }], ['d', b(13) || ay > .7 || b(5), function () { toShelf(shelf + 1); }], ['u', b(12) || ay < -.7 || b(4), function () { toShelf(shelf - 1); }],
      ['a', b(0), function () { remember(current().slug); if (current().embed) launchGame(); else location.href = '/games/play/?g=' + current().slug; }], ['y', b(3), surprise]].forEach(function (k) {
      if (!k[1]) { held[k[0]] = 0; return; } if (busy) return; if (!held[k[0]]) { held[k[0]] = t + 380; k[2](); } else if (t > held[k[0]] && /[lr]/.test(k[0])) { held[k[0]] = t + 110; k[2](); } });
  }

  /* ---- the leaderboards: a panel from the side, and a word when you do well ---- */
  var panel = $('.arc-panel'), scrim = $('.arc-scrim'), cup = $('.arc-cup'), boards = document.getElementById('arcade'), panelOn = false, wasOn = null;
  if (alone && boards) panel.appendChild(boards); else cup.hidden = true;
  function board(on) {
    if (on === panelOn || cup.hidden || (on && !open)) return; panelOn = on; cup.setAttribute('aria-expanded', String(on)); $('.arc-ui').inert = on;
    if (on) { wasOn = document.activeElement; panel.hidden = scrim.hidden = false; panel.scrollTop = 0; void panel.offsetWidth; arc.classList.add('boarded'); $('.arc-shut').focus({ preventScroll: true }); Snd.shelf(5); }
    else { arc.classList.remove('boarded'); Snd.move(2); setTimeout(function () { if (!panelOn) panel.hidden = scrim.hidden = true; }, still ? 0 : 380); (wasOn && wasOn !== document.body && arc.contains(wasOn) ? wasOn : cup).focus({ preventScroll: true }); if (location.hash === '#arcade') history.replaceState(null, '', location.pathname + location.search); }
  }
  cup.addEventListener('click', function () { board(true); }); scrim.addEventListener('click', function () { board(false); }); $('.arc-shut').addEventListener('click', function () { board(false); });
  panel.addEventListener('keydown', function (e) {                    // Tab goes round inside the panel
    if (e.key !== 'Tab') return; var f = [].filter.call(panel.querySelectorAll('button,a[href],input'), function (x) { return x.offsetWidth && !x.disabled; }), a = f[0], z = f[f.length - 1];
    if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
  });

  // Back from a game without having joined: offer to put that time on the board. Asked again only after more play.
  function mins(s) { var m = Math.max(1, Math.round(s / 60)); return m < 60 ? m + (m === 1 ? ' minute' : ' minutes') : Math.floor(m / 60) + ' h ' + m % 60 + ' min'; }
  var asked = null;
  function invite() {
    var g = window.TTHArcade && TTHArcade.guest && TTHArcade.guest(); if (!g || cup.hidden) { if (asked) { asked.remove(); asked = null; } return; }
    if (asked || !open || panelOn || busy || g.secs < (+keep('tthAsked') || 0) + 60) return;
    var c = asked = make('div', 'arc-ask', cup.querySelector('svg').outerHTML + '<div><b></b><span>Put it on the leaderboard?</span><div><button type="button" class="yes">Add my time</button><button type="button">Not now</button></div></div>');
    c.setAttribute('role', 'group'); c.setAttribute('aria-label', 'Join the leaderboard');
    c.querySelector('b').textContent = 'You played ' + mins(g.secs) + (g.games === 1 && by[g.slug] ? ' of ' + by[g.slug].name : ''); $('.arc-asks').appendChild(c); void c.offsetWidth; c.classList.add('in'); Snd.shelf(3);
    function done() { keep('tthAsked', String(g.secs)); c.classList.remove('in'); asked = null; setTimeout(function () { c.remove(); }, 350); }
    c.querySelector('.yes').addEventListener('click', function () { done(); board(true); var n = document.getElementById('anick'); if (n && !touched) n.focus({ preventScroll: true }); });
    c.querySelector('.yes').nextSibling.addEventListener('click', function () { done(); if (tiles[at]) tiles[at].focus({ preventScroll: true }); });
  }

  var waiting = [], talking = false;
  function toast() {
    if (talking || !open || !waiting.length) return; talking = true; var w = waiting.shift(), t = make('div', 'arc-toast', cup.querySelector('svg').outerHTML + '<p><b></b><span></span></p>');
    t.querySelector('b').textContent = w[0]; t.querySelector('span').textContent = w[1]; $('.arc-toasts').appendChild(t); void t.offsetWidth; t.classList.add('in'); Snd.win();
    var r = t.getBoundingClientRect(), a = arc.getBoundingClientRect(); burst(r.left - a.left + r.width / 2, r.top - a.top + r.height / 2, 70);
    setTimeout(function () { t.classList.remove('in'); setTimeout(function () { t.remove(); talking = false; toast(); }, 400); }, 4600);
  }
  // What this player had last time is kept in the browser, so only something new is celebrated.
  function news(d, p) {
    invite();
    if (d && d.claimed) waiting.push(['You’re on the board', mins(d.claimed) + ' added' + (d.me && d.me.rank ? ': you’re number ' + d.me.rank + ' this month' : '')]);
    var tag = cup.querySelector('b'), me = d && d.me; if (!p) { tag.hidden = true; cup.setAttribute('aria-label', 'Leaderboard'); try { localStorage.removeItem('tthTrophies'); } catch (e) {} return; }
    if (!me) return; tag.hidden = !me.rank; tag.textContent = '#' + me.rank; cup.setAttribute('aria-label', 'Leaderboard' + (me.rank ? ', you are number ' + me.rank + ' this month' : ''));
    var had = null; try { had = JSON.parse(localStorage.getItem('tthTrophies') || 'null'); } catch (e) {} if (had && had.pid !== p.pid) had = null;
    var got = (window.TTHBadges || []).filter(function (b) { return b[2](me); }), month = new Date(Date.now() + 108e5).toISOString().slice(0, 7), rank = me.secs >= 60 ? me.rank || 0 : 0;
    if (had) {
      got.forEach(function (b) { if (had.badges.indexOf(b[0]) < 0) waiting.push(['Badge earned: ' + b[0], b[1]]); });
      if (rank && had.month === month && had.rank && rank < had.rank) waiting.push(['You’re now number ' + rank, rank === 1 ? 'Top of the board this month' : 'Up from number ' + had.rank + ' this month']);
    }
    try { localStorage.setItem('tthTrophies', JSON.stringify({ pid: p.pid, month: month, rank: rank, badges: (had ? had.badges : []).concat(got.map(function (b) { return b[0]; })).filter(function (x, i, l) { return l.indexOf(x) === i; }) })); } catch (e) {}
    toast();
  }
  document.addEventListener('DOMContentLoaded', function () { if (window.TTHArcade) { TTHArcade.onUpdate(news); if (!TTHArcade.player()) news(null, null); } });

  /* ---- sound button and clock ---- */
  var sb = arc.querySelectorAll('.arc-sound'); function sound() { [].forEach.call(sb, function (b) { b.setAttribute('aria-pressed', String(Snd.on)); b.querySelector('span').textContent = Snd.on ? 'Sound on' : 'Sound off'; }); }
  [].forEach.call(sb, function (b) { b.addEventListener('click', function () { Snd.set(!Snd.on); sound(); if (Snd.on) Snd.wake().then(function () { Snd.move(4); }); }); }); sound();
  function clock() { try { $('.arc-clock').textContent = new Date().toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit', hour12: false }); } catch (e) {} } clock(); setInterval(clock, 15000);

  /* ---- the door ---- */
  var cv = $('.arc-hut'), stopIdle = null;
  function enter(slug) {
    open = true; arc.dataset.state = 'open'; if (stopIdle) stopIdle(); keep('tthArcIn', '1');
    var sh = 0; if (slug && SHOW.indexOf(slug) < 0) sh = shelves.findIndex(function (s) { return s[0] === by[slug].cat; }); var m = /[?&]cat=([a-z]+)/.exec(location.search); if (m && catName[m[1]] && !slug) sh = shelves.findIndex(function (s) { return s[0] === m[1]; });
    toShelf(sh, slug, true); requestAnimationFrame(drift); setTimeout(toast, 1600); setTimeout(invite, 1800);
  }
  function loaded(ms) { var list = SHOW.map(picture), out = []; list.forEach(function (p) { p.then(function (i) { if (i) out.push(i); }); }); SHOW.concat(['tetris', 'wordle', 'lichess', 'orb-farm', 'antimatter-dimensions', 'diablo', 'bitburner']).forEach(function (s, n) { setTimeout(function () { var c = document.createElement('canvas'); c.width = c.height = 220; Sc.paint(c.getContext('2d'), 220, 220, s, by[s].cat); out.push(c); }, 60 + n * 45); }); return out; }
  function start() {
    if (arc.dataset.state !== 'gate') return; var pics = loaded(); arc.dataset.state = 'launch';
    var hold = make('div'); hold.style.height = arc.offsetHeight + 'px'; arc.parentNode.insertBefore(hold, arc.nextSibling);
    document.documentElement.classList.add('arc-lock'); if (window.TTHMotion && TTHMotion.lenis) TTHMotion.lenis.stop();
    Snd.wake().then(function () {
      return L.go({ canvas: cv, pics: pics, skipOn: arc, say: function (t) { $('.arc-say').textContent = t; }, bar: function (v) { $('.arc-bar i').style.transform = 'scaleX(' + v + ')'; }, title: function (v) { arc.classList.toggle('titled', v); } });
    }).then(function () {
      hold.remove(); document.documentElement.classList.remove('arc-lock'); if (window.TTHMotion && TTHMotion.lenis) TTHMotion.lenis.start(); arc.classList.remove('titled'); arc.classList.add('landed'); setTimeout(function () { arc.classList.remove('landed'); }, 1400);
      enter(); var top = arc.getBoundingClientRect().top + scrollY - (document.querySelector('.masthead') || { offsetHeight: 0 }).offsetHeight; scrollTo({ top: Math.max(0, top), behavior: 'instant' }); tiles[0].focus({ preventScroll: true });
      setTimeout(function () { burst(fx.clientWidth * .5, fx.clientHeight * .45, 110); }, 120);
    });
  }
  $('.arc-enter').addEventListener('click', function (e) { e.preventDefault(); if (still) { Snd.wake().then(function () { Snd.win(); }); enter(); tiles[0].focus({ preventScroll: true }); } else start(); });
  $('.arc-skip').addEventListener('click', function (e) { e.preventDefault(); enter(); tiles[0].focus({ preventScroll: true }); });
  addEventListener('hashchange', function () { if (location.hash === '#arcade') { if (!open) enter(); board(true); } });
  $('.arc-again').addEventListener('click', function () { open = false; bg.textContent = ''; arc.dataset.state = 'gate'; start(); });
  addEventListener('pointerdown', function first() { if (open) Snd.wake(); }, { passive: true }); addEventListener('keydown', function () { if (open) Snd.wake(); });
  if ('IntersectionObserver' in window) new IntersectionObserver(function (e) { inView = e[0].intersectionRatio > .35; }, { threshold: [0, .35, .7] }).observe(arc);
  addEventListener('resize', slide);
  /* ---- the navbar slides away and comes back for a pointer at the top edge, a tap up there, or Tab ---- */
  var nav = document.querySelector('.masthead');
  if (alone && nav) (function () {
    var cl = document.documentElement.classList, timer = 0, edge = make('button', 'arc-edge'); edge.type = 'button'; edge.setAttribute('aria-label', 'Show the site menu'); document.body.insertBefore(edge, document.body.firstChild);
    function inside() { cl.add('nav-in'); clearTimeout(timer); }
    function away(wait) { clearTimeout(timer); timer = setTimeout(function () { var t = nav.querySelector('.hut-toggle[aria-expanded="true"]'); if (t) t.click(); if (nav.contains(document.activeElement)) document.activeElement.blur(); cl.remove('nav-in'); }, wait); }
    cl.add('nav-away');
    if (keep('tthArcIn')) cl.remove('nav-in'); else { inside(); away(2200); }                    // seen once on arrival, so people know it is there
    edge.addEventListener('click', function (e) { inside(); if (e.detail === 0) setTimeout(function () { var a = nav.querySelector('.wordmark'); if (a) a.focus(); }, 60); });
    nav.addEventListener('focusin', inside); nav.addEventListener('focusout', function (e) { if (!nav.contains(e.relatedTarget) && !nav.matches(':hover')) away(200); });
    var over = false;
    addEventListener('pointermove', function (e) {
      if (e.pointerType === 'touch') return; var on = e.clientY < 16 || nav.contains(e.target);
      if (on) inside(); else if (over) away(380); over = on;
    }, { passive: true });
    addEventListener('pointerdown', function (e) { if (cl.contains('nav-in') && !nav.contains(e.target) && e.target !== edge) away(0); }, { passive: true });
    addEventListener('keydown', function (e) { if (e.key === 'Escape' && cl.contains('nav-in')) { away(0); if (open && tiles[at]) tiles[at].focus({ preventScroll: true }); } });
  })();

  arc.classList.add('ready');
  // Already been in during this visit (or back from a game): straight to the console, on the same game.
  var was = keep('tthArcAt'), link = location.hash.slice(1); if (by[link]) enter(link); else if (link === 'arcade' && !cup.hidden) { enter(by[was] ? was : null); board(true); setTimeout(function () { panel.scrollTop = 0; }, 120); } else if (keep('tthArcIn')) enter(by[was] ? was : null); else { stopIdle = L.idle(cv, still); setTimeout(function () { Sc.url(SHOW[0], by[SHOW[0]].cat, 1280, 720); Sc.url(SHOW[0], by[SHOW[0]].cat, 360, 360); }, 500); }      // the first backdrop, ready before the door opens
})();
