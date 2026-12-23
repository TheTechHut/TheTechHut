/* The Hut Arcade: original backdrops, painted in code, one world for each kind of game.
   They sit behind every game on /games/, and stand alone when a maker publishes no picture of its own
   (or its picture stops loading). The same game always gets the same picture: the slug is the seed.

   TTHScenes.url(slug, cat, w, h)   a painted picture as a blob: address (cached)
   TTHScenes.accent[cat]            the light of that world */
(function () {
  'use strict';
  var NAVY = '#0a1f3d', DEEP = '#061328', GREEN = '#2ecc71', MINT = '#19af87', SUN = '#fbb91e', ORANGE = '#f7941d', CREAM = '#fff4d6';
  var accent = { africa: '#ff9d2e', code: '#2ee6a8', shooters: '#ff6a55', strategy: '#62aeff', racing: '#ff5fae', puzzle: '#ffc53d',
    arcade: '#b98bff', sandbox: '#4fdc7f', io: '#35d6ea', retro: '#ff9350', idle: '#ffd76a' };

  function rng(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return function () { h += 0x6D2B79F5; var t = h; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }
  var W = 1600, H = 900;
  function sky(c, stops) { var g = c.createLinearGradient(0, 0, 0, H); stops.forEach(function (s, i) { g.addColorStop(i / (stops.length - 1), s); }); c.fillStyle = g; c.fillRect(0, 0, W, H); }
  function glow(c, x, y, r, col, a) { var g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, col); g.addColorStop(1, 'rgba(0,0,0,0)'); c.save(); c.globalAlpha = a == null ? 1 : a; c.globalCompositeOperation = 'lighter'; c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2); c.restore(); }
  function stars(c, r, n, low) { for (var i = 0; i < n; i++) { c.fillStyle = 'rgba(255,255,255,' + (.2 + r() * .7) + ')'; var s = 1 + r() * 2.4; c.fillRect(r() * W, r() * (low || H * .6), s, s); } }
  function disc(c, x, y, rad, col) { c.fillStyle = col; c.beginPath(); c.arc(x, y, rad, 0, 7); c.fill(); }
  function poly(c, pts, col) { c.fillStyle = col; c.beginPath(); pts.forEach(function (p, i) { c[i ? 'lineTo' : 'moveTo'](p[0], p[1]); }); c.closePath(); c.fill(); }
  function hills(c, r, y, amp, col) { c.fillStyle = col; c.beginPath(); c.moveTo(0, H); c.lineTo(0, y); var a = r() * 6, b = 2 + r() * 2; for (var x = 0; x <= W; x += 20) c.lineTo(x, y + Math.sin(a + x / W * b * 3.1) * amp + Math.sin(a * 2 + x / 97) * amp * .16); c.lineTo(W, H); c.fill(); }
  function round(c, x, y, w, h, r) { c.beginPath(); c.roundRect ? c.roundRect(x, y, w, h, r) : c.rect(x, y, w, h); }
  function rays(c, x, y, r0, r1, n, col, w) { c.strokeStyle = col; c.lineWidth = w; c.lineCap = 'round'; for (var i = 0; i < n; i++) { var a = Math.PI + (i + .5) / n * Math.PI, k = i % 2 ? .82 : 1; c.beginPath(); c.moveTo(x + Math.cos(a) * r0, y + Math.sin(a) * r0); c.lineTo(x + Math.cos(a) * r1 * k, y + Math.sin(a) * r1 * k); c.stroke(); } }

  // a flat-topped acacia, standing at x, y, s tall
  function acacia(c, x, y, s, col) {
    c.save(); c.translate(x, y); c.scale(s, s); c.fillStyle = col; c.strokeStyle = col; c.lineCap = 'round';
    c.lineWidth = .05; c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(-.03, -.35, .02, -.55); c.stroke();
    c.lineWidth = .028; c.beginPath(); c.moveTo(.01, -.45); c.lineTo(-.3, -.8); c.moveTo(.01, -.48); c.lineTo(.32, -.82); c.moveTo(.02, -.5); c.lineTo(.05, -.86); c.stroke();
    [[-.3, -.83, .3, .07], [.3, -.85, .32, .075], [.02, -.93, .36, .085]].forEach(function (e) { c.beginPath(); c.ellipse(e[0], e[1], e[2], e[3], 0, 0, 7); c.fill(); });
    c.restore();
  }
  // a matatu, facing right: x is its left bumper, y the road, w its length
  function matatu(c, x, y, w, body, stripe, lit) {
    var u = w / 100; c.save(); c.translate(x, y); c.scale(u, u);
    if (lit) { var g = c.createLinearGradient(98, 0, 170, 0); g.addColorStop(0, 'rgba(255,236,170,.6)'); g.addColorStop(1, 'rgba(255,236,170,0)'); c.fillStyle = g; c.beginPath(); c.moveTo(98, -17); c.lineTo(172, -30); c.lineTo(172, 2); c.lineTo(98, -11); c.fill(); }
    c.fillStyle = body; round(c, 0, -45, 86, 38, 7); c.fill();
    c.beginPath(); c.moveTo(76, -45); c.quadraticCurveTo(88, -44, 93, -27); c.lineTo(99, -22); c.lineTo(99, -9); c.lineTo(70, -7); c.lineTo(70, -45); c.fill();
    c.fillStyle = stripe; c.fillRect(0, -22, 99, 4); c.fillStyle = SUN; c.fillRect(0, -17, 99, 2.4);
    c.fillStyle = lit ? '#ffe9a8' : '#12355a'; for (var i = 0; i < 5; i++) { round(c, 5 + i * 13.5, -40, 11, 13, 2); c.fill(); }
    c.beginPath(); c.moveTo(74, -40); c.lineTo(81, -40); c.quadraticCurveTo(86, -37, 88.500, -27); c.lineTo(74, -27); c.fill();
    c.fillStyle = '#14202e'; round(c, 14, -50, 44, 5, 2); c.fill(); c.fillStyle = ORANGE; round(c, 18, -56, 15, 7, 2); c.fill(); c.fillStyle = GREEN; round(c, 36, -55, 14, 6, 2); c.fill();
    c.fillStyle = CREAM; round(c, 95, -20, 4, 5, 1); c.fill();
    [20, 78].forEach(function (wx) { disc(c, wx, -7, 9, '#0b1420'); disc(c, wx, -7, 4, '#cfd8df'); });
    c.restore();
  }
  // The hut from the logo. x is its centre, y the ground, s its width. door: 0 shut to 1 open.
  function hut(c, x, y, s, door, night) {
    c.save(); c.translate(x, y); c.scale(s, s); c.lineJoin = 'round';
    var wall = night > .5 ? '#1c8d50' : GREEN, line = '#05080c';
    c.lineWidth = .014; c.strokeStyle = line;
    c.fillStyle = wall; round(c, -.435, -.58, .87, .58, .04); c.fill(); c.stroke();
    var g = c.createLinearGradient(-.4, 0, .4, 0); g.addColorStop(0, 'rgba(255,255,255,.10)'); g.addColorStop(1, 'rgba(0,0,0,.16)'); c.fillStyle = g; c.fill();
    c.fillStyle = wall; c.beginPath(); c.moveTo(0, -1.12); c.lineTo(.5, -.55); c.lineTo(-.5, -.55); c.closePath(); c.fill(); c.stroke();
    c.save(); c.clip(); c.strokeStyle = 'rgba(0,0,0,.13)'; c.lineWidth = .01; for (var i = 0; i < 7; i++) { c.beginPath(); c.moveTo(-.5, -.64 - i * .075); c.lineTo(.5, -.64 - i * .075); c.stroke(); } c.restore();
    var arch = function (k) { c.beginPath(); c.moveTo(-.13 * k, 0); c.lineTo(-.13 * k, -.23); c.arc(0, -.23, .13 * k, Math.PI, 0); c.lineTo(.13 * k, 0); c.closePath(); };
    arch(1); var d = c.createRadialGradient(0, -.14, 0, 0, -.14, .3); d.addColorStop(0, '#fffdf2'); d.addColorStop(.5, '#ffe08a'); d.addColorStop(1, ORANGE); c.fillStyle = d; c.fill();
    if (door < 1) { c.save(); arch(1); c.clip(); c.fillStyle = '#123b66'; var o = .13 * (1 - door); c.fillRect(-.13, -.4, o, .4); c.fillRect(.13 - o, -.4, o, .4); c.fillStyle = SUN; disc(c, -.13 + o - .025, -.16, .011, SUN); disc(c, .13 - o + .025, -.16, .011, SUN); c.restore(); }
    c.strokeStyle = '#0f3c78'; c.lineWidth = .02; arch(1); c.stroke();
    c.restore();
  }
  function skyline(c, r, y, col, win, max) {
    for (var x = -10; x < W;) { var w = 42 + r() * 74, h = 60 + r() * r() * max; c.fillStyle = col; c.fillRect(x, y - h, w, h + 6); if (r() < .3) { c.fillRect(x + w / 2 - 2, y - h - 34, 4, 36); }
      if (win) { c.fillStyle = win; for (var i = x + 8; i < x + w - 9; i += 13) for (var j = y - h + 10; j < y - 10; j += 17) if (r() < .32) { c.globalAlpha = .35 + r() * .6; c.fillRect(i, j, 5, 7); } c.globalAlpha = 1; }
      x += w + r() * 8; }
  }

  var worlds = {
    africa: function (c, r) {
      sky(c, ['#0d2a55', '#7a2f5c', '#f0702c', '#ffc24a']); var x = 980 + r() * 260; stars(c, r, 50, 260);
      glow(c, x, 560, 720, '#ffb13b', .7); rays(c, x, 585, 250, 420, 17, 'rgba(255,196,92,.75)', 13); disc(c, x, 585, 205, '#ffd35c');
      skyline(c, r, 640, '#5b2247', 'rgba(255,214,120,.8)', 260); hills(c, r, 650, 24, '#34173c'); acacia(c, 1420, 690, 330, '#1d0f2c'); acacia(c, 240, 700, 250, '#1d0f2c');
      c.fillStyle = '#150b22'; c.fillRect(0, 690, W, 220); c.fillStyle = '#3a2342'; c.fillRect(0, 752, W, 6); c.fillStyle = SUN; for (var i = 0; i < 14; i++) c.fillRect(i * 130 + 20, 812, 66, 6);
      matatu(c, 700, 800, 430, MINT, '#0c2747', true); matatu(c, 1260, 742, 210, ORANGE, '#7a1f4f', true);
    },
    code: function (c, r) {
      sky(c, ['#03111f', '#05263a', '#07483f']); glow(c, 1150, 420, 620, '#19af87', .5);
      var bits = ['{ }', '=>', '</>', 'if', '[ ]', '&&', 'let', '( )', '++', '::', '01', ';', 'fn', '#']; c.textAlign = 'center';
      for (var i = 0; i < 46; i++) { var x = r() * W, d = r(); c.globalAlpha = .06 + d * .22; c.fillStyle = d > .7 ? SUN : '#2ee6a8'; c.font = '700 ' + (20 + d * 62) + 'px ui-monospace,Menlo,monospace'; for (var j = 0; j < 3; j++) c.fillText(bits[r() * bits.length | 0], x, r() * H * .8); } c.globalAlpha = 1;
      for (var k = 0; k < 3; k++) { var px = 720 + k * 250 + r() * 40, py = 250 + (k % 2) * 90 + r() * 50, pw = 380, ph = 300; c.save(); c.shadowColor = 'rgba(0,0,0,.6)'; c.shadowBlur = 50; c.fillStyle = 'rgba(5,24,40,.94)'; round(c, px, py, pw, ph, 20); c.fill(); c.restore(); c.strokeStyle = 'rgba(46,230,168,.55)'; c.lineWidth = 2.5; round(c, px, py, pw, ph, 20); c.stroke();
        [ '#ff6a55', SUN, GREEN ].forEach(function (q, n) { disc(c, px + 26 + n * 22, py + 26, 7, q); });
        for (var l = 0; l < 9; l++) { var ox = px + 28 + (l % 4) * 20, lw = 50 + r() * 190; c.fillStyle = [ '#2ee6a8', '#62aeff', SUN, '#dfeaf2' ][r() * 4 | 0]; c.globalAlpha = .85; round(c, ox, py + 58 + l * 25, lw, 9, 5); c.fill(); if (r() < .6) { c.fillStyle = '#7f97a8'; round(c, ox + lw + 12, py + 58 + l * 25, 30 + r() * 40, 9, 5); c.fill(); } } c.globalAlpha = 1; }
      hills(c, r, 760, 16, '#031019');
    },
    shooters: function (c, r) {
      sky(c, ['#150a25', '#4b1230', '#c3392b', '#ffab4a']); var x = 1000 + r() * 260; disc(c, x, 430, 170, '#ffd07a'); glow(c, x, 430, 560, '#ff7a45', .7);
      for (var i = 0; i < 9; i++) { var bx = i * 200 - 60 + r() * 80, h = 140 + r() * 310, w = 120 + r() * 130; poly(c, [[bx, 720], [bx + w * .12, 720 - h], [bx + w * .72, 720 - h - 24 * r()], [bx + w, 720]], i % 2 ? '#5a1a34' : '#451230'); }
      poly(c, [[0, 700], [W, 660], [W, H], [0, H]], '#240a1e'); for (var b = 0; b < 7; b++) { var s = 70 + r() * 90, xx = 80 + b * 225 + r() * 70; c.fillStyle = '#3b1430'; c.fillRect(xx, 770 - s, s, s + 40); c.fillStyle = '#5d2140'; c.fillRect(xx, 770 - s, s, 12); c.strokeStyle = '#240a1e'; c.lineWidth = 6; c.strokeRect(xx + 12, 794 - s, s - 24, s - 30); }
      c.lineCap = 'round'; for (var t = 0; t < 12; t++) { var y = 260 + r() * 330, lx = r() * W, len = 90 + r() * 260, a = (r() - .5) * .35; c.strokeStyle = t % 3 ? '#ffd36a' : '#7dffcf'; c.lineWidth = 3 + r() * 4; c.shadowColor = c.strokeStyle; c.shadowBlur = 22; c.beginPath(); c.moveTo(lx, y); c.lineTo(lx + Math.cos(a) * len, y + Math.sin(a) * len); c.stroke(); } c.shadowBlur = 0;
      c.strokeStyle = 'rgba(255,255,255,.88)'; c.lineWidth = 5; c.beginPath(); c.arc(x, 430, 92, 0, 7); c.stroke(); [0, 1, 2, 3].forEach(function (q) { var an = q * Math.PI / 2; c.beginPath(); c.moveTo(x + Math.cos(an) * 62, 430 + Math.sin(an) * 62); c.lineTo(x + Math.cos(an) * 128, 430 + Math.sin(an) * 128); c.stroke(); }); disc(c, x, 430, 6, '#fff');
    },
    strategy: function (c, r) {
      sky(c, ['#041426', '#0a3157', '#115a7c']); glow(c, 1100, 380, 700, '#3f8fff', .35); var R = 74, cols = ['#1b7f57', '#23a168', '#d9a13a', '#1d6d8f', '#1d6d8f', '#2ecc71', '#8a6a4a'];
      for (var q = 0; q < 9; q++) for (var p = 0; p < 15; p++) { var x = p * R * 1.75 + (q % 2) * R * .875 - 60, y = 230 + q * R * .92, v = r(), col = cols[v * cols.length | 0], lift = /1d6d8f/.test(col) ? 0 : 14 + r() * 26; var pts = [], base = []; for (var k = 0; k < 6; k++) { var a = Math.PI / 6 + k * Math.PI / 3; pts.push([x + Math.cos(a) * R * .97, y - lift + Math.sin(a) * R * .56]); base.push([x + Math.cos(a) * R * .97, y + 26 + Math.sin(a) * R * .56]); }
        poly(c, [pts[0], pts[1], pts[2], base[2], base[1], base[0]], 'rgba(2,14,28,.72)'); poly(c, pts, col); c.strokeStyle = 'rgba(255,255,255,.16)'; c.lineWidth = 2; c.stroke();
        var it = r(); if (lift && it < .16) { c.fillStyle = '#0b2b22'; for (var m = 0; m < 3; m++) poly(c, [[x - 34 + m * 24, y - lift + 6], [x - 22 + m * 24, y - lift - 34], [x - 10 + m * 24, y - lift + 6]], '#0d5a3c'); } else if (lift && it < .27) { c.fillStyle = '#eef4f7'; c.fillRect(x - 22, y - lift - 30, 44, 32); poly(c, [[x - 28, y - lift - 28], [x, y - lift - 58], [x + 28, y - lift - 28]], ORANGE); } else if (lift && it < .37) { c.strokeStyle = '#fff'; c.lineWidth = 4; c.beginPath(); c.moveTo(x, y - lift); c.lineTo(x, y - lift - 74); c.stroke(); poly(c, [[x, y - lift - 74], [x + 44, y - lift - 60], [x, y - lift - 46]], r() < .5 ? '#ff6a55' : SUN); } }
    },
    racing: function (c, r) {
      sky(c, ['#0c0b2e', '#3a1160', '#d6377f', '#ffb14a']); var x = 1000, y = 520; glow(c, x, y, 640, '#ff5fae', .6); c.save(); c.beginPath(); c.arc(x, y - 40, 210, 0, 7); c.clip(); var g = c.createLinearGradient(0, 270, 0, 690); g.addColorStop(0, '#ffe27a'); g.addColorStop(1, '#ff4f8b'); c.fillStyle = g; c.fillRect(0, 0, W, H); c.fillStyle = '#7a1d6b'; for (var i = 0; i < 7; i++) c.fillRect(0, 440 + i * 30, W, 4 + i * 3); c.restore();
      skyline(c, r, y + 4, '#1e0f45', 'rgba(255,150,210,.8)', 190); c.fillStyle = '#120a2e'; c.fillRect(0, y, W, H - y);
      c.strokeStyle = 'rgba(53,214,234,.42)'; c.lineWidth = 2.5; for (var k = -16; k < 17; k++) { c.beginPath(); c.moveTo(x + k * 24, y); c.lineTo(x + k * 330, H); c.stroke(); } for (var j = 0; j < 9; j++) { var yy = y + Math.pow(j / 9, 2.1) * (H - y); c.beginPath(); c.moveTo(0, yy); c.lineTo(W, yy); c.stroke(); }
      poly(c, [[x - 22, y], [x + 22, y], [x + 620, H], [x - 620, H]], '#1c1330'); poly(c, [[x - 22, y], [x - 16, y], [x - 530, H], [x - 620, H]], SUN); poly(c, [[x + 16, y], [x + 22, y], [x + 620, H], [x + 530, H]], SUN); for (var s = 0; s < 6; s++) { var a = Math.pow(s / 6, 1.8), b = Math.pow((s + .55) / 6, 1.8); poly(c, [[x - 1 - a * 16, y + a * 380], [x + 1 + a * 16, y + a * 380], [x + 1 + b * 16, y + b * 380], [x - 1 - b * 16, y + b * 380]], '#fff'); }
      [[-150, 745, 1, '#19af87'], [185, 660, .56, ORANGE]].forEach(function (q) { c.save(); c.translate(x + q[0], q[1]); c.scale(q[2], q[2]); glow(c, 0, 36, 150, '#ff3b5c', .7); c.fillStyle = 'rgba(0,0,0,.5)'; c.beginPath(); c.ellipse(0, 62, 128, 16, 0, 0, 7); c.fill(); poly(c, [[-108, 52], [-116, 8], [-70, -8], [-46, -48], [46, -48], [70, -8], [116, 8], [108, 52]], q[3]); poly(c, [[-56, -8], [-38, -38], [38, -38], [56, -8]], '#0c1c33'); c.fillStyle = '#0c1c33'; c.fillRect(-108, -62, 216, 10); c.fillRect(-86, -56, 9, 50); c.fillRect(77, -56, 9, 50); c.fillStyle = '#ff3b5c'; round(c, -102, 10, 54, 14, 6); c.fill(); round(c, 48, 10, 54, 14, 6); c.fill(); c.fillStyle = '#0b1420'; c.fillRect(-104, 44, 40, 24); c.fillRect(64, 44, 40, 24); c.restore(); });
    },
    puzzle: function (c, r) {
      sky(c, ['#0b2242', '#164a72', '#1c8a7a']); glow(c, 1080, 380, 660, '#ffc53d', .35); var cols = [SUN, ORANGE, GREEN, '#62aeff', '#ff6a8b', CREAM];
      for (var i = 0; i < 24; i++) { var s = 50 + r() * 120, x = 520 + r() * 1050, y = 90 + r() * 660, a = (r() - .5) * .9, col = cols[r() * cols.length | 0], k = r() * 4 | 0; c.save(); c.translate(x, y); c.rotate(a); c.globalAlpha = .92; c.shadowColor = 'rgba(2,16,34,.55)'; c.shadowBlur = 34; c.shadowOffsetY = 18; c.fillStyle = col;
        if (k === 0) { round(c, -s / 2, -s / 2, s, s, s * .2); c.fill(); } else if (k === 1) { c.beginPath(); c.arc(0, 0, s / 2, 0, 7); c.fill(); } else if (k === 2) { c.beginPath(); for (var h = 0; h < 6; h++) c.lineTo(Math.cos(h * Math.PI / 3) * s * .56, Math.sin(h * Math.PI / 3) * s * .56); c.closePath(); c.fill(); } else { var u = s * .42; [[-1, 0], [0, 0], [0, -1], [1, -1]].forEach(function (p) { round(c, p[0] * u - u / 2, p[1] * u + u * .1, u * .95, u * .95, u * .18); c.fill(); }); }
        c.shadowColor = 'transparent'; c.globalAlpha = .28; c.fillStyle = '#fff'; round(c, -s * .34, -s * .36, s * .5, s * .12, 9); c.fill(); c.restore(); }
      hills(c, r, 830, 18, '#071a31');
    },
    arcade: function (c, r) {
      sky(c, ['#0b0826', '#251058', '#5b1e8c']); stars(c, r, 120, 620); glow(c, 1080, 400, 640, '#b98bff', .45);
      var cols = [SUN, '#2ee6a8', '#ff6a8b', '#62aeff']; for (var n = 0; n < 9; n++) { var u = 11 + r() * 12, bx = 620 + (n % 5) * 190 + r() * 40, by = 90 + (n / 5 | 0) * 190 + r() * 40; c.fillStyle = cols[n % 4]; c.shadowColor = c.fillStyle; c.shadowBlur = 24; for (var yy = 0; yy < 6; yy++) for (var xx = 0; xx < 4; xx++) if (r() < .62) { c.fillRect(bx + xx * u, by + yy * u, u - 1, u - 1); c.fillRect(bx + (7 - xx) * u, by + yy * u, u - 1, u - 1); } c.shadowBlur = 0; }
      c.fillStyle = '#0a0620'; c.fillRect(0, 760, W, 140); for (var k = 0; k < 7; k++) { var x = 40 + k * 232, q = cols[(k + (r() * 4 | 0)) % 4]; glow(c, x + 80, 560, 190, q, .4); poly(c, [[x, 800], [x, 470], [x + 26, 410], [x + 146, 410], [x + 160, 470], [x + 160, 800]], '#170c38'); c.fillStyle = q; round(c, x + 16, 424, 128, 32, 7); c.fill(); round(c, x + 22, 476, 116, 104, 9); c.fill(); c.fillStyle = 'rgba(8,5,28,.55)'; for (var z = 0; z < 9; z++) c.fillRect(x + 22, 480 + z * 12, 116, 4); poly(c, [[x - 6, 640], [x + 12, 606], [x + 148, 606], [x + 166, 640]], '#33206b'); disc(c, x + 46, 616, 9, '#ff6a55'); [90, 112, 134].forEach(function (d, i2) { disc(c, x + d, 620, 6, cols[i2]); }); }
    },
    sandbox: function (c, r) {
      sky(c, ['#1a6fb0', '#4bb7d8', '#b9ecd6', '#fff1c4']); disc(c, 1320, 190, 84, '#fff3b8'); glow(c, 1320, 190, 420, '#ffe07a', .6);
      for (var i = 0; i < 12; i++) { c.fillStyle = 'rgba(255,255,255,.72)'; var cx = r() * W, cy = 90 + r() * 520, u = 20; for (var k = 0; k < 7; k++) c.fillRect(cx + k * u, cy - (k > 1 && k < 5 ? u : 0), u, u * (k > 1 && k < 5 ? 2 : 1)); }
      function cube(x, y, s, a, b, d) { poly(c, [[x, y - s * .5], [x + s, y], [x, y + s * .5], [x - s, y]], a); poly(c, [[x - s, y], [x, y + s * .5], [x, y + s * 1.55], [x - s, y + s * 1.05]], b); poly(c, [[x + s, y], [x, y + s * .5], [x, y + s * 1.55], [x + s, y + s * 1.05]], d); }
      [[1060, 470, 46, 5], [480, 620, 32, 4], [1430, 660, 30, 4]].forEach(function (I) { var s = I[2], n = I[3];
        for (var L = n - 1; L >= 0; L--) { var N = n - L; for (var p = 0; p < N; p++) for (var q = 0; q < N; q++) { cube(I[0] + (p - q) * s, I[1] + (p + q - N) * s * .5 + L * s * 1.02, s, L ? '#a9744a' : '#5fdc7c', L ? '#6f4526' : '#8a5a34', L ? '#83552f' : '#a56d40'); } }
        cube(I[0], I[1] - s * 1.6, s * .55, '#8a5a34', '#5d3a1e', '#71492a'); cube(I[0], I[1] - s * 2.500, s * 1.150, GREEN, '#1c8d50', '#23a75e'); cube(I[0], I[1] - s * 3.300, s * .7, '#6ff09b', '#23a75e', '#2ecc71'); });
    },
    io: function (c, r) {
      sky(c, ['#04202e', '#063a4a', '#0a5b66']); c.strokeStyle = 'rgba(255,255,255,.07)'; c.lineWidth = 2; for (var x = 0; x < W; x += 54) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke(); } for (var y = 0; y < H; y += 54) { c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); }
      var cols = [SUN, ORANGE, GREEN, '#35d6ea', '#ff6a8b', '#b98bff']; for (var i = 0; i < 130; i++) { disc(c, r() * W, r() * H, 5 + r() * 8, cols[r() * 6 | 0]); }
      for (var k = 0; k < 10; k++) { var R = 34 + r() * r() * 170, cx = 460 + r() * 1080, cy = 100 + r() * 700, col = cols[k % 6]; glow(c, cx, cy, R * 1.9, col, .35); disc(c, cx, cy, R, col); c.lineWidth = R * .11; c.strokeStyle = 'rgba(0,0,0,.18)'; c.beginPath(); c.arc(cx, cy, R * .94, 0, 7); c.stroke(); disc(c, cx - R * .28, cy - R * .34, R * .2, 'rgba(255,255,255,.35)'); [-.24, .24].forEach(function (e) { disc(c, cx + e * R, cy + R * .06, R * .15, '#fff'); disc(c, cx + e * R + R * .05, cy + R * .08, R * .075, '#07202c'); }); }
    },
    retro: function (c, r) {
      sky(c, ['#0d0a14', '#241320', '#3d1d1c']); for (var y = 0; y < 15; y++) for (var x = -1; x < 14; x++) { c.fillStyle = 'rgba(' + (70 + r() * 34 | 0) + ',' + (42 + r() * 18 | 0) + ',' + (40 + r() * 16 | 0) + ',.9)'; c.fillRect(x * 126 + (y % 2) * 63 + 3, y * 60 + 3, 120, 54); }
      var ax = 1040; c.fillStyle = '#120b12'; c.beginPath(); c.moveTo(ax - 210, 820); c.lineTo(ax - 210, 380); c.arc(ax, 380, 210, Math.PI, 0); c.lineTo(ax + 210, 820); c.fill(); glow(c, ax, 640, 330, '#ff7a2e', .75); for (var s = 0; s < 7; s++) { c.fillStyle = 'rgba(' + (150 - s * 17) + ',' + (84 - s * 9) + ',46,1)'; c.fillRect(ax - 190 + s * 19, 800 - s * 34, 380 - s * 38, 34); c.fillStyle = 'rgba(0,0,0,.35)'; c.fillRect(ax - 190 + s * 19, 826 - s * 34, 380 - s * 38, 8); }
      [ax - 330, ax + 330, ax - 760].forEach(function (tx) { glow(c, tx, 370, 340, '#ff9a3c', .85); c.fillStyle = '#5b3a22'; c.fillRect(tx - 9, 400, 18, 120); [[46, '#ff6a2e'], [32, '#ffb13b'], [17, '#fff0b0']].forEach(function (f) { c.fillStyle = f[1]; c.beginPath(); c.moveTo(tx - f[0] * .62, 404); c.quadraticCurveTo(tx - f[0], 360, tx + (r() - .5) * 16, 404 - f[0] * 2.4); c.quadraticCurveTo(tx + f[0], 360, tx + f[0] * .62, 404); c.fill(); }); });
      c.fillStyle = '#150c12'; c.fillRect(0, 818, W, 90); for (var g = 0; g < 26; g++) { disc(c, ax + (r() - .5) * 500, 830 + r() * 34, 7, r() < .7 ? SUN : CREAM); }
    },
    idle: function (c, r) {
      sky(c, ['#0a1536', '#1f2f6b', '#5b4b8a', '#f3a65a']); stars(c, r, 140, 560); disc(c, 1180, 280, 150, CREAM); glow(c, 1180, 280, 520, '#ffd76a', .55); [[-50, -30, 26], [36, 40, 36], [58, -56, 16], [-40, 62, 14]].forEach(function (q) { disc(c, 1180 + q[0], 280 + q[1], q[2], 'rgba(214,170,96,.35)'); });
      hills(c, r, 610, 46, '#3a2f63'); hills(c, r, 690, 34, '#251f4a'); for (var k = 0; k < 11; k++) { var x = 560 + k * 92 + r() * 24, n = 2 + r() * 11 | 0; for (var i = 0; i < n; i++) { c.fillStyle = '#c98412'; c.beginPath(); c.ellipse(x, 800 - i * 20 + 9, 40, 13, 0, 0, 7); c.fill(); c.fillStyle = i === n - 1 ? '#ffe28a' : SUN; c.beginPath(); c.ellipse(x, 800 - i * 20, 40, 13, 0, 0, 7); c.fill(); } }
      c.fillStyle = '#120f2c'; c.fillRect(0, 812, W, 90); hut(c, 330, 815, 230, 1, 1); glow(c, 330, 785, 190, '#ffc24a', .6);
    }
  };

  function paint(c, w, h, slug, cat) {
    var s = Math.max(w / W, h / H); c.save(); c.translate((w - W * s) / 2, (h - H * s) / 2); c.scale(s, s); (worlds[cat] || worlds.arcade)(c, rng(slug)); c.restore();
  }
  var made = {};
  function url(slug, cat, w, h) {
    var key = slug + w; if (made[key]) return made[key];
    return (made[key] = new Promise(function (ok) {
      var c = document.createElement('canvas'); c.width = w; c.height = h; paint(c.getContext('2d'), w, h, slug, cat);
      if (c.toBlob) c.toBlob(function (b) { ok(b ? URL.createObjectURL(b) : ''); }, 'image/jpeg', .86); else ok('');
    }));
  }
  window.TTHScenes = { url: url, paint: paint, accent: accent, rng: rng, acacia: acacia, matatu: matatu, hut: hut, glow: glow };
})();
