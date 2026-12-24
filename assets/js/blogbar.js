/* The blog's section bar, on every /blog/ page (loaded by motion.js).
 *
 * 1. The Newsletter button opens a sign-up right under the bar, so nobody has to leave the article for it.
 *    On small screens it stays pinned at the right while the other links move past. Without this script it is a
 *    link to the sign-up form on the page.
 * 2. On phones, where the links do not fit the screen, they drift by like a marquee. It is still an ordinary
 *    scrolling row: a touch stops it, a swipe moves it by hand, and it sets off again a moment later.
 */
(function () {
  'use strict';
  const bar = document.querySelector('.blogbar'), row = bar && bar.querySelector('.wrap');
  if (!row || bar.classList.contains('live')) return;
  bar.classList.add('live');
  const sub = row.querySelector('a.sub');
  const phone = matchMedia('(max-width: 767px)'), narrow = matchMedia('(max-width: 920px)'), calm = matchMedia('(prefers-reduced-motion: reduce)');

  /* ---- the marquee ---- */
  const SPEED = 32, REST = 2500;                       // pixels a second; the wait after a touch, in ms
  let copies = [], lap = 0, at = 0, last = 0, frame = 0, wait = 0, holding = false, seen = true;
  function run() { return copies.length && seen && !holding && !document.hidden; }
  function tick(now) {
    frame = 0;
    if (!run()) return;
    if (now < wait) { last = now; at = row.scrollLeft; frame = requestAnimationFrame(tick); return; }
    at += Math.min(now - last, 50) / 1000 * SPEED; last = now;
    while (lap && at >= lap) at -= lap;
    row.scrollLeft = at;
    frame = requestAnimationFrame(tick);
  }
  function go(rest) {
    at = row.scrollLeft; if (lap && at >= lap) { at -= lap; row.scrollLeft = at; }
    last = performance.now(); wait = Math.max(wait, last + rest);
    if (!frame && run()) frame = requestAnimationFrame(tick);
  }
  function measure() {                                 // from any item on show to its copy (the blog home hides the first)
    const n = copies.length, i = copies.findIndex(c => c.offsetWidth);
    lap = i < 0 ? 0 : copies[i].offsetLeft - row.children[row.children.length - 2 * n + i].offsetLeft;
  }
  function set() {
    const want = phone.matches && !calm.matches;
    if (!want && copies.length) { copies.forEach(c => c.remove()); copies = []; lap = 0; row.scrollLeft = 0; row.classList.remove('drifts'); }
    if (sub && narrow.matches !== (sub.parentNode === bar)) {      // the Newsletter button: beside the row where the links do not fit, at its end elsewhere
      (narrow.matches ? bar : row).append(sub);
      bar.classList.toggle('pinned', narrow.matches);
      if (box) bar.append(box);
    }
    if (want && !copies.length && row.scrollWidth > row.clientWidth + 4) {
      const items = Array.from(row.children);
      copies = items.map(el => {                       // a second set, so the row never runs out; for eyes only
        const c = el.cloneNode(true);
        c.setAttribute('aria-hidden', 'true'); c.removeAttribute('aria-current');
        if (c.tagName === 'A') c.tabIndex = -1;
        return row.appendChild(c);
      });
      row.classList.add('drifts');
      measure();
      go(1500);
    } else if (copies.length) measure();
  }
  const hold = () => { holding = true; }, free = () => { if (holding && !(box && !box.hidden)) { holding = false; wait = 0; go(REST); } };
  row.addEventListener('touchstart', hold, { passive: true });
  row.addEventListener('touchend', free, { passive: true });
  row.addEventListener('touchcancel', free, { passive: true });
  row.addEventListener('focusin', e => { if (e.target.matches(':focus-visible')) hold(); });
  row.addEventListener('focusout', free);
  document.addEventListener('visibilitychange', () => go(0));
  if ('IntersectionObserver' in window) new IntersectionObserver(e => { seen = e[0].isIntersecting; go(0); }).observe(row);

  /* ---- the newsletter ---- */
  let box = null;
  if (sub) {
    sub.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.500 6.500h17v11h-17zM4 7l8 6 8-6"/></svg>Newsletter';
    sub.setAttribute('role', 'button'); sub.setAttribute('aria-expanded', 'false'); sub.setAttribute('aria-controls', 'newsBox');
    sub.addEventListener('click', e => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); if (box && !box.hidden) close(true); else open(); });
    sub.addEventListener('keydown', e => { if (e.key === ' ') { e.preventDefault(); sub.click(); } });
  }
  function build() {
    box = document.createElement('div'); box.className = 'newsbox'; box.id = 'newsBox'; box.hidden = true;
    box.setAttribute('role', 'region'); box.setAttribute('aria-label', 'Newsletter sign-up');
    box.innerHTML = '<button type="button" class="nb-x" aria-label="Close">&times;</button><p class="nb-t">The week in one email</p>' +
      '<p class="nb-d">Every Sunday morning: the lead story and headlines from each day’s Daily Savannah, with a link to read more. Free, and one click to unsubscribe.</p>' +
      '<form><label for="nbEmail">Email address</label><div class="nb-row"><input id="nbEmail" type="email" name="email" autocomplete="email" inputmode="email" placeholder="you@email.com" required>' +
      '<button type="submit">Sign me up</button></div><input class="nb-hp" type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true"></form>' +
      '<p class="nb-m" role="status"></p><p class="nb-f">We email you a link to confirm first, and send nothing until you click it. <a href="/data_privacy_policy/#email">How we use your data</a>.</p>';
    bar.append(box);
    box.querySelector('.nb-x').addEventListener('click', () => close(true));
    const form = box.querySelector('form'), msg = box.querySelector('.nb-m'), btn = form.querySelector('button');
    const say = (text, cls) => { msg.textContent = text; msg.className = 'nb-m ' + (cls || ''); };
    form.addEventListener('submit', e => {
      e.preventDefault();
      const email = form.email.value.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { say('Check the email address and try again.', 'bad'); form.email.focus(); return; }
      btn.disabled = true; btn.textContent = 'Sending…'; say('');
      // The same list and the same confirm-first email as the form on /blog/ (worker/src/newsletter.js, product "daily").
      fetch('https://api.thetechhut.co/subscribe', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ product: 'daily', email: email, website: form.website.value }) })
        .then(r => { if (!r.ok) throw new Error(r.status); btn.textContent = 'Link sent'; say('Almost there. We sent a link to ' + email + '. Click it to confirm, and check spam if you don’t see it.', 'ok'); })
        .catch(() => { btn.disabled = false; btn.textContent = 'Sign me up'; say('That did not go through. Try again in a minute, or email info@thetechhut.co and we’ll add you.', 'bad'); });
    });
  }
  function open() {
    if (!box) build();
    // On wide screens the sign-up lines up with the right edge of its button; on phones it fills the width.
    box.style.right = phone.matches ? '' : Math.max(12, bar.getBoundingClientRect().right - sub.getBoundingClientRect().right) + 'px';
    box.hidden = false; sub.setAttribute('aria-expanded', 'true'); hold();
    document.dispatchEvent(new Event('tth:open'));     // guide.js puts its card away, so the two never overlap
    box.querySelector('input').focus({ preventScroll: true });
  }
  function close(back) {
    if (!box || box.hidden) return;
    box.hidden = true; sub.setAttribute('aria-expanded', 'false'); free();
    if (back) sub.focus({ preventScroll: true });
  }
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && box && !box.hidden) close(true); });
  document.addEventListener('pointerdown', e => { if (box && !box.hidden && !box.contains(e.target) && !sub.contains(e.target)) close(); });

  for (const m of [phone, narrow]) m.addEventListener('change', () => { close(); set(); });
  calm.addEventListener('change', set);
  set();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(set);
})();
