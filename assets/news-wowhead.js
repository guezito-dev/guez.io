/**
 * /news Wowhead helpers:
 * - map images: retry zamimg `{id}.jpg` / `{id}-0.jpg` when `{id}-1.jpg` 404s
 * - tooltips: if FR nether payload is empty / "Inconnu" / PTR `[Name]`, refetch locale=0
 * - tooltips: if entity missing on live dataEnv, retry ptr / ptr2 (12.1.5)
 * - tooltips: evaluate pure numeric formulas in tooltip HTML (#139)
 * - `[item=ID tooltip]` hosts → WH.Tooltips.replaceWithTooltip (inline cards)
 */
(function () {
  var DATA_ENV_FALLBACKS = [1, 2, 10, 15, 0];

  // #139 — formules numériques tooltip (parseur borné, pas d'eval)
  function stripHtmlComments(s) {
    return String(s || '').replace(/<!--[\s\S]*?-->/g, '');
  }
  function isSafeNumericExpression(expr) {
    var e = String(expr || '').trim();
    if (!e) return false;
    if (/[^0-9eE.\s+\-*/()]/.test(e)) return false;
    if (/[eE]/.test(e)) return false;
    if (!/[+\-*/]/.test(e)) return false;
    if (!/\d/.test(e)) return false;
    return true;
  }
  function evaluateSafeArithmetic(expr) {
    var src = String(expr || '').replace(/\s+/g, '');
    if (!isSafeNumericExpression(src)) return { ok: false, reason: 'unsafe' };
    var i = 0;
    function peek() { return src[i] || ''; }
    function consume() { return src[i++] || ''; }
    function parseNumber() {
      var start = i;
      if (peek() === '.') return null;
      while (/\d/.test(peek())) i += 1;
      if (peek() === '.') {
        i += 1;
        if (!/\d/.test(peek())) return null;
        while (/\d/.test(peek())) i += 1;
      }
      if (i === start) return null;
      var n = Number(src.slice(start, i));
      if (!isFinite(n)) return null;
      return n;
    }
    function parseFactor() {
      if (peek() === '+') { consume(); return parseFactor(); }
      if (peek() === '-') {
        consume();
        var v = parseFactor();
        return v == null ? null : -v;
      }
      if (peek() === '(') {
        consume();
        var v2 = parseExpr();
        if (v2 == null || peek() !== ')') return null;
        consume();
        return v2;
      }
      return parseNumber();
    }
    function parseTerm() {
      var v = parseFactor();
      if (v == null) return null;
      while (peek() === '*' || peek() === '/') {
        var op = consume();
        var r = parseFactor();
        if (r == null) return null;
        if (op === '*') v *= r;
        else {
          if (r === 0) return null;
          v /= r;
        }
      }
      return v;
    }
    function parseExpr() {
      var v = parseTerm();
      if (v == null) return null;
      while (peek() === '+' || peek() === '-') {
        var op = consume();
        var r = parseTerm();
        if (r == null) return null;
        v = op === '+' ? v + r : v - r;
      }
      return v;
    }
    var value = parseExpr();
    if (value == null || i !== src.length) return { ok: false, reason: 'parse' };
    if (!isFinite(value)) return { ok: false, reason: 'nan' };
    return { ok: true, value: value };
  }
  function formatFrNumber(n) {
    if (!isFinite(n)) return String(n);
    var rounded = Math.abs(n - Math.round(n)) < 1e-9 ? Math.round(n) : Math.round(n * 100) / 100;
    var neg = rounded < 0 ? '-' : '';
    var parts = String(Math.abs(rounded)).split('.');
    var intPart = parts[0];
    var dec = parts[1];
    var grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0');
    return neg + grouped + (dec != null ? ',' + dec : '');
  }
  function escapeAttr(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }
  function isInsideHtmlAttribute(text, index) {
    var before = String(text || '').slice(Math.max(0, index - 240), index);
    return /=\s*"[^"]*$/.test(before) || /=\s*'[^']*$/.test(before);
  }
  function protectFormulaSpans(html) {
    var held = [];
    var text = String(html || '').replace(
      /<span\b[^>]*\bnews-tip-formula\b[^>]*>[\s\S]*?<\/span>/gi,
      function (m) {
        held.push(m);
        return '\uE000' + (held.length - 1) + '\uE001';
      }
    );
    return { text: text, held: held };
  }
  function restoreFormulaSpans(text, held) {
    return String(text || '').replace(/\uE000(\d+)\uE001/g, function (_, n) {
      return held[Number(n)] || '';
    });
  }
  var FORMULA_RE = /\[\s*\(([^[\]]*?)\)\s*\]|\(([^()]*?)\)/g;
  function rewriteTooltipFormulas(input, options) {
    options = options || {};
    var keepBeside = !!options.keepFormulaBeside;
    var asHtml = !!options.asHtml;
    var text = String(input || '');
    if (asHtml) text = stripHtmlComments(text);
    var protectedSpans = asHtml ? protectFormulaSpans(text) : { text: text, held: [] };
    text = protectedSpans.text;
    var replacements = [];
    var out = text.replace(FORMULA_RE, function (full, bracketInner, parenInner, offset) {
      if (isInsideHtmlAttribute(text, offset)) return full;
      var inner = bracketInner != null ? bracketInner : parenInner;
      if (!isSafeNumericExpression(inner)) return full;
      var ev = evaluateSafeArithmetic(inner);
      if (!ev.ok) return full;
      var pretty = formatFrNumber(ev.value);
      var original = full;
      replacements.push({ original: original, inner: String(inner).trim(), value: ev.value, pretty: pretty });
      if (keepBeside) {
        return asHtml
          ? '<span class="news-tip-formula" title="' + escapeAttr(original) + '">' + pretty + ' <span class="news-tip-formula__raw">(' + String(inner).trim() + ')</span></span>'
          : pretty + ' (' + String(inner).trim() + ')';
      }
      if (asHtml) {
        return '<span class="news-tip-formula" title="' + escapeAttr(original) + '">' + pretty + '</span>';
      }
      return pretty;
    });
    return {
      text: restoreFormulaSpans(out, protectedSpans.held),
      replacements: replacements,
      changed: replacements.length > 0
    };
  }


  function wireMapImage(img) {
    if (!img || img.dataset.mapWired === '1') return;
    img.dataset.mapWired = '1';
    var tried = {};
    function mark(url) {
      if (url) tried[url] = 1;
    }
    mark(img.getAttribute('src') || img.src || '');

    function candidates() {
      var listed = String(img.getAttribute('data-map-alts') || '')
        .split(/\s+/)
        .filter(Boolean);
      if (listed.length) return listed;
      var src = img.getAttribute('src') || img.src || '';
      var m = src.match(/\/(\d+)(?:-(\d+))?\.(?:jpg|png|webp)(?:\?.*)?$/i);
      if (!m) return [];
      var z = m[1];
      var f = m[2] || '';
      var base = src.replace(/[^/]+$/, '');
      var names = f
        ? [z + '.jpg', z + '-0.jpg', f === '1' ? '' : z + '-1.jpg']
        : [z + '-0.jpg', z + '-1.jpg'];
      return names.filter(Boolean).map(function (n) {
        return base + n;
      });
    }

    function next() {
      var alts = candidates();
      for (var i = 0; i < alts.length; i++) {
        if (!tried[alts[i]]) {
          mark(alts[i]);
          img.src = alts[i];
          return true;
        }
      }
      return false;
    }

    img.addEventListener('error', function () {
      next();
    });
    if (img.complete && img.naturalWidth === 0) next();
  }

  function wireMaps(root) {
    var scope = root || document;
    var imgs = scope.querySelectorAll ? scope.querySelectorAll('img.news-map__img') : [];
    for (var i = 0; i < imgs.length; i++) wireMapImage(imgs[i]);
  }

  function isEmptyTooltip(data) {
    if (!data || typeof data !== 'object') return true;
    if (data.error) return true;
    var name = String(data.name || '').trim();
    if (!name || /^(inconnu|unknown)$/i.test(name)) return true;
    // PTR FR often returns bracketed stubs: name "[Foo]"
    if (/^\[[^\]]+\]$/.test(name)) return true;
    var text = String(data.tooltip || '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!text) return true;
    var brackets = (text.match(/\[[^\]]+\]/g) || []).length;
    if (brackets >= 3 && brackets * 12 > text.length) return true;
    return false;
  }

  function toEnglishTooltipUrl(url) {
    var u = String(url || '');
    if (/[?&]locale=0(?:&|$)/.test(u)) return u;
    if (/[?&]locale=\d+/.test(u)) return u.replace(/([?&]locale=)\d+/, '$10');
    return u + (u.indexOf('?') >= 0 ? '&' : '?') + 'locale=0';
  }

  function withDataEnv(url, env) {
    var u = String(url || '');
    if (/[?&]dataEnv=\d+/.test(u)) return u.replace(/([?&]dataEnv=)\d+/, '$1' + env);
    return u + (u.indexOf('?') >= 0 ? '&' : '?') + 'dataEnv=' + env;
  }

  function currentDataEnv(url) {
    var m = String(url || '').match(/[?&]dataEnv=(\d+)/);
    return m ? Number(m[1]) : 1;
  }

  function nextDataEnvs(url) {
    var cur = currentDataEnv(url);
    var out = [];
    for (var i = 0; i < DATA_ENV_FALLBACKS.length; i++) {
      var e = DATA_ENV_FALLBACKS[i];
      if (e !== cur && out.indexOf(e) < 0) out.push(e);
    }
    return out;
  }

  function installFrTooltipFallback() {
    if (!window.WH || typeof WH.xhrJsonRequest !== 'function') return false;
    if (WH.xhrJsonRequest.__guezFrFallback) return true;
    var orig = WH.xhrJsonRequest.bind(WH);
    WH.xhrJsonRequest = function (url, cb) {
      var u = String(url || '');
      if (!/\/tooltip\//.test(u)) return orig(url, cb);

      var isLocalized =
        /[?&]locale=\d+/.test(u) && !/[?&]locale=0(?:&|$)/.test(u);

      // #139 — un seul point d'application (hover + cartes inline via le même xhr)
      function deliverTooltip(data) {
        if (!isEmptyTooltip(data) && data && typeof data.tooltip === 'string') {
          var rewritten = rewriteTooltipFormulas(data.tooltip, { asHtml: true });
          if (rewritten.changed) data.tooltip = rewritten.text;
        }
        return cb(data);
      }

      function tryEnvList(baseUrl, list, idx, lastData) {
        if (idx >= list.length) return deliverTooltip(lastData);
        return orig(withDataEnv(baseUrl, list[idx]), function (data) {
          if (!isEmptyTooltip(data)) return deliverTooltip(data);
          return tryEnvList(baseUrl, list, idx + 1, data);
        });
      }

      return orig(url, function (data) {
        if (!isEmptyTooltip(data)) return deliverTooltip(data);

        var enUrl = isLocalized ? toEnglishTooltipUrl(u) : u;
        function afterLocale(enData) {
          if (!isEmptyTooltip(enData)) return deliverTooltip(enData);
          // Live miss → ptr / ptr2 (12.1.5 cantrip loot lives on dataEnv=10)
          return tryEnvList(enUrl, nextDataEnvs(enUrl), 0, enData);
        }

        if (isLocalized) return orig(enUrl, afterLocale);
        return afterLocale(data);
      });
    };
    WH.xhrJsonRequest.__guezFrFallback = true;
    return true;
  }

  // Decor cards: wowhead.com's own site JS swaps `<i data-whtt-model>` for a 180px
  // webthumb + "View in 3D"; power.js does not. Same zamimg host power.js already uses.
  function addDecorThumb(el, id, env, href, tries) {
    var slot = el.querySelector('[data-whtt-model]');
    if (!slot) {
      if (tries < 40) setTimeout(function () { addDecorThumb(el, id, env, href, tries + 1); }, 150);
      return;
    }
    var branch = env === 1 || env === 0 ? 'live' : 'ptr';
    var wrap = document.createElement('a');
    wrap.className = 'news-decor-thumb';
    wrap.href = href || 'https://www.wowhead.com/decor/' + id;
    wrap.target = '_blank';
    wrap.rel = 'noopener noreferrer';
    var img = document.createElement('img');
    img.src = 'https://wow.zamimg.com/modelviewer/' + branch + '/webthumbs/decor/' + (id % 256) + '/' + id + '.webp';
    img.alt = '';
    img.width = 180;
    img.height = 180;
    img.loading = 'lazy';
    img.referrerPolicy = 'no-referrer';
    img.onerror = function () { wrap.remove(); };
    var label = document.createElement('span');
    label.className = 'news-decor-thumb__cta';
    label.textContent = el.getAttribute('data-wh-locale') === '2' ? 'Voir en 3D' : 'View in 3D';
    wrap.appendChild(img);
    wrap.appendChild(label);
    // Wowhead layout: stats | thumbnail, side by side, wrapping on narrow screens
    var col = slot.parentNode;
    slot.remove();
    if (!col || !col.parentNode) return;
    var row = document.createElement('div');
    row.className = 'news-decor-card';
    col.parentNode.insertBefore(row, col);
    row.appendChild(col);
    row.appendChild(wrap);
  }

  function fillTooltipHost(el) {
    if (!el || el.dataset.whFilled === '1') return;
    if (!window.WH || !WH.Tooltips || typeof WH.Tooltips.replaceWithTooltip !== 'function') {
      return false;
    }
    if (!WH.Types) return false;

    var typeKey = String(el.getAttribute('data-wh-type') || 'item').toUpperCase();
    var type = WH.Types[typeKey];
    // unknown type (e.g. this power.js has no WH.Types.DECOR): keep the chip, never render it as an ITEM card
    if (type === undefined || type === null) return false;
    var id = Number(el.getAttribute('data-wh-id'));
    if (!id) return false;

    var preferredEnv = Number(el.getAttribute('data-wh-env'));
    if (!preferredEnv && preferredEnv !== 0) preferredEnv = 1;
    var preferredLocale = Number(el.getAttribute('data-wh-locale'));
    if (Number.isNaN(preferredLocale)) preferredLocale = 0;

    el.dataset.whFilled = '1';
    var chip = el.querySelector('a[href]');
    var chipHref = chip ? chip.href : '';
    try {
      // xhr fallback (locale + dataEnv) runs inside WH.xhrJsonRequest patch above
      WH.Tooltips.replaceWithTooltip(el, type, id, preferredEnv, preferredLocale, {});
      if (typeKey === 'DECOR') addDecorThumb(el, id, preferredEnv, chipHref, 0);
    } catch (err) {
      el.dataset.whFilled = '0';
      return false;
    }
    return true;
  }

  function wireTooltipHosts(root) {
    var scope = root || document;
    var hosts = scope.querySelectorAll
      ? scope.querySelectorAll('.news-tooltip-host[data-wh-id]')
      : [];
    for (var i = 0; i < hosts.length; i++) fillTooltipHost(hosts[i]);
  }

  function bootTooltips() {
    installFrTooltipFallback();
    wireTooltipHosts(document);
    var n = 0;
    var t = setInterval(function () {
      n += 1;
      installFrTooltipFallback();
      wireTooltipHosts(document);
      if (
        (window.WH && WH.Tooltips && typeof WH.Tooltips.replaceWithTooltip === 'function')
        || n > 80
      ) {
        clearInterval(t);
        wireTooltipHosts(document);
      }
    }, 50);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      wireMaps(document);
    });
  } else {
    wireMaps(document);
  }
  bootTooltips();

  // 2026-10-28 : image d'article cassée (404 CDN) → on masque sa figure/carte au lieu d'un cadre vide.
  // Capture (les événements error ne remontent pas) ; les icônes de puces gardent leur place.
  function isArticleImg(img) {
    return !!(img && img.tagName === 'IMG' && img.closest && img.closest('.news-article-body')
      && !img.closest('.news-wh-item, .news-spell, .news-entity, .wowhead-tooltip'));
  }
  function hideBroken(img) {
    var box = img.closest('figure, .news-decor-tip__shot, .news-figure') || img;
    box.classList.add('news-img--broken');
  }
  // une nouvelle tentative (2 s) avant de masquer : une panne passagère du CDN ne cache plus la figure jusqu'au rechargement
  function onImgError(img) {
    if (!isArticleImg(img)) return;
    if (!img.dataset.newsRetry && img.getAttribute('src')) {
      img.dataset.newsRetry = '1';
      var src = img.getAttribute('src');
      setTimeout(function () { img.setAttribute('src', src); }, 2000);
      return;
    }
    hideBroken(img);
  }
  // 2026-11-03 news-currency-icons : icône de monnaie qui ne charge pas → le nom redevient visible
  function onCurrencyIconError(img) {
    if (!img || img.tagName !== 'IMG' || !img.classList || !img.classList.contains('news-entity__icon--currency')) return;
    var a = img.closest('.news-entity--currency-icon');
    if (a) a.classList.add('is-icon-broken');
  }
  document.addEventListener('error', function (ev) { onImgError(ev.target); onCurrencyIconError(ev.target); }, true);
  // script defer : les erreurs survenues avant son exécution
  Array.prototype.forEach.call(document.querySelectorAll('.news-article-body img'), function (img) {
    if (img.complete && img.getAttribute('src') && img.naturalWidth === 0) { onImgError(img); onCurrencyIconError(img); }
  });

  // 2026-10-28 : bannière dont le serveur ne connaît pas la taille → cadre plafonné à la largeur native
  // de l'image au chargement (jamais agrandie, donc jamais floue) ; déjà plafonnée côté serveur → rien.
  function fitCover(img) {
    var fig = img.closest('.news-article-cover');
    if (!fig || fig.classList.contains('news-article-cover--fit') || !(img.naturalWidth > 0)) return;
    var cs = window.getComputedStyle(fig);
    var border = cs.boxSizing === 'border-box'
      ? (parseFloat(cs.borderLeftWidth) || 0) + (parseFloat(cs.borderRightWidth) || 0)
      : 0;
    fig.style.maxWidth = (img.naturalWidth + border) + 'px';
    fig.classList.add('news-article-cover--fit');
  }
  var coverImg = document.querySelector('.news-article-cover img');
  if (coverImg) {
    if (coverImg.complete) fitCover(coverImg);
    else coverImg.addEventListener('load', function () { fitCover(coverImg); });
  }
})();
