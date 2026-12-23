/* Product pages: the background behaves like a shallow pool. Moving the pointer, dragging a finger or
   scrolling pushes ripples through it; they travel with the page, pass behind the cards and die away.

   A small wave simulation on the graphics card (WebGL2), drawn on one canvas that sits above the section
   backgrounds and below their content (see .has-water in pages-v2.css). It draws only while the water is
   moving. Nothing loads for visitors who ask for less motion or less data, and the page looks exactly as it
   did before if the browser cannot run it or cannot keep up. */
(function () {
  'use strict';
  var root = document.documentElement;
  var calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)');
  if (!calm || calm.matches || root.hasAttribute('data-no-motion')) return;
  if (navigator.connection && navigator.connection.saveData) return;

  var canvas = document.createElement('canvas');
  canvas.className = 'water';
  canvas.setAttribute('aria-hidden', 'true');
  var gl = canvas.getContext('webgl2', { alpha: true, antialias: false, depth: false, powerPreference: 'low-power' });
  if (!gl || !(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'))) return;

  var CELL = 3;            // CSS pixels per simulation cell
  var STEP = 1000 / 150;   // the waves move at the same speed on every screen
  var REST = 4500;         // stop drawing this long after the last touch
  var MAX = 8;             // strokes per step

  var VERT = '#version 300 es\nvoid main(){vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);gl_Position=vec4(p,0,1);}';
  // red: height now, green: height one step ago
  var MOVE = '#version 300 es\nprecision highp float;uniform sampler2D t;uniform ivec2 size;uniform int shift;' +
    'uniform vec4 line[' + MAX + '];uniform vec2 push[' + MAX + '];uniform int n;out vec4 o;' +
    'vec2 at(ivec2 p){p.x=clamp(p.x,0,size.x-1);if(p.y<0||p.y>=size.y)return vec2(0);return texelFetch(t,p,0).rg;}' +
    'void main(){ivec2 p=ivec2(gl_FragCoord.xy);p.y-=shift;vec2 c=at(p);' +
    'float side=at(p+ivec2(1,0)).r+at(p-ivec2(1,0)).r+at(p+ivec2(0,1)).r+at(p-ivec2(0,1)).r;' +
    'float corner=at(p+ivec2(1,1)).r+at(p+ivec2(-1,1)).r+at(p+ivec2(1,-1)).r+at(p-ivec2(1,1)).r;' +
    'float lap=(side*4.+corner-20.*c.r)/6.;' +
    'float h=c.r+(c.r-c.g)*.988+lap*.3;' +
    'for(int i=0;i<n;i++){vec2 a=line[i].xy,b=line[i].zw-a,q=gl_FragCoord.xy-a;' +
    'float d=length(q-b*clamp(dot(q,b)/max(dot(b,b),1e-4),0.,1.))/push[i].x;h-=push[i].y*exp(-d*d);}' +
    'o=vec4(clamp(h*.997,-2.,2.),c.r,0,1);}';
  // The slope of the surface catches the light on one side and falls into aqua shade on the other.
  var DRAW = '#version 300 es\nprecision highp float;uniform sampler2D t;uniform vec2 size;uniform float scale;uniform float rest;out vec4 o;' +
    'float H(vec2 p){return texture(t,p/size).r;}' +
    'void main(){vec2 p=gl_FragCoord.xy/scale;p.y-=rest;' +
    'float r=H(p+vec2(1.2,0)),l=H(p-vec2(1.2,0)),u=H(p+vec2(0,1.2)),d=H(p-vec2(0,1.2));' +
    'float s=dot(vec2(r-l,u-d),vec2(-.55,.83));' +
    'float focus=(r+l+u+d)*.25-H(p);' +
    'float shade=1.-exp(-pow(max(s,0.)*9.,1.35));' +
    'float light=1.-exp(-pow(max(-s,0.)*7.+max(focus,0.)*16.,1.35));' +
    'float body=1.-exp(-abs(H(p))*1.4);' +
    'float a=shade*.25+body*.05,w=light*.34;' +
    'vec3 aqua=mix(vec3(.08,.64,.62),vec3(.03,.38,.56),shade);' +
    'o=vec4(aqua*a*(1.-w)+vec3(w),a+w-a*w);}';

  function program(frag) {
    var p = gl.createProgram();
    [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, frag]].forEach(function (x) {
      var s = gl.createShader(x[0]); gl.shaderSource(s, x[1]); gl.compileShader(s); gl.attachShader(p, s);
    });
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return null;
    return { p: p, u: function (name) { return this[name] || (this[name] = gl.getUniformLocation(p, name)); } };
  }
  var move = program(MOVE), draw = program(DRAW);
  if (!move || !draw) return;
  gl.bindVertexArray(gl.createVertexArray());

  var W = 0, H = 0, cols = 0, rows = 0, scale = 1, now = null, next = null, quality = Math.min(window.devicePixelRatio || 1, 1.5);

  function surface() {
    var tex = gl.createTexture(), fb = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, cols, rows, 0, gl.RG, gl.HALF_FLOAT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    var ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    return ok ? { tex: tex, fb: fb } : null;
  }
  function size() {
    var w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h || (w === W && h === H)) return;
    [now, next].forEach(function (s) { if (s) { gl.deleteTexture(s.tex); gl.deleteFramebuffer(s.fb); } });
    W = w; H = h; cols = Math.ceil(w / CELL); rows = Math.ceil(h / CELL);
    canvas.width = Math.round(w * quality); canvas.height = Math.round(h * quality);
    scale = CELL * canvas.width / w;
    now = surface(); next = surface();
    if (!now || !next) stop(true);
  }

  var strokes = [], shift = 0, lastY = window.scrollY, hand = null, frame = 0, touched = 0, last = 0, owed = 0, slow = 0, dead = false;

  // x and y in CSS pixels from the top left of the window; radius in pixels
  function stroke(x0, y0, x1, y1, radius, force) {
    if (strokes.length >= 24) strokes.shift();
    strokes.push([x0 / CELL, (H - y0) / CELL, x1 / CELL, (H - y1) / CELL, radius / CELL, force]);
  }
  function wake() {
    if (dead) return;
    touched = performance.now();
    if (!frame) { last = touched; owed = STEP; frame = requestAnimationFrame(tick); }
  }
  function touch(x, y) {
    if (hand) {
      var d = Math.hypot(x - hand.x, y - hand.y);
      if (d < 3) return;
      stroke(hand.x, hand.y, x, y, 9, Math.min(.07 + d * .005, .26));
    }
    hand = { x: x, y: y };
    wake();
  }
  function scrolled() {
    var y = window.scrollY, dy = y - lastY;
    if (!dy) return;
    lastY = y;
    if (Math.abs(dy) > H) { hand = null; }          // a jump to a link, not a drag
    shift += dy / CELL;
    strokes.forEach(function (s) { s[1] += dy / CELL; s[3] += dy / CELL; });
    var pull = Math.min(Math.abs(dy), 60);
    // The page slides under a still hand, so the hand draws a line through the water ...
    if (hand) stroke(hand.x, hand.y - Math.sign(dy) * pull, hand.x, hand.y, 10, .06 + pull * .003);
    // ... and drops land where new page is coming in, each one a widening ring.
    if (Math.random() < .12 + pull / 110) {
      var x = Math.random() * W, edge = dy > 0 ? H * (.55 + Math.random() * .42) : H * (.05 + Math.random() * .4);
      stroke(x, edge, x, edge, 9 + Math.random() * 9, .34 + pull * .006);
    }
    wake();
  }

  function step() {
    var rowsMoved = Math.trunc(shift); shift -= rowsMoved;
    var some = strokes.splice(0, MAX), lines = new Float32Array(MAX * 4), push = new Float32Array(MAX * 2);
    some.forEach(function (s, i) { lines.set(s.slice(0, 4), i * 4); push.set(s.slice(4), i * 2); });
    gl.useProgram(move.p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, next.fb);
    gl.viewport(0, 0, cols, rows);
    gl.bindTexture(gl.TEXTURE_2D, now.tex);
    gl.uniform2i(move.u('size'), cols, rows);
    gl.uniform1i(move.u('shift'), rowsMoved);
    gl.uniform1i(move.u('n'), some.length);
    gl.uniform4fv(move.u('line'), lines);
    gl.uniform2fv(move.u('push'), push);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    var t = now; now = next; next = t;
  }
  function tick(t) {
    frame = 0;
    if (dead) return;
    size();
    if (dead || !now) return;
    var gap = t - last; last = t;
    // Too slow for this device: draw fewer pixels, and if that does not help, let the water go.
    if (gap > 40 && gap < 500) slow++; else slow = Math.max(0, slow - .5);
    if (slow > 45) {
      slow = 0;
      if (quality <= .5) return stop(true);
      quality = .5; W = 0; size();
    }
    owed = Math.min(owed + Math.max(gap, 0), STEP * 6);
    while (owed >= STEP) { step(); owed -= STEP; }
    gl.useProgram(draw.p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.bindTexture(gl.TEXTURE_2D, now.tex);
    gl.uniform2f(draw.u('size'), cols, rows);
    gl.uniform1f(draw.u('scale'), scale);
    gl.uniform1f(draw.u('rest'), shift);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (performance.now() - touched < REST) frame = requestAnimationFrame(tick);
    else { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); W = 0; }   // still water, start clean next time
  }
  function stop(forGood) {
    cancelAnimationFrame(frame); frame = 0;
    if (!forGood) return;
    dead = true; canvas.remove(); root.classList.remove('has-water');
  }

  function start() {
    document.body.appendChild(canvas);
    root.classList.add('has-water');
    size();
    if (dead) return;
    lastY = window.scrollY;
    addEventListener('scroll', scrolled, { passive: true });
    addEventListener('pointermove', function (e) { if (e.pointerType !== 'touch') touch(e.clientX, e.clientY); }, { passive: true });
    addEventListener('pointerdown', function (e) { hand = null; stroke(e.clientX, e.clientY, e.clientX, e.clientY, 14, .7); touch(e.clientX, e.clientY); }, { passive: true });
    // Touch events keep coming while a finger scrolls the page; pointer events do not.
    addEventListener('touchmove', function (e) { var f = e.touches[0]; if (f) touch(f.clientX, f.clientY); }, { passive: true });
    document.documentElement.addEventListener('mouseleave', function () { hand = null; });
    addEventListener('resize', function () { hand = null; if (frame) size(); }, { passive: true });
    canvas.addEventListener('webglcontextlost', function () { stop(true); });
    if (calm.addEventListener) calm.addEventListener('change', function () { if (calm.matches) stop(true); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
