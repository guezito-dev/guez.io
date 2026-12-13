(function () {
  function load(img) {
    var s = img.getAttribute('data-src');
    if (!s) return;
    img.setAttribute('src', s);
    img.removeAttribute('data-src');
    img.classList.remove('news-item__thumb-deferred');
  }
  function run() {
    var nodes = document.querySelectorAll('img.news-item__thumb-deferred[data-src]');
    if (!nodes.length) return;
    if (!('IntersectionObserver' in window)) {
      nodes.forEach(load);
      return;
    }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        io.unobserve(e.target);
        load(e.target);
      });
    }, { rootMargin: '200px 0px' });
    nodes.forEach(function (n) { io.observe(n); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run);
  else run();
})();
