/* guez.io : petites animations Piixpal (MIT, assets locaux /assets/anim/piixpal/0.4.0).
   2026-10-24, validé par l'owner (preview /admin/previews/animations) : B watchlist vide (lurk),
   C /lfg sans résultat (moss), D page 404 (bitbug), E bannière maintenance WCL (thread).
   Les cibles sont rendues côté serveur avec data-piix="<pal>" ; ce script n'est inclus que sur ces pages.
   Le pal n'est monté (et son script chargé) que quand la cible est visible : un pal posé sur un
   élément display:none se colle en (0,0). Aucune requête tierce, aucun script inline (CSP inchangée).
   prefers-reduced-motion : Piixpal fige les pals (géré par la lib). */
(function () {
  'use strict';
  if (window.__guezAnim) return;
  window.__guezAnim = true;

  var BASE = '/assets/anim/piixpal/c/';
  var VER = '0.4.0';
  var PALS = { lurk: 1, moss: 1, bitbug: 1, thread: 1 };
  var NUM = /^-?\d+(\.\d+)?$/;
  var loaded = {};
  var targets = [];
  var seq = 0;
  var queued = false;

  function loadPal(name) {
    if (loaded[name]) return;
    loaded[name] = true;
    var s = document.createElement('script');
    s.src = BASE + name + '.min.js?v=' + VER;
    s.async = true;
    document.head.appendChild(s);
  }

  function visible(el) {
    if (!el.isConnected || el.hidden) return false;
    if (el.closest('[hidden]')) return false;
    var r = el.getBoundingClientRect();
    if (r.width < 8 || r.height < 8) return false;
    var cs = window.getComputedStyle(el);
    return cs.display !== 'none' && cs.visibility !== 'hidden';
  }

  function mount(t) {
    var el = t.el;
    if (t.pad) el.style.paddingTop = t.pad + 'px';
    var p = document.createElement('piix-pal');
    p.setAttribute('pal', t.pal);
    p.setAttribute('on', '[data-piix-k="' + t.key + '"]');
    ['at', 'hue', 'length'].forEach(function (k) {
      var v = el.getAttribute('data-piix-' + k);
      if (v && NUM.test(v)) p.setAttribute(k, v);
    });
    p.setAttribute('aria-hidden', 'true');
    p.style.display = 'none';
    document.body.appendChild(p);
    t.node = p;
    loadPal(t.pal);
  }

  function unmount(t) {
    if (t.node) { t.node.remove(); t.node = null; }
    if (t.pad) t.el.style.paddingTop = t.prevPad;
  }

  function sync() {
    queued = false;
    targets.forEach(function (t) {
      var v = visible(t.el);
      if (v && !t.node) mount(t);
      else if (!v && t.node) unmount(t);
    });
  }

  function queue() {
    if (queued) return;
    queued = true;
    window.requestAnimationFrame(sync);
  }

  function init() {
    var els = document.querySelectorAll('[data-piix]');
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      var pal = el.getAttribute('data-piix');
      if (!PALS[pal]) continue;
      var key = 'g' + (++seq);
      el.setAttribute('data-piix-k', key);
      var pad = parseInt(el.getAttribute('data-piix-pad') || '0', 10);
      targets.push({ el: el, pal: pal, key: key, node: null, pad: pad > 0 && pad < 120 ? pad : 0, prevPad: el.style.paddingTop });
    }
    if (!targets.length) return;
    // Overlay sous la sidebar (z45), le ticker Twitch (z48) et les boutons de scroll (z210).
    document.documentElement.style.setProperty('--piix-z', '39');
    sync();
    var mo = new MutationObserver(queue);
    targets.forEach(function (t) {
      mo.observe(t.el, { attributes: true, attributeFilter: ['class', 'hidden', 'style'] });
      if (t.el.parentElement) mo.observe(t.el.parentElement, { attributes: true, attributeFilter: ['class', 'hidden', 'style'] });
    });
    window.addEventListener('resize', queue, { passive: true });
    document.addEventListener('change', queue, true);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
