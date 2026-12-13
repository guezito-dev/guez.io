/**
 * Lightweight Wowhead-style spell tooltips for /news (guez.io).
 * Fetches https://nether.wowhead.com/tooltip/spell/{id}?locale=2
 */
(function () {
  const cache = new Map();
  let tipEl = null;
  let hideTimer = null;
  let activeAnchor = null;

  function ensureTip() {
    if (tipEl) return tipEl;
    tipEl = document.createElement('div');
    tipEl.id = 'news-spell-tooltip';
    tipEl.className = 'news-spell-tooltip';
    tipEl.setAttribute('role', 'tooltip');
    tipEl.hidden = true;
    document.body.appendChild(tipEl);
    return tipEl;
  }

  function locale() {
    const lang = (document.documentElement.lang || 'fr').slice(0, 2).toLowerCase();
    return lang === 'en' ? 0 : 2;
  }

  async function fetchSpell(id) {
    if (cache.has(id)) return cache.get(id);
    const url = `https://nether.wowhead.com/tooltip/spell/${encodeURIComponent(id)}?dataEnv=1&locale=${locale()}`;
    const res = await fetch(url, { credentials: 'omit' });
    if (!res.ok) throw new Error('spell ' + id);
    const data = await res.json();
    cache.set(id, data);
    return data;
  }

  function positionTip(anchor) {
    const tip = ensureTip();
    const rect = anchor.getBoundingClientRect();
    const pad = 10;
    const tw = tip.offsetWidth || 280;
    const th = tip.offsetHeight || 120;
    let left = rect.left + window.scrollX;
    let top = rect.bottom + window.scrollY + 8;
    if (left + tw > window.scrollX + window.innerWidth - pad) {
      left = window.scrollX + window.innerWidth - tw - pad;
    }
    if (left < window.scrollX + pad) left = window.scrollX + pad;
    if (top + th > window.scrollY + window.innerHeight - pad) {
      top = rect.top + window.scrollY - th - 8;
    }
    tip.style.left = Math.round(left) + 'px';
    tip.style.top = Math.round(top) + 'px';
  }

  function showTip(anchor, html) {
    const tip = ensureTip();
    tip.innerHTML = html;
    tip.hidden = false;
    tip.classList.add('is-visible');
    positionTip(anchor);
  }

  function hideTip() {
    if (!tipEl) return;
    tipEl.classList.remove('is-visible');
    tipEl.hidden = true;
    tipEl.innerHTML = '';
    activeAnchor = null;
  }

  function scheduleHide() {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(hideTip, 120);
  }

  function cancelHide() {
    clearTimeout(hideTimer);
  }

  async function onEnter(e) {
    const a = e.currentTarget;
    const id = a.getAttribute('data-spell-id');
    if (!id) return;
    cancelHide();
    activeAnchor = a;
    try {
      const data = await fetchSpell(id);
      if (activeAnchor !== a) return;
      const name = data.name || a.getAttribute('data-spell-name') || ('#' + id);
      const icon = data.icon || a.getAttribute('data-spell-icon') || 'inv_misc_questionmark';
      const iconUrl = 'https://wow.zamimg.com/images/wow/icons/medium/' + icon + '.jpg';
      const body = data.tooltip || '';
      showTip(
        a,
        '<div class="news-spell-tooltip__head">' +
          '<img src="' + iconUrl + '" alt="" width="36" height="36" class="news-spell-tooltip__icon">' +
          '<div class="news-spell-tooltip__title">' + name + '</div>' +
        '</div>' +
        '<div class="news-spell-tooltip__body">' + body + '</div>'
      );
    } catch {
      if (activeAnchor === a) {
        showTip(a, '<div class="news-spell-tooltip__title">Spell #' + id + '</div>');
      }
    }
  }

  function bind() {
    document.querySelectorAll('a.news-spell[data-spell-id]').forEach((a) => {
      if (a.dataset.tipBound) return;
      a.dataset.tipBound = '1';
      a.addEventListener('mouseenter', onEnter);
      a.addEventListener('focus', onEnter);
      a.addEventListener('mouseleave', scheduleHide);
      a.addEventListener('blur', scheduleHide);
    });
    const tip = ensureTip();
    tip.addEventListener('mouseenter', cancelHide);
    tip.addEventListener('mouseleave', scheduleHide);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bind);
  } else {
    bind();
  }
})();
