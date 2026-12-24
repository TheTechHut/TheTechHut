/* Product pages: the buy bar appears once the hero button has scrolled away and steps aside
   for the price section and the footer. Without this script the page still has its buttons. */
(function () {
  var bar = document.querySelector('.buybar');
  var hero = document.querySelector('header.hero .cta-row');
  if (bar && hero && 'IntersectionObserver' in window) {
    var seen = new Set();
    var set = function () {
      var on = !seen.size && hero.getBoundingClientRect().bottom < 0;
      bar.classList.toggle('on', on);
      bar.inert = !on;
    };
    var watch = new IntersectionObserver(function (list) {
      list.forEach(function (e) { if (e.isIntersecting) seen.add(e.target); else seen.delete(e.target); });
      set();
    });
    [hero].concat(Array.prototype.slice.call(document.querySelectorAll('[data-buy-here], .sitefoot'))).forEach(function (el) { watch.observe(el); });
    bar.inert = true;
  }
  var more = document.querySelector('.more');
  if (more) more.addEventListener('click', function () {
    var open = document.getElementById(more.getAttribute('aria-controls')).classList.toggle('all');
    more.setAttribute('aria-expanded', String(open));
    more.textContent = open ? 'Show fewer' : 'Show every company';
    if (!open) more.scrollIntoView({ block: 'center' });
  });
})();
