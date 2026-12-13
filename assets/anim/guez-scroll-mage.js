/* guez.io: reading progress bar with the Piixpal mage (wizard sprite, MIT, local).
   2026-10-24, ADMIN PREVIEW ONLY (/admin/previews/scroll-anim?o=4), not in prod.
   Target: <div id="gz-scroll-rail" class="gz-srail"> rendered server-side. No inline script, no third-party request.
   prefers-reduced-motion: the sprite is frozen by Piixpal; the position follows the scroll without transition. */
(function () {
  'use strict';
  var rail = document.getElementById('gz-scroll-rail');
  if (!rail || rail.getAttribute('data-ready')) return;
  rail.setAttribute('data-ready', '1');

  var SIZE = 28;
  var fill = document.createElement('div');
  fill.className = 'gz-srail__fill';
  var walker = document.createElement('div');
  walker.className = 'gz-srail__walker';
  var mage = document.createElement('piix-sprite');
  mage.setAttribute('name', 'wizard');
  mage.setAttribute('size', String(SIZE));
  mage.setAttribute('look', 'wander');
  mage.setAttribute('aria-hidden', 'true');
  mage.className = 'gz-srail__mage';
  walker.appendChild(mage);
  rail.appendChild(fill);
  rail.appendChild(walker);

  var queued = false;
  var lastY = window.scrollY || 0;

  function update() {
    queued = false;
    var de = document.documentElement;
    var max = Math.max(0, de.scrollHeight - window.innerHeight);
    var y = window.scrollY || de.scrollTop || 0;
    var p = max > 0 ? Math.min(1, Math.max(0, y / max)) : 0;
    var w = Math.max(0, rail.clientWidth - SIZE);
    fill.style.transform = 'scaleX(' + p.toFixed(4) + ')';
    walker.style.transform = 'translateX(' + Math.round(p * w) + 'px)';
    if (y < lastY - 1) rail.classList.add('is-back');
    else if (y > lastY + 1) rail.classList.remove('is-back');
    lastY = y;
    rail.classList.toggle('is-end', p > 0.995);
    rail.classList.toggle('is-top', p < 0.005);
  }

  function queue() {
    if (queued) return;
    queued = true;
    window.requestAnimationFrame(update);
  }

  window.addEventListener('scroll', queue, { passive: true });
  window.addEventListener('resize', queue, { passive: true });
  update();
})();
