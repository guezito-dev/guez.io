/* guez.io marquee (lot marquee-rotation-20261028), chargé par /assets/anim/guez-scroll.js ?v identique. Créneau 12-18 (heure de Dubaï). */
/* « Duel » : guerrier vectoriel + petit squelette original (os ivoire, orbites orange).
   Quand le défilement s'arrête (~1,4 s), un squelette sort de la barre du côté où il y a de la place ; 3 coups, dégâts
   orange flottants, le squelette s'effondre, bulle « +12 XP · N squelettes », puis (une fois la bulle XP fermée) bulle
   « à l'arrêt » de l'onglet. Si l'on recommence à défiler, il retourne sous terre et la bulle d'après-combat est annulée.
   Recharge 8 s, rien en mouvement réduit ni pendant le sommeil. Sans combat possible : bulle « à l'arrêt » de l'onglet.
   En bas de page : bulle « en bas de page » ; au réveil : bulle « au réveil ». */
(function () {
  var O = '#141416', B = '#d9d4c7', api, rail, mob, T = [], fighting = false, last = 0, kills = 0, turned = false, mobX = 0, postT = 0;
  var HERO = '<svg viewBox="0 0 60 76" aria-hidden="true">' +
    '<g class="gz-o4__legb"><path d="M24 50h7v17h2v7H21v-7h3z" fill="#4b4f58" stroke="' + O + '" stroke-width="1.6" stroke-linejoin="round"/></g>' +
    '<g class="gz-o4__legf"><path d="M31 50h7v17h4v7H30v-7h1z" fill="#5d626c" stroke="' + O + '" stroke-width="1.6" stroke-linejoin="round"/></g>' +
    '<g class="gz-o4__body">' +
      '<path d="M20 28h20l1 22H19z" fill="#6e7480" stroke="' + O + '" stroke-width="1.6" stroke-linejoin="round"/>' +
      '<path d="M24 30h12l-1 26h-10z" fill="#9c3f16" stroke="' + O + '" stroke-width="1.4" stroke-linejoin="round"/>' +
      '<path d="M28 34h4v14h-4z" fill="#ff8000"/>' +
      '<path d="M16 27c1-4 6-5 9-3v6h-9z" fill="#8a909b" stroke="' + O + '" stroke-width="1.6" stroke-linejoin="round"/>' +
      '<path d="M23 8h14l2 4v13H23z" fill="#8a909b" stroke="' + O + '" stroke-width="1.6" stroke-linejoin="round"/>' +
      '<path d="M31 15h8v3h-8z" fill="' + O + '"/><path d="M33 18v6" stroke="' + O + '" stroke-width="1.2"/>' +
      '<path d="M26 8c-1-4 2-7 7-7-2 2-3 4-3 7z" fill="#ff8000" stroke="' + O + '" stroke-width="1.2" stroke-linejoin="round"/>' +
    '</g>' +
    '<g class="gz-o4__arm"><path d="M30 31l8 9" stroke="' + O + '" stroke-width="5.4" stroke-linecap="square"/><path d="M30 31l8 9" stroke="#6e7480" stroke-width="3.4" stroke-linecap="square"/>' +
      '<path d="M37 41l18-16 2 2-16 18z" fill="#c9ced6" stroke="' + O + '" stroke-width="1.3" stroke-linejoin="round"/><path d="M35 37l7 7" stroke="#ff8000" stroke-width="2.4"/></g>' +
    '<g class="gz-o4__shield"><path d="M11 30h12v13l-6 6-6-6z" fill="#3a3d44" stroke="' + O + '" stroke-width="1.6" stroke-linejoin="round"/><path d="M17 33v12M13 38h8" stroke="#ff8000" stroke-width="1.4"/></g>' +
    '</svg>';
  var SKEL = '<svg viewBox="0 0 36 48" aria-hidden="true">' +
    '<g class="gz-o4s__legs"><path d="M14 33l-2 13M22 33l2 13" stroke="' + O + '" stroke-width="3.6" stroke-linecap="square"/><path d="M14 33l-2 13M22 33l2 13" stroke="' + B + '" stroke-width="1.8" stroke-linecap="square"/></g>' +
    '<g class="gz-o4s__torso"><path d="M18 16v18M12 20h12M13 24h10M14 28h8M12 33h12" stroke="' + O + '" stroke-width="3.4" stroke-linecap="square"/>' +
      '<path d="M18 16v18M12 20h12M13 24h10M14 28h8M12 33h12" stroke="' + B + '" stroke-width="1.6" stroke-linecap="square"/>' +
      '<path d="M12 19l-5 8 -3 -4" fill="none" stroke="' + O + '" stroke-width="3.4" stroke-linecap="square"/><path d="M12 19l-5 8 -3 -4" fill="none" stroke="' + B + '" stroke-width="1.6" stroke-linecap="square"/>' +
      '<path d="M4 23l-2-12" stroke="' + O + '" stroke-width="2.6"/><path d="M4 23l-2-12" stroke="#8e6a4a" stroke-width="1.4"/></g>' +
    '<g class="gz-o4s__skull"><path d="M10 7c0-5 4-7 8-7s8 2 8 7v4l-2 2v3h-12v-3l-2-2z" fill="' + B + '" stroke="' + O + '" stroke-width="1.5" stroke-linejoin="round"/>' +
      '<rect x="12" y="6" width="4" height="4" fill="' + O + '"/><rect x="20" y="6" width="4" height="4" fill="' + O + '"/>' +
      '<rect x="13" y="7" width="2" height="2" fill="#ff8000"/><rect x="21" y="7" width="2" height="2" fill="#ff8000"/>' +
      '<path d="M15 13v2M18 13v2M21 13v2" stroke="' + O + '" stroke-width="1"/></g>' +
    '</svg>';
  function at(ms, f) { T.push(setTimeout(f, ms)); }
  function clear() { T.forEach(clearTimeout); T = []; }
  function unpost() { clearTimeout(postT); postT = 0; }
  // bulle de l'onglet après le combat : 250 ms après la fermeture de la bulle XP (1,7 s + fondu 0,16 s), jamais en même temps
  function post() {
    unpost();
    postT = setTimeout(function () { postT = 0; if (!fighting && !api.asleep() && !api.moving()) api.say(api.line('i'), 2600, true); }, 1700 + 160 + 250);
  }
  function dmg(n, crit) {
    var d = api.el('span', 'gz-o4__dmg' + (crit ? ' is-crit' : ''), '-' + n);
    d.style.transform = 'translateX(' + Math.round(mobX + 4) + 'px)';
    var gone = false;
    function off() { if (gone) return; gone = true; d.remove(); }
    d.addEventListener('animationend', off); // repli si l'animation ne tourne pas
    setTimeout(off, 1000);
    rail.appendChild(d);
  }
  function hit(n, crit) {
    api.pulse('is-atk', 'gzO4Atk', 420);
    at(170, function () { api.pulse('is-hit', 'gzO4Hit', 320, mob); dmg(n, crit); });
  }
  function fight() {
    if (fighting || api.reduced || api.asleep() || api.moving() || Date.now() - last < 8000) return false;
    var w = api.width(), x = api.x(), cw = 28, mw = 18, gap = 4;
    var rightRoom = w - (x + cw) >= mw + gap, leftRoom = x >= mw + gap;
    if (!rightRoom && !leftRoom) return false;
    var face = api.back() ? 'l' : 'r';
    var side = (face === 'r' && rightRoom) || !leftRoom ? 'r' : 'l';
    turned = side !== face; api.state('is-turn', turned);
    mobX = side === 'r' ? x + cw + gap : x - mw - gap;
    fighting = true; last = Date.now();
    mob.className = 'gz-o4__mob' + (side === 'l' ? ' is-flip' : '');
    mob.style.transform = 'translateX(' + mobX + 'px)';
    void mob.offsetWidth; mob.classList.add('is-rise');
    var a = 9 + Math.floor(Math.random() * 30), b = 9 + Math.floor(Math.random() * 30), c = 90 + Math.floor(Math.random() * 40);
    at(520, function () { hit(a); });
    at(980, function () { hit(b); });
    at(1440, function () { hit(c, true); });
    at(1800, function () { mob.classList.add('is-die'); });
    at(2050, function () { kills++; api.say(kills > 1 ? '+12 XP · ' + kills + ' squelettes' : '+12 XP', 1700, true); post(); });
    at(2700, end);
    return true;
  }
  function end() { clear(); fighting = false; if (mob) mob.className = 'gz-o4__mob'; api.state('is-turn', 0); api.state('is-atk', 0); }
  function sink() {
    if (!fighting) return; clear();
    mob.classList.add('is-sink'); api.state('is-atk', 0); api.state('is-turn', 0);
    T.push(setTimeout(end, 260));
  }
  window.__gzMarqueeChar = {
    w: 28, h: 36, cls: 'gz-o4',
    build: function (a, done) { api = a; var box = a.el('div', 'gz-ch'); box.appendChild(a.svg(HERO)); done(box); },
    mount: function (a, r) { rail = r; mob = a.el('div', 'gz-o4__mob'); mob.appendChild(a.svg(SKEL)); r.appendChild(mob); },
    on: {
      idle: function () { if (!api.asleep() && !fight() && !fighting) api.say(api.line('i'), 2600); },
      start: function () { unpost(); sink(); },
      end: function () { unpost(); api.say(api.line('e'), 2600, true); },
      sleep: function () { unpost(); if (fighting) sink(); },
      wake: function () { unpost(); api.say(api.line('w'), 2200, true); }
    }
  };
})();
