/* The Tech Hut: site motion, loaded on every page (in <head>, not deferred).
 *
 * This file is tiny on purpose. It decides whether to animate at all, hides
 * the hero text for a moment so it can be revealed instead of flashing, and
 * then loads the real work in order:
 *   GSAP + ScrollTrigger + SplitText (scroll and text effects)
 *   Lenis (smooth scrolling on mouse and trackpad; phones keep native scroll)
 *   /assets/js/motion-run.js (the effects themselves)
 * The libraries are self-hosted in /assets/vendor/ (versions in the file names).
 *
 * Phones get no hero entrance: the hero text is what Google measures as the
 * Largest Contentful Paint, and hiding it until ~150 KB of scripts and the web
 * fonts arrive pushed LCP on /jobs/ past 2.5 s on mobile (Search Console,
 * Nov 2026). On phones the hero is never hidden; scroll reveals still run.
 *
 * No motion when the visitor asks for less (prefers-reduced-motion), on the
 * game player, or on any page with <html data-no-motion>. If anything fails
 * to load, the hero is shown again after 2.5 seconds, so nothing stays hidden.
 */
// Blog stats (assets/js/blog-stats.js) load on every /blog/ page, whatever the motion settings.
(function () {
  try {
    if (!/^\/blog\//.test(location.pathname)) return;
    var s = document.createElement('script'); s.src = '/assets/js/blog-stats.js?v=2'; s.defer = true; s.async = true;
    (document.head || document.documentElement).appendChild(s);
  } catch (e) {}
})();
(function () {
  var d = document.documentElement;
  try {
    if (document.querySelector('script[src*="home-v2.js"]') || d.hasAttribute('data-no-motion')) return;
    if (/^\/games\/play\//.test(location.pathname)) return;
    if (!window.matchMedia || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (!('IntersectionObserver' in window) || !window.Promise) return;
  } catch (e) { return; }

  var HERO = '.front h1, .front .eyebrow, .front .lede, .front .cta-row, .front .today, ' +
             'header.hero h1, header.hero .pill, header.hero .lede, header.hero .cta-row, header.hero .cta-note, ' +
             '.pagehead h1, .art-hero h1, .art-hero .cat, .art-hero .by';
  var css = document.createElement('style');
  css.id = 'motion-css';
  css.textContent =
    'html.motion-pending :is(' + HERO + '){visibility:hidden}' +
    // room under each line so the reveal mask does not cut off g, p and y
    '.m-line-mask{padding-bottom:.16em;margin-bottom:-.16em}' +
    // Lenis (from lenis/dist/lenis.css)
    'html.lenis,html.lenis body{height:auto}.lenis:not(.lenis-autoToggle).lenis-stopped{overflow:clip}' +
    '.lenis [data-lenis-prevent]{overscroll-behavior:contain}' +
    // Lenis's own CSS blocks clicks on every iframe while smooth scrolling is on;
    // we only block them mid-scroll, so YouTube embeds and games stay clickable.
    '.lenis.lenis-scrolling iframe{pointer-events:none}' +
    '.lenis.lenis-autoToggle{transition-property:overflow;transition-duration:1ms;transition-behavior:allow-discrete}' +
    'html.lenis.lenis-smooth{scroll-behavior:auto!important}' +
    // reading progress bar and the shimmer on emphasised hero words
    '#tth-progress{position:fixed;left:0;top:0;height:3px;width:100%;background:var(--mint,#06D6A0);transform:scaleX(0);transform-origin:0 50%;z-index:100;pointer-events:none}' +
    '.m-shine{background:linear-gradient(100deg,currentColor 0%,currentColor 40%,var(--mint,#06D6A0) 50%,currentColor 60%,currentColor 100%);background-size:250% 100%;background-position:100% 0;-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent}';
  document.head.appendChild(css);
  var heroMotion = !!matchMedia('(min-width: 768px) and (pointer: fine)').matches;
  if (heroMotion) d.classList.add('motion-pending');
  var reveal = function () { d.classList.remove('motion-pending'); };
  var safety = setTimeout(reveal, 2500);
  window.TTHMotion = { heroMotion: heroMotion, reveal: function () { clearTimeout(safety); reveal(); } };

  var V = '/assets/vendor/';
  var files = [V + 'gsap-3.15.0/gsap.min.js', V + 'gsap-3.15.0/ScrollTrigger.min.js', V + 'gsap-3.15.0/SplitText.min.js',
               V + 'lenis-1.3.27/lenis.min.js', '/assets/js/motion-run.js?v=6'];
  files.forEach(function (src) {
    var s = document.createElement('script');
    s.src = src; s.async = false;                  // keep order, don't block the page
    s.onerror = function () { window.TTHMotion.reveal(); };
    document.head.appendChild(s);
  });
})();
// Navigation runs independently of animation preferences. Without JS the original
// list stays visible and scrollable, including on older published articles.
(function () {
  function setupNavigation() {
    const nav = document.querySelector('.masthead-main .sitenav');
    if (!nav || nav.querySelector('.hut-toggle')) return;
    const bar = nav.closest('.masthead');
    const links = Array.from(nav.querySelectorAll('a'));
    const menu = document.createElement('div');
    menu.id = 'hut-destinations';
    menu.className = 'hut-menu';
    menu.hidden = true;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'hut-toggle';
    button.setAttribute('aria-controls', menu.id);
    button.setAttribute('aria-expanded', 'false');

    const desktop = matchMedia('(min-width: 1160px)');
    const primary = ['/', '/communities/', '/apprenticeship/', '/jobs/', '/games/', '/blog/', '/shop/'];
    const brand = bar.querySelector('.wordmark');
    if (brand && !brand.querySelector('small')) {      // pages built before the brand was in their HTML
      brand.innerHTML = '<span>THE TECH HUT<small>A home for tech people.</small></span>';
    }
    const search = document.createElement('a');
    search.href = '/jobs/#q';
    search.className = 'hut-search';
    search.setAttribute('aria-label', 'Search jobs');
    search.innerHTML = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="M15 15l6 6"/></svg>';
    nav.after(search);
    for (const path of [...primary, '/tools/', '/prompts/']) {
      if (links.some(link => link.pathname === path)) continue;
      const link = document.createElement('a');
      link.href = path;
      link.textContent = {'/':'Home', '/games/':'Games', '/communities/':'Community', '/tools/':'Tools', '/prompts/':'Prompts',
        '/jobs/':'Jobs', '/apprenticeship/':'Apprenticeship', '/blog/':'Blog', '/shop/':'Shop'}[path];
      links.push(link);
    }
    for (const link of links) {
      if (link.pathname === '/jobs/') link.textContent = 'Opportunities';
      if (link.pathname === '/blog/') link.textContent = 'Blog';
      if (link.pathname === location.pathname.replace(/index\.html$/, '')) link.setAttribute('aria-current', 'page');
    }
    const join = bar.querySelector('.masthead-top a[href*="whatsapp.com"]');
    {
      const cta = join ? join.cloneNode(true) : Object.assign(document.createElement('a'),
        { href: 'https://whatsapp.com/channel/0029Va1RgQyFCCoV2JA0PL1H', rel: 'noopener' });   // job and hackathon pages have no top bar
      cta.className = 'hut-join';
      cta.textContent = 'Join the community ↗';
      search.after(cta);
    }
    const email = bar.querySelector('a[href^="mailto:"]');
    if (email) links.push(email.cloneNode(true));
    const tour = document.createElement('button');       // the walkthrough, any time (assets/js/guide.js)
    tour.type = 'button';
    tour.className = 'hut-tour';
    tour.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M15.500 8.500l-2 5-5 2 2-5z"/></svg>Take the tour';
    tour.addEventListener('click', () => { setOpen(false); document.dispatchEvent(new Event('tth:tour')); });
    function setOpen(open) {
      button.setAttribute('aria-expanded', String(open));
      menu.hidden = !open;
    }
    function layout() {
      setOpen(false);
      button.textContent = desktop.matches ? 'More' : 'Menu';
      nav.append(button, menu);
      for (const path of primary) {
        const link = links.find(item => item.pathname === path);
        if (desktop.matches) nav.insertBefore(link, button);
        else menu.append(link);
      }
      for (const link of links) if (!primary.includes(link.pathname)) menu.append(link);
      menu.append(tour);
      button.classList.toggle('hut-current', !!menu.querySelector('[aria-current="page"]'));
    }
    layout();
    bar.classList.add('hut-ready');
    // The member's account: header button, sign-in window (assets/js/account.js).
    if (!document.documentElement.hasAttribute('data-no-account')) {
      document.head.appendChild(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: '/assets/css/account.css?v=4' }));
      document.head.appendChild(Object.assign(document.createElement('script'), { src: '/assets/js/account.js?v=4' }));
    }
    desktop.addEventListener('change', layout);
    button.addEventListener('click', () => setOpen(menu.hidden));
    nav.addEventListener('keydown', event => {
      if (event.key === 'Escape' && !menu.hidden) {
        setOpen(false);
        button.focus();
      }
    });
    document.addEventListener('click', event => {
      if (!nav.contains(event.target) || event.target.closest('a')) setOpen(false);
    });
    document.addEventListener('focusin', event => {
      if (!nav.contains(event.target)) setOpen(false);
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setupNavigation);
  else setupNavigation();
})();

// A delegated listener also covers cards added by the jobs and events feeds.
(function () {
  if (document.body?.hasAttribute("data-hut-home") || !matchMedia("(hover:hover) and (pointer:fine) and (prefers-reduced-motion:no-preference)").matches) return;
  let frame, active;
  document.addEventListener('pointermove', function (event) {
    const card = event.target.closest('.card,.v2-card,.prod,.game,.tool,.ev-card,.results .job,.pm-card');
    if (active !== card && active) {
      for (const key of ['--tilt','--tilt-axis','--spot-x','--spot-y']) active.style.removeProperty(key);
    }
    active = card;
    cancelAnimationFrame(frame);
    if (!card) return;
    frame = requestAnimationFrame(function () {
      const rect = card.getBoundingClientRect();
      const x = (event.clientX - rect.left) / rect.width;
      const y = (event.clientY - rect.top) / rect.height;
      card.style.setProperty('--spot-x', x * 100 + '%');
      card.style.setProperty('--spot-y', y * 100 + '%');
      card.style.setProperty('--tilt-axis', [0.5 - y, x - 0.5, 0].join(' '));
      card.style.setProperty('--tilt', Math.hypot(x - 0.5, y - 0.5) * 4 + 'deg');
    });
  }, { passive: true });
})();

// Hero photos drift with the pointer (pages-v2.css reads --px and --py, -1 to 1).
(function () {
  if (!matchMedia("(hover:hover) and (pointer:fine) and (prefers-reduced-motion:no-preference)").matches) return;
  let frame;
  document.addEventListener('pointermove', function (event) {
    const hero = event.target.closest && event.target.closest('header.hero, header.pagehead');
    const stage = hero && hero.querySelector('.hut-stage.duo');
    if (!stage) return;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(function () {
      const r = hero.getBoundingClientRect();
      stage.style.setProperty('--px', ((event.clientX - r.left) / r.width * 2 - 1).toFixed(3));
      stage.style.setProperty('--py', ((event.clientY - r.top) / r.height * 2 - 1).toFixed(3));
    });
  }, { passive: true });
})();

// Keep the photographic layout intact if the image CDN is unavailable.
(function () {
  function fallback(image) {
    if (!(image instanceof HTMLImageElement) || !image.matches('.hut-stage img, .photo-card img, [data-hut-home] main img') ||
        !image.src.startsWith('https://')) return;
    image.alt = '';
    if (image.matches('.top-photo, .learn-card img')) image.src = '/assets/img/chic.webp';
    else image.src = '/assets/img/cohort_one_group_photo.png';
  }
  document.addEventListener('error', event => fallback(event.target), true);
  for (const image of document.images) {
    if (image.complete && !image.naturalWidth) fallback(image);
  }
})();

// Loaded only where they have something to do:
//   blogbar.js  the blog's section bar: the newsletter sign-up, and the marquee on phones
//   guide.js    the first-visit walkthrough, and the WhatsApp and account cards. Someone who has taken (or turned down) the
//               tour and has finished with both cards never downloads it again, unless they press "Take the tour" in the menu.
(function () {
  const read = key => { try { return JSON.parse(localStorage.getItem(key)) || {}; } catch (e) { return {}; } };
  function add(src) {
    if (document.querySelector('script[src="' + src + '"]')) return;
    const s = document.createElement('script'); s.src = src; s.async = true;
    document.head.appendChild(s);
  }
  const guide = () => add('/assets/js/guide.js?v=2');
  document.addEventListener('click', e => {            // anyone who opens our WhatsApp channel, from any link, is not asked to join it again
    const a = e.target.closest && e.target.closest('a[href*="whatsapp.com/channel/"]');
    if (!a || /[?&]show=/.test(location.search)) return;
    const card = read('tthWa'); card.off = 1;
    try { localStorage.setItem('tthWa', JSON.stringify(card)); } catch (err) { /* private mode */ }
  }, true);
  document.addEventListener('tth:tour', () => { if (!window.TTHGuide) { window.TTHTourAsked = true; guide(); } });
  function start() {
    if (document.querySelector('.blogbar')) add('/assets/js/blogbar.js?v=1');
    if (!document.querySelector('.masthead')) return;                    // the game player and other pages without the menu
    const seen = read('tthGuide'), card = read('tthWa'), kind = document.querySelector('.arc') ? 'arcade' : 'site';
    let member = false; try { member = !!localStorage.getItem('tthMarketSession'); } catch (e) { /* private mode */ }
    if (seen[kind] && card.off && (member || read('tthJoin').off) && !/[?&]show=/.test(location.search)) return;
    const later = () => (window.requestIdleCallback || setTimeout)(guide, { timeout: 2500 });
    if (document.readyState === 'complete') later(); else addEventListener('load', later);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
