/* guez.io marquee (lot marquee-rotation-20261028), chargé par /assets/anim/guez-scroll.js ?v identique. Créneau 00-06 (heure de Dubaï). */
/* « Champion » : orc guerrier rendu 3D (4 poses webp originales 56x76, ~2,3 Ko chacune, affichées 28x38).
   Marche au défilement, sans bulle ; à l'arrêt, 1 arrêt sur 2 et au plus toutes les 8 s : frappe d'épée (lever puis taille
   + arc orange) + bulle « à l'arrêt » de l'onglet ; en bas de page : frappe + bulle « en bas de page » ; au réveil : bulle
   « au réveil ». Dort à 25 s. Mouvement réduit : pas de frappe, bulles seules. */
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
      api.pulse('is-slash', 'gzO1Lunge', 600); // retirée à la fin de gzO1Lunge (repli 600 ms)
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
