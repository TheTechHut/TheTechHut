/* The people in the home page's village. The sky, sun and huts are drawn with the page and coloured by hutSky
 * (inline in index.html); this file puts the people in and gives them something to do at each hour of the day.
 * One small canvas, redrawn 20 to 30 times a second. It stops when it is off screen, when the tab is hidden and when the
 * visitor pauses it, and it is a still picture for anyone who asks for less motion or to save data.
 * To see another hour: /?hour=9.5 */
(function () {
  'use strict';
  var hero = document.querySelector('.lp-hero'), cv = hero && hero.querySelector('.lp-folk'), land = hero && hero.querySelector('.lp-village');
  if (!cv || !window.hutSky || !cv.getContext) return;
  var c = cv.getContext('2d'), sky, scale = 1, left = 0, ratio = 1, tints = {}, lightKey = '';
  var still = matchMedia('(prefers-reduced-motion: reduce)').matches || !!(navigator.connection && navigator.connection.saveData);
  var paused = false; try { paused = localStorage.getItem('hut-village') === 'off'; } catch (e) { /* private window */ }

  var GREEN = '#2ecc71', SUN = '#fab919', WHITE = '#ffffff', CORAL = '#ff7a59', BLUE = '#5cc8ff', JEANS = '#3a5a9a', PALE = '#e9eef7', SAND = '#f3d9a4', HAIR = '#17110f';
  var SKIN = ['#5b3420', '#7a4a2c', '#8d5a36', '#4a2a1a'];
  // The same neighbours all day long.
  var FOLK = {
    amina: { top: GREEN, hair: 'bun', skin: 1, legs: PALE }, kev: { top: WHITE, stripe: CORAL, hair: 'cap', hat: CORAL, skin: 0, legs: JEANS },
    otieno: { top: SUN, hair: 'beard', skin: 0, legs: JEANS }, mama: { top: CORAL, dress: 1, hair: 'wrap', hat: SUN, skin: 2 },
    juma: { top: BLUE, hair: 'locs', skin: 3, legs: SAND }, halima: { top: WHITE, hair: 'hijab', hat: GREEN, skin: 2, legs: JEANS, lanyard: 1 },
    zuri: { top: SUN, hair: 'afro', skin: 1, legs: PALE }, brian: { top: CORAL, hair: 'short', skin: 0, legs: PALE },
    wanja: { top: WHITE, stripe: GREEN, hair: 'braids', skin: 2, legs: JEANS }, tasha: { top: SUN, dress: 1, hair: 'bun', skin: 1, tall: 78 },
    leo: { top: BLUE, hair: 'short', skin: 0, legs: '#c2553c', tall: 74 }, peter: { top: GREEN, hair: 'beard', skin: 3, legs: SAND },
    dan: { top: BLUE, hair: 'short', skin: 1, legs: PALE }, akinyi: { top: WHITE, dress: 1, hair: 'wrap', hat: CORAL, skin: 2 },
    sam: { top: SUN, hair: 'cap', hat: GREEN, skin: 0, legs: JEANS }, njeri: { top: CORAL, hair: 'locs', skin: 1, legs: PALE }, ali: { top: GREEN, hair: 'short', skin: 3, legs: SAND }
  };
  var DOORS = [846, 934, 1098, 1262, 1340, 1452, 1560, 1660];
  // from: hour. fire: how big. Each person: [name, what they do, x, faces left, second x for walkers]
  var DAY = [
    { from: 0, fire: .45, folk: [['kev', 'doze', 512], ['otieno', 'laptop', 692, 1]] },
    { from: 5, fire: .8, pot: 1, bird: 1, folk: [['mama', 'stir', 548], ['sam', 'sweep', 1240], ['halima', 'carry', 760, 0, 1010], ['amina', 'stretch', 890], ['otieno', 'stretch', 1330]] },
    { from: 6.5, fire: .8, pot: 1, bird: 1, smoke: 1, folk: [['mama', 'stir', 548], ['kev', 'sip', 446], ['otieno', 'sip', 692, 1], ['amina', 'stretch', 800], ['zuri', 'stretch', 960], ['tasha', 'school', 640, 0, 1420], ['leo', 'school', 580, 0, 1360], ['sam', 'sweep', 1240], ['wanja', 'stretch', 1330], ['halima', 'carry', 1000, 0, 1180], ['peter', 'sip', 1430, 1], ['ali', 'stretch', 1530], ['akinyi', 'sweep', 1610]] },
    { from: 8.5, fire: 0, goat: 1, board: 1196, desks: [738, 1500], folk: [['juma', 'desk', 690], ['otieno', 'desk', 786, 1], ['brian', 'talk', 896], ['zuri', 'walklap', 930, 0, 1090], ['halima', 'point', 1144], ['wanja', 'laptop', 1262, 1], ['kev', 'laptop', 1322, 1], ['amina', 'phone', 1384, 1], ['dan', 'desk', 1452], ['peter', 'desk', 1548, 1], ['akinyi', 'talk', 1640, 1], ['mama', 'carry', 420, 0, 620]] },
    { from: 12, fire: .5, pot: 1, ball: [1000, 1160], folk: [['mama', 'stir', 548], ['kev', 'lunch', 420], ['amina', 'lunch', 474], ['otieno', 'lunch', 690, 1], ['wanja', 'lunch', 748, 1], ['juma', 'eat', 826], ['halima', 'talk', 900, 1], ['tasha', 'play', 1000], ['leo', 'play', 1160, 1], ['brian', 'sip', 1240], ['zuri', 'lunch', 1310, 1], ['dan', 'phone', 1392], ['peter', 'lunch', 1470], ['akinyi', 'talk', 1540, 1], ['sam', 'eat', 1620, 1]] },
    { from: 14, fire: 0, goat: 1, board: 1020, desks: [1420], folk: [['zuri', 'point', 968], ['amina', 'laptop', 1090, 1], ['leo', 'sit', 1146, 1], ['tasha', 'sit', 1192, 1], ['kev', 'laptop', 1250, 1], ['juma', 'laptop', 690], ['otieno', 'talk', 760, 1], ['brian', 'walklap', 800, 0, 900], ['dan', 'desk', 1372], ['halima', 'desk', 1468, 1], ['peter', 'phone', 1560], ['mama', 'carry', 440, 0, 640], ['wanja', 'talk', 1630, 1]] },
    { from: 16.5, fire: 0, smoke: 1, ball: [720, 930], folk: [['leo', 'play', 720], ['tasha', 'play', 930, 1], ['ali', 'cheer', 640], ['mama', 'sip', 512], ['zuri', 'walk', 980, 0, 1180], ['brian', 'five', 1206], ['wanja', 'five', 1258, 1], ['halima', 'phone', 1330], ['peter', 'talk', 1390], ['juma', 'talk', 1444, 1], ['dan', 'walklap', 1500, 0, 1640], ['sam', 'sweep', 1010]] },
    { from: 18.4, fire: 1, smoke: 1, folk: [['kev', 'sip', 446], ['amina', 'laptop', 512], ['otieno', 'laptop', 692, 1], ['mama', 'story', 760, 1], ['juma', 'sip', 832, 1], ['halima', 'stand', 890, 1], ['zuri', 'wave', 984], ['brian', 'five', 1206], ['wanja', 'five', 1258, 1], ['tasha', 'cheer', 1330], ['peter', 'phone', 1380, 1], ['dan', 'walklap', 1420, 0, 1560], ['akinyi', 'talk', 1610], ['sam', 'sip', 1668, 1]] },
    { from: 20.5, fire: .9, folk: [['kev', 'sip', 446], ['amina', 'sit', 512], ['otieno', 'laptop', 692, 1], ['mama', 'story', 760, 1], ['juma', 'sip', 832, 1], ['wanja', 'phone', 1206], ['peter', 'stand', 1180, 1], ['akinyi', 'talk', 1610], ['sam', 'sip', 1668, 1]] },
    { from: 22.5, fire: .45, folk: [['kev', 'doze', 512], ['otieno', 'laptop', 692, 1]] }
  ];
  function scene(h) { var s = DAY[0]; DAY.forEach(function (d) { if (h >= d.from) s = d; }); return s; }

  // ---- colour: everything takes the light of the hour
  function tint(hex) {
    if (tints[hex]) return tints[hex];
    var v = parseInt(hex.slice(1), 16), l = sky.light;
    return (tints[hex] = 'rgb(' + [v >> 16, v >> 8 & 255, v & 255].map(function (n, i) { return Math.round(n * l[i] / 255); }) + ')');
  }
  function line(pts, col, w) { c.strokeStyle = tint(col); c.lineWidth = w; c.beginPath(); pts.forEach(function (p, i) { c[i ? 'lineTo' : 'moveTo'](p[0], p[1]); }); c.stroke(); }
  function blob(x, y, rx, ry, col) { c.fillStyle = tint(col); c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, 7); c.fill(); }
  var paths = {}; function shape(d, col, raw) { c.fillStyle = raw ? col : tint(col); c.fill(paths[d] || (paths[d] = new Path2D(d))); }
  function reach(x, y, a, l) { return [x + Math.sin(a) * l, y + Math.cos(a) * l]; }   // angle 0 hangs down, a right angle points ahead

  // ---- what each one is doing. A, B: near and far arm [upper, lower]; L, M: near and far leg
  var sin = Math.sin, max = Math.max, abs = Math.abs;
  function ease(x) { x = max(0, Math.min(1, x)); return x * x * (3 - 2 * x); }
  function pulse(t, every, up, hold) { t = (t % every + every) % every; return ease(t / up) * (1 - ease((t - up - hold) / up)); }
  function stride(t, amp) { var a = sin(t) * amp, b = -a; return { L: [a, a - max(0, Math.cos(t)) * .75 * amp / .45], M: [b, b - max(0, -Math.cos(t)) * .75 * amp / .45], bob: -abs(Math.cos(t)) * 1.8 }; }
  var STAND = { L: [.05, .03], M: [-.07, -.04] }, SEAT = { drop: 18, L: [1.5, .06], M: [1.42, -.05], seat: 1 };
  function pose(act, t) {
    var p, u, s = sin(t * 1.3), type = sin(t * 17) * .07 * (sin(t * .9) > -.5 ? 1 : 0);
    switch (act) {
      case 'walk': p = stride(t * 5.2, .42); p.A = [-sin(t * 5.2) * .5, -sin(t * 5.2) * .5 + .3]; p.B = [sin(t * 5.2) * .5, sin(t * 5.2) * .5 + .3]; break;
      case 'school': p = stride(t * 6.4, .46); p.A = [-sin(t * 6.4) * .6, .5 - sin(t * 6.4) * .6]; p.B = [sin(t * 6.4) * .6, .5 + sin(t * 6.4) * .6]; p.bag = 1; break;
      case 'walklap': p = stride(t * 5.2, .4); p.A = [.3, 1.5]; p.B = [.4, 1.4]; p.hold = 'lap'; break;
      case 'carry': p = stride(t * 5, .36); p.A = [.04, .04]; p.B = [-.5 + sin(t * 5) * .2, -.3]; p.hold = 'can'; p.lean = -.05; break;
      case 'stretch': u = pulse(t, 6.5, 1.1, 2); p = { L: STAND.L, M: STAND.M, A: [.15 + 2.75 * u, .3 + 2.75 * u], B: [-.15 - 2.65 * u, -.1 - 2.75 * u], lean: -.1 * u, bob: -2 * u, head: -.25 * u }; break;
      case 'sweep': u = sin(t * 3.4); p = { L: [.2, .1], M: [-.2, -.12], A: [.75 + u * .22, .95 + u * .25], B: [.5 + u * .2, .9 + u * .2], lean: .16, hold: 'broom', k: u }; break;
      case 'stir': p = { L: [.12, .06], M: [-.1, -.05], A: [.85 + sin(t * 2.6) * .1, 1.1 + Math.cos(t * 2.6) * .16], B: [-.2, .9], lean: .12, hold: 'spoon' }; break;
      case 'talk': p = { L: STAND.L, M: STAND.M, A: [.35 + s * .22, 1.75 + sin(t * 2.7) * .35], B: [-.05, .5 + s * .15], head: s * .05 }; break;
      case 'story': p = { L: STAND.L, M: STAND.M, A: [.8 + sin(t * 1.7) * .5, 1.9 + sin(t * 2.2) * .6], B: [.1 - sin(t * 1.3) * .5, 1.2 + s * .6], lean: s * .05 }; break;
      case 'point': u = pulse(t, 5, .7, 2.4); p = { L: STAND.L, M: STAND.M, A: [.2 + 1.45 * u, .9 + (1.05 + sin(t * 3) * .12) * u], B: [-.05, .2] }; break;
      case 'phone': p = { L: STAND.L, M: STAND.M, A: [.3, 2.15 + s * .04], B: [-.05, .1], hold: 'phone', head: .12 }; break;
      case 'wave': p = { L: STAND.L, M: STAND.M, A: [2.2, 2.75 + sin(t * 6) * .35 * pulse(t, 5, .4, 2.6)], B: [-.1, -.02] }; break;
      case 'cheer': u = pulse(t, 3.2, .3, 1.1); p = { L: STAND.L, M: STAND.M, A: [.2 + 2.3 * u, .4 + 2.4 * u + sin(t * 11) * .15 * u], B: [-.2 - 2.1 * u, -.2 - 2.4 * u], bob: -abs(sin(t * 6)) * 7 * u }; break;
      case 'five': u = pulse(t, 4.2, .35, .15); p = { L: STAND.L, M: STAND.M, A: [.2 + 1.75 * u, .5 + 2 * u], B: [-.08, .1], lean: .05 * u }; break;
      case 'play': p = { L: [.1, 0], M: [-.15, -.1], A: [.5 + s * .3, .9], B: [-.6 + s * .2, -.3], bob: -abs(sin(t * 4)) * 2 }; break;
      case 'sip': u = pulse(t, 6, .7, .9); p = { A: [.35 + .55 * u, 1.55 + 1.05 * u], B: [-.05, .7], hold: 'cup', head: -.1 * u }; break;
      case 'eat': u = pulse(t, 2.8, .5, .2); p = { A: [.3 + .4 * u, 1.35 + 1.25 * u], B: [.3, 1.5], plate: 1 }; break;
      case 'lunch': u = pulse(t, 2.8, .5, .2); p = { drop: 18, L: SEAT.L, M: SEAT.M, seat: 1, A: [.3 + .4 * u, 1.35 + 1.25 * u], B: [.3, 1.5], plate: 1 }; break;
      case 'laptop': p = { drop: 18, L: SEAT.L, M: SEAT.M, seat: 1, A: [.35, 1.2 + type], B: [.45, 1.25 - type], hold: 'knees', head: .06 }; break;
      case 'desk': p = { drop: 18, L: SEAT.L, M: SEAT.M, seat: 1, A: [.55, 1.45 + type], B: [.6, 1.5 - type], head: s * .03 }; break;
      case 'sit': p = { drop: 18, L: SEAT.L, M: SEAT.M, seat: 1, A: [.3 + s * .05, 1.1], B: [.4, 1.2], head: s * .06 }; break;
      case 'doze': p = { drop: 18, L: SEAT.L, M: SEAT.M, seat: 1, A: [.3, 1.1], B: [.4, 1.2], head: .35 + sin(t * .8) * .08, lean: .08 + sin(t * .8) * .02 }; break;
      default: p = { L: STAND.L, M: STAND.M, A: [.08 + s * .04, .25], B: [-.08, .05] };
    }
    p.L = p.L || STAND.L; p.M = p.M || STAND.M; return p;
  }
  var HAIRS = {
    short: 'M-8.8 0a8.8 9 0 0 1 17.6 -.5q-3 -4 -8 -4t-9.6 4.5z', bun: 'M-9 1a9 9.5 0 0 1 17.8 -2q-4 -4 -8 -3.5t-9.8 5.5zM-8 -11a5 5 0 1 1 10 0a5 5 0 1 1 -10 0z',
    braids: 'M-9 -1a9 9.5 0 0 1 17.8 -1q-5 -4 -9 -3t-3 20q-5 3 -7 0z', wrap: 'M-9.5 -1q0 -15 11 -14t8 13q-9 -5 -19 1zM-10.5 -12a4.5 4.5 0 1 1 9 0a4.5 4.5 0 1 1 -9 0z',
    cap: 'M-9 -2a9 9 0 0 1 17.6 0l7 1.5h-24.6z', beard: 'M-8.8 -1a8.8 9 0 0 1 17.6 -.5q-3 -4 -8 -4t-9.6 4.5zM-5 3q6 4 12 -1q1 9 -5 9t-7 -8z',
    locs: 'M-9 0a9 10 0 0 1 17.6 -2q-4 -4 -8 -3l-2 14q-6 2 -8 -1z', hijab: 'M-9.500 4q-2 -16 10 -16q9 0 9 9q-6 -5 -11 -3t-3 14z'
  };
  function laptop(x, y) {
    if (sky.night > .4) { var g = c.createRadialGradient(x + 8, y - 8, 1, x + 8, y - 8, 26); g.addColorStop(0, 'rgba(150,215,255,' + .5 * sky.night + ')'); g.addColorStop(1, 'rgba(150,215,255,0)'); c.fillStyle = g; c.fillRect(x - 20, y - 36, 56, 56); }
    c.save(); c.translate(x, y); shape('M0 0h15l5 -13h-3l-4 11h-13z', '#cfdcea'); shape('M13 -2l4 -11h2.200l-4 11z', '#ffffff', sky.night > .4); c.restore();
  }
  function person(a, t) {
    var w = FOLK[a.id], p = pose(a.now, t + a.beat), k = a.h / 100, skin = SKIN[w.skin], drop = p.drop || 0, x, q, leg;
    c.save(); c.globalAlpha = a.alpha; c.translate(a.x, a.y); c.scale(a.flip ? -k : k, k);
    c.fillStyle = 'rgba(4,14,30,.2)'; c.beginPath(); c.ellipse(drop ? 6 : 2, 0, drop ? 20 : 15, 3, 0, 0, 7); c.fill();
    if (p.seat) { shape('M-11 -20h19v20h-19z', '#5a3a24'); blob(-1.5, -20, 9.5, 3, '#8a5c3a'); }
    c.translate(0, drop + (p.bob || 0));
    // legs: the far one first
    [p.M, p.L].forEach(function (j, i) {
      var hip = i ? 2.500 : -2.500, knee = reach(hip, -41, j[0], 19), foot = reach(knee[0], knee[1], j[1], 19);
      if (w.dress) { if (p.seat) line([knee, foot], skin, 5); else { leg = reach(hip, -26, j[0] * .8, 11); q = reach(leg[0], leg[1], j[1], 11); line([[hip, -26], leg, q], skin, 5); foot = q; } } else line([[hip, -41], knee, foot], w.legs, 8.5);
      blob(foot[0] + 3, foot[1] + 1, 6, 2.6, '#0d0b0a');
    });
    c.translate(0, -40); c.rotate(p.lean || 0); c.translate(0, 40);
    function arm(j, near) { var s = [near ? 6.5 : -6, -69], e = reach(s[0], s[1], j[0], 15), h = reach(e[0], e[1], j[1], 15); line([s, e], w.top, 6.5); line([e, h], skin, 5); return h; }
    if (p.bag) shape('M-19 -73q9 -5 10 2v25q-8 4 -13 0z', '#c2553c');
    if (w.hair === 'hijab') shape('M-11 -70q-3 -30 10 -30t12 30q-10 6 -22 0z', w.hat);
    q = arm(p.B, 0); if (p.plate) blob(q[0] + 2, q[1] - 2, 8, 2.4, '#ffffff');
    shape('M-3 -83h6v9h-6z', skin);
    if (w.dress && !p.seat) shape('M-9.5 -74Q0 -80 9.5 -74L14 -22q-14 4 -28 0z', w.top);
    else shape('M-10.5 -72Q0 -80 10.500 -72L9.500 -38Q0 -35 -9.500 -38z', w.top);
    if (w.dress && p.seat) shape('M-9.5 -42h12q18 -4 22 6q-1 6 -8 6h-24z', w.top);
    if (w.stripe) shape('M-9 -52q9 3 19 0v5q-10 3 -19 0z', w.stripe);
    if (w.lanyard) { line([[-4, -76], [1, -60], [5, -76]], '#ffffff', 1.5); shape('M-2 -61h6v7h-6z', '#ffffff'); }
    if (p.bag) line([[-6, -73], [-5, -56]], '#c2553c', 3);
    c.save(); c.translate(0, -88); c.rotate(p.head || 0);
    if (w.hair === 'afro') blob(-1, -3, 12, 12, HAIR);
    blob(0, 0, 8.3, 8.3, skin);
    if (HAIRS[w.hair]) shape(HAIRS[w.hair], w.hat || HAIR);
    if (w.hair === 'afro') shape(HAIRS.short, HAIR);
    c.restore();
    if (p.hold === 'knees') laptop(9, -48);
    x = arm(p.A, 1);
    if (p.hold === 'lap') laptop(x[0] - 6, x[1] - 1);
    if (p.hold === 'cup') { c.fillStyle = tint('#ffffff'); c.fillRect(x[0] - 1, x[1] - 6, 6.5, 7.5); }
    if (p.hold === 'phone') { c.fillStyle = sky.night > .4 ? '#dff1ff' : tint('#e9f3ff'); c.fillRect(x[0] - 1.500, x[1] - 8, 5, 9); }
    if (p.hold === 'can') shape('M' + (x[0] - 8).toFixed(1) + ' ' + (x[1] + 3).toFixed(1) + 'h15l2 4v15h-19v-15z', '#ffd24a');
    if (p.hold === 'spoon') line([[x[0], x[1] - 6], [x[0] + 9, x[1] + 14]], '#8a5c3a', 2.6);
    if (p.hold === 'broom') { q = [x[0] + 14 + p.k * 7, -4]; line([[x[0] - 7, x[1] - 22], q], '#a87545', 2.6); line([q, [q[0] - 5 + p.k * 4, 1]], '#d8b26a', 5); line([q, [q[0] + 6 + p.k * 4, 1]], '#d8b26a', 5); }
    c.restore();
  }

  // ---- things in the yard
  function fire(size, t, pot) {
    var g, f = 1 + sin(t * 9) * .06 + sin(t * 14.3) * .05, i, u;
    c.save(); c.translate(600, 470);
    if (size) { u = (90 + 60 * sky.night) * size * (1 + sin(t * 7) * .02); g = c.createRadialGradient(0, -10, 4, 0, -10, u); g.addColorStop(0, 'rgba(255,179,71,' + (.25 + .45 * sky.night) + ')'); g.addColorStop(1, 'rgba(255,179,71,0)'); c.fillStyle = g; c.save(); c.scale(1, .6); c.fillRect(-u, -u - 10, 2 * u, 2 * u); c.restore(); }
    line([[-19, 0], [17, -7]], '#6b4226', 6.5); line([[19, 0], [-17, -7]], '#6b4226', 6.5);
    if (size) {
      c.save(); c.scale(size, size * f); c.rotate(sin(t * 5) * .04);
      shape('M0 -50q18 18 15 32a15 14 0 0 1 -30 0q0 -10 6 -15q1 7 5 8q-2 -14 4 -25z', '#f69024', 1); shape('M1 -30q9 9 7 17a8 7 0 0 1 -16 0q1 -6 4 -8q3 -3 5 -9z', '#ffe08a', 1); c.restore();
      if (sky.night > .3 && !still) for (i = 0; i < 5; i++) { u = (t * .45 + i * .37) % 1; c.fillStyle = 'rgba(255,200,110,' + (1 - u) * .9 + ')'; c.beginPath(); c.arc(sin(i * 9 + u * 5) * 14, -30 - u * 75 * size, 1.6, 0, 7); c.fill(); }
    }
    if (pot) { line([[-22, 0], [-14, -30]], '#3b3f4a', 3); line([[22, 0], [14, -30]], '#3b3f4a', 3); shape('M-21 -48h42q0 24 -21 24t-21 -24z', '#2b303b'); blob(0, -48, 21, 4, '#d98a3d'); steam(0, -54, t, .5); }
    c.restore();
  }
  function steam(x, y, t, size) { for (var i = 0; i < 4; i++) { var u = ((still ? 0 : t) * .16 + i / 4) % 1; c.fillStyle = 'rgba(255,255,255,' + .3 * (1 - u) * Math.min(1, u * 6) + ')'; c.beginPath(); c.arc(x + sin(u * 5 + i) * 7 * size + u * 16 * size, y - u * 80 * size, (5 + u * 15) * size, 0, 7); c.fill(); } }
  function board(x) { line([[x - 26, 476], [x - 20, 400]], '#8a5c3a', 4); line([[x + 26, 476], [x + 20, 400]], '#8a5c3a', 4); c.save(); c.translate(x, 0); shape('M-40 366h80v60h-80z', '#8a5c3a'); shape('M-36 370h72v52h-72z', '#ffffff'); shape('M-30 377h14v12h-14z', SUN); shape('M-11 377h14v12h-14z', GREEN); shape('M8 377h14v12h-14z', CORAL); shape('M-30 397h44v3h-44zM-30 405h30v3h-30z', '#9fb2c6'); shape('M20 395h10v10h-10z', BLUE); c.restore(); }
  function desk(x) { c.save(); c.translate(x, 478); line([[-34, 0], [-34, -42]], '#6b4226', 4); line([[34, 0], [34, -42]], '#6b4226', 4); shape('M-42 -46h84v6h-84z', '#a87545'); laptop(-27, -46); c.scale(-1, 1); laptop(-27, -46); c.restore(); }
  function ball(b, t) {
    var u = (still ? .3 : t / 2.4) % 2, go = u < 1 ? u : 2 - u, x = b[0] + 14 + (b[1] - b[0] - 28) * go, y = 472 - abs(sin(u * Math.PI)) * 34;
    c.save(); c.translate(x, y); c.rotate(x / 9); blob(0, 0, 6.5, 6.5, '#ffffff'); blob(0, 0, 2.4, 2.4, '#26303c'); blob(4.6, 2, 1.5, 1.5, '#26303c'); blob(-4, 3, 1.5, 1.5, '#26303c'); c.restore();
  }
  function goat(t) {   // it grazes left of the yard, lifting its head now and then
    var u = pulse(t, 7, .8, 2.4), hx = 26 + 3 * u, hy = -8 - 26 * u; c.save(); c.translate(340 + sin(t * .11) * 40, 470); if (Math.cos(t * .11) < 0) c.scale(-1, 1);
    [-14, -9, 11, 16].forEach(function (x) { line([[x, -16], [x + 1, 0]], '#d9cbb5', 3.4); }); blob(1, -22, 20, 10, '#f4ead9'); line([[16, -25], [hx - 2, hy]], '#f4ead9', 8); blob(hx + 2, hy + 1, 7.5, 4.6, '#f4ead9'); line([[hx - 2, hy - 3], [hx - 7, hy - 11]], '#8a6b4a', 2.2); line([[-19, -26], [-24, -30 - sin(t * 8)]], '#f4ead9', 3); blob(hx + 3, hy - 1, 1, 1, '#17110f'); c.restore();
  }
  function rooster(t) {
    var u = pulse(t, 5.5, .35, 1), peck = u ? 0 : max(0, sin(t * 7)) * 5; c.save(); c.translate(1040, 474); c.scale(1.15, 1.15);
    line([[-2, -8], [-2, 0]], '#e0932f', 1.6); line([[2, -8], [3, 0]], '#e0932f', 1.6); shape('M-8 -16q-12 -12 -15 2q3 -4 4 2q2 -5 5 1z', '#123f35'); blob(0, -14, 9.5, 7, '#c2553c');
    line([[5, -17], [9 + u * 2, -25 - u * 3 + peck * 2]], '#e8a24a', 5); blob(10 + u * 2, -27 - u * 3 + peck * 2, 3.8, 3.8, '#e8a24a'); blob(9 + u, -31 - u * 3 + peck * 2, 3, 2, '#e23b2e'); line([[13 + u * 2, -27 - u * 4 + peck * 2], [17 + u * 2, -27 - u * 7 + peck * 2.5]], '#e0932f', 2); c.restore();
  }
  function birds(t) {
    var a = sky.dusk; if (a < .1) return; c.lineWidth = 2.2;
    for (var i = 0; i < 6; i++) { var x = (t * 30 + 420 + i * 34 + (i % 2) * 9) % 1150 + 610, y = 150 + abs(i - 2.5) * 13 + sin(t * .7 + i) * 6, f = sin(t * 8 + i * 1.3) * 5; c.strokeStyle = 'rgba(12,22,48,' + .7 * a * Math.min(1, (x - 610) / 90, (1760 - x) / 90) + ')'; c.beginPath(); c.moveTo(x - 9, y - f); c.quadraticCurveTo(x - 4, y - 4, x, y); c.quadraticCurveTo(x + 4, y - 4, x + 9, y - f); c.stroke(); }
  }

  // ---- who is out, and getting them there: they come out of a door, walk over, and go home again
  var crowd = {}, today = null;
  function nearestDoor(x) { return DOORS.reduce(function (a, b) { return abs(b - x) < abs(a - x) ? b : a; }); }
  function gather(first) {
    var next = scene(sky.hour); if (next === today) return; today = next;
    var out = {};
    next.folk.forEach(function (f, i) {
      var id = f[0], a = crowd[id], tall = FOLK[id].tall || 111, door = nearestDoor(f[2]); out[id] = 1;
      var goal = { x: f[2], y: 474 + (i * 5) % 9, h: tall, act: f[1], flip: !!f[3], far: f[4] };
      if (!a) a = crowd[id] = { id: id, beat: i * 1.7, alpha: 0, x: door, y: 434, h: tall * .5, now: 'walk' };
      if (first && (still || i % 4 !== 1)) { a.x = goal.x; a.y = goal.y; a.h = goal.h; a.alpha = 1; }
      send(a, goal);
    });
    Object.keys(crowd).forEach(function (id) { if (!out[id]) { var a = crowd[id], d = nearestDoor(a.x); send(a, { x: d, y: 434, h: (FOLK[id].tall || 111) * .5, gone: 1 }); } });
  }
  function send(a, goal) { a.goal = goal; a.from = { x: a.x, y: a.y, h: a.h }; a.went = 0; a.takes = still ? 0 : Math.min(5, max(abs(goal.x - a.x) / 80, abs(goal.y - a.y) / 26)); }
  function step(a, dt) {
    var g = a.goal, u, span;
    if (a.went < a.takes) {
      a.went += dt; u = Math.min(1, a.went / a.takes); a.x = a.from.x + (g.x - a.from.x) * u; a.y = a.from.y + (g.y - a.from.y) * u; a.h = a.from.h + (g.h - a.from.h) * u;
      a.now = 'walk'; a.flip = g.x < a.from.x; a.alpha = g.gone ? Math.min(a.alpha, (1 - u) * 5) : Math.min(1, a.alpha + dt * 3); a.lap = 0; return;
    }
    if (g.gone) { delete crowd[a.id]; return; }
    a.alpha = 1; a.h = g.h; a.y = g.y; a.now = g.act; a.flip = g.flip; a.x = g.x;
    if (g.far) { span = g.far - g.x; a.lap = (a.lap || 0) + dt * (g.act === 'school' ? 52 : 40); u = a.lap % (2 * span); a.flip = u > span; a.x = g.x + (u > span ? 2 * span - u : u); }
  }

  function size() {
    var h = hero.getBoundingClientRect(), l = land.getBoundingClientRect(); ratio = Math.min(2, window.devicePixelRatio || 1); scale = l.width / 1920; left = l.left - h.left;
    cv.width = Math.round(h.width * ratio); cv.height = Math.round(l.height * ratio); cv.style.height = l.height + 'px'; draw(0);
  }
  var clock = 3;
  function draw(dt) {
    clock += dt; var t = clock, s = today, k = scale * ratio, list;
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, cv.width, cv.height); c.setTransform(k, 0, 0, k, left * ratio + 300 * k, 0); c.lineCap = c.lineJoin = 'round';
    birds(t); if (s.smoke) { steam(934, 262, t, 1); steam(1340, 262, t + 2, .8); }
    if (s.goat) goat(t); if (s.board) board(s.board); fire(s.fire, t, s.pot);
    Object.keys(crowd).forEach(function (id) { step(crowd[id], dt); });
    list = Object.keys(crowd).map(function (id) { return crowd[id]; }).sort(function (a, b) { return a.y - b.y; });
    list.forEach(function (a) { person(a, t); });
    (s.desks || []).forEach(desk); if (s.bird) rooster(t); if (s.ball) ball(s.ball, t);
    if (s.fire && sky.night > .3) {   // firelight on whoever sits near it
      var g = c.createRadialGradient(600, 440, 10, 600, 440, 260); g.addColorStop(0, 'rgba(255,170,80,' + .42 * sky.night * s.fire + ')'); g.addColorStop(1, 'rgba(255,170,80,0)');
      c.globalCompositeOperation = 'source-atop'; c.fillStyle = g; c.fillRect(300, 180, 600, 320); c.globalCompositeOperation = 'source-over';
    }
  }
  var fixed = null;
  function tell(first) { sky = hutSky.paint(fixed === null ? hutSky.now() : fixed); var key = sky.light.map(Math.round).join(); if (key !== lightKey) { tints = {}; lightKey = key; } gather(first); }

  var seen = true, last = 0, raf = 0, pace = matchMedia('(max-width: 680px)').matches ? 46 : 30;   // about 20 pictures a second on a phone, 30 on a computer
  function frame(n) { raf = requestAnimationFrame(frame); if (n - last < pace) return; var dt = Math.min(.1, (n - last) / 1000); last = n; draw(dt); }
  function run() { var go = !still && !paused && seen && !document.hidden; hero.classList.toggle('lp-still', !go); if (go && !raf) { last = performance.now(); raf = requestAnimationFrame(frame); } if (!go && raf) { cancelAnimationFrame(raf); raf = 0; } }

  tell(true); size(); run(); cv.classList.add('on');
  setInterval(function () { if (fixed === null && !document.hidden) { tell(!raf); if (!raf) draw(0); } }, 30000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden && fixed === null) tell(false); run(); });
  if (window.IntersectionObserver) new IntersectionObserver(function (e) { seen = e[0].isIntersecting; run(); }).observe(hero);
  if (window.ResizeObserver) new ResizeObserver(size).observe(hero); else addEventListener('resize', size);
  if (!still) {
    var b = document.createElement('button'), say = function () { b.setAttribute('aria-label', paused ? 'Play the village animation' : 'Pause the village animation'); b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + (paused ? 'M8 5l11 7-11 7z' : 'M7 5h3.500v14H7zM13.500 5H17v14h-3.500z') + '"/></svg>'; };
    b.type = 'button'; b.className = 'lp-pause'; say(); hero.appendChild(b);
    b.addEventListener('click', function () { paused = !paused; try { localStorage.setItem('hut-village', paused ? 'off' : 'on'); } catch (e) { /* private window */ } say(); run(); });
  }
  window.hutVillage = { at: function (h) { fixed = h; tell(false); if (!raf) draw(0); }, scene: function () { return today; } };
})();
