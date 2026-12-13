/* guez.io marquee (batch marquee-rotation-20261028), loaded by /assets/anim/guez-scroll.js ?v identical. Slot 00-06 (Dubai time). */
/* « Champion »: 3D-rendered warrior orc (4 original webp poses 56x76, ~2.3 KB each, displayed at 28x38).
   Walks while scrolling, no bubble; when stopped, 1 stop in 2 and at most every 8 s: sword strike (raise then slash
   + orange arc) + the tab's « à l'arrêt » bubble; at the bottom of the page: strike + « en bas de page » bubble; on waking: « au réveil »
   bubble. Sleeps at 25 s. Reduced motion: no strike, bubbles only. */
(function () {
  var N = ['walk', 'raise', 'slash', 'sleep'];
  var api, busy = false, last = 0, n = 0, T = 0;
  function strike() {
    if (busy || api.reduced || api.asleep()) return;
    busy = true;
    api.state('is-raise', 1);
    clearTimeout(T);
    T = setTimeout(function () {
      api.state('is-raise', 0);
      api.pulse('is-slash', 'gzO1Lunge', 600); // removed at the end of gzO1Lunge (600 ms fallback)
      busy = false;
    }, 230);
  }
  window.__gzMarqueeChar = {
    w: 28, h: 38, cls: 'gz-o1',
    build: function (a, done) {
      api = a; var box = a.el('div', 'gz-ch'), left = N.length, ok = true;
      N.forEach(function (k) {
        a.img(a.base + 'champion-' + k + '.webp?v=' + a.v, function (im) {
          if (!im) ok = false; else { im.className = 'gz-o1__' + k; box.appendChild(im); }
          if (--left) return;
          if (!ok) return done(null);
          box.appendChild(a.svg('<svg class="gz-o1__arc" viewBox="0 0 40 38" aria-hidden="true"><path d="M22 4 C38 8 42 24 30 36" fill="none" stroke="#ff8000" stroke-width="1.6" stroke-linecap="square"/></svg>'));
          done(box);
        });
      });
    },
    on: {
      idle: function () {
        if (api.asleep()) return;
        n++;
        if (n % 2 !== 1 || Date.now() - last < 8000) return;
        last = Date.now(); strike(); api.say(api.line('i'), 2600);
      },
      end: function () { setTimeout(strike, 500); api.say(api.line('e'), 2600, true); },
      wake: function () { api.say(api.line('w'), 2200, true); }
    }
  };
})();
