/**
 * Wowhead-style image lightbox for /news articles (popup, no new tab).
 * Cover + body content images only — never source logos / UI chips / external link icons.
 */
(function () {
  var ROOT_SEL = '.news-article-main';
  // Content media only (not attribution logos, chips, etc.)
  var IMG_SEL =
    '.news-article-cover img, ' +
    '.news-article-body .news-figure img, ' +
    '.news-article-body > p > img, ' +
    '.news-article-body .news-center > img';

  var overlay = null;
  var imgEl = null;
  var lastFocus = null;
  var open = false;

  function isZoomable(img) {
    if (!img || img.tagName !== 'IMG') return false;
    // Never intercept Wowhead source logo / attribution / list thumbs
    if (
      img.classList.contains('news-wowhead-logo') ||
      img.classList.contains('news-spell__icon') ||
      img.classList.contains('news-wh-item__icon') ||
      img.classList.contains('news-entity__icon') ||
      img.classList.contains('news-hero-symbol') ||
      img.classList.contains('news-lightbox__img') ||
      img.classList.contains('news-npc__icon')
    ) {
      return false;
    }
    if (
      img.closest(
        '.news-wowhead-link, .news-source-note, .news-spell, .news-wh-item, .news-entity, .news-npc, a.news-spell, a.news-wh-item, .news-item__thumb'
      )
    ) {
      return false;
    }
    // Only cover + figure / body content images
    var inCover = img.closest('.news-article-cover');
    var inFigure = img.closest('.news-figure');
    var inBodyContent =
      img.matches &&
      (img.matches('.news-article-body > p > img') ||
        img.matches('.news-article-body .news-center > img'));
    if (!inCover && !inFigure && !inBodyContent) return false;

    var src = img.currentSrc || img.src || '';
    if (!src || src.indexOf('data:') === 0) return false;
    // Site assets (logo paths) never zoom
    if (/\/assets\/wowhead-logo/i.test(src) || /\/assets\//i.test(src) && /logo/i.test(src)) {
      return false;
    }
    // Tiny icons / emoji-scale
    if (img.naturalWidth > 0 && img.naturalWidth < 48 && img.naturalHeight < 48) return false;
    return true;
  }

  function ensureOverlay() {
    if (overlay) return overlay;
    overlay = document.createElement('div');
    overlay.className = 'news-lightbox';
    overlay.hidden = true;
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Aperçu image');
    overlay.innerHTML =
      '<button type="button" class="news-lightbox__backdrop" aria-label="Fermer"></button>' +
      '<div class="news-lightbox__panel">' +
      '  <button type="button" class="news-lightbox__close" aria-label="Fermer">&times;</button>' +
      '  <img class="news-lightbox__img" alt="" decoding="async" referrerpolicy="no-referrer">' +
      '</div>';
    document.body.appendChild(overlay);
    imgEl = overlay.querySelector('.news-lightbox__img');

    overlay.querySelector('.news-lightbox__backdrop').addEventListener('click', closeLightbox);
    overlay.querySelector('.news-lightbox__close').addEventListener('click', closeLightbox);
    overlay.addEventListener('click', function (e) {
      if (e.target === overlay) closeLightbox();
    });
    return overlay;
  }

  function openLightbox(src, alt) {
    if (!src) return;
    ensureOverlay();
    lastFocus = document.activeElement;
    imgEl.src = src;
    imgEl.alt = alt || '';
    overlay.hidden = false;
    document.documentElement.classList.add('news-lightbox-open');
    document.body.classList.add('news-lightbox-open');
    open = true;
    var closeBtn = overlay.querySelector('.news-lightbox__close');
    if (closeBtn) closeBtn.focus({ preventScroll: true });
  }

  function closeLightbox() {
    if (!overlay || !open) return;
    open = false;
    overlay.hidden = true;
    if (imgEl) {
      imgEl.removeAttribute('src');
      imgEl.alt = '';
    }
    document.documentElement.classList.remove('news-lightbox-open');
    document.body.classList.remove('news-lightbox-open');
    if (lastFocus && typeof lastFocus.focus === 'function') {
      try {
        lastFocus.focus({ preventScroll: true });
      } catch (_) {
        /* ignore */
      }
    }
    lastFocus = null;
  }

  function onKey(e) {
    if (!open) return;
    if (e.key === 'Escape' || e.key === 'Esc') {
      e.preventDefault();
      closeLightbox();
    }
  }

  function markZoomable(img) {
    if (!isZoomable(img)) return;
    img.classList.add('news-zoomable');
    img.setAttribute('tabindex', '0');
    img.setAttribute('role', 'button');
    if (!img.getAttribute('aria-label')) {
      img.setAttribute('aria-label', 'Agrandir l’image');
    }
  }

  function bindRoot(root) {
    if (!root || root.dataset.newsLightboxBound === '1') return;
    root.dataset.newsLightboxBound = '1';

    root.querySelectorAll(IMG_SEL).forEach(markZoomable);

    root.addEventListener('click', function (e) {
      var img = e.target && e.target.closest ? e.target.closest('img') : null;
      if (!img || !root.contains(img) || !isZoomable(img)) return;
      // Prevent following a wrapping <a href> (if any) — popup only, no new tab
      e.preventDefault();
      e.stopPropagation();
      openLightbox(img.currentSrc || img.src, img.alt || '');
    });

    root.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      var img = e.target;
      if (!img || img.tagName !== 'IMG' || !isZoomable(img)) return;
      e.preventDefault();
      openLightbox(img.currentSrc || img.src, img.alt || '');
    });
  }

  function init() {
    var root = document.querySelector(ROOT_SEL);
    if (!root) return;
    bindRoot(root);
    document.addEventListener('keydown', onKey);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
