/* guez.io: reading bar + marquee warrior, 4 characters in rotation (lot marquee-rotation-20261028).
   Replaces the single orc B (lot marquee-orc-b-20261028, whose /assets/anim/orc/ images stay in place).
   Rotation on Dubai time (UTC+4, no daylight saving), computed here, client-side, with no server call:
     4 slots of 6 h shifted by one step each day (lot marquee-daily-20261028), 4-day cycle where each one appears once
     in each slot. On 28/10/2026: 00-06 Champion · 06-12 Grunt · 12-18 Duel · 18-24 Porte-étendard; on 29/10: Grunt,
     Duel, Porte-étendard, Champion; etc. The slot is read when the page loads.
   Only the JS and CSS of the active character are loaded (assets/anim/marquee/<nom>.{js,css}, + 4 webp for Champion),
   and only when the page scrolls (short pages: nothing is loaded or mounted, as before).
   Square bubbles per tab (texts below, validated on 28/10); no bubble on /admin, /audit, /stats.
   The /player loading mascot (piixpal/c/wizard.min.js) is not affected.
   Loaded (defer) by renderRubikSiteAssets() (server/nav.js) + 404.html. No inline script, no third-party request
   (CSP: script-src/style-src 'self' cover the dynamically added marquee/ files, same origin).
   - Rail fixed above the Twitch ticker (actually displayed height measured in JS); the bubble is INSIDE the rail, above
     the character: it never goes over the Twitch bar. Bounded in X to the rail.
   - pointer-events: none everywhere, aria-hidden; position: fixed and fade after loading: no layout shift.
   - prefers-reduced-motion: no animation or walking (CSS), no combat effects; the position follows the scroll and the
     bubbles appear without transition.
   - Animation classes removed on animationend (timer fallback if the animation does not run).
   Preview / tests: <html data-gz-marquee="champion|grunt|duel|etendard"> forces the character,
   <html data-gz-tab="<onglet>"> forces the tab (404.html sets data-gz-tab="404"). */
(function () {
  'use strict';
  if (window.__guezScroll) return;
  window.__guezScroll = true;
  try { if (window.self !== window.top) return; } catch (e) { return; }
  if (!document.documentElement || !window.requestAnimationFrame) return;

  var D = document, H = D.documentElement;
  var V = '20261028d';
  var ME = D.currentScript && D.currentScript.src ? D.currentScript.src : '/assets/anim/guez-scroll.js';
  var BASE = ME.replace(/[?#].*$/, '').replace(/[^\/]*$/, '') + 'marquee/';
  var RM = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var MIN_SCROLL = 48, SLEEP_MS = 25000, IDLE_MS = 1400, SAY_GAP = 4500;
  var TICKER_SEL = '.guez-twitch-ticker';

  // ---- rotation (Dubai time = UTC+4 all year round) ----
  var CHARS = ['champion', 'grunt', 'duel', 'etendard'];
  // Dubai Day d (days since 1970); + 2 because d % 4 = 2 on 10/28/2026: this day keeps the order above
  function slotChar(now) { var t = now.getTime() + 4 * 3600e3, h = Math.floor(t / 3600e3) % 24, d = Math.floor(t / 864e5);
    return CHARS[(Math.floor(h / 6) + d + 2) % 4]; }
  var forced = H.getAttribute('data-gz-marquee');
  var CH = CHARS.indexOf(forced) >= 0 ? forced : slotChar(new Date());

  // ---- bubbles per tab: s = when scrolling, i = when stopped, e = at the bottom of the page, w = when waking up,
  // m = standard bearer levels 25 / 50 / 75% / end (planted banner) ----
  var GEN_M = ['Un quart de la page.', 'Mi-parcours. L\u2019étendard avance !', 'Trois quarts. Dernière charge.', 'Page conquise !'];
  var TABS = {
    classement: { s: ['Qui est en tête cette semaine ?'], i: ['Ta clé, elle est où au juste ?', 'Le top 1 ne dort jamais.'], e: ['Bas du tableau atteint. Courage !'], w: ['Le classement a bougé ?'],
      m: ['Top 25 % passé en revue.', 'Mi-classement. On tient !', 'Dernier quart du tableau.', 'Classement conquis. Bas du tableau atteint !'] },
    twitch: { s: ['Qui est en live ce soir ?'], i: ['Un pull de boss en direct ?'], e: ['Tous les streamers passés en revue.'], w: ['Le stream a commencé sans moi ?'],
      m: ['Premiers streams passés.', 'La moitié des lives vus.', 'Derniers streamers en vue.', 'Twitch conquis !'] },
    watchlist: { s: ['On surveille les rivaux\u2026'], i: ['Ils ont timé une clé ?'], e: ['Liste de surveillance terminée.'], w: ['Rien n\u2019échappe à la vigie.'],
      m: ['Un quart des rivaux surveillés.', 'Mi-surveillance.', 'Derniers rivaux en vue.', 'Watchlist conquise !'] },
    lfg: { s: ['Recherche groupe, tank bienvenu !'], i: ['Il manque un heal, comme toujours.', 'Dispo ce soir ? On pull.'], e: ['Tous les aventuriers sont listés.'], w: ['Le groupe est complet ?'],
      m: ['Un quart des groupes vus.', 'Mi-parcours du LFG.', 'Derniers aventuriers.', 'LFG conquis, groupe trouvé ?'] },
    news: { s: ['Du nouveau à Azeroth !'], i: ['Lequel on lit en premier ?'], e: ['Toutes les dépêches sont lues.'], w: ['Une nouvelle dépêche ?'],
      m: ['Un quart des dépêches.', 'Mi-parcours des news.', 'Dernières dépêches.', 'Toutes les news conquises !'] },
    article: { s: ['Lecture en cours, ne pas déranger.'], i: ['Quelque chose doit être lu ?', 'Patch noté, chef.'], e: ['Article conquis !'], w: ['On reprend la lecture ?'],
      m: ['Un quart de l\u2019article. On tient la ligne.', 'Mi-parcours. L\u2019étendard avance !', 'Trois quarts. Dernière charge.', 'Article conquis. 100 % !'] },
    links: { s: ['L\u2019arsenal de l\u2019aventurier.'], i: ['Un outil pour chaque donjon.'], e: ['Inventaire complet.'], w: ['J\u2019ai oublié mon addon ?'],
      m: ['Un quart de l\u2019arsenal.', 'Mi-inventaire.', 'Derniers outils.', 'Arsenal conquis !'] },
    discord: { s: ['Ajoute guez.io à ton serveur !'], i: ['/rank et /cutoffs, direct dans ton salon.', 'Les news guez.io postées par webhook.', 'Clé timed ? Ton salon est prévenu.', 'Les scores M+ direct sur Discord.', 'Un clic et ta guilde est équipée.'],
      e: ['Bot invité ? Lok\u2019tar !'], w: ['Ton serveur attend son bot.'],
      m: ['Le bot : /rank et /cutoffs.', 'Les news, côté webhook.', 'La Watchlist sur ton salon.', 'Serveur équipé. Discord conquis !'] },
    auth: { s: [], i: ['Halte ! Mot de passe ?', 'Une nouvelle recrue ?'], e: [], w: ['Identifie-toi, voyageur.'], m: GEN_M },
    changelog: { s: ['Les notes de patch du site.'], i: ['Encore un correctif ?'], e: ['Retour aux origines atteint.'], w: ['Nouveau patch déployé ?'],
      m: ['Un quart de l\u2019histoire.', 'Mi-chronique.', 'Derniers patchs anciens.', 'Chronique conquise !'] },
    contact: { s: [], i: ['Un message pour le chef ?', 'Le corbeau est prêt à partir.'], e: [], w: ['Une plainte ? Un bug ?'], m: GEN_M },
    legal: { s: ['Les lois de la cité\u2026'], i: ['Même les orcs lisent ça.'], e: ['Parchemin juridique terminé.'], w: ['J\u2019ai signé quoi, au juste ?'],
      m: ['Un quart du parchemin.', 'Mi-parchemin.', 'Dernières clauses.', 'Parchemin conquis !'] },
    '404': { s: [], i: ['Cette zone n\u2019existe pas.', 'Perdu dans le Néant distordu ?'], e: [], w: ['Retour au classement, aventurier.'], m: GEN_M },
    profil: { s: [], i: ['Ton équipement est à jour ?'], e: [], w: ['Bon retour, héros.'], m: GEN_M },
    roadmap: { s: [], i: ['Les prochaines conquêtes.'], e: ['Fin de la feuille de route.'], w: [], m: GEN_M },
    rio: { s: [], i: ['Score M+ chargé ?'], e: [], w: ['On vérifie un joueur ?'], m: GEN_M }
  };
  var GEN = { s: [], i: [], e: [], w: [], m: GEN_M };
  function tabOf() {
    var f = H.getAttribute('data-gz-tab');
    if (f === 'admin' || Object.prototype.hasOwnProperty.call(TABS, f)) return f;
    var p = (location.pathname || '/').replace(/\/+$/, '') || '/';
    if (/^\/(admin|audit|stats)(\/|$)/.test(p)) return 'admin';
    if (p === '/' || p === '/index.html') return 'classement';
    if (p === '/news') return 'news';
    if (/^\/news\/[^\/]+$/.test(p)) return 'article';
    if (p === '/availability') return 'lfg';
    if (p === '/login' || p === '/register') return 'auth';
    if (/^\/(legal|mentions-legales|privacy|confidentialite)$/.test(p)) return 'legal';
    if (/^\/profile(\/|$)/.test(p)) return 'profil';
    var k = p.slice(1);
    return Object.prototype.hasOwnProperty.call(TABS, k) ? k : '';
  }
  var TAB = tabOf(), MUTE = TAB === 'admin', TX = Object.prototype.hasOwnProperty.call(TABS, TAB) ? TABS[TAB] : GEN, rot = {};
  // short pages (login, contact, 404, etc.): the table provides « à l'arrêt » / « au réveil » bubbles; the character
  // y is therefore mounted stationary at the start of the rail (no scrolling) only if the tab has bubbles « à l'arrêt ».
  var SHORT_OK = !MUTE && TX.i.length > 0;
  function line(k) { var a = TX[k] || []; if (!a.length) return ''; var n = rot[k] || 0; rot[k] = n + 1; return a[n % a.length]; }

  var O = null; // loaded character (window.__gzMarqueeChar)
  var rail = null, fill = null, walker = null, flip = null, hop = null, ticker = null, say = null, tail = null;
  var sleepT = 0, moveT = 0, idleT = 0, sayT = 0, wasEnd = false, wx = 0, lastMs = 0, lastSay = 0, seqT = [];
  var loading = false, queued = false, lastY = 0, ro = null, tickerOff = -1, marks = {};

  function maxScroll() { return Math.max(0, H.scrollHeight - window.innerHeight); }
  function scrollY() { return window.scrollY || window.pageYOffset || H.scrollTop || 0; }
  function emit(n, a) { var f = O && O.on && O.on[n]; if (f) { try { f(a); } catch (e) {} } }
  function giveUp(why) { try { console.warn('[guez-scroll] personnage ' + CH + ' indisponible (' + why + ') : rail non affiché.'); } catch (e) {} }

  var api = {
    reduced: RM, base: BASE, v: V, tab: TAB, mute: MUTE, line: line,
    mark: function (i) { return TX.m[i] || ''; }, // Standard Bearer level (0..2 = 25/50/75%, 3 = fine)
    el: function (tag, cls, txt) { var e = D.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; },
    svg: function (markup) { // Static SVG written to our files (no external data)
      var t = D.createElement('template'); t.innerHTML = markup.trim(); return t.content.firstChild;
    },
    img: function (src, cb) { var im = new Image(); im.decoding = 'async'; im.alt = ''; im.onload = function () { cb(im); }; im.onerror = function () { cb(null); }; im.src = src; },
    state: function (cls, on) { if (rail) rail.classList.toggle(cls, !!on); },
    // animation class on the rail: restarted, removed at the end of the animation `anim` (animationend), otherwise after `ms`
    pulse: function (cls, anim, ms, el) {
      var t = el || rail; if (!t) return;
      t.classList.remove(cls); void t.offsetWidth; t.classList.add(cls);
      var done = false, tm = 0;
      function off(e) {
        if (e && e.animationName !== anim) return;
        if (done) return; done = true; clearTimeout(tm); t.removeEventListener('animationend', off); t.classList.remove(cls);
      }
      t.addEventListener('animationend', off);
      tm = setTimeout(off, ms);
    },
    has: function (cls) { return !!rail && rail.classList.contains(cls); },
    hop: doHop,
    x: function () { return wx; },
    width: function () { return rail ? rail.clientWidth : 0; },
    asleep: function () { return api.has('is-asleep'); },
    moving: function () { return api.has('is-moving'); },
    back: function () { return api.has('is-back'); },
    // bubble: `force` overrides the anti-spam (4.5 s); nothing on admin pages or empty text
    say: function (txt, ms, force) {
      if (!rail || MUTE || !txt) return false;
      var now = Date.now();
      if (!force && now - lastSay < SAY_GAP) return false;
      lastSay = now;
      // non-breaking space before! ? : ; (French typo: punctuation does not leave alone at the line)
      say.firstChild.textContent = txt.replace(/ ([!?:;])/g, '\u00a0$1');
      rail.classList.add('has-say');
      placeSay();
      clearTimeout(sayT);
      sayT = setTimeout(api.hush, ms || 2600);
      return true;
    },
    // chained bubbles: [[text, ms], …], each forced after the previous one
    seq: function (list) {
      seqT.forEach(clearTimeout); seqT = [];
      var t = 0;
      list.forEach(function (it) { if (!it[0]) return; seqT.push(setTimeout(function () { api.say(it[0], it[1], true); }, t)); t += (it[1] || 2400) + 250; });
    },
    hush: function () { clearTimeout(sayT); if (rail) rail.classList.remove('has-say'); },
    layer: function () { return rail; }
  };

  function placeSay() {
    if (!rail || !rail.classList.contains('has-say')) return;
    var rw = rail.clientWidth, bw = say.offsetWidth, cx = wx + O.w / 2;
    var l = Math.round(Math.min(Math.max(0, cx - bw / 2), Math.max(0, rw - bw)));
    say.style.transform = 'translateX(' + l + 'px)';
    tail.style.transform = 'translateX(' + Math.round(cx) + 'px)';
  }

  // Height of the Twitch ticker actually visible at the bottom of the screen (0 if absent / hidden / display:none / closed).
  function syncTicker() {
    if (!rail) return;
    var off = 0;
    var t = ticker && ticker.isConnected ? ticker : D.querySelector(TICKER_SEL);
    if (t !== ticker) watchTicker(t);
    if (t && !t.hidden) {
      var r = t.getBoundingClientRect(), cs = window.getComputedStyle(t), vh = window.innerHeight;
      if (r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden' && r.top < vh && r.bottom > vh - 4) off = Math.max(0, Math.round(vh - r.top));
    }
    if (off === tickerOff) return;
    tickerOff = off;
    rail.style.bottom = off ? off + 'px' : '';
    rail.classList.toggle('has-ticker', off > 0);
  }
  var tickerMo = null, tickerRo = null;
  function watchTicker(t) {
    if (tickerMo) { tickerMo.disconnect(); tickerMo = null; }
    if (tickerRo) { tickerRo.disconnect(); tickerRo = null; }
    ticker = t || null;
    if (!ticker) return;
    if (window.MutationObserver) { tickerMo = new MutationObserver(syncTicker); tickerMo.observe(ticker, { attributes: true, attributeFilter: ['hidden', 'class', 'style'] }); }
    if (window.ResizeObserver) { tickerRo = new ResizeObserver(syncTicker); tickerRo.observe(ticker); }
  }

  function doHop() {
    if (!hop || RM) return;
    hop.classList.remove('is-hop'); void hop.offsetWidth; hop.classList.add('is-hop');
  }

  function awake() {
    if (!rail) return;
    if (rail.classList.contains('is-asleep')) { rail.classList.remove('is-asleep'); doHop(); emit('wake'); }
    clearTimeout(sleepT);
    sleepT = setTimeout(goSleep, SLEEP_MS);
    if (!rail.classList.contains('is-moving')) emit('start');
    rail.classList.add('is-moving');
    clearTimeout(moveT);
    moveT = setTimeout(function () { if (rail) { rail.classList.remove('is-moving'); emit('stop'); } }, 260);
    clearTimeout(idleT);
    idleT = setTimeout(function () { emit('idle'); }, IDLE_MS);
  }
  function goSleep() { if (rail) { rail.classList.add('is-asleep'); emit('sleep'); } }

  function build(art) {
    rail = api.el('div', 'gz-mrail gz-mq--' + CH + ' ' + (O.cls || ''));
    rail.id = 'gz-mage-rail';
    rail.setAttribute('aria-hidden', 'true');
    rail.setAttribute('data-gz-char', CH);
    rail.setAttribute('data-gz-tab', TAB || '-');
    fill = api.el('div', 'gz-mrail__fill');
    walker = api.el('div', 'gz-mrail__walker');
    walker.style.width = O.w + 'px';
    walker.style.height = O.h + 'px';
    flip = api.el('div', 'gz-mrail__flip');
    hop = api.el('div', 'gz-mrail__hop');
    // end of jump: remove is-hop, otherwise :not(.is-hop) no longer matches and the step never returns (replay Bob, orc B)
    hop.addEventListener('animationend', function (e) { if (e.animationName === 'gzChHop') hop.classList.remove('is-hop'); });
    var z = api.el('span', 'gz-ch__z', 'z');
    hop.appendChild(art); hop.appendChild(z); flip.appendChild(hop); walker.appendChild(flip);
    say = api.el('div', 'gz-say'); say.appendChild(api.el('span', 'gz-say__t'));
    tail = api.el('div', 'gz-say__tail');
    rail.appendChild(fill); rail.appendChild(walker); rail.appendChild(tail); rail.appendChild(say);
    if (O.mount) O.mount(api, rail, walker);
    D.body.appendChild(rail);
    syncTicker();
    lastY = scrollY();
    update();
    // two frames: the initial position is painted before the fade
    window.requestAnimationFrame(function () { window.requestAnimationFrame(function () { rail.classList.add('is-ready'); emit('ready'); }); });
    sleepT = setTimeout(goSleep, SLEEP_MS);
  }

  function update() {
    queued = false;
    if (!rail) return;
    var max = maxScroll(), y = scrollY(), now = Date.now();
    var flat = max < MIN_SCROLL;
    rail.classList.toggle('is-flat', flat && !SHORT_OK);
    rail.classList.toggle('is-short', flat && SHORT_OK);
    var p = max > 0 ? Math.min(1, Math.max(0, y / max)) : 0;
    var w = Math.max(0, rail.clientWidth - O.w);
    fill.style.transform = 'scaleX(' + p.toFixed(4) + ')';
    wx = Math.round(p * w);
    walker.style.transform = 'translateX(' + wx + 'px)';
    var dy = y - lastY, dt = Math.max(16, now - lastMs);
    if (dy < -1) { if (!rail.classList.contains('is-back')) { rail.classList.add('is-back'); emit('back', true); } }
    else if (dy > 1) { if (rail.classList.contains('is-back')) { rail.classList.remove('is-back'); emit('back', false); } }
    if (Math.abs(dy) > 1) emit('move', { p: p, v: Math.abs(dy) / dt }); // v en px/ms
    lastY = y; lastMs = now;
    rail.classList.toggle('is-top', p < 0.005 && !flat);
    emit('progress', p);
    [25, 50, 75].forEach(function (m) { if (p * 100 >= m && !marks[m]) { marks[m] = 1; emit('milestone', m); } });
    var end = p > 0.995;
    if (end && !wasEnd) { doHop(); emit('end'); }
    wasEnd = end;
    placeSay();
  }
  function queue() { if (queued) return; queued = true; window.requestAnimationFrame(update); }

  // load marquee/<CH>.css then marquee/<CH>.js (same origin, ?v of the batch), then builds the character
  function loadChar(cb) {
    var css = D.createElement('link'), left = 2, bad = '';
    function one(err) { if (err) bad = bad || err; if (--left) return; cb(bad); }
    css.rel = 'stylesheet';
    css.onload = function () { one(''); };
    css.onerror = function () { one('css'); };
    css.href = BASE + CH + '.css?v=' + V;
    D.head.appendChild(css);
    var s = D.createElement('script');
    s.async = true;
    s.onload = function () { one(window.__gzMarqueeChar ? '' : 'js vide'); };
    s.onerror = function () { one('js'); };
    s.src = BASE + CH + '.js?v=' + V;
    D.head.appendChild(s);
  }

  function maybeStart() {
    if (rail || loading || (maxScroll() < MIN_SCROLL && !SHORT_OK)) return;
    loading = true;
    // the page scrolls: body no longer needs to be observed (the rail then follows scroll + resize)
    if (ro) { ro.disconnect(); ro = null; }
    loadChar(function (bad) {
      if (bad) { giveUp(bad); return; }
      O = window.__gzMarqueeChar;
      O.build(api, function (el) { if (el) { build(el); if (maxScroll() < MIN_SCROLL) shortPage(); } else giveUp('images'); });
    });
  }
  // short page: no scrolling, therefore a « à l'arrêt » bubble shortly after appearance, then sleep at 25 s;
  // a tap or a key (passive listening, nothing is blocked) wakes the character.
  function shortPage() {
    setTimeout(function () { if (rail && maxScroll() < MIN_SCROLL) emit('idle'); }, 900);
    function act() {
      if (!rail || maxScroll() >= MIN_SCROLL) return;
      if (rail.classList.contains('is-asleep')) { rail.classList.remove('is-asleep'); doHop(); emit('wake'); }
      clearTimeout(sleepT); sleepT = setTimeout(goSleep, SLEEP_MS);
    }
    window.addEventListener('pointerdown', act, { passive: true });
    window.addEventListener('keydown', act, { passive: true });
  }
  function onScrollOrResize() { if (rail) { queue(); awake(); } else maybeStart(); }
  function onResize() { if (rail) { syncTicker(); queue(); } else maybeStart(); }
  function init() {
    if (!D.body) return;
    window.addEventListener('scroll', onScrollOrResize, { passive: true });
    window.addEventListener('resize', onResize, { passive: true });
    // content loaded afterwards (ranking, lists): the page can become scrollable later
    if (window.ResizeObserver) { ro = new ResizeObserver(onScrollOrResize); ro.observe(D.body); }
    maybeStart();
  }
  function later() { if (window.requestIdleCallback) window.requestIdleCallback(init, { timeout: 1500 }); else setTimeout(init, 300); }
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', later); else later();
})();
