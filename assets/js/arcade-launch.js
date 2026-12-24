/* The Hut Arcade: the way in. A night on the savannah, the sun of the Tech Hut logo coming up ray by ray
   behind the hut, the door opening, and a flight through it into the games. All of the sound is played by
   the code below (thumb piano, hand drum, shaker, a rising wind); there are no audio files.

   TTHSound   .on (yes or no), .set(on), .wake() after a tap, and the small sounds of the console
   TTHLaunch  .idle(canvas) draws the waiting scene; .go(opts) plays the launch and resolves when it is over */
(function () {
  'use strict';
  var S = window.TTHScenes;

  /* ------------------------------------------------------------------ sound */
  var AC = window.AudioContext || window.webkitAudioContext, ac = null, master = null, room = null, noiseBuf = null;
  var on = true; try { on = localStorage.getItem('tthSound') !== 'off'; } catch (e) {}
  // G major pentatonic, up from G3: any two of these notes sound good together
  var SCALE = [196, 220, 246.94, 293.66, 329.63, 392, 440, 493.88, 587.33, 659.26, 783.99, 880, 987.77, 1174.66, 1318.51, 1567.98, 1760, 1975.53];

  function wake() {
    if (!AC) return Promise.resolve();
    if (!ac) {
      try { ac = new AC(); } catch (e) { AC = null; return Promise.resolve(); }
      master = ac.createGain(); master.gain.value = on ? .55 : 0;
      var squash = ac.createDynamicsCompressor(); squash.threshold.value = -14; master.connect(squash); squash.connect(ac.destination);
      noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); var d = noiseBuf.getChannelData(0); for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      var ir = ac.createBuffer(2, ac.sampleRate * 1.6, ac.sampleRate); for (var ch = 0; ch < 2; ch++) { var x = ir.getChannelData(ch); for (var j = 0; j < x.length; j++) x[j] = (Math.random() * 2 - 1) * Math.pow(1 - j / x.length, 3); }
      var conv = ac.createConvolver(); conv.buffer = ir; room = ac.createGain(); room.gain.value = .32; room.connect(conv); conv.connect(master);
    }
    if (ac.state !== 'suspended') return Promise.resolve();
    // never let a sleeping sound card hold up the picture
    return Promise.race([ac.resume().catch(function () {}), new Promise(function (r) { setTimeout(r, 250); })]);
  }
  function live() { return ac && on && ac.state === 'running'; }
  function env(t, peak, attack, fall) { var g = ac.createGain(); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(peak, t + attack); g.gain.exponentialRampToValueAtTime(.0001, t + attack + fall); g.connect(master); return g; }
  function osc(type, f, t, end, to) { var o = ac.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.connect(to); o.start(t); o.stop(end); return o; }
  function hiss(t, len, type, f, q, to) { var s = ac.createBufferSource(); s.buffer = noiseBuf; s.loop = true; var b = ac.createBiquadFilter(); b.type = type; b.frequency.setValueAtTime(f, t); b.Q.value = q; s.connect(b); b.connect(to); s.start(t, Math.random()); s.stop(t + len); return b; }
  function pluck(f, t, v) {                         // a tine of a thumb piano
    var g = env(t, v, .003, .85); g.connect(room); osc('sine', f, t, t + .95, g); osc('triangle', f * 1.003, t, t + .95, g);
    var k = env(t, v * .32, .002, .10); osc('sine', f * 5.4, t, t + .14, k); hiss(t, .03, 'bandpass', 3200, 2, env(t, v * .3, .001, .025));
  }
  function drum(t, v, high) { var g = env(t, v, .003, high ? .16 : .36); g.connect(room); var o = osc('sine', high ? 330 : 150, t, t + .45, g); o.frequency.exponentialRampToValueAtTime(high ? 190 : 52, t + .12); hiss(t, .06, 'bandpass', high ? 1700 : 700, 1.2, env(t, v * .4, .001, .05)); }
  function shake(t, v) { hiss(t, .07, 'highpass', 6200, .6, env(t, v, .012, .045)); }
  function wind(t, len, from, to, v) { var g = ac.createGain(); g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(v, t + len * .85); g.gain.exponentialRampToValueAtTime(.0001, t + len + .25); g.connect(master); g.connect(room); var b = hiss(t, len + .3, 'bandpass', from, 1.1, g); b.frequency.exponentialRampToValueAtTime(to, t + len); }

  var T = { rise: 1.25, open: 2.75, warp: 3.45, land: 5.05, end: 5.7 }, RAYS = 17;
  function rayAt(i) { return T.rise + .28 + i * .062; }      // when ray i of the sun shoots out
  function score(t) {
    [0, 2, 4, 5, 4, 2, 5, 7].forEach(function (n, i) { pluck(SCALE[n], t + .06 + i * .15, .2); });
    for (var b = 0; b * .15 < T.warp; b++) { shake(t + b * .15, b % 2 ? .05 : .09); if (b % 4 === 0) drum(t + b * .15, .5); else if (b % 8 === 3 || b % 8 === 6) drum(t + b * .15, .24, true); }
    for (var i = 0; i < RAYS; i++) pluck(SCALE[i], t + rayAt(i), .16 + i * .006);
    [0, 5, 7, 10].forEach(function (n) { var g = env(t + T.open, .055, .5, 1.5); g.connect(room); osc('sawtooth', SCALE[n] / 2, t + T.open, t + T.open + 2.1, g); });
    wind(t + T.open, T.land - T.open, 180, 5200, .3);
    for (var r = 0, at = T.warp, gap = .16; at < T.land - .03; r++) { drum(t + at, .2 + r * .012, r % 3 === 2); at += gap; gap = Math.max(.045, gap * .88); }
    win(t + T.land);
  }
  function win(t) { drum(t, .8); [0, 5, 7, 9, 10, 12, 15].forEach(function (n, i) { pluck(SCALE[n], t + i * .045, .2); }); hiss(t, .9, 'highpass', 5000, .4, env(t, .13, .004, .8)); }

  window.TTHSound = {
    wake: wake,
    get on() { return on; },
    set: function (v) { on = v; try { localStorage.setItem('tthSound', v ? 'on' : 'off'); } catch (e) {} if (master) master.gain.setTargetAtTime(v ? .55 : 0, ac.currentTime, .03); },
    move: function (i) { if (live()) { var n = ((i % 20) + 20) % 20; pluck(SCALE[3 + (n > 10 ? 20 - n : n)], ac.currentTime, .13); } },
    shelf: function (i) { if (live()) { var t = ac.currentTime; drum(t, .3, true); pluck(SCALE[2 + i % 8], t, .13); pluck(SCALE[4 + i % 8], t + .07, .13); } },
    play: function () { if (live()) { var t = ac.currentTime; wind(t, .5, 300, 4200, .22); win(t + .06); } },
    win: function () { if (live()) win(ac.currentTime); },
    hush: function () { if (master) { var m = master.gain, t = ac.currentTime; m.cancelScheduledValues(t); m.setTargetAtTime(0, t, .05); } }
  };

  /* ---------------------------------------------------------------- picture */
  function clamp(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function ease(v) { v = clamp(v); return v * v * (3 - 2 * v); }
  function back(v) { v = clamp(v) - 1; return 1 + 2.7 * v * v * v + 1.7 * v * v; }
  function mix(a, b, k) { return a.map(function (v, i) { return v + (b[i] - v) * k | 0; }); }
  function rgb(a) { return 'rgb(' + a + ')'; }
  var NIGHT = [[4, 14, 34], [10, 34, 72], [20, 62, 104], [38, 92, 118]], DAWN = [[13, 52, 104], [94, 64, 122], [240, 122, 52], [255, 204, 96]];
  var r0 = S.rng('hut-night'), STAR = [], GRASS = [], FLY = [];
  for (var i = 0; i < 170; i++) STAR.push([r0(), r0() * .72, .6 + r0() * 1.7, r0() * 6]);
  for (i = 0; i < 130; i++) GRASS.push([r0() * 1.1 - .05, .03 + r0() * .07, (r0() - .5) * .03]);
  for (i = 0; i < 26; i++) FLY.push([r0(), .66 + r0() * .28, r0() * 6, .4 + r0()]);

  // sun: 0 night to 1 day. zoom: 1 outside to 26 through the door. rays: seconds since launch, or null.
  function world(c, w, h, t, sun, door, zoom, clock) {
    var tight = w < 900, u = tight ? Math.min(h * .27, w * .6) : Math.min(h * .62, w * .62), ground = h * (tight ? .90 : .86), cx = w * (w < 900 ? .5 : .73);
    if (clock != null) { var k = ease(clock / 1.3); cx += (w * .5 - cx) * k; ground += (h * .77 - ground) * k; u += (Math.min(h * .5, w * .74) - u) * k; }
    var sky = c.createLinearGradient(0, 0, 0, ground); NIGHT.forEach(function (n, j) { sky.addColorStop(j / 3, rgb(mix(n, DAWN[j], sun))); }); c.fillStyle = sky; c.fillRect(0, 0, w, h);
    c.save();
    var dy = ground - u * .15; c.translate(cx, dy); c.scale(zoom, zoom); c.translate(-cx, -dy);
    if (sun < .98) STAR.forEach(function (s) { c.globalAlpha = (1 - sun) * (.45 + .5 * Math.sin(t * 1.6 + s[3])); c.fillStyle = '#fff'; c.fillRect(s[0] * w, s[1] * h, s[2], s[2]); }); c.globalAlpha = 1;
    // the sun from the logo
    var R = u * .47, sy = ground - u * .55 + (1 - back(sun)) * u * .95;
    if (sun > .01) {
      S.glow(c, cx, sy, u * 1.7, 'rgba(255,170,60,.75)', .9 * sun);
      c.fillStyle = '#fbb91e'; c.beginPath(); c.arc(cx, sy, R, 0, 7); c.fill();
      if (clock != null) { c.strokeStyle = '#f7941d'; c.lineCap = 'round'; c.lineWidth = u * .026;
        for (var j = 0; j < RAYS; j++) { var p = back((clock - rayAt(j)) / .3); if (clock < rayAt(j)) continue; var a = Math.PI * (.9 + 1.2 * j / (RAYS - 1)), len = (j % 2 ? .20 : .34) * u * p, r = R * 1.13 + Math.sin(t * 3 + j) * u * .008; c.beginPath(); c.moveTo(cx + Math.cos(a) * r, sy + Math.sin(a) * r); c.lineTo(cx + Math.cos(a) * (r + len), sy + Math.sin(a) * (r + len)); c.stroke(); } }
    }
    // land: far city, hills, trees
    var far = rgb(mix([12, 34, 62], [112, 52, 88], sun)), near = rgb(mix([7, 22, 42], [52, 26, 62], sun)), soil = rgb(mix([4, 14, 28], [28, 16, 40], sun)), rr = S.rng('city');
    c.fillStyle = far; for (var x = 0; x < w;) { var bw = 22 + rr() * 34, bh = 14 + rr() * rr() * h * .15; c.fillRect(x, ground - h * .035 - bh, bw, bh + h * .05); for (var q = 0; q < 5; q++) { c.fillStyle = 'rgba(255,214,120,' + (.25 + .5 * rr()) + ')'; c.fillRect(x + 4 + rr() * (bw - 10), ground - h * .035 - bh + 5 + rr() * Math.max(bh - 12, 2), 2.5, 3.5); } c.fillStyle = far; x += bw + rr() * 12; }
    c.fillStyle = near; c.beginPath(); c.moveTo(-9, h); for (x = -9; x <= w + 20; x += 20) c.lineTo(x, ground - h * .03 + Math.sin(x / w * 7) * h * .016); c.lineTo(w + 9, h); c.fill();
    S.acacia(c, w * (w < 900 ? .06 : .06), ground + 4, u * .62, near); S.acacia(c, w * .95, ground + 6, u * .82, near); if (w > 900) S.acacia(c, w * .40, ground, u * .36, near);
    c.fillStyle = soil; c.fillRect(-w, ground - 1, w * 3, h * 2);
    // a matatu goes by now and then
    var road = ground + Math.min((h - ground) * .55, h * .085), mx = ((t * .085 + .15) % 1.5) * w * 1.2 - w * .2 + (clock ? Math.pow(clock, 2.6) * w * .28 : 0), mw = Math.max(90, w * .10);
    c.fillStyle = 'rgba(255,255,255,.06)'; c.fillRect(-w, road, w * 3, 3);
    S.hut(c, cx, ground + u * .012, u, door, 1 - sun);
    // its name on the roof, as in the logo, and arcade bulbs along the eaves
    c.save(); c.translate(cx, ground + u * .012); c.textAlign = 'center'; c.fillStyle = '#fff'; c.shadowColor = 'rgba(255,255,255,.55)'; c.shadowBlur = u * .03 * (1 - sun);
    [['THE', -.865, .098], ['TECH', -.755, .126], ['HUT', -.625, .140]].forEach(function (n) { c.font = '800 ' + u * n[2] + 'px "Plus Jakarta Sans",Inter,sans-serif'; c.fillText(n[0], 0, u * n[1]); }); c.shadowBlur = 0;
    var BULB = ['#fbb91e', '#ff6a55', '#62aeff', '#ffffff', '#f7941d'];
    for (var b = 0; b < 27; b++) { var f = b / 26, side = f * 2 - 1, bx = side * .5 * u, by = (-1.12 + Math.abs(side) * .57) * u + u * .004, lit = ((b + (t * 5 | 0)) % 3) !== 0; if (lit) { c.globalAlpha = .28; c.fillStyle = BULB[b % 5]; c.beginPath(); c.arc(bx, by, u * .032, 0, 7); c.fill(); } c.globalAlpha = 1; c.fillStyle = lit ? BULB[b % 5] : '#27415c'; c.beginPath(); c.arc(bx, by, u * .0125, 0, 7); c.fill(); }
    c.restore();
    if (sun < .9) S.glow(c, cx, ground - u * .13, u * .5, 'rgba(255,190,80,.55)', (.65 + .1 * Math.sin(t * 5)) * (1 - sun)); if (door) S.glow(c, cx, ground - u * .14, u * (.5 + door * .5), 'rgba(255,236,170,.9)', door);
    if (zoom < 1.3) S.matatu(c, mx, road + 2 + Math.sin(t * 17) * .7, mw, '#19af87', '#0c2747', true);
    c.fillStyle = rgb(mix([2, 9, 20], [16, 9, 28], sun)); GRASS.forEach(function (g) { var gx = g[0] * w, gh = g[1] * h, sway = Math.sin(t * 1.3 + g[0] * 9) * 5; c.beginPath(); c.moveTo(gx - 4, h); c.quadraticCurveTo(gx, h - gh * .6, gx + g[2] * w + sway, h - gh); c.quadraticCurveTo(gx + 4, h - gh * .5, gx + 5, h); c.fill(); });
    if (sun < .9) FLY.forEach(function (f) { var a = clamp(Math.sin(t * f[3] + f[2])) * (1 - sun); if (a > .02) { c.globalAlpha = a; c.fillStyle = '#ffe48a'; c.beginPath(); c.arc((f[0] + Math.sin(t * .2 + f[2]) * .03) * w, (f[1] + Math.cos(t * .3 + f[2]) * .02) * h, 2.2, 0, 7); c.fill(); } }); c.globalAlpha = 1;
    c.restore();
  }

  // beyond the door: every game flies past
  var TILES = []; for (i = 0; i < 64; i++) TILES.push({ a: r0() * 6.283, d: .36 + r0() * .8, z: r0(), s: .8 + r0() * .5, k: i, spin: (r0() - .5) * .8 });
  function tunnel(c, w, h, p, pics, speed) {
    var g = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.hypot(w, h) * .56); g.addColorStop(0, '#ffe9a6'); g.addColorStop(.10, '#fbb91e'); g.addColorStop(.26, '#16805f'); g.addColorStop(.6, '#0c2f55'); g.addColorStop(1, '#061328'); c.fillStyle = g; c.fillRect(0, 0, w, h);
    var R = Math.max(w, h); c.lineCap = 'round';
    for (var j = 0; j < 70; j++) { var a = j * 2.399, z = 1 - ((j * .137 + p * 2.6) % 1), d = R * .10 / (z + .04), l = d * (1.25 + speed * .5); c.strokeStyle = ['#fbb91e', '#2ecc71', '#f7941d', '#ffffff'][j % 4]; c.globalAlpha = (1 - z) * .7; c.lineWidth = 1 + (1 - z) * 4; c.beginPath(); c.moveTo(w / 2 + Math.cos(a) * d, h / 2 + Math.sin(a) * d); c.lineTo(w / 2 + Math.cos(a) * l, h / 2 + Math.sin(a) * l); c.stroke(); }
    TILES.map(function (q) { return { q: q, z: 1 - ((q.z + p * 1.55) % 1) }; }).sort(function (a, b) { return b.z - a.z; }).forEach(function (o) {
      var q = o.q, k = 1 / (o.z * 5 + .14), d = q.d * R * .17 * k, s = q.s * R * .045 * k, x = w / 2 + Math.cos(q.a + p * .5) * d, y = h / 2 + Math.sin(q.a + p * .5) * d; if (x < -s || x > w + s || y < -s || y > h + s) return;
      c.globalAlpha = clamp((1 - o.z) * 3); c.save(); c.translate(x, y); c.rotate(q.spin + p * q.spin); c.beginPath(); if (c.roundRect) c.roundRect(-s * .5, -s * .5, s, s, s * .16); else c.rect(-s / 2, -s / 2, s, s); c.save(); c.clip();
      var im = pics.length && pics[q.k % pics.length]; if (im) { var iw = im.naturalWidth || im.width, ih = im.naturalHeight || im.height, m = Math.min(iw, ih); c.drawImage(im, (iw - m) / 2, (ih - m) / 2, m, m, -s / 2, -s / 2, s, s); } else { c.fillStyle = ['#19af87', '#fbb91e', '#f7941d', '#62aeff'][q.k % 4]; c.fillRect(-s, -s, s * 2, s * 2); }
      c.restore(); c.strokeStyle = 'rgba(255,255,255,.75)'; c.lineWidth = Math.max(1, s * .025); c.stroke(); c.restore(); }); c.globalAlpha = 1;
  }

  function fit(cv) { var q = Math.min(window.devicePixelRatio || 1, 1.5), w = cv.clientWidth, h = cv.clientHeight; if (cv.width !== Math.round(w * q) || cv.height !== Math.round(h * q)) { cv.width = Math.round(w * q); cv.height = Math.round(h * q); } var c = cv.getContext('2d'); c.setTransform(q, 0, 0, q, 0, 0); return [c, w, h]; }

  var idleFrame = 0, born = performance.now();
  function idle(cv, still) {
    var seen = true, io = 'IntersectionObserver' in window && new IntersectionObserver(function (e) { var was = seen; seen = e[0].isIntersecting; if (seen && !was && idleFrame) tick(); }); if (io) io.observe(cv);
    function tick() { var f = fit(cv); if (f[1] && f[2]) world(f[0], f[1], f[2], still ? 3 : (performance.now() - born) / 1000, 0, 0, 1, null); if (!still && seen) idleFrame = requestAnimationFrame(tick); }
    idleFrame = 1; tick(); if (still) addEventListener('resize', tick);
    return function () { cancelAnimationFrame(idleFrame); idleFrame = 0; if (io) io.disconnect(); };
  }

  // opts: canvas, pics (loaded images), say(text), bar(0..1), title(on), skipOn (element whose tap ends it early)
  function go(o) {
    var LINES = [[0, 'Walking up to the hut'], [.7, 'Charging the controllers'], [T.rise, 'Waking up the sun'], [2.05, 'Dusting the joysticks'], [T.open, 'Opening the door'], [T.warp, 'Letting the games out']];
    return new Promise(function (done) {
      var t0 = performance.now(), over = false, said = -1;
      if (live()) { master.gain.cancelScheduledValues(ac.currentTime); master.gain.value = .55; score(ac.currentTime + .02); }
      function finish(cut) {
        if (over) return; over = true; o.skipOn.removeEventListener('click', cutShort); removeEventListener('keydown', key, true);
        if (cut && live()) { window.TTHSound.hush(); setTimeout(function () { ac.close(); ac = null; wake().then(function () { window.TTHSound.win(); }); }, 160); }
        done();
      }
      function cutShort() { finish(true); }
      function key(e) { if (e.key === 'Escape' || e.key === ' ' || e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); if (performance.now() - t0 > 350) finish(true); } }
      setTimeout(function () { if (!over) o.skipOn.addEventListener('click', cutShort); }, 350); addEventListener('keydown', key, true);
      (function tick() {
        if (over) return;
        var s = (performance.now() - t0) / 1000, f = fit(o.canvas), c = f[0], w = f[1], h = f[2];
        if (s < T.warp + .12) world(c, w, h, (performance.now() - born) / 1000, ease((s - T.rise) / .95), ease((s - T.open) / .45), 1 + ease(s / T.open) * .10 + Math.pow(clamp((s - T.open) / (T.warp - T.open)), 3.2) * 24, s);
        if (s > T.warp - .12) { c.globalAlpha = clamp((s - T.warp + .12) / .2); var p = (s - T.warp) / (T.land - T.warp); c.save(); c.globalAlpha = 1; if (s < T.warp + .1) { c.globalAlpha = clamp((s - T.warp + .12) / .2); } tunnel(c, w, h, p * p * .55 + p * .7, o.pics, p); c.restore(); }
        var flash = Math.max(clamp(1 - Math.abs(s - T.warp) / .16) * .75, ease((s - T.land + .24) / .26)); if (flash > 0) { c.globalAlpha = flash; c.fillStyle = '#fff6da'; c.fillRect(0, 0, w, h); c.globalAlpha = 1; }
        o.bar(clamp(s / T.land)); for (var n = LINES.length - 1; n >= 0; n--) if (s >= LINES[n][0]) { if (said !== n) { said = n; o.say(LINES[n][1]); } break; }
        o.title(s > T.rise + .9 && s < T.warp - .15);
        if (s >= T.land + .06) return finish(false);
        requestAnimationFrame(tick);
      })();
    });
  }
  window.TTHLaunch = { idle: idle, go: go, times: T };
})();
