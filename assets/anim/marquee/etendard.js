/* guez.io marquee (lot marquee-rotation-20261028), chargé par /assets/anim/guez-scroll.js ?v identique. Créneau 18-24 (heure de Dubaï). */
/* « Porte-étendard » : guerrier low-poly (facettes en aplats, sans dégradé) portant une bannière carrée qui affiche
   en direct le pourcentage de lecture. Bulles aux paliers 25 / 50 / 75 % propres à l'onglet ; en bas de page, plante
   l'étendard + bulle « … conquis » de l'onglet ; à l'arrêt : silencieux ; sommeil « Je garde la position… » ;
   réveil « En avant ! » puis bulle « au réveil » de l'onglet. */
(function () {
  var api, pct, lastP = -1;
  var F = function (pts, c) { return '<polygon points="' + pts + '" fill="' + c + '"/>'; };
  var SVG = '<svg viewBox="0 0 60 76" aria-hidden="true">' +
    '<g class="gz-o5__pole"><path d="M17 4v66" stroke="#141416" stroke-width="3"/><path d="M17 4v66" stroke="#7a5532" stroke-width="1.6"/>' +
      F('15,2 19,2 17,-2', '#ff8000') + '</g>' +
    '<g class="gz-o5__legb">' + F('23,48 30,48 29,60', '#3a3e46') + F('23,48 29,60 22,62', '#2c2f35') + F('22,62 29,60 28,70', '#3a3e46') + F('22,62 28,70 20,73 22,70', '#25272c') + F('20,73 28,70 31,73', '#1d1f23') + '</g>' +
    '<g class="gz-o5__legf">' + F('30,48 37,48 37,60', '#4c515b') + F('30,48 37,60 31,61', '#3d4149') + F('31,61 37,60 37,70', '#4c515b') + F('31,61 37,70 31,71', '#3a3e46') + F('31,71 37,70 42,73 31,73', '#2a2c31') + '</g>' +
    '<g class="gz-o5__body">' +
      F('20,27 30,25 31,38', '#6d4a2a') + F('30,25 40,28 31,38', '#7e5732') + F('20,27 31,38 21,48', '#5c3e23') + F('31,38 40,28 39,48', '#6a4729') + F('21,48 31,38 39,48', '#4f351e') +
      F('26,35 34,35 33,52 27,52', '#a5481f') + F('27,52 30,45 33,52', '#8a3b1c') + F('26,35 30,45 27,52', '#933f1d') +
      F('29,38 31,38 31,46 29,46', '#ff8000') +
      F('16,26 22,22 25,29', '#8a909b') + F('16,26 25,29 18,32', '#6e7480') +
      F('25,13 33,9 35,17', '#5f8c3f') + F('25,13 35,17 27,23', '#4f7a33') + F('33,9 41,14 35,17', '#6f9e48') + F('35,17 41,14 42,21', '#5a8a3a') + F('27,23 35,17 42,21 37,26', '#44692c') +
      F('37,22 43,22 41,25', '#e8e2d0') + F('36,14 41,14 39,16', '#141416') + F('38,14 40,14 39,15.5', '#ff8000') +
      F('24,12 32,6 30,10', '#2a2c31') + F('24,12 30,10 26,15', '#1d1f23') +
    '</g>' +
    '<g class="gz-o5__arm">' + F('34,29 39,30 34,42', '#5f8c3f') + F('34,42 39,30 40,40', '#4f7a33') + F('20,40 34,42 40,40 22,44', '#5a8a3a') + F('16,38 21,38 21,44 16,44', '#44692c') + '</g>' +
    '</svg>';
  window.__gzMarqueeChar = {
    w: 30, h: 38, cls: 'gz-o5',
    build: function (a, done) {
      api = a; var box = a.el('div', 'gz-ch');
      var flag = a.el('span', 'gz-o5__flag'); pct = a.el('span', 'gz-o5__pct', '0%'); flag.appendChild(pct);
      box.appendChild(flag); box.appendChild(a.svg(SVG)); done(box);
    },
    on: {
      progress: function (p) { var v = Math.round(p * 100); if (v !== lastP) { lastP = v; pct.textContent = v + '%'; } },
      milestone: function (m) { api.say(api.mark(m / 25 - 1), 2400, true); },
      end: function () { api.say(api.mark(3), 2600, true); if (!api.reduced) api.pulse('is-plant', 'gzO5Plant', 1500); },
      // page courte (404, login, contact…) : pas de paliers, il prend la bulle « à l'arrêt » de l'onglet
      idle: function () { if (api.has('is-short')) api.say(api.line('i'), 2600); },
      sleep: function () { api.say('Je garde la position\u2026', 2000, true); },
      wake: function () { api.seq([['En avant !', 1400], [api.line('w'), 2200]]); }
    }
  };
})();
