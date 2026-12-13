/* guez.io marquee (lot marquee-rotation-20261028), chargé par /assets/anim/guez-scroll.js ?v identique. Créneau 06-12 (heure de Dubaï). */
/* « Grunt » : orc cartoon en SVG (contours sombres, aplats), jambes et hache animées en CSS.
   Bulles : « au défilement » de l'onglet au 1er défilement, puis transverses (demi-tour, trop vite) ; à l'arrêt, bulle de
   l'onglet en alternance avec ses répliques ; en bas : bulle de l'onglet puis « Lok'tar ogar ! » + coup de hache ;
   sommeil « Zzz… pas déranger. » ; réveil « Hein ? Quoi ? Travail ? » puis bulle « au réveil » de l'onglet.
   Anti-spam 4,5 s géré par guez-scroll.js. */
(function () {
  var O = '#141416', api, k = 0, saidS = false, i = Math.floor(Math.random() * 6);
  var IDLE = ['Zug zug.', 'Moi lire. Moi content.', 'Lok\u2019tar !', 'Travail terminé ? Non. Encore.', 'Prêt à servir.', 'Hache aiguisée.'];
  function swing() { if (!api.reduced) api.pulse('is-swing', 'gzO2Swing', 700); }
  var SVG = '<svg viewBox="0 0 60 76" aria-hidden="true">' +
    '<g class="gz-o2__legb"><path d="M23 50h8v17h3v8H21v-8h2z" fill="#3b2a20" stroke="' + O + '" stroke-width="2" stroke-linejoin="round"/></g>' +
    '<g class="gz-o2__legf"><path d="M31 50h8v17h4v8H30v-8h1z" fill="#4a3426" stroke="' + O + '" stroke-width="2" stroke-linejoin="round"/></g>' +
    '<g class="gz-o2__body">' +
      '<path d="M18 34c-1 9 0 16 4 20h18c4-4 4-11 2-20z" fill="#6b3f26" stroke="' + O + '" stroke-width="2" stroke-linejoin="round"/>' +
      '<path d="M24 50h14l-2 11H26z" fill="#8c2a1e" stroke="' + O + '" stroke-width="2" stroke-linejoin="round"/>' +
      '<rect x="19" y="45" width="24" height="4" fill="#2a1d16"/><rect x="29" y="44" width="5" height="6" fill="#ff8000" stroke="' + O + '" stroke-width="1.2"/>' +
      '<path d="M22 13l-11-4 5 9z" fill="#6f9e45" stroke="' + O + '" stroke-width="2" stroke-linejoin="round"/>' +
      '<path d="M21 14c3-8 17-10 24-3 4 4 4 10 3 14l2 6c-2 5-10 7-17 6-8-1-13-6-13-12z" fill="#7cae4f" stroke="' + O + '" stroke-width="2" stroke-linejoin="round"/>' +
      '<path d="M26 7c2-4 7-6 10-3-3 0-5 2-6 5z" fill="#1b1b1d" stroke="' + O + '" stroke-width="1.5" stroke-linejoin="round"/>' +
      '<path d="M24 12c6-4 14-4 18-1" fill="none" stroke="#1b1b1d" stroke-width="3"/>' +
      '<g class="gz-o2__eye"><rect x="38" y="17" width="5" height="4" fill="#f4f1e6"/><rect x="41" y="18" width="2" height="2.5" fill="' + O + '"/></g>' +
      '<path d="M36 15l8 1.5" stroke="' + O + '" stroke-width="2.4" stroke-linecap="square"/>' +
      '<path class="gz-o2__mouth" d="M38 29h9" stroke="' + O + '" stroke-width="1.6"/>' +
      '<path d="M44 29l1.5-4 1.5 4z" fill="#f4f1e6" stroke="' + O + '" stroke-width="1"/>' +
      '<path d="M15 34c2-5 11-6 14 0l-1 4H16z" fill="#6d717a" stroke="' + O + '" stroke-width="2" stroke-linejoin="round"/><path d="M19 31l1-5 3 4" fill="#9aa0aa" stroke="' + O + '" stroke-width="1.2"/>' +
    '</g>' +
    '<g class="gz-o2__arm">' +
      '<path d="M37 50L14 15" stroke="' + O + '" stroke-width="4.4" stroke-linecap="square"/><path d="M37 50L14 15" stroke="#7a5230" stroke-width="2.4" stroke-linecap="square"/>' +
      '<path d="M15 16c-6-1-10-6-9-12 4 2 9 2 12-1 1 5 0 10-3 13z" fill="#a9aeb6" stroke="' + O + '" stroke-width="2" stroke-linejoin="round"/>' +
      '<path d="M22 37c2 4 5 7 9 8l3-3c-3-2-5-5-6-8z" fill="#7cae4f" stroke="' + O + '" stroke-width="2" stroke-linejoin="round"/>' +
      '<rect x="29" y="41" width="6" height="6" fill="#7cae4f" stroke="' + O + '" stroke-width="2"/>' +
    '</g></svg>';
  window.__gzMarqueeChar = {
    w: 30, h: 38, cls: 'gz-o2',
    build: function (a, done) { api = a; var box = a.el('div', 'gz-ch'); box.appendChild(a.svg(SVG)); done(box); },
    on: {
      start: function () { if (!saidS && api.line) { var t = api.line('s'); saidS = !t || api.say(t, 2400, true); } },
      idle: function () {
        if (api.asleep()) return;
        var t = (k++ % 2 === 0) ? api.line('i') : '';
        api.say(t || IDLE[i++ % IDLE.length], 2600);
      },
      back: function (b) { if (b) api.say('Demi-tour ! J\u2019ai raté un truc ?', 2200); },
      move: function (m) { if (m.v > 3) api.say('Trop vite, chef !', 1800); },
      milestone: function (m) { if (m === 50) api.say('Moitié du parchemin. Moi fier.', 2200); },
      end: function () {
        var t = api.line('e');
        api.seq(t ? [[t, 2200], ['Lok\u2019tar ogar !', 2000]] : [['Lok\u2019tar ogar !', 2200]]);
        swing();
      },
      sleep: function () { api.say('Zzz\u2026 pas déranger.', 2200, true); },
      wake: function () { api.seq([['Hein ? Quoi ? Travail ?', 1800], [api.line('w'), 2200]]); }
    }
  };
})();
