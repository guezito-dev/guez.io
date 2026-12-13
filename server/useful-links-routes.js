const { USEFUL_LINKS, TAG_LABELS, usedTags } = require('../lib/useful-links');
const { inlineScript } = require('../lib/csp');
const {
  escapeHtml,
  renderSiteHeader,
  renderSiteFooterWrapped,
  SITE_PAGE_SHELL,
  AUTH_LINK_CSS,
  SITE_LOGO_CSS,
  SITE_FOOTER_CSS,
  FAVICON_LINK,
  ACTIVITY_NOTIFICATIONS_CSS,
  renderClientAuthScript,
  renderSitePageHead
} = require('./nav');
const { issueCsrfToken, csrfField } = require('./security');

const USEFUL_LINKS_CSS = `
.useful-links-intro {
  font-size: 0.9375rem;
  color: #a1a1aa;
  line-height: 1.65;
  margin: 0 0 1rem;
  max-width: 42rem;
}
.useful-links-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.65rem 1rem;
  margin: 0 0 1.15rem;
}
.useful-links-filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.35rem;
}
.useful-links-view {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  margin-left: auto;
}
.useful-links-view__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 2.15rem;
  height: 2.15rem;
  border: 1px solid #3f3f46;
  background: rgba(39, 39, 42, 0.55);
  color: #a1a1aa;
  cursor: pointer;
}
.useful-links-view__btn:hover {
  color: #e4e4e7;
  border-color: #52525b;
}
.useful-links-view__btn.is-active {
  color: var(--guez-accent);
  border-color: rgb(var(--guez-accent-rgb) / 0.55);
  background: rgba(6, 78, 59, 0.28);
}
@media (max-width: 720px) {
  .useful-links-view { display: none; }
}
.useful-links-filters__btn {
  display: inline-flex;
  align-items: center;
  font-size: 0.75rem;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  padding: 0.38rem 0.75rem;
  line-height: 1;
  border: 1px solid #3f3f46;
  color: #a1a1aa;
  background: rgba(39, 39, 42, 0.55);
  cursor: pointer;
  box-sizing: border-box;
}
.useful-links-filters__btn:hover {
  color: #e4e4e7;
  border-color: #52525b;
}
.useful-links-filters__btn.is-active {
  color: #fafafa;
  border-color: #a1a1aa;
  background: rgba(63, 63, 70, 0.7);
}
.useful-links-filters__btn.useful-link-tag--news.is-active {
  border-color: rgba(251, 191, 36, 0.85);
  color: #fde68a;
  background: rgba(120, 53, 15, 0.42);
}
.useful-links-filters__btn.useful-link-tag--mplus.is-active {
  border-color: rgb(var(--guez-accent-rgb) / 0.85);
  color: var(--guez-accent);
  background: rgba(6, 78, 59, 0.45);
}
.useful-links-filters__btn.useful-link-tag--raid.is-active {
  border-color: rgba(248, 113, 113, 0.85);
  color: #fecaca;
  background: rgba(127, 29, 29, 0.45);
}
.useful-links-filters__btn.useful-link-tag--sims.is-active {
  border-color: rgba(56, 189, 248, 0.85);
  color: #bae6fd;
  background: rgba(3, 105, 161, 0.4);
}
.useful-links-filters__btn.useful-link-tag--guides.is-active {
  border-color: rgba(251, 146, 60, 0.85);
  color: #fed7aa;
  background: rgba(154, 52, 18, 0.4);
}
.useful-links-filters__btn.useful-link-tag--addons.is-active {
  border-color: rgba(167, 139, 250, 0.85);
  color: #ede9fe;
  background: rgba(91, 33, 182, 0.38);
}
.useful-links-filters__btn.useful-link-tag--logs.is-active {
  border-color: rgba(45, 212, 191, 0.85);
  color: #99f6e4;
  background: rgba(17, 94, 89, 0.45);
}
.useful-links-filters__btn.useful-link-tag--dps.is-active {
  border-color: rgba(244, 63, 94, 0.85);
  color: #fecdd3;
  background: rgba(136, 19, 55, 0.45);
}
.useful-links-filters__btn.useful-link-tag--heal.is-active {
  border-color: rgba(74, 222, 128, 0.85);
  color: #bbf7d0;
  background: rgba(20, 83, 45, 0.45);
}
.useful-links-filters__btn.useful-link-tag--tank.is-active {
  border-color: rgba(96, 165, 250, 0.85);
  color: #bfdbfe;
  background: rgba(30, 64, 175, 0.45);
}
.useful-link-card[hidden],
.useful-links-empty[hidden] { display: none !important; }
.useful-links-empty {
  margin: 0 0 0.5rem;
  font-size: 0.875rem;
  color: #71717a;
}
.useful-links-grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 0.75rem;
}
@media (min-width: 640px) {
  .useful-links-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (min-width: 1024px) {
  .useful-links-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
/* 2026-10-07 : liste compacte (une ligne par lien, cible ≥ 36px) */
.useful-links-grid.is-list {
  grid-template-columns: minmax(0, 1fr);
  gap: 0.25rem;
}
.useful-links-grid.is-list .useful-link-card {
  align-items: center;
  gap: 0.65rem;
  min-height: 36px;
  min-width: 0;
  padding: 0.3rem 0.75rem;
}
.useful-links-grid.is-list .useful-link-card__icon,
.useful-links-grid.is-list .useful-link-card__icon img {
  flex-basis: 1.35rem;
  width: 1.35rem;
  height: 1.35rem;
  margin-top: 0;
}
.useful-links-grid.is-list .useful-link-card__body {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex: 1 1 auto;
  min-width: 0;
}
/* passe 3 : nom · domaine, tags a droite */
.useful-links-grid.is-list .useful-link-card__top { display: contents; }
.useful-links-grid.is-list .useful-link-card__name {
  order: 1; flex: 0 1 auto; min-width: 0; font-size: 0.92rem;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.useful-links-grid.is-list .useful-link-card__host {
  order: 2; flex: 0 1 auto; min-width: 0; margin: 0; text-align: left;
  font-size: 0.75rem; color: #71717a;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.useful-links-grid.is-list .useful-link-card__host::before {
  content: "·"; color: #52525b; margin-right: 0.5rem;
}
.useful-links-grid.is-list .useful-link-card__tags {
  order: 3; margin-left: auto; flex: 0 0 auto; flex-wrap: nowrap;
}
.useful-links-grid.is-list .useful-link-tag { padding: 0.22rem 0.5rem; font-size: 0.68rem; }
.useful-links-grid.is-list .useful-link-card__desc { display: none; }
@media (max-width: 480px) {
  .useful-links-grid.is-list .useful-link-card__tags .useful-link-tag:nth-child(n+2) { display: none; }
}
.useful-link-card {
  display: flex;
  align-items: flex-start;
  gap: 0.85rem;
  min-height: 100%;
  padding: 0.95rem 1rem;
  background: #09090b;
  border: 1px solid #27272a;
  text-decoration: none;
  color: inherit;
  transition: border-color 0.15s ease, background-color 0.15s ease;
}
.useful-link-card:hover,
.useful-link-card:focus-visible {
  border-color: rgb(var(--guez-accent-rgb) / 0.55);
  background: #0c0c0f;
  outline: none;
}
.useful-link-card__icon {
  flex: 0 0 2rem;
  width: 2rem;
  height: 2rem;
  display: flex;
  align-items: center;
  justify-content: center;
  background: transparent;
  border: 0;
  margin-top: 0.15rem;
}
.useful-link-card__icon img {
  width: 2rem;
  height: 2rem;
  object-fit: contain;
  display: block;
}
.useful-link-card__body { min-width: 0; flex: 1 1 auto; }
.useful-link-card__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.55rem;
  margin-bottom: 0.15rem;
}
.useful-link-card__name {
  display: block;
  min-width: 0;
  font-size: 0.98rem;
  font-weight: 600;
  color: #f4f4f5;
  letter-spacing: -0.01em;
  line-height: 1.25;
}
.useful-link-card:hover .useful-link-card__name { color: var(--guez-accent); }
.useful-link-card__host {
  display: block;
  font-size: 0.7rem;
  color: #71717a;
  letter-spacing: 0.01em;
  margin-bottom: 0.4rem;
}
.useful-link-card__tags {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  align-items: center;
  gap: 0.3rem;
  margin: 0.1rem 0 0;
  flex: 0 0 auto;
}
.useful-link-tag {
  display: inline-flex;
  align-items: center;
  font-size: 0.75rem;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  padding: 0.38rem 0.75rem;
  line-height: 1;
  border: 1px solid #3f3f46;
  color: #a1a1aa;
  background: rgba(39, 39, 42, 0.55);
  white-space: nowrap;
  box-sizing: border-box;
}
.useful-link-tag--news {
  border-color: rgba(251, 191, 36, 0.5);
  color: #fcd34d;
  background: rgba(120, 53, 15, 0.28);
}
.useful-link-tag--mplus {
  border-color: rgba(52, 211, 153, 0.5);
  color: #6ee7b7;
  background: rgba(6, 78, 59, 0.28);
}
.useful-link-tag--raid {
  border-color: rgba(248, 113, 113, 0.5);
  color: #fca5a5;
  background: rgba(127, 29, 29, 0.28);
}
.useful-link-tag--sims {
  border-color: rgba(56, 189, 248, 0.5);
  color: #7dd3fc;
  background: rgba(3, 105, 161, 0.22);
}
.useful-link-tag--guides {
  border-color: rgba(251, 146, 60, 0.5);
  color: #fdba74;
  background: rgba(154, 52, 18, 0.22);
}
.useful-link-tag--addons {
  border-color: rgba(167, 139, 250, 0.5);
  color: #ddd6fe;
  background: rgba(91, 33, 182, 0.2);
}
.useful-link-tag--logs {
  border-color: rgba(45, 212, 191, 0.5);
  color: #5eead4;
  background: rgba(17, 94, 89, 0.28);
}
.useful-link-tag--dps {
  border-color: rgba(244, 63, 94, 0.5);
  color: #fda4af;
  background: rgba(136, 19, 55, 0.28);
}
.useful-link-tag--heal {
  border-color: rgba(74, 222, 128, 0.5);
  color: #86efac;
  background: rgba(20, 83, 45, 0.28);
}
.useful-link-tag--tank {
  border-color: rgba(96, 165, 250, 0.5);
  color: #93c5fd;
  background: rgba(30, 64, 175, 0.28);
}
.useful-link-card__desc {
  margin: 0;
  font-size: 0.8125rem;
  line-height: 1.45;
  color: #a1a1aa;
}
.useful-links-note {
  margin: 1.5rem 0 0;
  font-size: 0.75rem;
  color: #52525b;
}
`;

function renderUsefulLinkTags(tags) {
  const list = Array.isArray(tags) ? tags : [];
  if (!list.length) return '';
  const chips = list.map((tag) => {
    const id = String(tag || '').toLowerCase();
    const label = TAG_LABELS[id] || id;
    return `<span class="useful-link-tag useful-link-tag--${escapeHtml(id)}" data-i18n="links.tag.${escapeHtml(id)}">${escapeHtml(label)}</span>`;
  }).join('');
  return `<span class="useful-link-card__tags">${chips}</span>`;
}

function renderUsefulLinkCard(link) {
  const nameKey = `links.${link.id}.name`;
  const descKey = `links.${link.id}.desc`;
  const tags = (link.tags || []).join(' ');
  return `<a class="useful-link-card" href="${escapeHtml(link.url)}" target="_blank" rel="noopener noreferrer" data-track="external_link" data-track-label="${escapeHtml(link.id)}" data-tags="${escapeHtml(tags)}">
    <span class="useful-link-card__icon" aria-hidden="true">
      <img src="${escapeHtml(link.icon)}" alt="" width="28" height="28" loading="lazy" decoding="async" referrerpolicy="no-referrer">
    </span>
    <span class="useful-link-card__body">
      <span class="useful-link-card__top">
        <span class="useful-link-card__name" data-i18n="${nameKey}">${escapeHtml(link.name)}</span>
        ${renderUsefulLinkTags(link.tags)}
      </span>
      <span class="useful-link-card__host">${escapeHtml(link.host)}</span>
      <p class="useful-link-card__desc" data-i18n="${descKey}">${escapeHtml(link.desc || '')}</p>
    </span>
  </a>`;
}

function renderFilterBar() {
  const allBtn = `<button type="button" class="useful-links-filters__btn is-active" data-filter-tag="" aria-pressed="true" data-i18n="links.filterAll">All</button>`;
  const tagBtns = usedTags().map((tag) => {
    const label = TAG_LABELS[tag] || tag;
    return `<button type="button" class="useful-links-filters__btn useful-link-tag useful-link-tag--${escapeHtml(tag)}" data-filter-tag="${escapeHtml(tag)}" aria-pressed="false" data-i18n="links.tag.${escapeHtml(tag)}">${escapeHtml(label)}</button>`;
  }).join('');
  return `<div class="useful-links-toolbar">
    <div class="useful-links-filters" id="useful-links-filters" role="group" data-i18n-aria-label="links.filterAria">${allBtn}${tagBtns}</div>
    <div class="useful-links-view" id="useful-links-view" role="group" data-i18n-aria-label="links.viewAria">
      <button type="button" class="useful-links-view__btn is-active" data-links-view="cards" aria-pressed="true" data-i18n-title="links.viewCards" title="Cards"><i class="fa-solid fa-grip" aria-hidden="true"></i></button>
      <button type="button" class="useful-links-view__btn" data-links-view="list" aria-pressed="false" data-i18n-title="links.viewList" title="List"><i class="fa-solid fa-list" aria-hidden="true"></i></button>
    </div>
  </div>`;
}

const FILTER_SCRIPT = `(function () {
  var root = document.getElementById('useful-links-filters');
  var grid = document.getElementById('useful-links-grid');
  var empty = document.getElementById('useful-links-empty');
  if (!root || !grid) return;
  var cards = grid.querySelectorAll('.useful-link-card');
  function applyFilter(tag) {
    var shown = 0;
    for (var i = 0; i < cards.length; i++) {
      var card = cards[i];
      var tags = (card.getAttribute('data-tags') || '').split(/\\s+/).filter(Boolean);
      var ok = !tag || tags.indexOf(tag) !== -1;
      card.hidden = !ok;
      if (ok) shown += 1;
    }
    var btns = root.querySelectorAll('[data-filter-tag]');
    for (var j = 0; j < btns.length; j++) {
      var on = (btns[j].getAttribute('data-filter-tag') || '') === tag;
      btns[j].classList.toggle('is-active', on);
      btns[j].setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    if (empty) empty.hidden = shown > 0;
  }
  root.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-filter-tag]');
    if (!btn) return;
    var tag = btn.getAttribute('data-filter-tag') || '';
    if (btn.classList.contains('is-active') && tag) tag = '';
    applyFilter(tag);
  });
  var viewRoot = document.getElementById('useful-links-view');
  var VIEW_KEY = 'guez-links-view';
  var mq = window.matchMedia('(max-width: 720px)');
  function isMobile() { return mq.matches; }
  function fromStorage() {
    try { var v = localStorage.getItem(VIEW_KEY); return (v === 'list' || v === 'cards') ? v : 'cards'; } catch (e) { return 'cards'; }
  }
  function applyView(mode) {
    var next = mode === 'list' ? 'list' : 'cards';
    if (isMobile()) next = 'cards';
    grid.classList.toggle('is-list', next === 'list');
    if (!viewRoot) return;
    var vbtns = viewRoot.querySelectorAll('[data-links-view]');
    for (var k = 0; k < vbtns.length; k++) {
      var on = (vbtns[k].getAttribute('data-links-view') || '') === next;
      vbtns[k].classList.toggle('is-active', on);
      vbtns[k].setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  }
  if (viewRoot) {
    viewRoot.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-links-view]');
      if (!btn) return;
      var next = btn.getAttribute('data-links-view') || 'cards';
      if (!isMobile()) {
        try { localStorage.setItem(VIEW_KEY, next); } catch (err) {}
      }
      applyView(next);
    });
  }
  function onMq() { applyView(fromStorage()); }
  if (mq.addEventListener) mq.addEventListener('change', onMq);
  else if (mq.addListener) mq.addListener(onMq);
  applyView(fromStorage());
})();`;

function renderUsefulLinksPage({ user, csrf, csrfToken, cspNonce }) {
  const cards = USEFUL_LINKS.map(renderUsefulLinkCard).join('');
  return `<!doctype html>
<html lang="en" class="dark">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  ${FAVICON_LINK}
  <title>Useful links · guez.io</title>
  <style>body { background: #0a0a0a; }${AUTH_LINK_CSS}${SITE_LOGO_CSS}${SITE_FOOTER_CSS}${USEFUL_LINKS_CSS}${user ? ACTIVITY_NOTIFICATIONS_CSS : ''}</style>
  ${renderSitePageHead(user)}
  ${renderClientAuthScript(user, csrfToken, cspNonce)}
  <link rel="stylesheet" href="/assets/tailwind.css?v=20261007accent">
</head>
<body class="text-white">
  <div class="${SITE_PAGE_SHELL} pt-6 pb-12">
    ${renderSiteHeader(user, 'links', { csrfInput: csrf })}
    <h1 class="text-2xl font-bold mb-2" data-i18n="links.title">Useful links</h1>
    <p class="useful-links-intro" data-i18n="links.intro">Shortcuts to rankings, guides, sims and log tools.</p>
    ${renderFilterBar()}
    <p class="useful-links-empty" id="useful-links-empty" hidden data-i18n="links.filterEmpty">No links for this tag.</p>
    <div class="useful-links-grid" id="useful-links-grid">${cards}</div>
  </div>
  ${renderSiteFooterWrapped(user)}
  ${inlineScript(cspNonce, FILTER_SCRIPT)}
</body></html>`;
}

function registerUsefulLinksRoutes(app, { db, getSessionUser }) {
  app.get('/links', (req, res) => {
    const sessionUser = getSessionUser(req);
    const user = sessionUser ? db.getUserById(sessionUser.id) : null;
    const csrfToken = issueCsrfToken(req, res);
    const csrf = csrfField(csrfToken);
    res.send(renderUsefulLinksPage({ user, csrf, csrfToken, cspNonce: res.locals.cspNonce }));
  });
}

module.exports = { registerUsefulLinksRoutes };
