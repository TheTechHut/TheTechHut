/*
 * Blog stats: tells our own server (api.thetechhut.co/blog/hit) that a blog
 * page was opened, read to the end, how long it was open and in use, and which
 * buttons were pressed (WhatsApp channel, jobs board, newsletter, share), so the
 * admin dashboard can show what people read. No cookies and nothing is stored
 * in the browser. Skipped when the browser asks not to be tracked (Global
 * Privacy Control or Do Not Track). See worker/src/blogstats.js.
 *
 * Loaded by motion.js on every /blog/ page; nothing to add to the pages.
 */
(function () {
  if (window.TTHBlogStats) return;
  var API = 'https://api.thetechhut.co/blog/hit';
  var off = navigator.globalPrivacyControl === true || navigator.doNotTrack === '1' || window.doNotTrack === '1' ||
    navigator.webdriver || !/(^|\.)thetechhut\.co$/.test(location.hostname);
  var path = location.pathname.replace(/index\.html$/, '');
  if (!/\/$/.test(path)) path += '/';
  if (off || !/^\/blog\//.test(path)) { window.TTHBlogStats = {}; return; }

  function send(o) {
    o.p = path;
    try {
      var body = JSON.stringify(o);
      if (navigator.sendBeacon && navigator.sendBeacon(API, new Blob([body], { type: 'text/plain' }))) return;
      fetch(API, { method: 'POST', body: body, keepalive: true, mode: 'cors', credentials: 'omit', headers: { 'Content-Type': 'text/plain' } }).catch(function () {});
    } catch (e) {}
  }

  function init() {
    // The view, with where the reader came from.
    var q = new URLSearchParams(location.search), src;
    if (q.get('utm_source')) src = { s: q.get('utm_source'), m: q.get('utm_medium') || '', c: q.get('utm_campaign') || '' };
    var ref = '';
    try { ref = document.referrer ? new URL(document.referrer).hostname : ''; } catch (e) {}
    send({ t: 'view', n: document.title.slice(0, 140), src: src, ref: ref });

    // A read: the bottom of the article text came into view after at least 15 seconds.
    var body = document.querySelector('.article-body, section.edition, section.reading, .art-body, main') || document.body;
    var started = Date.now(), readSent = false, endSeen = false;
    function readCheck() {
      if (readSent || !endSeen || Date.now() - started < 15000) return;
      readSent = true; send({ t: 'read' });
    }
    if ('IntersectionObserver' in window) {
      var mark = document.createElement('span'); mark.setAttribute('aria-hidden', 'true'); mark.style.cssText = 'display:block;height:1px';
      body.appendChild(mark);
      new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { endSeen = true; readCheck(); } }); }).observe(mark);
      setInterval(readCheck, 5000);
    }

    // Time in use: counted while the tab is visible and the reader did something in the last minute.
    var active = 0, lastTick = Date.now(), lastInput = Date.now(), timeSent = false;
    ['scroll', 'keydown', 'pointerdown', 'pointermove', 'touchstart'].forEach(function (ev) {
      addEventListener(ev, function () { lastInput = Date.now(); }, { passive: true });
    });
    setInterval(function () {
      var now = Date.now();
      if (document.visibilityState === 'visible' && now - lastInput < 60000) active += now - lastTick;
      lastTick = now;
    }, 1000);
    function leave() {
      if (timeSent) return;
      var s = Math.round(active / 1000);
      if (s >= 2) { timeSent = true; send({ t: 'time', s: s }); }
    }
    addEventListener('pagehide', leave);
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') leave();
      else if (timeSent) { timeSent = false; active = 0; }
    });

    // Button and link clicks that matter: the WhatsApp channel, the jobs board, newsletter sign-ups, sharing, other articles.
    document.addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('a, button');
      if (!a) return;
      var to = a.getAttribute('data-track') || '';
      var h = a.href || '';
      if (!to) {
        if (/\bsponsored\b/.test(a.getAttribute('rel') || '')) to = 'sponsor';
      else if (/whatsapp\.com\/channel|wa\.me|chat\.whatsapp/.test(h)) to = 'whatsapp';
        else if (/share|intent\/tweet|sharer|shareArticle/i.test(h + ' ' + (a.className || '') + ' ' + (a.getAttribute('aria-label') || ''))) to = 'share';
        else if (/thetechhut\.co\/jobs|^\/jobs/.test(h) || /\/jobs\//.test(a.getAttribute('href') || '')) to = 'jobs';
        else if (/\/blog\/[a-z0-9-]+/.test(h) && h.split('#')[0] !== location.href.split('#')[0]) to = 'article';
        else if (h && !/thetechhut\.co/.test(h) && /^https?:/.test(h)) to = 'outbound';
      }
      if (to) send({ t: 'click', to: to });
    }, true);
    document.addEventListener('submit', function (e) {
      var f = e.target;
      if (f && f.querySelector && f.querySelector('input[type=email]')) send({ t: 'click', to: 'newsletter' });
    }, true);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();

  window.TTHBlogStats = { send: send };
})();
