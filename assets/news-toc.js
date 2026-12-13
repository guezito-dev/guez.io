/**
 * Sticky TOC: highlight current section + reliable in-page navigation on /news/:id
 */
(function () {
  function init() {
    const toc = document.querySelector('.news-toc__list');
    if (!toc) return;
    const links = [...toc.querySelectorAll('a[href^="#"]')];
    if (!links.length) return;

    const map = new Map();
    links.forEach((a) => {
      const raw = a.getAttribute('href') || '';
      const id = decodeURIComponent(raw.slice(1));
      if (!id) return;
      const el = document.getElementById(id);
      if (el) map.set(el, a);
    });
    if (!map.size) return;

    function setActive(link) {
      links.forEach((l) => l.classList.remove('is-active'));
      if (link) link.classList.add('is-active');
    }

    function scrollToId(id) {
      const el = document.getElementById(id);
      if (!el) return false;
      // Offset for sticky chrome / header
      const top = el.getBoundingClientRect().top + window.pageYOffset - 72;
      window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
      setActive(map.get(el) || links.find((a) => a.getAttribute('href') === '#' + id));
      return true;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        // Prefer the topmost intersecting heading
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (!visible.length) return;
        const a = map.get(visible[0].target);
        if (a) setActive(a);
      },
      { rootMargin: '-15% 0px -70% 0px', threshold: [0, 0.1, 0.5] }
    );

    map.forEach((_, el) => observer.observe(el));

    links.forEach((a) => {
      a.addEventListener('click', (e) => {
        const raw = a.getAttribute('href') || '';
        const id = decodeURIComponent(raw.slice(1));
        if (!id) return;
        e.preventDefault();
        if (scrollToId(id)) {
          try {
            history.replaceState(null, '', '#' + id);
          } catch {
            /* ignore */
          }
        } else {
          // Fallback: native jump if id missing after DOM changes
          window.location.hash = id;
        }
      });
    });

    // Open with hash
    if (location.hash && location.hash.length > 1) {
      const id = decodeURIComponent(location.hash.slice(1));
      setTimeout(() => scrollToId(id), 50);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
