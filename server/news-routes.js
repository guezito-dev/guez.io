const {
  escapeHtml,
  renderSiteHeader,
  renderSiteFooterWrapped,
  SITE_PAGE_SHELL,
  AUTH_LINK_CSS,
  SITE_LOGO_CSS,
  SITE_FOOTER_CSS,
  ACTIVITY_NOTIFICATIONS_CSS,
  renderClientAuthScript,
  renderSitePageHead,
  renderFaviconLink,
  renderSocialMeta,
  absoluteUrl,
  requestOrigin,
  SITE_ICON_URL,
  isAdmin
} = require('./nav');
const { sanitizeNewsHtml } = require('../lib/wow-news-sanitize');
const { replaceUpToLast, headUpToLast } = require('../lib/wow-news-redos');
const { DEFAULT_THEME: PWA_DEFAULT_THEME } = require('../lib/pwa-icon-themes');
const { issueCsrfToken, csrfField } = require('./security');
const { inlineScript } = require('../lib/csp');
const { localTimeTag, LOCAL_DATETIME_SCRIPT } = require('../lib/datetime-markup');
const {
  loadWowNewsStore,
  getArticleById,
  isArticlePublicReady,
  listArticles
} = require('../lib/wow-news-store');
const {
  deriveNewsTags,
  articleMatchesTag,
  collectNewsTagFacets,
  isKnownNewsTagId,
  TAG_RULES
} = require('../lib/wow-news-tags');
const {
  listPinnedIds,
  isPinned,
  setPinned,
  setPinnedTitle,
  loadNewsPinsStore,
  normalizeId
} = require('../lib/news-pins');

const NEWS_CSS = `
.news-page { max-width: 52rem; }
/* Articles: wide canvas so renown/reward tables can breathe (not capped to cover image).
   Override Tailwind max-w-7xl on the same shell div. */
.news-page.news-page--article,
.max-w-7xl.news-page--article,
div.news-page--article {
  max-width: 96rem !important;
}
.news-pinned {
  margin: 0 0 0.9rem;
  padding: 0.4rem 0.7rem 0.28rem;
  border: 1px solid #3f3f46;
  border-left: 3px solid #eab308;
  background: rgba(24, 24, 27, 0.92);
}
.news-pinned__label {
  display: flex;
  align-items: center;
  gap: 0.38rem;
  margin: 0;
  padding: 0 0 0.32rem;
  font-size: 0.68rem;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: #eab308;
  line-height: 1.2;
}
.news-pinned__label i {
  font-size: 0.72rem;
  opacity: 0.9;
}
.news-pinned__list {
  list-style: none;
  margin: 0;
  padding: 0;
}
.news-pinned__item {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  min-width: 0;
  padding: 0.4rem 0;
  border-top: 1px solid rgba(234, 179, 8, 0.22);
  position: relative;
  z-index: 1;
}
.news-pinned__item:has(.news-pinned__rename[open]) {
  z-index: 6;
}
.news-pinned__item:last-child {
  padding-bottom: 0.22rem;
}
.news-pinned__body {
  display: flex;
  flex-direction: column;
  gap: 0.08rem;
  min-width: 0;
  flex: 1 1 auto;
}
.news-pinned__when {
  font-size: 0.7rem;
  font-weight: 600;
  letter-spacing: 0.02em;
  color: #a8a29e;
  font-variant-numeric: tabular-nums;
  line-height: 1.2;
}
.news-pinned__when time {
  color: inherit;
}
.news-pinned__link {
  display: flex;
  align-items: baseline;
  gap: 0.4rem;
  min-width: 0;
  font-size: 0.875rem;
  font-weight: 650;
  line-height: 1.3;
  color: #fafafa;
  text-decoration: none;
}
.news-pinned__dash {
  flex: 0 0 auto;
  color: #eab308;
  font-weight: 800;
  font-size: 0.95em;
  line-height: 1;
  transform: translateY(-0.06em);
}
.news-pinned__text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.news-pinned__link:hover {
  color: #fde68a;
}
.news-pinned__link:hover .news-pinned__text {
  text-decoration: underline;
}
.news-pin-form {
  display: inline-flex;
  margin: 0;
  padding: 0;
  flex: 0 0 auto;
}
.news-pin-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.28rem;
  border: 1px solid #3f3f46;
  background: rgba(39, 39, 42, 0.55);
  color: #a1a1aa;
  font-size: 0.68rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  line-height: 1;
  padding: 0.32rem 0.5rem;
  cursor: pointer;
  white-space: nowrap;
}
.news-pin-btn:hover {
  color: #e4e4e7;
  border-color: #52525b;
}
.news-pin-btn.is-on {
  color: #eab308;
  border-color: rgba(234, 179, 8, 0.55);
  background: rgba(113, 63, 18, 0.28);
}
.news-pin-btn--icon {
  width: 1.7rem;
  height: 1.7rem;
  padding: 0;
}
.news-pinned .news-pin-btn--icon {
  width: 1.45rem;
  height: 1.45rem;
  border-color: transparent;
  background: transparent;
  color: #eab308;
}
.news-pinned .news-pin-btn--icon:hover {
  color: #fca5a5;
  background: rgba(127, 29, 29, 0.25);
}
.news-pinned__actions {
  display: flex;
  align-items: center;
  gap: 0.12rem;
  flex: 0 0 auto;
  align-self: center;
}
.news-pinned__rename {
  position: relative;
}
.news-pinned__rename[open] {
  z-index: 6;
}
.news-pinned__rename > summary {
  list-style: none;
  cursor: pointer;
}
.news-pinned__rename > summary::-webkit-details-marker,
.news-pinned__rename > summary::marker {
  display: none;
  content: '';
}
.news-pinned .news-pinned__rename-btn:hover,
.news-pinned .news-pinned__rename[open] .news-pinned__rename-btn {
  color: #fde68a;
  background: rgba(113, 63, 18, 0.32);
}
.news-pinned__rename-form {
  position: absolute;
  right: 0;
  top: calc(100% + 0.28rem);
  z-index: 5;
  display: flex;
  align-items: center;
  gap: 0.32rem;
  min-width: min(24rem, calc(100vw - 2.4rem));
  padding: 0.4rem;
  background: #18181b;
  border: 1px solid #3f3f46;
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.45);
}
.news-pinned__rename-form input[type="text"] {
  flex: 1 1 auto;
  min-width: 8rem;
  background: #09090b;
  border: 1px solid #3f3f46;
  color: #fafafa;
  font-size: 0.8rem;
  line-height: 1.3;
  padding: 0.32rem 0.48rem;
}
.news-pinned__rename-form input[type="text"]:focus {
  outline: none;
  border-color: rgba(234, 179, 8, 0.7);
}
.news-pinned__rename-save {
  flex: 0 0 auto;
  border: 1px solid rgba(234, 179, 8, 0.55);
  background: rgba(113, 63, 18, 0.35);
  color: #fde68a;
  font-size: 0.68rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  padding: 0.32rem 0.5rem;
  cursor: pointer;
}
.news-item__title-row {
  display: flex;
  align-items: flex-start;
  gap: 0.45rem;
}
.news-item__title-row .news-item__title {
  flex: 1 1 auto;
  min-width: 0;
  margin: 0;
}
.news-item__title-row .news-pin-form {
  margin-top: 0.15rem;
}
.news-article-kicker__main {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45rem 0.65rem;
  min-width: 0;
}
.news-meta-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 0.75rem;
  margin-bottom: 1rem;
  font-size: 0.75rem;
  color: #71717a;
}
.news-filters {
  margin-bottom: 1rem;
  width: 100%;
  box-sizing: border-box;
}
/* Same width as category chips row: Notify right edge = last chip (e.g. Event) right edge */
.news-tabs-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45rem 0.75rem;
  margin-bottom: 0.55rem;
  width: 100%;
  box-sizing: border-box;
}
.news-view {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  margin-left: auto;
}
.news-view__btn {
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
.news-view__btn:hover {
  color: #e4e4e7;
  border-color: #52525b;
}
.news-view__btn.is-active {
  color: #c4b5fd;
  border-color: rgba(167, 139, 250, 0.55);
  background: rgba(76, 29, 149, 0.22);
}
@media (max-width: 720px) {
  .news-view { display: none; }
  .news-tabs-row { display: none; }
}
.news-tag-filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.35rem;
  margin: 0;
  padding: 0.15rem 0 0;
  width: 100%;
  box-sizing: border-box;
}
.news-tag-filters__label {
  font-size: 0.75rem;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: #71717a;
  margin-right: 0.2rem;
}
/* Category chips: same encadré as former channel tabs */
.news-tag-filters a.news-tag-filter,
.news-tag-filters .news-tag {
  font-size: 0.75rem !important;
  font-weight: 600 !important;
  letter-spacing: 0.04em !important;
  padding: 0.38rem 0.75rem !important;
  line-height: 1 !important;
  border-width: 1px !important;
  box-sizing: border-box;
  text-decoration: none;
  cursor: pointer;
  opacity: 1;
  transition: color 0.15s ease, border-color 0.15s ease, background 0.15s ease;
}
.news-tag-filters a.news-tag-filter:hover {
  filter: brightness(1.12);
}
.news-tag-filters a.news-tag-filter.is-active {
  border-width: 2px !important;
  padding: calc(0.38rem - 1px) calc(0.75rem - 1px) !important;
  box-shadow: none;
  filter: none;
}
.news-tag-filters a.news-tag-filter--all {
  color: #a1a1aa;
  border-color: #3f3f46;
  background: rgba(39, 39, 42, 0.55);
}
.news-tag-filters a.news-tag-filter--all:hover {
  color: #e4e4e7;
  border-color: #52525b;
}
.news-tag-filters a.news-tag-filter--all.is-active {
  color: #fafafa;
  border-color: #a1a1aa;
  background: rgba(63, 63, 70, 0.7);
}

.news-tag-filter__count {
  margin-left: 0.35rem;
  font-weight: 600;
  font-size: inherit;
  letter-spacing: inherit;
  opacity: 0.8;
  font-variant-numeric: tabular-nums;
  line-height: inherit;
}
.news-list { list-style: none; margin: 0; padding: 0; }
/* Article cards on /news only — never target inline body chips (news-wh-item / news-spell) */
.news-page > .bg-zinc-900 {
  background-color: #0e0e10;
  border-color: #1a1a1e;
}
.news-list > .news-item {
  border-bottom: 1px solid #1a1a1e;
  padding: 1.25rem 0;
  display: grid;
  grid-template-columns: minmax(12.5rem, 17rem) minmax(0, 1fr);
  gap: 1rem 1.15rem;
  align-items: start;
}
.news-list > .news-item:first-child { padding-top: 0.4rem; }
.news-list > .news-item:last-child { border-bottom: 0; }
.news-list > .news-item.news-item--no-thumb {
  grid-template-columns: minmax(0, 1fr);
}
.news-list .news-item__thumb {
  display: block;
  width: 100%;
  aspect-ratio: 16 / 9;
  border: 1px solid #3f3f46;
  background: #09090b;
  overflow: hidden;
  text-decoration: none;
}
.news-list .news-item__thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
  transition: transform 0.2s ease;
}
.news-list .news-item__thumb:hover img {
  transform: scale(1.03);
}
.news-list .news-item__body { min-width: 0; }
.news-list .news-item__top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem 0.55rem;
  margin-bottom: 0.4rem;
}
@media (max-width: 720px) {
  .news-list > .news-item {
    grid-template-columns: minmax(0, 1fr);
  }
  .news-list .news-item__thumb {
    width: 100%;
    max-height: 14rem;
  }
}
.news-list.is-grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 0.75rem;
}
@media (min-width: 640px) {
  .news-list.is-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
.news-list.is-grid > .news-item {
  display: flex;
  flex-direction: column;
  border: 1px solid #1a1a1e;
  padding: 0;
  gap: 0;
}
.news-list.is-grid > .news-item:first-child { padding-top: 0; }
.news-list.is-grid .news-item__thumb {
  border: 0;
  border-bottom: 1px solid #1a1a1e;
  aspect-ratio: 16 / 9;
  max-height: none;
}
.news-list.is-grid .news-item__body {
  padding: 0.85rem 0.95rem 1rem;
}
.news-list.is-list > .news-item,
.news-list.is-list > .news-item.news-item--no-thumb {
  grid-template-columns: minmax(0, 1fr);
  padding: 0.7rem 0;
}
.news-list.is-list .news-item__thumb { display: none !important; }
.news-list.is-list .news-item__summary { display: none; }
.news-list.is-list .news-item__top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.35rem 0.45rem;
  margin-bottom: 0.3rem;
}
.news-list.is-list .news-item__title {
  font-size: 1.02rem;
  margin: 0;
}
.news-list.is-feed > .news-item {
  display: grid;
}
.news-badge {
  display: inline-flex;
  align-items: center;
  font-size: 0.65rem;
  font-weight: 700;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  padding: 0.15rem 0.4rem;
  border: 1px solid #3f3f46;
  color: #a1a1aa;
}
.news-badge--live {
  border-color: rgba(52, 211, 153, 0.45);
  color: #6ee7b7;
  background: rgba(16, 185, 129, 0.1);
}
.news-badge--ptr {
  border-color: rgba(167, 139, 250, 0.5);
  color: #ddd6fe;
  background: rgba(91, 33, 182, 0.16);
}
.news-badge--classic {
  border-color: rgba(251, 191, 36, 0.4);
  color: #fcd34d;
}
/* Topic tags (Hotfixes, Interview, …) — derived from title/slug */
.news-tags {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.3rem;
}
/*
 * Category chips — same encadré as channel tabs (.news-tab):
 * font 0.75rem · padding 0.38rem 0.75rem · weight 600
 * Applied on list cards (next to date) and article kicker.
 */
.news-tag {
  display: inline-flex;
  align-items: center;
  font-size: 0.75rem;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  padding: 0.38rem 0.75rem;
  border: 1px solid #3f3f46;
  color: #a1a1aa;
  background: rgba(39, 39, 42, 0.55);
  white-space: nowrap;
  line-height: 1;
  box-sizing: border-box;
}
/* List grid + article header: force tab-size even on a.news-tag-filter links */
.news-item__top .news-tag,
.news-item__top a.news-tag-filter,
.news-article-kicker .news-tag,
.news-article-kicker a.news-tag-filter {
  font-size: 0.75rem !important;
  font-weight: 600 !important;
  letter-spacing: 0.04em !important;
  padding: 0.38rem 0.75rem !important;
  line-height: 1 !important;
  border-width: 1px !important;
}
/* Live / PTR badges on the same row grow to match category chip height */
.news-item__top .news-badge,
.news-article-kicker .news-badge {
  font-size: 0.75rem;
  font-weight: 600;
  letter-spacing: 0.04em;
  padding: 0.38rem 0.75rem;
  line-height: 1;
  box-sizing: border-box;
}
.news-tag--blizzcon {
  border-color: rgba(56, 189, 248, 0.55);
  color: #e0f2fe;
  background: linear-gradient(135deg, rgba(7, 89, 133, 0.45), rgba(76, 29, 149, 0.35));
}
.news-tag--hotfixes {
  border-color: rgba(251, 146, 60, 0.5);
  color: #fdba74;
  background: rgba(154, 52, 18, 0.22);
}
.news-tag--class-tuning {
  border-color: rgba(96, 165, 250, 0.5);
  color: #93c5fd;
  background: rgba(30, 64, 175, 0.25);
}
.news-tag--sims {
  border-color: rgba(232, 121, 249, 0.5);
  color: #f0abfc;
  background: rgba(112, 26, 117, 0.28);
}
.news-tag--interview {
  border-color: rgba(56, 189, 248, 0.45);
  color: #7dd3fc;
  background: rgba(3, 105, 161, 0.2);
}
.news-tag--datamining {
  border-color: rgba(167, 139, 250, 0.5);
  color: #ddd6fe;
  background: rgba(91, 33, 182, 0.18);
}
.news-tag--developer-notes {
  border-color: rgba(0, 174, 255, 0.5);
  color: #7dd3fc;
  background: rgba(0, 174, 255, 0.12);
}
.news-tag--weekly {
  border-color: rgba(129, 140, 248, 0.5);
  color: #c7d2fe;
  background: rgba(67, 56, 202, 0.18);
}
.news-tag--mythic-plus {
  border-color: rgba(52, 211, 153, 0.5);
  color: #6ee7b7;
  background: rgba(6, 78, 59, 0.28);
}
.news-tag--raid {
  border-color: rgba(248, 113, 113, 0.5);
  color: #fca5a5;
  background: rgba(127, 29, 29, 0.28);
}
.news-tag--delves {
  border-color: rgba(251, 191, 36, 0.45);
  color: #fcd34d;
  background: rgba(120, 53, 15, 0.25);
}
.news-tag--housing {
  border-color: rgba(45, 212, 191, 0.45);
  color: #5eead4;
  background: rgba(17, 94, 89, 0.28);
}
.news-tag--music {
  border-color: rgba(244, 114, 182, 0.45);
  color: #f9a8d4;
  background: rgba(131, 24, 67, 0.22);
}
.news-tag--class-review {
  border-color: rgba(167, 139, 250, 0.4);
  color: #e9d5ff;
  background: rgba(88, 28, 135, 0.2);
}
.news-tag--pvp {
  border-color: rgba(248, 113, 113, 0.4);
  color: #fecaca;
  background: rgba(153, 27, 27, 0.2);
}
.news-tag--blizzard {
  border-color: rgba(0, 174, 255, 0.45);
  color: #bae6fd;
  background: rgba(0, 174, 255, 0.1);
}
.news-tag--patch {
  border-color: rgba(148, 163, 184, 0.5);
  color: #e2e8f0;
  background: rgba(51, 65, 85, 0.35);
}
.news-tag--event {
  border-color: rgba(250, 204, 21, 0.45);
  color: #fde047;
  background: rgba(113, 63, 18, 0.25);
}
.news-tag--updated {
  border-color: rgba(161, 161, 170, 0.55);
  color: #d4d4d8;
  background: rgba(39, 39, 42, 0.7);
}
.news-item__when { font-size: 0.75rem; color: #71717a; }
.news-item__title {
  margin: 0 0 0.35rem;
  font-size: 1.05rem;
  font-weight: 650;
  line-height: 1.35;
}
.news-item__title a {
  color: #f4f4f5;
  text-decoration: none;
}
.news-item__title a:hover { color: #c4b5fd; }
.news-item__summary {
  margin: 0 0 0.5rem;
  font-size: 0.9rem;
  line-height: 1.55;
  color: #a1a1aa;
}
.news-empty {
  padding: 1.5rem 0.25rem;
  color: #a1a1aa;
  font-size: 0.9375rem;
  text-align: center;
}
/* —— Journal article layout —— */
.news-article-layout {
  display: grid;
  /* 2026-10-30 news-tags : sommaire inline dans l'article (façon Wowhead) → plus de colonne latérale ;
     largeur de lecture inchangée (80rem − marges − ancienne colonne 15rem + 1.75rem) */
  grid-template-columns: minmax(0, 1fr);
  /* 2026-10-31 news-width : carte = largeur du filet d'en-tête (container du site, 96rem − marges) ;
     ancien plafond 60.25rem. Mobile inchangé (déjà pleine largeur). */
  max-width: none;
  margin: 0 auto;
  gap: 1.5rem 1.75rem;
  align-items: start;
  overflow: visible;
  position: relative;
}
.news-page--article > .news-back:not(.news-back--bottom) {
  margin-left: 0;
}
.news-article-main {
  min-width: 0;
  background: #0e0e10;
  border: 1px solid #1a1a1e;
  padding: 1.35rem 1.5rem 1.75rem;
  /* Tables may break out wider than the cover image — do not clip them */
  overflow: visible;
  text-align: left;
}
.news-article-cover {
  /* 2026-10-28 : centrée quand plafonnée à sa largeur native (style max-width, jamais agrandie) */
  margin: 0 auto 1.35rem;
  border: 1px solid #3f3f46;
  background: #09090b;
  overflow: hidden;
  width: 100%;
}
.news-article-cover img {
  display: block;
  width: 100%;
  /* 2026-10-31 news-width : hauteur qui suit la largeur de la carte (24rem jusqu'à 1280 px, 34rem max)
     pour ne pas rogner davantage la bannière quand la carte s'élargit */
  max-height: clamp(24rem, 30vw, 34rem);
  object-fit: cover;
}
.news-article-kicker {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.45rem 0.65rem;
  margin-bottom: 0.55rem;
}
.news-article-header {
  margin: 0;
  padding: 0;
}
.news-article-title {
  font-size: clamp(1.45rem, 2.4vw, 1.85rem);
  font-weight: 750;
  line-height: 1.22;
  letter-spacing: -0.02em;
  color: #fafafa;
  margin: 0 0 0.65rem;
  max-width: none;
}
.news-article-deck {
  /* Match body prose size (not the smaller pre-bump 1.02rem) */
  font-size: 1.1rem;
  line-height: 1.55;
  color: #a1a1aa;
  margin: 0;
  padding: 0;
  border: 0;
  /* Same full column width as .news-article-title (not a narrower measure) */
  max-width: none;
}
/* Full-width rule: matches cover/image column width (title → image separator) */
.news-article-rule {
  display: block;
  width: 100%;
  height: 0;
  margin: 1.15rem 0 1.35rem;
  padding: 0;
  border: 0;
  border-top: 1px solid #3f3f46;
  background: transparent;
}
.news-article-body {
  /* Mobile/tablet base; desktop bumped in min-width:961px below */
  font-size: 1.1rem;
  line-height: 1.8;
  text-align: left;
  color: #d4d4d8;
  font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
}
/* Desktop-only: larger body/deck for comfortable reading (mobile stays 1.1rem) */
@media (min-width: 961px) {
  .news-article-body {
    font-size: 1.25rem;
    line-height: 1.78;
  }
  .news-article-deck {
    font-size: 1.25rem;
    line-height: 1.6;
  }
  .news-article-body h2.news-h2,
  .news-article-body h2 {
    font-size: 1.42rem;
  }
  .news-article-body h3.news-h3,
  .news-article-body h3,
  .news-article-body .news-subhead {
    font-size: 1.2rem;
  }
  .news-article-body .news-center strong,
  .news-article-body p.news-center strong {
    font-size: 1.18rem;
  }
}
.news-article-body p {
  margin: 0 0 1.15rem;
  max-width: none;
}
/* Wowhead [div align=center] / [center] */
.news-article-body .news-center {
  text-align: center;
  max-width: none;
  margin: 0.35rem 0 0.85rem;
}
.news-article-body .news-center strong,
.news-article-body p.news-center strong {
  display: inline-block;
  font-size: 1.06rem;
  font-weight: 750;
  color: #fde68a;
  margin: 0.15rem 0;
}
.news-article-body p.news-center {
  text-align: center;
}
.news-article-body a:not(.news-spell):not(.news-wh-item):not(.news-npc):not(.news-entity):not(.news-cta):not(.news-pet-card) { color: #c4b5fd; }
.news-article-body a:not(.news-spell):not(.news-wh-item):not(.news-npc):not(.news-entity):not(.news-cta):not(.news-pet-card):hover { color: #ede9fe; }
/* Wowhead [cta-button] — primary outbound links (sheets, guides) */
.news-article-body .news-cta-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.65rem 0.75rem;
  justify-content: center;
  align-items: stretch;
  margin: 0.35rem 0 1.25rem;
}
.news-article-body .news-cta {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
  padding: 0.55rem 1.05rem;
  border: 1px solid #a16207;
  border-radius: 0;
  background: #1c1917;
  color: #fde68a !important;
  font-weight: 700;
  text-decoration: none;
  line-height: 1.3;
  text-align: center;
}
.news-article-body .news-cta--strong {
  border-width: 2px;
  border-color: #ca8a04;
}
.news-article-body .news-cta:hover {
  background: #292524;
  color: #fef3c7 !important;
}
.news-article-body .news-cta__spec {
  display: block;
  width: 16px;
  height: 16px;
  flex: 0 0 16px;
  margin: 0;
  padding: 0;
  border: 0;
  background: transparent;
  object-fit: cover;
}
/* Block figures only — never force block layout on spell/item/achievement chip icons.
 * Body screenshots stay below full column width so text between images stays readable
 * (Wowhead uses width=800 solo / width=300 side-by-side — we mirror that). */
.news-article-body img:not(.news-spell__icon):not(.news-wh-item__icon):not(.news-entity__icon):not(.news-hero-symbol):not(.news-cta__spec):not(.news-pet-card__portrait):not(.news-decor-tip__ico):not(.news-bluetweet__avatar),
.news-article-body .news-figure img {
  display: block;
  width: auto;
  max-width: 100%;
  height: auto;
  border: 1px solid #3f3f46;
  margin: 0.35rem auto 1.15rem;
  background: #09090b;
}
.news-article-body .news-figure {
  margin: 0 auto 1.15rem;
  width: auto;
  max-width: min(100%, 40rem);
}
.news-article-body .news-figure--cover {
  margin: 0 0 1.5rem;
  width: 100%;
  max-width: 100%;
}
.news-article-body .news-figure--cover img {
  width: 100%;
  max-width: 100%;
  max-height: 24rem;
  object-fit: cover;
  margin: 0;
}
.news-article-body .news-figure img {
  display: block;
  width: auto;
  max-width: 100%;
  height: auto;
  margin: 0 auto;
  border: 1px solid #3f3f46;
  background: #09090b;
}
/* Honor BB [screenshot width=N] / [img width=N] when present */
.news-article-body .news-figure img[width] {
  width: auto;
  max-width: min(100%, 40rem);
}
.news-article-body .news-figure img[width]:is([width="300"], [width="280"], [width="250"], [width="240"], [width="200"]) {
  max-width: min(100%, 18.75rem);
}
/* Side-by-side: consecutive screenshots in .news-center or .news-figure-grid (Wowhead) */
.news-article-body .news-center:has(> .news-figure ~ .news-figure),
.news-article-body .news-figure-grid {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  align-items: flex-start;
  gap: 0.65rem 0.75rem;
  margin: 0.5rem auto 1.15rem;
  max-width: 100%;
}
.news-article-body .news-center:has(> .news-figure ~ .news-figure) > .news-figure,
.news-article-body .news-figure-grid > .news-figure {
  flex: 1 1 14rem;
  width: auto;
  /* 2026-10-30 news-tags : Wowhead affiche les paires à 400 px (width=400) — 300 px rendait les
   * captures plus petites que la source ; 25rem = 400 px, images pleine résolution (nettes). */
  max-width: min(100%, 25rem);
  margin: 0;
}
.news-article-body .news-figure-grid > .news-figure:has(img:is([width="300"], [width="280"], [width="250"], [width="240"], [width="200"])) {
  max-width: min(100%, 18.75rem);
}
.news-article-body .news-center:has(> .news-figure ~ .news-figure) > .news-figure img,
.news-article-body .news-figure-grid > .news-figure img {
  width: 100%;
  max-width: 100%;
  margin: 0;
}
/* Inline/body images also constrained — never full mural width */
.news-article-body > .news-figure,
.news-article-body > p > img {
  max-width: min(100%, 40rem);
}
.news-article-body > p > img {
  margin-left: auto;
  margin-right: auto;
}
/*
 * Blizzard blog HTML uses Bootstrap accordion classes (collapse).
 * Tailwind CDN defines .collapse { visibility: collapse } which hides most of the body.
 * Always show accordion bodies; enhanceNewsHtml also rewrites these classes.
 */
.news-article-body .collapse,
.news-article-body .panel-collapse,
.news-article-body .news-accordion-body,
.news-article-body .news-accordion__body {
  visibility: visible !important;
  display: block !important;
  height: auto !important;
  max-height: none !important;
  overflow: visible !important;
}
.news-article-body .news-accordion,
.news-article-body .news-accordion__panel,
.news-article-body .panel-group,
.news-article-body .panel {
  margin: 0 0 1.25rem;
}
.news-article-body .news-accordion__body,
.news-article-body .panel-body {
  margin: 0.35rem 0 1rem;
}
.news-article-body aside.center-block,
.news-article-body aside.news-center,
.news-article-body .center-block {
  display: block;
  text-align: center;
  margin: 0.75rem 0 1.25rem;
}
.news-article-body .image img,
.news-article-body aside img {
  display: block;
  max-width: 100%;
  height: auto;
  margin: 0.35rem auto 1rem;
  border: 1px solid #3f3f46;
}

.news-article-body sup {
  font-size: 0.72em;
  line-height: 0;
  position: relative;
  top: -0.35em;
  font-weight: 700;
}

/* Class / spec color chips (official Blizzard class colors) */
.news-class {
  font-weight: 700;
  white-space: nowrap;
}
.news-class--warrior { color: #C69B6D; }
.news-class--paladin { color: #F48CBA; }
.news-class--hunter { color: #AAD372; }
.news-class--rogue { color: #FFF468; }
.news-class--priest { color: #FFFFFF; text-shadow: 0 0 1px rgba(0,0,0,0.6); }
.news-class--death-knight { color: #C41E3A; }
.news-class--shaman { color: #0070DD; }
.news-class--mage { color: #3FC7EB; }
.news-class--warlock { color: #8788EE; }
.news-class--monk { color: #00FF98; }
.news-class--druid { color: #FF7C0A; }
.news-class--demon-hunter { color: #A330C9; }
.news-class--evoker { color: #33937F; }

/* Dungeon tuning structure */
.news-article-body h2.news-h2--dungeon {
  color: #fde68a;
  border-top: 1px solid #52525b;
  margin-top: 2.1rem;
  padding-top: 1rem;
  font-size: 1.22rem;
  max-width: none;
  width: 100%;
}
.news-article-body h3.news-h3--boss {
  color: #e9d5ff;
  font-size: 1.02rem;
  margin: 1.25rem 0 0.4rem;
  padding-left: 0.55rem;
  border-left: 3px solid #7c3aed;
}
.news-boss-block {
  list-style: none;
  margin: 0.65rem 0 0.85rem;
  padding: 0.65rem 0.75rem;
  border: 1px solid #27272a;
  background: #0c0c0e;
  max-width: none;
}
.news-boss-name {
  font-weight: 750;
  color: #ddd6fe;
  margin: 0 0 0.4rem;
  font-size: 0.98rem;
}
.news-boss-block p {
  margin: 0.25rem 0 0.35rem;
  max-width: none;
}
.news-boss-block ul,
.news-boss-block .news-list-block {
  margin: 0.35rem 0 0.25rem;
  max-width: none;
}
.news-article-body h2.news-h2,
.news-article-body h2 {
  color: #fafafa;
  font-weight: 750;
  font-size: 1.28rem;
  line-height: 1.3;
  letter-spacing: -0.015em;
  margin: 2rem 0 0.75rem;
  padding: 0.85rem 0 0;
  /* Delimiter (border-top) spans full article main column — not capped to prose width */
  border-top: 1px solid #3f3f46;
  max-width: none;
  width: 100%;
  box-sizing: border-box;
  scroll-margin-top: 5rem;
}
.news-article-body h3.news-h3,
.news-article-body h3,
.news-article-body .news-subhead {
  color: #e4e4e7;
  font-weight: 700;
  font-size: 1.08rem;
  line-height: 1.35;
  margin: 1.55rem 0 0.55rem;
  max-width: none;
  scroll-margin-top: 5rem;
  text-align: left;
}
/* Full class name (Death Knight, Druide…) — strong delimiter between classes */
.news-article-body h3.news-h3--class-root {
  margin: 2.4rem 0 0.65rem;
  padding: 1rem 0 0.35rem;
  border-top: 1px solid #3f3f46;
  font-size: 1.22rem;
  font-weight: 750;
  letter-spacing: 0.02em;
  text-align: left;
  max-width: none;
  scroll-margin-top: 5rem;
}
.news-article-body h3.news-h3--class-root .news-class {
  font-weight: 750;
  font-size: 1.18rem;
}
/* Spec under a class (Blood, Balance…) — indented, lighter */
.news-article-body h3.news-h3--spec {
  margin: 1.15rem 0 0.4rem;
  padding: 0.15rem 0 0.15rem 0.65rem;
  border-left: 3px solid #52525b;
  border-top: 0;
  font-size: 1.02rem;
  font-weight: 650;
  text-align: left;
  max-width: none;
  scroll-margin-top: 5rem;
  color: #e4e4e7;
}
.news-article-body h3.news-h3--spec .news-class {
  font-weight: 650;
}
/* Legacy class header (before root/spec split) */
.news-article-body h3.news-h3--class:not(.news-h3--class-root) {
  margin: 1.75rem 0 0.45rem;
  font-size: 1.12rem;
  font-weight: 750;
  text-align: left;
  max-width: none;
}
/* Image / delve captions — muted, never yellow */
.news-article-body p.news-caption {
  text-align: left;
  color: #a1a1aa;
  font-weight: 600;
  font-size: 0.95rem;
  margin: 0.15rem 0 0.85rem;
  max-width: none;
}
/* Hero-talent / short labels — normal body weight, not yellow */
.news-article-body p.news-inline-label {
  text-align: left;
  color: #d4d4d8;
  font-weight: 600;
  font-size: 0.98rem;
  margin: 0.85rem 0 0.35rem;
  max-width: none;
}
/* Kill legacy yellow subheads if any remain in store */
.news-article-body p.news-subhead {
  text-align: left;
  color: #a1a1aa !important;
  font-weight: 600;
  font-size: 0.95rem;
}
/* Blizzard blog_header banners (Discord promo etc.) — not full-column murals */
.news-article-body .news-figure img[src*="blog_header"],
.news-article-body img[src*="blog_header"] {
  width: auto !important;
  max-width: min(100%, 28rem) !important;
  max-height: 7.5rem !important;
  height: auto !important;
  object-fit: contain;
  margin-left: 0;
  margin-right: auto;
}
.news-article-body .news-figure + h2,
.news-article-body p:first-of-type + h2 {
  margin-top: 1.5rem;
}
.news-article-body h2:first-child {
  border-top: 0;
  padding-top: 0;
  margin-top: 0.25rem;
}
/* 2026-10-30 news-tags : repère carré accent #ff8000 devant les titres de section (identité guez.io, angles droits) */
.news-article-body h2.news-h2:not(.news-h2--dungeon)::before {
  content: "";
  display: inline-block;
  width: 0.3em;
  height: 0.9em;
  margin-right: 0.5em;
  vertical-align: -0.08em;
  background: #ff8000;
}
.news-article-body ul,
.news-article-body ol,
.news-article-body .news-list-block {
  margin: 0 0 1.2rem;
  padding-left: 1.35rem;
  max-width: none;
  /* Tailwind Preflight sets list-style:none — restore Wowhead-style bullets */
  list-style-position: outside;
}
.news-article-body ul,
.news-article-body ul.news-list-block {
  list-style-type: disc;
}
.news-article-body ol,
.news-article-body ol.news-list-block {
  list-style-type: decimal;
}
.news-article-body li {
  margin-bottom: 0.45rem;
  line-height: 1.6;
  display: list-item;
  list-style: inherit;
}
/* Reward / vendor tables — stay in the article column (no TOC overlap).
   Wide tables scroll horizontally inside the wrap instead of painting over the layout. */
.news-table-wrap {
  margin: 1.25rem 0 1.75rem;
  width: 100%;
  max-width: 100%;
  overflow-x: auto;
  overflow-y: visible;
  -webkit-overflow-scrolling: touch;
  border: 1px solid #1a1a1e;
  border-radius: 0.35rem;
  background: #09090b;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.03);
  position: relative;
  z-index: 1;
}
.news-article-body .news-table-wrap {
  width: 100%;
  max-width: 100%;
  margin-right: 0;
}
.news-table {
  width: 100%;
  min-width: 32rem;
  border-collapse: collapse;
  /* auto: columns follow content so long Type/Cost cells stay readable */
  table-layout: auto;
  font-size: 0.92rem;
  line-height: 1.5;
}
.news-table th,
.news-table td {
  padding: 0.7rem 0.9rem;
  border-bottom: 1px solid #1a1a1e;
  border-right: 1px solid #1a1a1e;
  text-align: left;
  vertical-align: top;
  white-space: normal !important;
  overflow: visible;
  overflow-wrap: break-word;
  word-break: break-word;
  hyphens: auto;
  max-width: 18rem;
}
.news-table th:last-child,
.news-table td:last-child { border-right: 0; }
.news-table tr:last-child td { border-bottom: 0; }
/* Col 1 = Item / Nom */
.news-table th:first-child,
.news-table td:first-child {
  width: 28%;
  min-width: 8rem;
  max-width: 14rem;
  white-space: normal !important;
}
.news-table td:first-child {
  color: #f4f4f5;
  font-weight: 600;
  line-height: 1.45;
}
/* Col 2 = Type / description */
.news-table th:nth-child(2),
.news-table td:nth-child(2) {
  width: 36%;
  min-width: 8rem;
  max-width: 20rem;
  white-space: normal !important;
  text-align: left;
  font-variant-numeric: tabular-nums;
}
/* Last col = Cost / renown — often the longest text */
.news-table th:last-child:not(:first-child),
.news-table td:last-child:not(:first-child) {
  width: 36%;
  min-width: 9rem;
  max-width: 22rem;
  white-space: normal !important;
  overflow: visible !important;
  text-overflow: clip !important;
}
/* 2-col tables */
.news-table th:nth-child(2):last-child,
.news-table td:nth-child(2):last-child {
  width: auto;
  max-width: 28rem;
  text-align: left;
  white-space: normal !important;
}
/* Blizzard blog cells wrap every value in <p> — kill prose margins inside cells */
.news-table th p,
.news-table td p {
  margin: 0 0 0.35rem !important;
  max-width: none !important;
  padding: 0 !important;
  line-height: 1.45;
}
.news-table th p:last-child,
.news-table td p:last-child {
  margin-bottom: 0 !important;
}
.news-table th br,
.news-table td br {
  display: block;
  content: '';
  margin-top: 0.2rem;
}
/* Chips stay inside their cell */
.news-table .news-wh-item,
.news-table .news-spell,
.news-table .news-npc,
.news-table .news-entity {
  display: inline-flex !important;
  align-items: flex-start;
  flex-wrap: wrap;
  max-width: 100% !important;
  white-space: normal !important;
  vertical-align: baseline;
  box-sizing: border-box;
}
.news-table .news-wh-item__name,
.news-table .news-spell__name,
.news-table .news-entity__name {
  overflow: visible !important;
  text-overflow: clip !important;
  white-space: normal !important;
  overflow-wrap: break-word;
  word-break: break-word;
  max-width: 100% !important;
  min-width: 0;
}
.news-table th {
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: #a1a1aa;
  background: rgba(39, 39, 42, 0.75);
  white-space: normal !important;
  line-height: 1.3;
  hyphens: auto;
  padding-top: 0.7rem;
  padding-bottom: 0.7rem;
}
.news-table td {
  color: #e4e4e7;
  font-variant-numeric: tabular-nums;
}
.news-table tbody tr:hover td {
  background: rgba(39, 39, 42, 0.35);
}
.news-table td em {
  display: block;
  margin-top: 0.2rem;
  font-size: 0.84rem;
  color: #a1a1aa;
  font-style: normal;
  line-height: 1.4;
}
.news-table a {
  white-space: normal !important;
  overflow-wrap: break-word;
  word-break: break-word;
}
.news-table--grid {
  min-width: 36rem;
  table-layout: auto;
}
.news-table--grid th,
.news-table--grid td {
  max-width: none;
  width: auto;
  min-width: 0;
}
.news-table--grid th:first-child,
.news-table--grid td:first-child,
.news-table--grid th:nth-child(2),
.news-table--grid td:nth-child(2),
.news-table--grid th:last-child:not(:first-child),
.news-table--grid td:last-child:not(:first-child) {
  width: auto;
  max-width: none;
}
.news-table--grid th:nth-child(n+2),
.news-table--grid td:nth-child(n+2) {
  text-align: center;
}
.news-table--grid th:last-child,
.news-table--grid td:last-child {
  text-align: left;
}
.news-pct--up { color: #4ade80; font-weight: 650; }
.news-pct--down { color: #f87171; font-weight: 650; }
.news-pct--mid { color: #fbbf24; font-weight: 650; }
.news-spoiler {
  background: #18181b;
  border: 1px solid #3f3f46;
  border-radius: 0.45rem;
  padding: 0.35rem 0.55rem;
}
.news-spoiler > summary {
  cursor: pointer;
  color: #a1a1aa;
  font-size: 0.82rem;
  font-weight: 650;
  letter-spacing: 0.02em;
  text-transform: uppercase;
  list-style: none;
}
.news-spoiler > summary::-webkit-details-marker { display: none; }
.news-spoiler > summary::after {
  content: " +";
  color: #71717a;
  font-weight: 700;
}
.news-spoiler[open] > summary::after { content: " −"; }
.news-spoiler__body {
  margin-top: 0.4rem;
  color: #d4d4d8;
  font-size: 0.92rem;
  line-height: 1.45;
  font-weight: 400;
  text-transform: none;
  letter-spacing: 0;
}
/* Wowhead [toggler] — dungeon journal / collapsed boss blocks */
.news-toggler {
  margin: 1rem 0 1.25rem;
  background: #141416;
  border: 1px solid #3f3f46;
  border-radius: 0.5rem;
  padding: 0.45rem 0.7rem 0.55rem;
}
.news-toggler > summary {
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 0.45rem;
  color: #e4e4e7;
  font-size: 0.95rem;
  font-weight: 700;
  list-style: none;
}
.news-toggler > summary::-webkit-details-marker { display: none; }
.news-toggler > summary::after {
  content: " +";
  margin-left: auto;
  color: #a78bfa;
  font-weight: 700;
}
.news-toggler[open] > summary::after { content: " −"; }
.news-toggler__icon {
  width: 18px;
  height: 18px;
  border-radius: 0.2rem;
  flex-shrink: 0;
}
.news-toggler__body {
  margin-top: 0.65rem;
  padding-top: 0.55rem;
  border-top: 1px solid #27272a;
}
/* Wowhead [box-highlight] — narrow cards side-by-side (markup-grid style) */
.news-box-highlight-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  justify-content: center;
  align-items: stretch;
  margin: 1rem 0 1.25rem;
}
.news-box-highlight {
  display: flex;
  flex-direction: column;
  flex: 0 1 275px;
  width: 275px;
  max-width: 100%;
  margin: 0;
  background: #202020;
  border: 2px solid #303030;
  border-radius: 5px;
  padding: 0;
  overflow: hidden;
  box-sizing: border-box;
}
.news-box-highlight__heading,
.news-box-highlight > .news-box-highlight__title {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 5px;
  margin: 0;
  padding: 10px;
  background: rgba(255, 255, 255, 0.05);
  color: #fff;
  font-size: 1rem;
  font-weight: 700;
  text-align: center;
  border-bottom: 2px solid #a78bfa;
}
.news-box-highlight__title {
  color: #fff;
  font-size: 1rem;
  font-weight: 700;
  margin: 0;
}
.news-box-highlight[data-color="rogue"] .news-box-highlight__heading,
.news-box-highlight[data-color="rogue"] > .news-box-highlight__title,
.news-box-highlight[data-color="c4"] .news-box-highlight__heading,
.news-box-highlight[data-color="c4"] > .news-box-highlight__title { border-bottom-color: #fff468; }
.news-box-highlight[data-color="mage"] .news-box-highlight__heading,
.news-box-highlight[data-color="mage"] > .news-box-highlight__title,
.news-box-highlight[data-color="c8"] .news-box-highlight__heading,
.news-box-highlight[data-color="c8"] > .news-box-highlight__title { border-bottom-color: #3fc7eb; }
.news-box-highlight[data-color="hunter"] .news-box-highlight__heading,
.news-box-highlight[data-color="hunter"] > .news-box-highlight__title { border-bottom-color: #aad372; }
.news-box-highlight[data-color="warrior"] .news-box-highlight__heading,
.news-box-highlight[data-color="warrior"] > .news-box-highlight__title { border-bottom-color: #c69b6d; }
.news-box-highlight[data-color="priest"] .news-box-highlight__heading,
.news-box-highlight[data-color="priest"] > .news-box-highlight__title { border-bottom-color: #fff; }
.news-box-highlight[data-color="warlock"] .news-box-highlight__heading,
.news-box-highlight[data-color="warlock"] > .news-box-highlight__title { border-bottom-color: #9382c9; }
.news-box-highlight[data-color="druid"] .news-box-highlight__heading,
.news-box-highlight[data-color="druid"] > .news-box-highlight__title { border-bottom-color: #ff7c0a; }
.news-box-highlight[data-color="paladin"] .news-box-highlight__heading,
.news-box-highlight[data-color="paladin"] > .news-box-highlight__title { border-bottom-color: #f48cba; }
.news-box-highlight[data-color="shaman"] .news-box-highlight__heading,
.news-box-highlight[data-color="shaman"] > .news-box-highlight__title { border-bottom-color: #0070dd; }
.news-box-highlight[data-color="deathknight"] .news-box-highlight__heading,
.news-box-highlight[data-color="deathknight"] > .news-box-highlight__title,
.news-box-highlight[data-color="death-knight"] .news-box-highlight__heading,
.news-box-highlight[data-color="death-knight"] > .news-box-highlight__title { border-bottom-color: #c41e3a; }
.news-box-highlight[data-color="monk"] .news-box-highlight__heading,
.news-box-highlight[data-color="monk"] > .news-box-highlight__title { border-bottom-color: #00ff98; }
.news-box-highlight[data-color="demonhunter"] .news-box-highlight__heading,
.news-box-highlight[data-color="demonhunter"] > .news-box-highlight__title,
.news-box-highlight[data-color="demon-hunter"] .news-box-highlight__heading,
.news-box-highlight[data-color="demon-hunter"] > .news-box-highlight__title { border-bottom-color: #a330c9; }
.news-box-highlight[data-color="evoker"] .news-box-highlight__heading,
.news-box-highlight[data-color="evoker"] > .news-box-highlight__title { border-bottom-color: #33937f; }
.news-box-highlight__body {
  flex: 1 1 auto;
  padding: 1.15rem 1.25rem 1.25rem;
  color: #bbbbbb;
  font-size: 0.95rem;
  line-height: 1.45;
}
.news-box-highlight__body > :first-child { margin-top: 0; }
.news-box-highlight__body > :last-child { margin-bottom: 0; }
.news-box-highlight__body .news-figure,
.news-box-highlight__body img {
  display: block;
  max-width: 100%;
  width: auto;
  height: auto;
  margin: 0 auto 0.75rem;
}
.news-box-highlight__body ul,
.news-box-highlight__body .news-list-block {
  margin: 0.35rem 0 0;
  padding-left: 1.15rem;
  list-style-type: disc;
  list-style-position: outside;
}
.news-box-highlight__body li {
  margin: 0.25rem 0;
  display: list-item;
  list-style: inherit;
}
@media (max-width: 640px) {
  .news-box-highlight {
    flex-basis: 100%;
    width: 100%;
  }
}
.news-tabs {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}
.news-tab {
  background: #18181b;
  border: 1px solid #3f3f46;
  border-radius: 0;
  padding: 0.3rem 0.55rem 0.4rem;
}
.news-tab > summary {
  cursor: pointer;
  color: #ff8000;
  font-size: 0.84rem;
  font-weight: 650;
  list-style: none;
}
.news-tab > summary::-webkit-details-marker { display: none; }
.news-tab > summary::after {
  content: " +";
  color: #71717a;
  font-weight: 700;
}
.news-tab[open] > summary::after { content: " −"; }
.news-tab__body {
  margin-top: 0.45rem;
  color: #d4d4d8;
  font-size: 0.92rem;
  line-height: 1.45;
}
.news-tab__body ul {
  margin: 0.35rem 0 0.55rem 1.1rem;
  padding: 0;
}
/* #146 dungeon journal — horizontal tabs, guez.io charter */
.news-dj {
  margin: 1.1rem 0 1.6rem;
  border: 1px solid #3f3f46;
  background: #0c0c0e;
  border-radius: 0;
}
.news-dj__bossbar {
  display: flex;
  flex-wrap: wrap;
  gap: 0;
  border-bottom: 1px solid #3f3f46;
  background: #141416;
}
.news-dj__tab {
  appearance: none;
  border: 0;
  border-right: 1px solid #3f3f46;
  border-radius: 0;
  background: transparent;
  color: #a1a1aa;
  font: 650 15px/1.25 Rubik, ui-sans-serif, system-ui, sans-serif;
  padding: 0.7rem 0.85rem;
  cursor: pointer;
  user-select: none;
}
.news-dj__tab:hover { color: #e4e4e7; }
.news-dj__tab.is-active {
  color: #fafafa;
  background: #18181b;
  box-shadow: inset 0 -2px 0 #ff8000;
}
.news-dj__stage { padding: 0.85rem 0.9rem 1rem; }
.news-dj__head {
  display: flex;
  align-items: flex-start;
  gap: 0.75rem;
  margin: 0 0 0.85rem;
}
.news-dj__icon {
  width: 64px;
  height: 64px;
  object-fit: cover;
  border: 1px solid #3f3f46;
  background: #09090b;
  flex: 0 0 auto;
}
.news-dj__name {
  margin: 0 0 0.35rem;
  color: #fafafa;
  font-size: 20px;
  font-weight: 750;
  line-height: 1.25;
}
.news-dj__blurb {
  margin: 0;
  color: #a1a1aa;
  font-size: 16px;
  line-height: 1.55;
  max-width: 52rem;
}
.news-dj__subbar {
  display: flex;
  flex-wrap: wrap;
  gap: 0;
  margin: 0 0 0.75rem;
  border-bottom: 1px solid #27272a;
}
.news-dj__subtab {
  appearance: none;
  border: 0;
  border-radius: 0;
  background: transparent;
  color: #a1a1aa;
  font: 650 15px/1.25 Rubik, ui-sans-serif, system-ui, sans-serif;
  padding: 0.55rem 0.85rem;
  cursor: pointer;
  user-select: none;
}
.news-dj__subtab:hover { color: #e4e4e7; }
.news-dj__subtab.is-active {
  color: #fafafa;
  background: #18181b;
  box-shadow: inset 0 -2px 0 #ff8000;
}
.news-dj__subpanel {
  color: #d4d4d8;
  font-size: 16px;
  line-height: 1.55;
}
.news-dj__subpanel.is-hidden,
.news-dj__boss.is-hidden { display: none !important; }
.news-dj .news-loot-diff {
  margin: 0 0 0.55rem;
  color: #e4e4e7;
  font-size: 16px;
  font-weight: 700;
}
.news-dj .news-list-block li,
.news-dj__subpanel li {
  margin-bottom: 0.6em;
  line-height: 1.55;
}
.news-dj .news-wh-item,
.news-dj .news-wh-item__name {
  font-size: 16px;
}
.news-loot-cols {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.35rem 1.25rem;
  align-items: start;
}
.news-loot-cols--1 { grid-template-columns: minmax(0, 1fr); }
.news-loot-col ul,
.news-loot-cols .news-list-block {
  margin: 0;
  padding-left: 1.1rem;
}
@media (max-width: 720px) {
  .news-loot-cols { grid-template-columns: minmax(0, 1fr); }
  .news-dj__tab { flex: 1 1 auto; }
}
.news-dj__phase {
  margin: 0.85rem 0 0.4rem;
  color: #fafafa;
  font-size: 17px;
  font-weight: 700;
  line-height: 1.3;
}
.news-dj .bossicons { display: none; }
.news-entity--decor,
.news-entity--mount {
  display: inline-flex;
  align-items: center;
  gap: 0.28rem;
  color: #fde68a;
  text-decoration: none;
  font-weight: 600;
}
.news-entity--decor:hover,
.news-entity--mount:hover { color: #fef3c7; text-decoration: underline; }
.news-entity--mount.news-entity--q4 { color: #ff8000; }
.news-entity--mount.news-entity--q3 { color: #a335ee; }
.news-entity--mount.news-entity--q2 { color: #0070dd; }
.news-entity--mount.news-entity--q1 { color: #1eff00; }
.news-pet-row {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.75rem;
  margin: 0.85rem auto 1.35rem;
}
.news-pet-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.4rem;
  width: 8.75rem;
  max-width: 46%;
  padding: 0.45rem 0.4rem 0.55rem;
  border: 1px solid #3f3f46;
  border-radius: 0.55rem;
  background: #18181b;
  color: #fafafa;
  font-style: normal;
  font-weight: 650;
  text-decoration: none;
  text-align: center;
}
.news-pet-card:hover {
  border-color: #a1a1aa;
  color: #fef3c7;
}
.news-article-body .news-pet-card__portrait {
  display: block;
  width: 100%;
  height: auto;
  aspect-ratio: 1;
  object-fit: cover;
  margin: 0;
  padding: 0;
  border: 0;
  border-radius: 0.4rem;
  background: #09090b;
}
.news-pet-card__name {
  font-size: 0.78rem;
  font-weight: 650;
  line-height: 1.25;
  color: #fde68a;
}
/* Housing OLD/NEW tooltip pairs (Wowhead border-image cards). */
.news-decor-compare {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.75rem 0.85rem;
  margin: 0 0 0.9rem;
  align-items: stretch;
}
@media (max-width: 720px) {
  .news-decor-compare { grid-template-columns: minmax(0, 1fr); }
}
.news-decor-tip {
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(5.5rem, 7.5rem);
  gap: 0.45rem 0.7rem;
  align-items: start;
  box-sizing: border-box;
  min-width: 0;
  padding: 0.55rem 0.65rem 1.2rem 0.6rem;
  border: 1px solid #4a3f28;
  background: #14120e;
  color: #e7e5e4;
  font-size: 13px;
  line-height: 1.35;
  container-type: inline-size;
}
.news-decor-tip--old { box-shadow: inset 3px 0 0 #7f1d1d; }
.news-decor-tip--new { box-shadow: inset 3px 0 0 #166534; }
.news-decor-tip:not(:has(.news-decor-tip__shot)) {
  grid-template-columns: minmax(0, 1fr);
}
.news-article-body .news-decor-tip p {
  margin: 0 0 0.28rem;
}
.news-article-body .news-decor-tip ul,
.news-article-body .news-decor-tip li {
  list-style: none;
  margin: 0;
  padding: 0;
  display: block;
}
.news-decor-tip__body { min-width: 0; grid-column: 1; grid-row: 1; }
.news-decor-tip__name {
  display: inline;
  font-size: 14px;
  font-weight: 700;
  line-height: 1.3;
  text-decoration: none;
}
.news-article-body a.news-decor-tip__name:hover { text-decoration: underline; }
.news-decor-tip__budget,
.news-decor-tip__cat {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.2rem 0.35rem;
}
.news-decor-tip__cats {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.12rem;
}
.news-decor-tip__stats li,
.news-decor-tip__vendors > li {
  margin: 0 0 0.12rem;
}
.news-decor-tip__vendors > li {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.08rem;
  margin: 0 0 0.4rem;
}
.news-decor-tip__vendor {
  display: block;
}
.news-decor-tip__k { color: #ffd100; font-weight: 650; }
.news-decor-tip__k::after { content: " : "; }
.news-decor-tip__v { color: #e7e5e4; }
.news-decor-tip__proper { color: #f5f5f4; }
.news-decor-tip__cost { padding: 0 0.18em; }
.news-decor-tip__cost--old {
  background: rgba(255, 69, 58, 0.42);
  text-decoration: line-through;
  text-decoration-color: #ffb4ae;
}
.news-decor-tip__cost--new { background: rgba(50, 215, 75, 0.36); }
.news-decor-tip__badge {
  position: absolute;
  right: 6px;
  bottom: 4px;
  font-size: 9px;
  line-height: 1;
  font-weight: 800;
  letter-spacing: 0.1em;
}
.news-decor-tip--old .news-decor-tip__badge { color: #fca5a5; }
.news-decor-tip--new .news-decor-tip__badge { color: #4ade80; }
.news-article-body img.news-decor-tip__ico {
  display: inline-block !important;
  width: 14px !important;
  height: 14px !important;
  max-width: 14px !important;
  max-height: 14px !important;
  margin: 0 !important;
  padding: 0 !important;
  border: 0 !important;
  background: transparent !important;
  vertical-align: -2px;
}
.news-article-body .news-decor-tip .news-decor-tip__shot {
  margin: 0 !important;
  width: 100%;
  max-width: 7.5rem !important;
  grid-column: 2;
  grid-row: 1;
}
.news-article-body .news-decor-tip .news-decor-tip__shot img {
  width: 100% !important;
  max-width: 100% !important;
  height: auto !important;
  margin: 0 !important;
  border: 1px solid #4a3f28 !important;
  background: #0c0b09;
}
@media (max-width: 420px) {
  .news-decor-tip { grid-template-columns: minmax(0, 1fr); }
  .news-article-body .news-decor-tip .news-decor-tip__shot {
    grid-column: 1;
    grid-row: 2;
    max-width: 9rem !important;
  }
}
.news-map {
  margin: 0 auto 1.25rem;
  max-width: 32rem;
}
.news-map__link { display: block; }
.news-map__stage {
  position: relative;
  display: block;
  overflow: hidden;
  border-radius: 0.55rem;
  border: 1px solid #3f3f46;
  background: #09090b;
}
.news-map__img {
  display: block;
  width: 100%;
  height: auto;
}
.news-map__pin {
  position: absolute;
  transform: translate(-50%, -100%);
  display: flex;
  flex-direction: column;
  align-items: center;
  pointer-events: none;
  z-index: 2;
}
.news-map__dot {
  width: 0.7rem;
  height: 0.7rem;
  border-radius: 999px;
  background: #ef4444;
  border: 2px solid #fff;
  box-shadow: 0 0 0 2px rgba(0,0,0,.45);
}
.news-map__label {
  margin-top: 0.15rem;
  padding: 0.05rem 0.35rem;
  border-radius: 0.25rem;
  background: rgba(9,9,11,.82);
  color: #fafafa;
  font-size: 0.72rem;
  font-weight: 700;
  white-space: nowrap;
}
.news-map__way {
  margin-top: 0.45rem;
  text-align: center;
  color: #a1a1aa;
}
.news-map__way code {
  font-size: 0.85rem;
  color: #e4e4e7;
}
@media (max-width: 960px) {
  .news-article-body .news-table-wrap {
    width: 100%;
    max-width: 100%;
    margin-right: 0;
  }
  .news-table {
    min-width: 28rem;
    table-layout: auto;
  }
}
@media (max-width: 720px) {
  .news-table {
    font-size: 0.86rem;
    min-width: 26rem;
  }
  .news-table th,
  .news-table td {
    padding: 0.55rem 0.7rem;
    max-width: 14rem;
  }
}
.news-loot-list {
  margin: 0 0 1.2rem;
  padding-left: 1.2rem;
  max-width: none;
  list-style-type: disc;
  list-style-position: outside;
}
.news-loot-list li {
  margin-bottom: 0.3rem;
  display: list-item;
  list-style: inherit;
}
.news-compact-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(7.5rem, 1fr));
  gap: 0.35rem 0.5rem;
  margin: 0 0 1.2rem;
  max-width: none;
}
.news-compact-grid__cell {
  padding: 0.4rem 0.5rem;
  border: 1px solid #27272a;
  background: #09090b;
  font-size: 0.85rem;
  color: #e4e4e7;
}
/* Wowhead layout-only [table]: tooltips side-by-side / 2×2 (not a bordered data table) */
.news-item-showcase {
  display: flex;
  flex-wrap: wrap;
  gap: 0.85rem 1.25rem;
  justify-content: center;
  align-items: flex-start;
  margin: 0.35rem 0 1rem;
}
.news-item-showcase__item {
  display: flex;
  align-items: flex-start;
  max-width: 22rem;
}
.news-item-showcase__item .news-tooltip-host,
.news-item-showcase__item .wowhead-tooltip-inline {
  margin: 0;
}
.news-item-showcase__item .news-wh-item,
.news-item-showcase__item .news-spell,
.news-item-showcase__item .news-entity {
  font-size: 0.95rem;
}
.news-center > .news-item-showcase {
  margin-left: auto;
  margin-right: auto;
}
/* [item=ID tooltip] → inline Wowhead cards (power.js replaceWithTooltip) */
.news-tooltip-host,
.news-article-body .wowhead-tooltip-inline {
  display: inline-block;
  vertical-align: top;
  margin: 0.35rem 0.55rem 0.55rem;
  max-width: 100%;
}
.news-center:has(.news-tooltip-host),
.news-center:has(.wowhead-tooltip-inline),
.news-caption:has(.news-tooltip-host),
.news-caption:has(.wowhead-tooltip-inline) {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  align-items: flex-start;
  gap: 0.65rem 0.85rem;
}
.news-center .news-tooltip-host,
.news-center .wowhead-tooltip-inline,
.news-caption .news-tooltip-host,
.news-caption .wowhead-tooltip-inline {
  margin: 0.15rem;
}
.news-article-body .wowhead-tooltip-inline > .wowhead-tooltip {
  position: relative !important;
  visibility: visible !important;
  opacity: 1 !important;
  display: inline-block !important;
  /* In-flow card, not a floating tooltip: undo the hover-tooltip z-index
     (2147483647 below) so fixed UI (ticker, scroll button, menus) stays above. */
  z-index: 0 !important;
  /* Do not set margin:0 — icons are position:absolute;left:-44px and need
     margin-left:44px (universal.css .wowhead-tooltip-inline-icon) or they
     overlap the neighboring card. */
  margin-top: 0;
  margin-right: 0;
  margin-bottom: 0;
}
.news-article-body .wowhead-tooltip-inline-icon > .wowhead-tooltip {
  margin-left: 44px !important;
}
.news-article-body .wowhead-tooltip-inline .whtt-tooltip-icon {
  position: absolute;
  left: -44px;
  top: -1px;
  width: 44px;
  height: 44px;
  z-index: 2;
  pointer-events: none;
}
/* Inline tooltip glyphs (decor budget / XP / category) keep their text height —
   never the block-figure treatment of article images. */
.news-article-body .wowhead-tooltip img {
  border: 0 !important;
  margin-top: 0 !important;
  margin-bottom: 0 !important;
  background: transparent !important;
}
/* Decor card thumbnail (rebuilt by news-wowhead.js, Wowhead layout: stats | 180px) */
.news-article-body .news-decor-card {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 1em;
}
.news-article-body .news-decor-card > :first-child {
  flex: 9999 1 14em;
  min-width: 0;
  max-width: 14em !important; /* power.js sets 25em: keep two cards per row like Wowhead */
}
@media (max-width: 520px) {
  .news-article-body .news-decor-card > :first-child { max-width: none !important; }
}
.news-article-body .news-decor-thumb {
  display: flex;
  flex: 1 0 auto;
  align-self: stretch;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.5em;
  text-decoration: none !important;
}
.news-article-body .wowhead-tooltip .news-decor-thumb img {
  display: block !important;
  width: 180px !important;
  height: 180px !important;
  max-width: 100% !important;
  object-fit: contain;
  margin: auto !important;
}
.news-article-body .news-decor-thumb__cta {
  display: block;
  width: 100%;
  padding: 0.3em 0.6em;
  border: 1px solid #ff8000;
  color: #ff8000;
  font-weight: 700;
  font-size: 0.85em;
  text-align: center;
}
.news-article-body .news-decor-thumb:hover .news-decor-thumb__cta {
  background: #ff8000;
  color: #0e0e10;
}
/* Generic pull-quote — 2026-10-30 news-tags : comme le quote-box Wowhead (fond sombre plat, filet
 * discret, texte clair ; dialogues PNJ en jaune « say »), identité guez.io : angles droits, 1px, Rubik.
 * Le bleu Blizzard reste réservé à [quote type=blizzard] (.news-quote--blizzard), comme sur Wowhead. */
.news-article-body blockquote,
.news-article-body .news-quote {
  margin: 1.55rem 0 1.75rem;
  padding: 1rem 1.25rem 1.05rem;
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-left: 2px solid rgba(255, 251, 159, 0.55);
  background: #18181b;
  color: #e4e4e7;
  max-width: none;
  border-radius: 0;
  box-shadow: none;
}
/* Dialogues PNJ ([color=say/yell/whisper] Wowhead) : une réplique par ligne */
.news-article-body .news-quote--speech .news-quote__body p {
  line-height: 1.6;
}
.news-article-body .news-say { color: #fffb9f; }
.news-article-body .news-say--yell { color: #ff3f40; }
.news-article-body .news-say--whisper { color: #ffb2eb; }
/* Bandeau WARNING / ATTENTION (Wowhead : petit encadré, texte rouge) */
.news-article-body blockquote.news-quote--warning {
  border-left-color: #ff3f40;
}
.news-article-body blockquote.news-quote--warning .news-quote__body,
.news-article-body blockquote.news-quote--warning .news-quote__body strong { color: #ff3f40; }
.news-article-body .news-quote p {
  margin: 0.7rem 0;
}
.news-article-body .news-quote p:first-child { margin-top: 0; }
.news-article-body .news-quote p:last-child { margin-bottom: 0; }
.news-article-body .news-quote .news-list-block {
  margin: 0.85rem 0 1rem;
}
.news-article-body .news-quote li:last-child { margin-bottom: 0; }
.news-article-body .news-quote em,
.news-article-body blockquote em {
  color: inherit;
  font-style: italic;
}
/* Nested forum quotes (player quoting another post) */
.news-article-body .news-quote .news-quote {
  margin: 0.9rem 0 1.15rem;
  padding: 0.85rem 0.95rem;
  border-left-color: rgba(255, 251, 159, 0.35);
  background: #111113;
  box-shadow: none;
}
.news-article-body .news-quote .news-quote:last-child {
  margin-bottom: 0.35rem;
}
/* Official Wowhead [quote type=blizzard] — blue frame + Blizzard logo banner */
.news-article-body .news-quote--blizzard {
  padding: 0;
  border: 0;
  border-left: 0;
  background: #141414;
  border-radius: 6px;
  overflow: hidden;
  box-shadow: none;
  width: 100%;
  max-width: 100%;
}
.news-article-body .news-quote--blizzard .news-quote__header {
  position: relative;
  height: 60px;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  padding: 0 1.1rem 0 12rem;
  background: #013669 url("https://wow.zamimg.com/images/quote-boxes/backgrounds/blizzard.jpg") center / cover no-repeat;
}
.news-article-body .news-quote--blizzard .news-quote__header::before {
  content: "";
  display: block;
  position: absolute;
  left: 1.5rem;
  top: 0;
  width: min(226px, calc(100% - 2.5rem));
  height: 60px;
  background: url("https://wow.zamimg.com/images/quote-boxes/logos/blizzard.webp") left center / contain no-repeat;
  pointer-events: none;
}
.news-article-body .news-quote--blizzard .news-quote__original {
  position: relative;
  z-index: 1;
  color: #fff !important;
  font-size: 0.88rem;
  font-weight: 650;
  text-decoration: none;
  white-space: nowrap;
}
.news-article-body .news-quote--blizzard .news-quote__original:hover {
  color: #e0f2fe !important;
  text-decoration: underline;
}
.news-article-body .news-quote__source {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.25rem 0.85rem;
  padding: 0.9rem 1.15rem 0;
  color: #7dd3fc;
  font-size: 1.02rem;
  font-weight: 700;
  line-height: 1.35;
}
.news-article-body .news-quote:not(.news-quote--blizzard) .news-quote__source {
  padding: 0 0 0.7rem;
  color: #fffb9f;
  border-bottom: 1px solid rgba(255, 255, 255, 0.1);
  margin-bottom: 0.85rem;
}
.news-article-body .news-quote__said {
  font-weight: 550;
  opacity: 0.92;
}
.news-article-body .news-quote__original--inline {
  margin-left: auto;
  color: #fffb9f !important;
  font-size: 0.84rem;
  font-weight: 600;
  text-decoration: none;
  white-space: nowrap;
}
.news-article-body .news-quote__original--inline:hover {
  color: #ffffff !important;
  text-decoration: underline;
}
.news-article-body .news-quote__body {
  padding: 0.55rem 1.15rem 1.2rem;
  color: #00c0ff;
}
.news-article-body .news-quote:not(.news-quote--blizzard) .news-quote__body {
  padding: 0;
  color: inherit;
}
.news-article-body .news-quote--blizzard,
.news-article-body .news-quote--blizzard p,
.news-article-body .news-quote--blizzard li,
.news-article-body .news-quote--blizzard strong,
.news-article-body .news-quote--blizzard h2,
.news-article-body .news-quote--blizzard h3 {
  color: #00c0ff;
}
.news-article-body .news-quote--blizzard a:not(.news-spell):not(.news-wh-item):not(.news-npc):not(.news-entity):not(.news-cta):not(.news-pet-card) {
  color: #a6e9ff;
}
.news-article-body .news-quote--blizzard a:not(.news-spell):not(.news-wh-item):not(.news-npc):not(.news-entity):not(.news-cta):not(.news-pet-card):hover {
  color: #fff;
}
.news-article-body .news-quote--blizzard .news-quote__body > :first-child { margin-top: 0; }
.news-article-body .news-quote--blizzard .news-quote__body > :last-child { margin-bottom: 0; }

/* Spell + item chips: compact inline icon + name (never stack, never list-card grid) */
.news-spell,
.news-wh-item {
  display: inline-flex !important;
  align-items: center;
  gap: 0.28em;
  margin: 0 0.1em;
  padding: 0.05em 0.12em 0.05em 0.05em;
  border: none !important;
  background: transparent !important;
  text-decoration: none !important;
  font-weight: 650;
  font-size: inherit;
  line-height: 1.15;
  white-space: nowrap;
  vertical-align: -0.12em;
  max-width: none;
  box-sizing: border-box;
}
.news-spell {
  color: #ffd100 !important;
}
.news-spell:hover {
  color: #ffe566 !important;
  text-decoration: underline !important;
  background: none !important;
  border: none !important;
}
/* Wowhead quality colors for item names */
.news-wh-item { color: #ffd100 !important; }
.news-wh-item--q0 { color: #9d9d9d !important; }
.news-wh-item--q1 { color: #ffffff !important; }
.news-wh-item--q2 { color: #1eff00 !important; }
.news-wh-item--q3 { color: #0070dd !important; }
.news-wh-item--q4 { color: #a335ee !important; }
.news-wh-item--q5 { color: #ff8000 !important; }
.news-wh-item:hover {
  filter: brightness(1.12);
  text-decoration: underline !important;
  background: none !important;
  border: none !important;
}
.news-spell__icon,
.news-wh-item__icon,
.news-entity__icon,
.news-hero-symbol {
  display: inline-block !important;
  width: 1.15em !important;
  height: 1.15em !important;
  max-width: 1.15em !important;
  max-height: 1.15em !important;
  margin: 0 !important;
  padding: 0 !important;
  border: 1px solid #52525b !important;
  border-radius: 0.12rem;
  vertical-align: middle;
  object-fit: cover;
  flex-shrink: 0;
  background: #09090b;
  position: relative;
  top: 0;
}
.news-hero-symbol {
  border-radius: 999px !important;
}
.news-spell__name,
.news-wh-item__name {
  display: inline !important;
  line-height: 1.2;
  white-space: nowrap;
}
.news-wh-item--icon .news-wh-item__name {
  position: absolute !important;
  width: 1px !important;
  height: 1px !important;
  padding: 0 !important;
  margin: -1px !important;
  overflow: hidden !important;
  clip: rect(0, 0, 0, 0) !important;
  white-space: nowrap !important;
  border: 0 !important;
}
.news-wh-item--icon {
  position: relative;
  gap: 0 !important;
  margin: 0 0.15em !important;
  padding: 0 !important;
}
/* NPC / currency / title entity links — inline, no chip chrome */
.news-npc,
.news-entity {
  display: inline !important;
  white-space: normal;
  font-weight: 600;
  color: #c4b5fd !important;
  text-decoration: none !important;
}
.news-npc:hover,
.news-entity:hover {
  color: #ede9fe !important;
  text-decoration: underline !important;
}
/* Achievement chips: small icon + gold name (like Wowhead) */
.news-entity--achievement {
  display: inline-flex !important;
  align-items: center;
  gap: 0.28em;
  margin: 0 0.12em;
  padding: 0.05em 0.12em 0.05em 0.05em;
  font-weight: 650;
  line-height: 1.15;
  white-space: nowrap;
  vertical-align: -0.12em;
  color: #ffd100 !important;
  text-decoration: none !important;
}
.news-entity--achievement:hover {
  color: #ffe566 !important;
  filter: brightness(1.08);
  text-decoration: underline !important;
}
.news-entity--achievement + .news-entity--achievement {
  margin-left: 0.4em;
}
.news-entity__icon {
  display: inline-block !important;
  width: 1.15em !important;
  height: 1.15em !important;
  max-width: 1.15em !important;
  max-height: 1.15em !important;
  margin: 0 !important;
  padding: 0 !important;
  border: 1px solid #52525b !important;
  border-radius: 0.12rem;
  vertical-align: middle;
  object-fit: cover;
  flex-shrink: 0;
  background: #09090b;
}
.news-entity__name {
  display: inline !important;
  line-height: 1.2;
  white-space: nowrap;
}
.news-entity--currency {
  display: inline-flex !important;
  align-items: baseline;
  gap: 0.28em;
  white-space: nowrap;
}
.news-entity__amount {
  display: inline !important;
  font-variant-numeric: tabular-nums;
  font-weight: 700;
  color: #fbbf24;
}
/* 2026-11-03 news-currency-icons : « 250 » + icône carrée (nom dans l'infobulle Wowhead / title).
 * Le nom reste dans le lien (lecteurs d'écran) ; réaffiché si l'icône ne charge pas (.is-icon-broken,
 * posé par news-wowhead.js). Sans montant : icône + nom. */
a.news-entity--currency-icon {
  display: inline-flex !important;
  align-items: center;
  gap: 0.22em;
  white-space: nowrap !important;
  vertical-align: baseline;
}
a.news-entity--currency-icon .news-entity__amount {
  font-size: max(13px, 1em);
  line-height: 1.2;
}
/* 2026-11-03 news-currency-icons-24 : icône 24×24 (image medium 36 px), marges verticales négatives
 * pour ne pas agrandir l'interligne du texte des news (alignement vertical centré sur le nombre). */
a.news-entity--currency-icon img.news-entity__icon--currency {
  width: 24px !important;
  height: 24px !important;
  max-width: 24px !important;
  max-height: 24px !important;
  min-width: 24px;
  margin: -4px 0 !important;
  border: 1px solid #1a1a1e !important;
  border-radius: 0 !important;
  vertical-align: middle;
  object-fit: cover;
  flex: 0 0 24px;
}
/* icons-24 : étiquettes des tables d'objets avec monnaie un peu plus hautes (toutes identiques, Type compris)
 * pour contenir l'icône 24 px sans toucher les bordures ; colonnes news-cost-align inchangées. */
.news-article-body .news-table--items:has(a.news-entity--currency-icon) td:not(:first-child) {
  line-height: 26px;
}
a.news-entity--currency-amt:not(.is-icon-broken) .news-entity__name {
  position: absolute !important;
  width: 1px !important;
  height: 1px !important;
  max-width: 1px !important;
  margin: -1px !important;
  padding: 0 !important;
  overflow: hidden !important;
  clip: rect(0 0 0 0) !important;
  clip-path: inset(50%) !important;
  white-space: nowrap !important;
  border: 0 !important;
}
a.news-entity--currency-icon.is-icon-broken img.news-entity__icon--currency {
  display: none !important;
}

/* Soundtrack tracklist */
.news-tracklist {
  list-style: none;
  margin: 0 0 1.35rem;
  padding: 0.65rem 0.85rem;
  max-width: none;
  border: 1px solid #27272a;
  background: #0c0c0e;
}
.news-track {
  display: grid;
  grid-template-columns: 3.4rem minmax(0, 1fr);
  gap: 0.55rem 0.75rem;
  align-items: baseline;
  padding: 0.35rem 0;
  border-bottom: 1px solid #1f1f23;
  font-size: 0.95rem;
  line-height: 1.4;
}
.news-track:last-child { border-bottom: 0; }
.news-track__time {
  font-variant-numeric: tabular-nums;
  color: #a78bfa;
  font-weight: 650;
  font-size: 0.85rem;
}
.news-track__title { color: #e4e4e7; }

/* YouTube / media embeds */
.news-embed--youtube {
  margin: 0 0 1.35rem;
  max-width: none;
  aspect-ratio: 16 / 9;
  border: 1px solid #3f3f46;
  background: #000;
  overflow: hidden;
}
.news-embed--youtube iframe {
  display: block;
  width: 100%;
  height: 100%;
  border: 0;
}
/* 2026-10-30 news-tags : façade YouTube (miniature + lecture, iframe au clic) — carrée, plate */
.news-yt { position: relative; }
.news-yt__btn {
  position: relative;
  display: block;
  width: 100%;
  height: 100%;
  padding: 0;
  margin: 0;
  border: 0;
  border-radius: 0;
  background: #000;
  cursor: pointer;
}
.news-yt__thumb {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  margin: 0;
  border: 0;
}
.news-yt__play {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 4.25rem;
  height: 4.25rem;
  transform: translate(-50%, -50%);
  background: rgba(10, 10, 10, 0.82);
  border: 1px solid #ff8000;
  border-radius: 0;
  transition: background-color 0.15s ease;
}
.news-yt__play::after {
  content: "";
  position: absolute;
  left: 50%;
  top: 50%;
  transform: translate(-35%, -50%);
  border-style: solid;
  border-width: 0.8rem 0 0.8rem 1.35rem;
  border-color: transparent transparent transparent #ff8000;
}
.news-yt__btn:hover .news-yt__play,
.news-yt__btn:focus-visible .news-yt__play { background: #ff8000; }
.news-yt__btn:hover .news-yt__play::after,
.news-yt__btn:focus-visible .news-yt__play::after { border-left-color: #0a0a0a; }
.news-yt__btn:focus-visible { outline: 1px solid #ff8000; outline-offset: -1px; }
.news-yt__nojs {
  position: absolute;
  right: 0.5rem;
  bottom: 0.5rem;
  padding: 0.2rem 0.5rem;
  background: #0a0a0a;
  border: 1px solid #ff8000;
  color: #ff8000;
}
.news-embed--twitch {
  position: relative;
  margin: 0 0 1.35rem;
  max-width: none;
  aspect-ratio: 16 / 9;
  border: 1px solid #3f3f46;
  background: #000;
  overflow: hidden;
}
.news-embed--twitch iframe {
  position: absolute;
  inset: 0;
  display: block;
  width: 100%;
  height: 100%;
  border: 0;
}
.news-embed--rio {
  margin: 0 0 1.35rem;
  max-width: none;
  border: 1px solid #3f3f46;
  background: #0b0b0d;
  overflow: hidden;
}
.news-embed--rio iframe {
  display: block;
  width: 100%;
  height: 71.25rem;
  border: 0;
  background: #0b0b0d;
}
/* Wowhead self-hosted MP4 (nether.wowhead.com/video-stream/…) */
.news-embed--video {
  margin: 0 0 1.35rem;
  max-width: none;
  border: 1px solid #3f3f46;
  background: #000;
  overflow: hidden;
}
.news-embed--video video {
  display: block;
  width: 100%;
  height: auto;
  max-height: min(70vh, 720px);
  background: #000;
  vertical-align: middle;
}
.news-center > .news-embed--video,
.news-center > .news-embed--youtube {
  margin-left: auto;
  margin-right: auto;
}
/* 2026-10-31 news-width : carte élargie → vidéos (façade YouTube, Twitch, MP4) plafonnées à l'ancienne
   largeur utile (57.25rem ≈ 916 px), centrées : même rendu qu'avant, pas de lecteur de 800 px de haut. */
.news-article-body .news-embed--youtube,
.news-article-body .news-embed--twitch,
.news-article-body .news-embed--video {
  max-width: 57.25rem;
  margin-left: auto;
  margin-right: auto;
}
/* lot-news-x-embeds-20261203 — issue #75
   Remplace le bloc « Wowhead [bluetweet id=…] » dans NEWS_CSS (server/news-routes.js).
   Accent : #ff8000, celui actuellement peint sur guez.io live
   (--guez-accent:#ff8000 dans /assets/tailwind.css, constaté le 3 déc. 2026
   vers 21:55–21:56 JST). Pas de migration Coral 500, pas de bleu Twitter.
   Logo officiel X (signe X, pas l'oiseau) en 48×48 en haut à droite, via
   ::after sur __head : les articles déjà stockés le reçoivent sans
   réécriture du HTML. Le libellé bas « Tweet » / « X » est masqué.
*/

/* OBLIGATOIRE dans le même geste : ajouter :not(.news-bluetweet__avatar)
   à la règle générale « .news-article-body img:not(...) ».
   Cette règle a une spécificité (0,8,1) à cause des :not(.classe).
   Sans l'exclusion, margin:auto continue de centrer l'avatar et de
   rejeter le nom à droite, même si width/height 48 px sont posés.
   Voir patch/img-not-exclusion.txt */

.news-article-body .news-bluetweet {
  margin: 1.55rem 0 1.75rem;
  padding: 0;
  max-width: none;
  width: 100%;
  border: 1px solid #3f3f46;
  border-left: 3px solid #ff8000;
  border-radius: 0;
  background: #0b0b0d;
  box-shadow: none;
  overflow: hidden;
}
.news-article-body .news-bluetweet__card,
.news-article-body .news-bluetweet__fallback {
  display: block;
  padding: 0.9rem 1rem 0.85rem;
  color: #e4e4e7;
  text-decoration: none;
}
.news-article-body .news-bluetweet__card:hover,
.news-article-body .news-bluetweet__fallback:hover {
  background: rgba(255, 128, 0, 0.06);
  color: #e4e4e7;
}
.news-article-body .news-bluetweet__card:focus-visible,
.news-article-body .news-bluetweet__fallback:focus-visible {
  outline: 1px solid #ff8000;
  outline-offset: -1px;
}
.news-article-body .news-bluetweet__head {
  display: flex;
  align-items: center;
  gap: 0.7rem;
  margin-bottom: 0.65rem;
}
.news-article-body img.news-bluetweet__avatar {
  display: block;
  width: 48px;
  height: 48px;
  max-width: 48px;
  max-height: 48px;
  flex: 0 0 48px;
  margin: 0;
  border: 1px solid #3f3f46;
  border-radius: 0;
  object-fit: cover;
  background: #27272a;
}
.news-article-body .news-bluetweet__who {
  display: flex;
  flex-direction: column;
  min-width: 0;
  flex: 1 1 auto;
}
.news-article-body .news-bluetweet__name {
  font-weight: 700;
  color: #fafafa;
}
.news-article-body .news-bluetweet__handle {
  font-size: 0.88rem;
  color: #a1a1aa;
}
/* Logo officiel X, 48×48 comme l'avatar, en haut à droite.
   À l'intérieur du <a class="news-bluetweet__card"> déjà lié vers le post
   (pas de second <a> imbriqué). Coins carrés, blanc sur fond sombre,
   accent #ff8000 au survol / focus. */
.news-article-body .news-bluetweet__head::after {
  content: "";
  flex: 0 0 48px;
  width: 48px;
  height: 48px;
  margin-left: auto;
  border-radius: 0;
  background-color: #fafafa;
  -webkit-mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath d='M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.744l7.725-8.835L1.254 2.25H8.08l4.253 5.622L18.244 2.25zm-1.161 17.52h1.833L7.084 4.126H5.117z'/%3E%3C/svg%3E") center / contain no-repeat;
  mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath d='M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.744l7.725-8.835L1.254 2.25H8.08l4.253 5.622L18.244 2.25zm-1.161 17.52h1.833L7.084 4.126H5.117z'/%3E%3C/svg%3E") center / contain no-repeat;
}
.news-article-body .news-bluetweet__card:hover .news-bluetweet__head::after,
.news-article-body .news-bluetweet__card:focus-visible .news-bluetweet__head::after {
  background-color: #ff8000;
}
.news-article-body .news-bluetweet__text {
  margin: 0;
  font-size: 1.02rem;
  line-height: 1.45;
  color: #e4e4e7;
  white-space: pre-wrap;
}
/* Plus de libellé « Tweet » / « X » en bas : le logo en tête suffit.
   Masque le texte déjà stocké dans les articles, sans réécrire le HTML. */
.news-article-body .news-bluetweet__via {
  display: none;
}
.news-article-body a.news-bluetweet__fallback {
  display: flex;
  align-items: center;
  min-height: 48px;
  font-size: 0;
  line-height: 0;
  color: transparent;
}
.news-article-body a.news-bluetweet__fallback::after {
  content: "";
  flex: 0 0 48px;
  width: 48px;
  height: 48px;
  margin-left: auto;
  border-radius: 0;
  background-color: #fafafa;
  -webkit-mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath d='M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.744l7.725-8.835L1.254 2.25H8.08l4.253 5.622L18.244 2.25zm-1.161 17.52h1.833L7.084 4.126H5.117z'/%3E%3C/svg%3E") center / contain no-repeat;
  mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath d='M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.744l7.725-8.835L1.254 2.25H8.08l4.253 5.622L18.244 2.25zm-1.161 17.52h1.833L7.084 4.126H5.117z'/%3E%3C/svg%3E") center / contain no-repeat;
}
.news-article-body a.news-bluetweet__fallback:hover::after,
.news-article-body a.news-bluetweet__fallback:focus-visible::after {
  background-color: #ff8000;
}
/* Wowhead [reddit=URL] — static link card (Wowhead loads the embed.reddit.com widget; CSP: no third-party
   script). Icon: Simple Icons "Reddit" (CC0), drawn as a CSS mask so it takes the site accent. */
.news-article-body a.news-reddit {
  display: flex;
  align-items: center;
  gap: 0.85rem;
  max-width: 36rem;
  margin: 1.35rem 0 1.5rem;
  padding: 0.8rem 1rem;
  border: 1px solid #1a1a1e;
  border-radius: 0;
  background: #0e0e10;
  color: #e4e4e7;
  text-decoration: none;
}
.news-article-body a.news-reddit:hover,
.news-article-body a.news-reddit:focus-visible {
  border-color: #ff8000;
  color: #e4e4e7;
}
.news-article-body .news-reddit__icon {
  flex: none;
  width: 1.75rem;
  height: 1.75rem;
  background-color: #ff8000;
  -webkit-mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath d='M12 0C5.373 0 0 5.373 0 12c0 3.314 1.343 6.314 3.515 8.485l-2.286 2.286C.775 23.225 1.097 24 1.738 24H12c6.627 0 12-5.373 12-12S18.627 0 12 0Zm4.388 3.199c1.104 0 1.999.895 1.999 1.999 0 1.105-.895 2-1.999 2-.946 0-1.739-.657-1.947-1.539v.002c-1.147.162-2.032 1.15-2.032 2.341v.007c1.776.067 3.4.567 4.686 1.363.473-.363 1.064-.58 1.707-.58 1.547 0 2.802 1.254 2.802 2.802 0 1.117-.655 2.081-1.601 2.531-.088 3.256-3.637 5.876-7.997 5.876-4.361 0-7.905-2.617-7.998-5.87-.954-.447-1.614-1.415-1.614-2.538 0-1.548 1.255-2.802 2.803-2.802.645 0 1.239.218 1.712.585 1.275-.79 2.881-1.291 4.64-1.365v-.01c0-1.663 1.263-3.034 2.88-3.207.188-.911.993-1.595 1.959-1.595Zm-8.085 8.376c-.784 0-1.459.78-1.506 1.797-.047 1.016.64 1.429 1.426 1.429.786 0 1.371-.369 1.418-1.385.047-1.017-.553-1.841-1.338-1.841Zm7.406 0c-.786 0-1.385.824-1.338 1.841.047 1.017.634 1.385 1.418 1.385.785 0 1.473-.413 1.426-1.429-.046-1.017-.721-1.797-1.506-1.797Zm-3.703 4.013c-.974 0-1.907.048-2.77.135-.147.015-.241.168-.183.305.483 1.154 1.622 1.964 2.953 1.964 1.33 0 2.47-.81 2.953-1.964.057-.137-.037-.29-.184-.305-.863-.087-1.795-.135-2.769-.135Z'/%3E%3C/svg%3E") center / contain no-repeat;
  mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath d='M12 0C5.373 0 0 5.373 0 12c0 3.314 1.343 6.314 3.515 8.485l-2.286 2.286C.775 23.225 1.097 24 1.738 24H12c6.627 0 12-5.373 12-12S18.627 0 12 0Zm4.388 3.199c1.104 0 1.999.895 1.999 1.999 0 1.105-.895 2-1.999 2-.946 0-1.739-.657-1.947-1.539v.002c-1.147.162-2.032 1.15-2.032 2.341v.007c1.776.067 3.4.567 4.686 1.363.473-.363 1.064-.58 1.707-.58 1.547 0 2.802 1.254 2.802 2.802 0 1.117-.655 2.081-1.601 2.531-.088 3.256-3.637 5.876-7.997 5.876-4.361 0-7.905-2.617-7.998-5.87-.954-.447-1.614-1.415-1.614-2.538 0-1.548 1.255-2.802 2.803-2.802.645 0 1.239.218 1.712.585 1.275-.79 2.881-1.291 4.64-1.365v-.01c0-1.663 1.263-3.034 2.88-3.207.188-.911.993-1.595 1.959-1.595Zm-8.085 8.376c-.784 0-1.459.78-1.506 1.797-.047 1.016.64 1.429 1.426 1.429.786 0 1.371-.369 1.418-1.385.047-1.017-.553-1.841-1.338-1.841Zm7.406 0c-.786 0-1.385.824-1.338 1.841.047 1.017.634 1.385 1.418 1.385.785 0 1.473-.413 1.426-1.429-.046-1.017-.721-1.797-1.506-1.797Zm-3.703 4.013c-.974 0-1.907.048-2.77.135-.147.015-.241.168-.183.305.483 1.154 1.622 1.964 2.953 1.964 1.33 0 2.47-.81 2.953-1.964.057-.137-.037-.29-.184-.305-.863-.087-1.795-.135-2.769-.135Z'/%3E%3C/svg%3E") center / contain no-repeat;
}
.news-article-body .news-reddit__body {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  min-width: 0;
}
.news-article-body .news-reddit__meta {
  font-size: 0.78rem;
  font-weight: 600;
  letter-spacing: 0.02em;
  color: #ff8000;
}
.news-article-body .news-reddit__title {
  font-size: 0.98rem;
  font-weight: 500;
  line-height: 1.35;
  color: #fafafa;
  overflow-wrap: anywhere;
}
.news-article-body .news-reddit__go {
  flex: none;
  margin-left: auto;
  font-size: 1rem;
  color: #71717a;
}
.news-article-body a.news-reddit:hover .news-reddit__go { color: #ff8000; }
/* Wowhead [money=COPPER] — gold / silver / copper with a CSS coin after each amount */
.news-article-body .news-money { white-space: nowrap; font-variant-numeric: tabular-nums; }
.news-article-body .news-money__g::after,
.news-article-body .news-money__s::after,
.news-article-body .news-money__c::after {
  content: "";
  display: inline-block;
  width: 0.7em;
  height: 0.7em;
  margin-left: 0.2em;
  border-radius: 50%;
  vertical-align: -0.05em;
}
.news-article-body .news-money__g::after { background: #ffd100; }
.news-article-body .news-money__s::after { background: #c7c7cf; }
.news-article-body .news-money__c::after { background: #c87533; }
/* Click-to-zoom images (lightbox) — body figures + cover, not item/spell chips */
.news-article-cover img,
.news-article-body .news-figure img,
.news-article-body img.news-zoomable {
  cursor: zoom-in;
}
.news-article-cover img:hover,
.news-article-body .news-figure img:hover,
.news-article-body img.news-zoomable:hover {
  outline: 1px solid rgba(167, 139, 250, 0.45);
  outline-offset: 2px;
}
html.news-lightbox-open,
body.news-lightbox-open {
  overflow: hidden;
}
.news-lightbox[hidden] { display: none !important; }
.news-lightbox {
  position: fixed;
  inset: 0;
  z-index: 400;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1rem;
}
.news-lightbox__backdrop {
  position: absolute;
  inset: 0;
  border: 0;
  margin: 0;
  padding: 0;
  background: rgba(0, 0, 0, 0.82);
  backdrop-filter: blur(6px);
  cursor: zoom-out;
}
.news-lightbox__panel {
  position: relative;
  z-index: 1;
  max-width: min(96vw, 1200px);
  max-height: min(92vh, 900px);
  display: flex;
  align-items: center;
  justify-content: center;
}
.news-lightbox__img {
  display: block;
  max-width: min(96vw, 1200px);
  max-height: min(88vh, 860px);
  width: auto;
  height: auto;
  object-fit: contain;
  border: 1px solid #3f3f46;
  background: #09090b;
  box-shadow: 0 24px 64px -16px rgba(0, 0, 0, 0.85);
  cursor: default;
}
.news-lightbox__close {
  position: absolute;
  top: -0.35rem;
  right: -0.35rem;
  z-index: 2;
  width: 2.25rem;
  height: 2.25rem;
  border: 1px solid #52525b;
  border-radius: 999px;
  background: #18181b;
  color: #fafafa;
  font-size: 1.35rem;
  line-height: 1;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 8px 20px rgba(0, 0, 0, 0.45);
}
.news-lightbox__close:hover {
  background: #27272a;
  border-color: #a78bfa;
  color: #ede9fe;
}
.news-lightbox__close:focus-visible {
  outline: 2px solid #a78bfa;
  outline-offset: 2px;
}
@media (max-width: 640px) {
  .news-lightbox__close {
    top: 0.25rem;
    right: 0.25rem;
  }
}
.news-caption {
  font-size: 0.88rem;
  color: #a1a1aa;
  font-style: italic;
  margin: -0.55rem 0 1.15rem;
  max-width: none;
}

/* 2026-10-30 news-tags : sommaire inline après l'intro (Wowhead « Table of Contents »), identité guez.io */
.news-article-body .news-toc-inline {
  margin: 1.5rem 0 1.75rem;
  padding: 0.95rem 1.15rem 1rem;
  border: 1px solid #27272a;
  border-left: 1px solid #ff8000;
  background: #0c0c0e;
  border-radius: 0;
  font-family: Rubik, ui-sans-serif, system-ui, sans-serif;
}
.news-article-body .news-toc-inline__label {
  margin: 0 0 0.6rem;
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: #ff8000;
}
.news-article-body .news-toc-inline__list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 0.15rem;
}
.news-article-body .news-toc-inline__list li {
  position: relative;
  margin: 0;
  padding: 0 0 0 1rem;
  line-height: 1.45;
}
.news-article-body .news-toc-inline__list li::before {
  content: "";
  position: absolute;
  left: 0.1rem;
  top: 0.62em;
  width: 0.32rem;
  height: 0.32rem;
  background: #ff8000;
}
.news-article-body .news-toc-inline__list li.news-toc-inline__l3 { margin-left: 1rem; }
.news-article-body .news-toc-inline__list li.news-toc-inline__l3::before { background: #52525b; }
/* 2026-10-31 news-width : carte large (desktop ≥ 1280 px) → sommaire long (8+ entrées) sur 2 colonnes,
   lu colonne par colonne ; sommaires courts et mobile inchangés */
@media (min-width: 1280px) {
  .news-article-body .news-toc-inline__list:has(> li:nth-child(8)) {
    display: block;
    columns: 2;
    column-gap: 2.5rem;
  }
  .news-article-body .news-toc-inline__list:has(> li:nth-child(8)) > li {
    break-inside: avoid;
    margin-bottom: 0.15rem;
  }
}
.news-article-body .news-toc-inline__list a {
  /* !important : la règle liens violets du corps (.news-article-body a:not(…×6)) est plus spécifique */
  color: #e4e4e7 !important;
  font-size: 0.92rem;
  font-weight: 600;
  text-decoration: none;
  border-bottom: 1px solid transparent;
}
.news-article-body .news-toc-inline__list a:hover,
.news-article-body .news-toc-inline__list a:focus-visible {
  color: #ff8000 !important;
  border-bottom-color: #ff8000;
  outline: none;
}
.news-article-body h2[id],
.news-article-body h3[id] { scroll-margin-top: 1rem; }

/* Official Wowhead hover tooltips (power.js). Default WH CSS is visibility:hidden;
   Tailwind / our news CSS must never leave them at opacity 0. */
.wowhead-tooltip,
#wowhead-tooltip {
  opacity: 1 !important;
  filter: none !important;
  z-index: 2147483647 !important;
  pointer-events: auto !important;
}
.wowhead-tooltip[data-visible="yes"] {
  visibility: visible !important;
  opacity: 1 !important;
}
.wowhead-tooltip table {
  background: transparent !important;
  width: auto !important;
  min-width: 0 !important;
  max-width: none !important;
  table-layout: auto !important;
  border-collapse: separate !important;
}
.wowhead-tooltip img {
  display: inline-block !important;
  max-width: none !important;
}
/* keep power.js inline height:1.25em glyphs (decor budget / XP / category icons) */
.wowhead-tooltip img:not([style*="height"]) {
  height: auto !important;
}
.wowhead-tooltip a {
  text-decoration: none !important;
}
.news-spell-tooltip__head {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  margin-bottom: 0.45rem;
  padding-bottom: 0.4rem;
  border-bottom: 1px solid #27272a;
}
.news-spell-tooltip__icon {
  width: 36px;
  height: 36px;
  border: 1px solid #3f3f46;
  flex-shrink: 0;
}
.news-spell-tooltip__title {
  font-weight: 750;
  color: #fde68a;
  font-size: 0.92rem;
}
.news-spell-tooltip__body table { width: 100%; border-collapse: collapse; }
.news-spell-tooltip__body .q0 { color: #a1a1aa; }
.news-spell-tooltip__body .q1 { color: #fff; }
.news-spell-tooltip__body .q2 { color: #1eff00; }
.news-spell-tooltip__body a { color: #c4b5fd; }

@media (max-width: 960px) {
  .news-article-layout {
    grid-template-columns: minmax(0, 1fr);
  }
}
.news-back,
.news-back--bottom {
  display: block;
  width: fit-content;
  max-width: 100%;
  margin: 0 0 0.75rem 0;
  padding: 0;
  font-size: 0.875rem;
  color: #a1a1aa;
  text-decoration: none;
  text-align: left;
}
.news-back:hover { color: #e4e4e7; }
.news-back--bottom {
  margin-top: 1.25rem;
  margin-bottom: 0;
}
.news-source-note {
  margin-top: 1.5rem;
  padding-top: 1rem;
  border-top: 1px solid #27272a;
  font-size: 0.8rem;
  color: #71717a;
  text-align: left;
}
.news-source-note--row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-start;
  gap: 0.75rem;
  text-align: left;
}
/* #146 / t599u : icône Wowhead en bas d'article (jamais retirer) */
.news-wowhead-link {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  line-height: 0;
  text-decoration: none !important;
  opacity: 0.9;
  transition: opacity 0.15s ease;
}
.news-wowhead-link:hover {
  opacity: 1;
  text-decoration: none !important;
}
.news-wowhead-logo {
  display: block;
  height: 1.35rem !important;
  width: auto !important;
  max-width: 5.5rem !important;
  max-height: 1.55rem !important;
  object-fit: contain;
}
.news-source-note .news-wowhead-logo,
.news-source-note img.news-wowhead-logo {
  height: 1.4rem !important;
  width: auto !important;
  max-width: 5.75rem !important;
  max-height: 1.55rem !important;
  object-fit: contain;
}
.news-pending {
  font-size: 0.75rem;
  color: #fbbf24;
}
.news-partial-note {
  color: #a1a1aa;
  font-size: 0.85rem;
  margin: 0.75rem 0 1rem;
  padding: 0.55rem 0.65rem;
  border: 1px solid #27272a;
  background: #09090b;
}
.news-body-rest {
  opacity: 0.92;
}

/* Logged-in: right side of tabs row, above categories, same right edge as chips */
.news-notify {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  margin: 0 0 0 auto;
  padding: 0;
  border: 0;
  background: transparent;
  flex-shrink: 0;
}
.news-notify__control {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  cursor: pointer;
  user-select: none;
  padding: 0;
  border: 0;
  background: transparent;
}
.news-notify__label {
  font-size: 0.6875rem;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: #71717a;
  transition: color 0.15s ease;
}
.news-notify__control:hover .news-notify__label {
  color: #a1a1aa;
}
.news-notify__switch {
  position: relative;
  width: 1.9rem;
  height: 1.05rem;
  flex-shrink: 0;
}
.news-notify__switch input {
  position: absolute;
  opacity: 0;
  width: 0;
  height: 0;
}
.news-notify__track {
  position: absolute;
  inset: 0;
  border-radius: 0.2rem;
  background: #27272a;
  border: 1px solid #3f3f46;
  transition: border-color 0.15s ease, background 0.15s ease, box-shadow 0.15s ease;
}
.news-notify__thumb {
  position: absolute;
  top: 50%;
  left: 0.14rem;
  width: 0.7rem;
  height: 0.7rem;
  border-radius: 0.12rem;
  background: #71717a;
  transform: translateY(-50%);
  transition: transform 0.15s ease, background 0.15s ease;
}
/* On: clear green state */
.news-notify__switch input:checked + .news-notify__track {
  background: rgba(16, 185, 129, 0.28);
  border-color: #10b981;
  box-shadow: 0 0 0 1px rgba(16, 185, 129, 0.2);
}
.news-notify__switch input:checked + .news-notify__track .news-notify__thumb {
  transform: translate(0.78rem, -50%);
  background: var(--guez-accent);
}
.news-notify__switch input:focus-visible + .news-notify__track {
  outline: 1px solid var(--guez-accent);
  outline-offset: 2px;
}
.news-notify__switch input:disabled + .news-notify__track {
  opacity: 0.5;
}
.news-notify.is-on .news-notify__label {
  color: var(--guez-accent);
}
.news-notify.is-on .news-notify__control:hover .news-notify__label {
  color: var(--guez-accent);
}
.news-notify.is-saving {
  opacity: 0.65;
}
.news-notify__status {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
`;

function channelBadge(channel) {
  if (channel === 'live') {
    return '<span class="news-badge news-badge--live">Live</span>';
  }
  if (channel === 'ptr') {
    return '<span class="news-badge news-badge--ptr">PTR</span>';
  }
  if (channel === 'classic') {
    return '<span class="news-badge news-badge--classic">Classic</span>';
  }
  return '<span class="news-badge">WoW</span>';
}

function newsListHref({ tag = '' } = {}) {
  const params = new URLSearchParams();
  if (tag) params.set('tag', tag);
  const q = params.toString();
  return q ? `/news?${q}` : '/news';
}

/** Topic tags (Hotfixes, Raid, …) next to Live/PTR. Clickable → filter. */
function renderCategoryTags(article) {
  const tags = deriveNewsTags(article);
  if (!tags.length) return '';
  return `<span class="news-tags">${tags.map((t) => {
    const label = escapeHtml(t.fr || t.en);
    const cls = `news-tag news-tag--${escapeHtml(t.id)} news-tag-filter`;
    const i18n = `news.tag.${t.id}`;
    const i18nAttr = t.id.startsWith('rss-')
      ? ''
      : ` data-i18n="${escapeHtml(i18n)}"`;
    const href = newsListHref({ tag: t.id });
    return `<a href="${escapeHtml(href)}" class="${cls}"${i18nAttr} title="Filtrer">${label}</a>`;
  }).join('')}</span>`;
}

function renderNewsTagFilters({ activeTag = '', facets = [], orphanCount = 0 } = {}) {
  if (!facets.length && !activeTag) return '';
  const isAll = !activeTag;
  const allBtn = `<a href="${escapeHtml(newsListHref())}" class="news-tag news-tag-filter news-tag-filter--all${isAll ? ' is-active' : ''}" data-i18n="news.filterAll" aria-pressed="${isAll ? 'true' : 'false'}">All</a>`;
  const chips = facets.map((t) => {
    const isActive = activeTag === t.id;
    const href = newsListHref({ tag: isActive ? '' : t.id });
    const cls = `news-tag news-tag--${escapeHtml(t.id)} news-tag-filter${isActive ? ' is-active' : ''}`;
    const i18nAttr = t.id.startsWith('rss-')
      ? ''
      : ` data-i18n="news.tag.${escapeHtml(t.id)}"`;
    return `<a href="${escapeHtml(href)}" class="${cls}"${i18nAttr} aria-pressed="${isActive ? 'true' : 'false'}">${escapeHtml(t.fr || t.en)}<span class="news-tag-filter__count">${Number(t.count) || 0}</span></a>`;
  }).join('');
  // If active tag has 0 results it may be missing from facets — still show clear chip
  let orphan = '';
  if (activeTag && !facets.some((f) => f.id === activeTag)) {
    const rule = TAG_RULES.find((item) => item.id === activeTag);
    const orphanLabel = rule ? (rule.fr || rule.en) : activeTag;
    const i18nAttr = rule ? ` data-i18n="news.tag.${escapeHtml(rule.id)}"` : '';
    orphan = `<a href="${escapeHtml(newsListHref())}" class="news-tag news-tag--${escapeHtml(activeTag)} news-tag-filter is-active"${i18nAttr} aria-pressed="true">${escapeHtml(orphanLabel)}<span class="news-tag-filter__count">${Number(orphanCount) || 0}</span></a>`;
  }
  return `<div class="news-tag-filters" role="group" aria-label="Filtres catégories" data-i18n-aria-label="news.tagFilters.aria">
    ${allBtn}${chips}${orphan}
  </div>`;
}

function scrubDisplayText(text) {
  return String(text || '')
    .replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/<a\b[^<>]*>\s*(?:Continue reading|Lire la suite|Read more|Lire plus)\s*(?:»\s*)?<\/a>/gi, '')
    .replace(/(?<!\s)\s*(?:Continue reading|Lire la suite|Read more|Lire plus)\s*»?/gi, '')
    .replace(/(?<!\s)(?!(?<=»)»)\s*»+\s*$/g, '')
    .replace(/(?<!\s)(?!(?<=»)»)\s*»+\s*(?=<|$)/g, ' ')
    .replace(/<p>\s*<\/p>/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

// 2026-10-30 news-tags : balises BB Wowhead brutes → titres / texte propre (lib/wow-news-bbclean.js).
// Module absent ou en échec → chaîne d'origine (jamais d'exception à l'affichage).
let bbCleanMod; // undefined = pas encore chargé, null = échec
function loadBbClean() {
  if (bbCleanMod === undefined) {
    try {
      bbCleanMod = require('../lib/wow-news-bbclean');
    } catch (e) {
      bbCleanMod = null;
      console.warn('[news-bbclean]', e && e.message);
    }
  }
  return bbCleanMod;
}
function bbClean(fn, value, ...rest) {
  const mod = loadBbClean();
  if (!mod) return value;
  try {
    return mod[fn](value, ...rest);
  } catch (e) {
    console.warn('[news-bbclean]', e && e.message);
    return value;
  }
}

function polishDisplayTitle(text) {
  let t = bbClean('stripResidualBbText', scrubDisplayText(text));
  if (!t) return t;
  // Runtime safety net for bad stored titles (pre re-trad stock)
  t = t.replace(/\bMinuit\b/g, 'Midnight');
  // Instance names: always English
  t = t.replace(/Bassins\s+de\s+l[’']Atrium\s+rubis/gi, 'Ruby Life Pools');
  t = t.replace(/Bassins\s+de\s+la\s+Vie\s+rubis/gi, 'Ruby Life Pools');
  t = t.replace(/Bassins\s+de\s+vie\s+rubis/gi, 'Ruby Life Pools');
  t = t.replace(/Temple\s+de\s+Sethraliss/gi, 'Temple of Sethraliss');
  t = t.replace(/Ab[îi]me\s+venimeux/gi, 'The Venomous Abyss');
  t = t.replace(/\s*[–—]\s*/g, ' : ');
  t = t.replace(/\s+-\s+/g, ' : ');
  t = t.replace(/\s*:\s*/g, ' : ').replace(/(?:\s*:\s*){2,}/g, ' : ');
  t = t.replace(/^(?:Des|Les)\s+hotfixes\s+(\d+)\s+/i, 'Hotfixes du $1 ');
  t = t.replace(/^Hotfixes\s+(\d+)\s+(janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre)/i,
    'Hotfixes du $1 $2');
  t = t.replace(/\s{2,}/g, ' ').trim();
  if (t) t = t.charAt(0).toLocaleUpperCase('fr-FR') + t.slice(1);
  return t;
}

function displayTitle(article) {
  return polishDisplayTitle(article.titleFr || article.titleEn || 'Sans titre');
}

function newsPinReturnTo(raw, fallback = '/news') {
  const value = String(raw || '').trim();
  if (!value.startsWith('/news')) return fallback;
  if (value.startsWith('//') || value.includes('\\') || /[\r\n]/.test(value)) return fallback;
  if (value.length > 180) return fallback;
  return value;
}

function renderNewsPinButton({
  articleId,
  pinned,
  csrf,
  returnTo = '/news',
  compact = false,
  unpinOnly = false
} = {}) {
  if (!csrf || !articleId) return '';
  const id = encodeURIComponent(articleId);
  const nextPinned = pinned ? '0' : '1';
  const label = unpinOnly
    ? (pinned ? 'Désépingler' : 'Épingler')
    : (pinned ? 'Épinglée' : 'Épingler');
  const i18n = unpinOnly
    ? 'news.pinned.unpin'
    : (pinned ? 'news.pinned.unpin' : 'news.pinned.pin');
  const cls = `news-pin-btn${compact || unpinOnly ? ' news-pin-btn--icon' : ''}${pinned ? ' is-on' : ''}`;
  const icon = unpinOnly
    ? '<i class="fa-solid fa-xmark" aria-hidden="true"></i>'
    : `<i class="fa-solid fa-thumbtack" aria-hidden="true"></i>${compact ? '' : `<span data-i18n="${i18n}">${escapeHtml(label)}</span>`}`;
  return `<form class="news-pin-form" method="post" action="/news/${id}/pin">
    ${csrf}
    <input type="hidden" name="pinned" value="${nextPinned}">
    <input type="hidden" name="returnTo" value="${escapeHtml(newsPinReturnTo(returnTo))}">
    <button type="submit" class="${cls}" data-i18n-title="${i18n}" title="${escapeHtml(label)}" aria-label="${escapeHtml(label)}" data-i18n-aria-label="${i18n}">${icon}</button>
  </form>`;
}

function pinnedBannerTitle(article) {
  const custom = String(article?.pinTitle || '').trim();
  return custom || displayTitle(article);
}

function renderPinnedRenameForm({ articleId, currentTitle, originalTitle, csrf, returnTo = '/news' } = {}) {
  if (!csrf || !articleId) return '';
  const id = encodeURIComponent(articleId);
  const value = escapeHtml(currentTitle || '');
  const hint = escapeHtml(originalTitle || '');
  return `<details class="news-pinned__rename">
    <summary class="news-pin-btn news-pin-btn--icon news-pinned__rename-btn" data-i18n-title="news.pinned.rename" data-i18n-aria-label="news.pinned.rename" title="Renommer" aria-label="Renommer"><i class="fa-solid fa-pen" aria-hidden="true"></i></summary>
    <form class="news-pinned__rename-form" method="post" action="/news/${id}/pin-title">
      ${csrf}
      <input type="hidden" name="returnTo" value="${escapeHtml(newsPinReturnTo(returnTo))}">
      <input type="text" name="title" value="${value}" maxlength="160" placeholder="${hint}" autocomplete="off" aria-label="Titre épinglé" title="Laisser vide pour le titre Wowhead" data-i18n-title="news.pinned.renameHint">
      <button type="submit" class="news-pinned__rename-save" data-i18n="news.pinned.renameSave">OK</button>
    </form>
  </details>`;
}

function resolvePinnedArticles(store) {
  const pins = loadNewsPinsStore().pins || [];
  if (!pins.length) return [];
  return pins
    .map((pin) => {
      const article = getArticleById(store, pin.id);
      if (!article || !isArticlePublicReady(article)) return null;
      return { ...article, pinTitle: pin.title || null };
    })
    .filter(Boolean);
}

function renderPinnedNewsBanner({ articles = [], admin = false, csrf = '' } = {}) {
  if (!articles.length) return '';
  const items = articles.map((a) => {
    const originalTitle = displayTitle(a);
    const title = escapeHtml(pinnedBannerTitle(a));
    const actions = admin
      ? `<div class="news-pinned__actions">
      ${renderPinnedRenameForm({
        articleId: a.id,
        currentTitle: String(a.pinTitle || originalTitle).trim(),
        originalTitle,
        csrf,
        returnTo: '/news'
      })}
      ${renderNewsPinButton({
          articleId: a.id,
          pinned: true,
          csrf,
          returnTo: '/news',
          compact: true,
          unpinOnly: true
        })}
    </div>`
      : '';
    return `<li class="news-pinned__item">
      <div class="news-pinned__body">
        <span class="news-pinned__when">${localTimeTag(a.publishedAt, { format: 'date' })}</span>
        <a class="news-pinned__link" href="/news/${encodeURIComponent(a.id)}"><span class="news-pinned__dash" aria-hidden="true">●</span><span class="news-pinned__text">${title}</span></a>
      </div>
      ${actions}
    </li>`;
  }).join('');
  return `<section class="news-pinned" aria-label="News épinglées" data-i18n-aria-label="news.pinned.title">
    <p class="news-pinned__label"><i class="fa-solid fa-thumbtack" aria-hidden="true"></i><span data-i18n="news.pinned.title">News épinglées</span></p>
    <ul class="news-pinned__list">${items}</ul>
  </section>`;
}

function fixWarboundFrenchDisplay(text) {
  let t = String(text || '');
  // EN leftovers
  t = t.replace(/\bWarbound Until Equipped\b/gi, 'lié au compte jusqu’à l’équipement');
  t = t.replace(/\bbecome temporarily Warbound\b/gi, 'devenir temporairement liés au compte');
  t = t.replace(/\bbecome Warbound\b/gi, 'devenir lié au compte');
  t = t.replace(/\btemporairement Warbound\b/gi, 'temporairement liés au compte');
  t = t.replace(/\btemporairement liées? à la guerre\b/gi, 'temporairement liées au compte');
  t = t.replace(/\btemporairement liés? à la guerre\b/gi, 'temporairement liés au compte');
  t = t.replace(/\ben Warbound\b/gi, 'liés au compte');
  t = t.replace(/\bWarbound\b/gi, 'lié au compte');
  // FR calques — preserve agreement (liées / liée / liés / lié)
  t = t.replace(/\bliées\s+à\s+la\s+guerre\b/gi, 'liées au compte');
  t = t.replace(/\bliée\s+à\s+la\s+guerre\b/gi, 'liée au compte');
  t = t.replace(/\bliés\s+à\s+la\s+guerre\b/gi, 'liés au compte');
  t = t.replace(/\blié\s+à\s+la\s+guerre\b/gi, 'lié au compte');
  t = t.replace(/\bliées\s+au\s+compte\s+de\s+guerre\b/gi, 'liées au compte');
  t = t.replace(/\bliée\s+au\s+compte\s+de\s+guerre\b/gi, 'liée au compte');
  t = t.replace(/\bliés\s+au\s+compte\s+de\s+guerre\b/gi, 'liés au compte');
  t = t.replace(/\blié\s+au\s+compte\s+de\s+guerre\b/gi, 'lié au compte');
  t = t.replace(/\btemporairement\s+lié\s+au\s+compte\b/gi, 'temporairement liés au compte');
  return t;
}

function displaySummary(article) {
  let t = bbClean('stripResidualBbText', scrubDisplayText(article.summaryFr || article.summaryEn || ''))
    .replace(/\bMinuit\b/g, 'Midnight');
  return fixWarboundFrenchDisplay(t);
}

function ensureHeadingIdsInBody(html) {
  let auto = 0;
  return String(html || '').replace(/<(h[23])(\b[^<>]*)>/gi, (full, tag, attrs = '') => {
    if (/\bid\s*=/i.test(attrs)) return full;
    auto += 1;
    return `<${tag}${attrs} id="sec-auto-${auto}">`;
  });
}

function repairNestedHrefs(html) {
  return replaceUpToLast(/<\/a>"/gi, String(html || ''),
    /href="<a\s+href="([^"]+)"[^<>]*>[\s\S]*?<\/a>"/gi,
    'href="$1"'
  );
}

/**
 * Migrate legacy inline item chips that used the list-card class `news-item`
 * (broke layout: grid + big padding). New markup uses `news-wh-item`.
 */
function migrateLegacyItemChips(html) {
  let out = String(html || '');
  // <a class="news-item q3" … data-item-id=…> or class="news-item" with item href
  out = out.replace(
    /<a\b([^<>]*\bclass=")([^"]*\bnews-item\b)([^"]*")([^<>]*\b(?:data-item-id|href="https?:\/\/(?:www\.)?wowhead\.com\/item=)[^<>]*)>/gi,
    (full, pre, cls, post, rest) => {
      // Skip /news list cards (no item id / wowhead item link in practice on cards)
      if (!/data-item-id=|wowhead\.com\/item=/i.test(full)) return full;
      let nextCls = cls
        .replace(/\bnews-item\b/g, 'news-wh-item')
        .replace(/\bq([0-5])\b/g, 'news-wh-item--q$1');
      return `<a${pre}${nextCls}${post}${rest}>`;
    }
  );
  out = out.replace(/\bnews-item__icon\b/g, 'news-wh-item__icon');
  out = out.replace(/\bnews-item__name\b/g, 'news-wh-item__name');
  // Treasure Hunter never class-colored
  out = out.replace(/\bTreasure\s+Chasseur\b/gi, 'Treasure Hunter');
  out = out.replace(
    /\bTreasure\s*<span\b[^<>]*\bnews-class--hunter\b[^<>]*>\s*(Hunter|Chasseur)s?\s*<\/span>/gi,
    'Treasure Hunter'
  );
  return out;
}

// 2026-10-28 news-spec-class : module chargé une seule fois ; échec mémorisé (pas de nouvel essai à chaque
// rendu) et un seul avertissement dans les logs. Absent ou cassé → corps affiché tel quel.
let specClassMod; // undefined = pas encore chargé, null = échec
let specClassWarned = false;
function specClassWarn(e) {
  if (specClassWarned) return;
  specClassWarned = true;
  console.warn('[news-spec-class]', e && e.message, "(avertissement unique ; HTML d'origine conservé)");
}
function loadSpecClass() {
  if (specClassMod === undefined) {
    try {
      specClassMod = require('../lib/wow-news-spec-class');
    } catch (e) {
      specClassMod = null;
      specClassWarn(e);
    }
  }
  return specClassMod;
}


// #147 v2: cache expensive displayBody (not the personalized shell: header/CSRF/pin)
const DISPLAY_BODY_CACHE = new Map(); // key → { html, at }
const DISPLAY_BODY_CACHE_MAX = 64;
const DISPLAY_BODY_PIPELINE = '147v2';

function displayBodyCacheKey(article) {
  const crypto = require('crypto');
  const lang = article.bodyHtmlFr ? 'fr' : 'en';
  const raw = String(article.bodyHtmlFr || article.bodyHtmlEn || '');
  const h = crypto.createHash('sha256').update(DISPLAY_BODY_PIPELINE).update('\0').update(raw).digest('hex').slice(0, 24);
  return `${article.id}|${lang}|${h}`;
}

function displayBody(article) {
  const cacheKey = displayBodyCacheKey(article);
  const hit = DISPLAY_BODY_CACHE.get(cacheKey);
  if (hit) {
    // refresh LRU order
    DISPLAY_BODY_CACHE.delete(cacheKey);
    DISPLAY_BODY_CACHE.set(cacheKey, hit);
    return hit.html;
  }

  let html = scrubDisplayText(article.bodyHtmlFr || article.bodyHtmlEn || '');
  // 2026-10-30 news-tags : [major-heading]… → <h2 id> avant enhance (sommaire)
  html = bbClean('cleanBodyEarly', html);
  html = repairNestedHrefs(html);
  html = migrateLegacyItemChips(html);
  // 2026-10-19 model cards (see AGENTS.md): shield .news-model-grid / ul.news-patch-diff
  // (+ item chips, only in such articles) from enhance/glossary. Bodies without these
  // blocks get a no-op protector → byte-identical output for every existing article.
  let modelProt = null;
  try {
    const { protectModelBlocksIfAny } = require('../lib/wow-news-model-cards');
    modelProt = protectModelBlocksIfAny(html, { chips: true, tag: 'MCD' });
    html = modelProt.html;
  } catch {
    modelProt = null;
  }
  // Expansion name safety net on text nodes only
  html = html
    .split(/(<[^<>]+>)/g)
    .map((p) => (p.startsWith('<') ? p : p.replace(/\bMinuit\b/g, 'Midnight')))
    .join('');
  // 2026-10-28 news-spec-class (corps FR seulement) : spé partagée → classe de la source EN (aussi pour les
  // traductions déjà en cache, news 383617) ; titres de spé restés en anglais sous leur classe → FR
  // (« Fire » sous Mage → « Feu »). Doute → rien ; aucun déclencheur → même chaîne ; erreur → HTML conservé.
  const sc = article.bodyHtmlFr ? loadSpecClass() : null;
  if (sc) {
    try {
      if (article.bodyHtmlEn) html = sc.reconcileSharedSpecClasses(html, article.bodyHtmlEn).html;
      html = sc.translateSpecHeadings(html).html;
    } catch (e) {
      specClassWarn(e); // HTML d'origine conservé
    }
  }
  // Live enhance: images, spacing, dungeon structure, class colors, heading ids
  try {
    const { enhanceNewsHtml } = require('../lib/wow-news-enhance');
    html = enhanceNewsHtml(html);
  } catch {
    html = ensureHeadingIdsInBody(html);
  }
  // FR body polish (DaMage→dégâts, Le Kings' Rest→Kings' Rest, table chrome…) even if store is stale
  // #147: skipEnhance — enhance already ran above; polish only text/table passes
  // #147 v2: mapHtmlTextNodes in polish skips .news-dj text (glossary); colorize also skips DJ
  try {
    if (article.bodyHtmlFr) {
      const { polishFrenchBodyHtml } = require('../lib/wow-news-translate');
      html = polishFrenchBodyHtml(html, { skipEnhance: true });
    }
  } catch {
    try {
      if (article.bodyHtmlFr) {
        const { polishFrenchTableChrome } = require('../lib/wow-news-translate');
        html = polishFrenchTableChrome(html);
      }
    } catch {
      /* ignore */
    }
  }
  try {
    const { forceFrenchWowheadHrefs } = require('../lib/wow-news-wowhead');
    html = forceFrenchWowheadHrefs(html);
  } catch {
    /* keep */
  }
  if (modelProt && modelProt.blocks.length) {
    const { finalizeModelBlock } = require('../lib/wow-news-model-cards');
    const { forceFrenchWowheadHrefs } = require('../lib/wow-news-wowhead');
    html = modelProt.restore(html, (b) => finalizeModelBlock(b, { forceFrench: forceFrenchWowheadHrefs }));
  }
  // 2026-10-28 news-items-design : onglets imbriqués, titres dupliqués, champs vides, marquage des
  // tables / listes d'objets (news-items.css). No-op (même chaîne) sans déclencheur.
  try {
    const { fixNewsBlocks } = require('../lib/wow-news-blocks');
    html = fixNewsBlocks(html);
  } catch (e) {
    console.warn('[news-blocks]', e && e.message); // HTML d'origine conservé
  }
  // 2026-11-03 news-currency-icons : monnaies (liens currency=ID) façon Wowhead, « 250 » + icône, nom en
  // infobulle. No-op (même chaîne) sans lien de monnaie ou sans icône connue.
  try {
    const { iconizeCurrencies } = require('../lib/wow-news-blocks');
    html = iconizeCurrencies(html);
  } catch (e) {
    console.warn('[news-currency-icons]', e && e.message); // HTML d'origine conservé
  }
  // 2026-10-30 news-tags : repli final (balises BB minuscules restantes, liens « URL brute »,
  // citations façon Wowhead) — après toutes les conversions, avant le sanitizer.
  html = bbClean('cleanBodyLate', html);
  // 2026-10-01 security batch 3: allow-list sanitizer on the final article HTML
  const out = sanitizeNewsHtml(html);
  DISPLAY_BODY_CACHE.set(cacheKey, { html: out, at: Date.now() });
  if (DISPLAY_BODY_CACHE.size > DISPLAY_BODY_CACHE_MAX) {
    const oldest = DISPLAY_BODY_CACHE.keys().next().value;
    DISPLAY_BODY_CACHE.delete(oldest);
  }
  return out;
}

function displayHeadings(article, precomputedBody) {
  // Always derive from enhanced body so TOC matches rendered structure
  // (dungeon h2, boss h3 added at display time even if store is stale)
  // #147: reuse displayBody from renderArticlePage (was ~2× cost)
  const html = (precomputedBody != null ? precomputedBody : displayBody(article)) || '';
  const fromHtml = [];
  const re = /<(h[23])(\b[^<>]*)>([\s\S]*?)<\/\1>/gi;
  let m;
  while ((m = re.exec(html))) {
    const level = m[1].toLowerCase() === 'h2' ? 2 : 3;
    const attrs = m[2] || '';
    let text = String(m[3] || '').replace(/<[^<>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    if (!text || text.length > 120) continue;
    if (/[.!?]\s/.test(text) && text.length > 70) continue;
    text = polishDisplayTitle(text);
    const id = (attrs.match(/\bid=["']([^"']+)["']/i) || [])[1];
    if (!id) continue;
    fromHtml.push({ id, level, text });
  }

  let headings = fromHtml;
  // #146: journal ability phases are not article chapters
  headings = headings.filter((h) => {
    if (h.level < 3) return true;
    const t = String(h.text || '');
    if (/^Phase\s*\d/i.test(t)) return false;
    if (/^(Abilities|Capacités|Overview|Aperçu|Loot|Butin)$/i.test(t)) return false;
    return true;
  });
  // Long patch notes: TOC = main sections (h2) only. Specs/boss h3 clutter
  // the sidebar and wrong ids (e.g. Patient Zero) confuse navigation.
  const h2 = headings.filter((h) => h.level === 2);
  if (h2.length >= 6) {
    headings = h2.slice(0, 40);
  } else if (headings.length > 36) {
    headings = headings.slice(0, 36);
  }
  return headings;
}

// 2026-10-28 : taille native de la bannière — article.imageWidth/Height (import RSS media:content)
// sinon table figée des articles déjà stockés (lib/wow-news-cover-dims.json, mesurée sur les fichiers).
let coverDimsMap = null;
function coverImageDims(article, img) {
  const ok = (w, h) => Number.isInteger(w) && Number.isInteger(h) && w >= 16 && h >= 16 && w <= 20000 && h <= 20000;
  if (img && img === article?.image) {
    const w = Number(article.imageWidth), h = Number(article.imageHeight);
    if (ok(w, h)) return { width: w, height: h };
  }
  if (!coverDimsMap) {
    try { coverDimsMap = require('../lib/wow-news-cover-dims.json'); } catch { coverDimsMap = {}; }
  }
  const d = img ? coverDimsMap[img] : null;
  return Array.isArray(d) && ok(d[0], d[1]) ? { width: d[0], height: d[1] } : null;
}

/**
 * #147 v3 — corps : forcer lazy hors héro, decoding async.
 * (Le héro est hors body, dans coverHtml.) Ne change pas le design.
 */
/**
 * #147 v3 — URL d’affichage zamimg blog (maxwidth) : même hôte, fichier plus léger.
 * Ne touche pas aux icônes /icons/ ni aux URLs déjà paramétrées.
 */
/** #147 : charger les feuilles /news pour l'écran (le defer print+onload ne s'appliquait pas). */
function deferredStylesheet(href) {
  const h = escapeHtml(href);
  return `<link rel="stylesheet" href="${h}">`;
}

function displayImageUrl(url, maxWidth) {
  const u = String(url || '');
  if (!maxWidth || maxWidth < 64) return u;
  if (!/^https:\/\/wow\.zamimg\.com\/uploads\/blog\/images\//i.test(u)) return u;
  if (/[?&]maxwidth=/i.test(u)) return u;
  return `${u}${u.includes('?') ? '&' : '?'}maxwidth=${maxWidth}`;
}

function optimizeNewsBodyImages(html) {
  // #147 v4: lazy + maxwidth 900 sur blog zamimg (corps) — pas les /icons/ ni /journal/
  return String(html || '').replace(/<img\b([^<>]*)>/gi, (full, attrs) => {
    let a = attrs;
    if (!/\bloading\s*=/i.test(a)) a += ' loading="lazy"';
    else a = a.replace(/\bloading\s*=\s*(["']?)eager\1/i, 'loading="lazy"');
    if (!/\bdecoding\s*=/i.test(a)) a += ' decoding="async"';
    if (!/\breferrerpolicy\s*=/i.test(a)) a += ' referrerpolicy="no-referrer"';
    a = a.replace(/\s*\bfetchpriority\s*=\s*(["']?)[^"'>\s]+\1/gi, '');
    a = a.replace(/\ssrc=(["'])([^"']*)\1/i, (m, q, src) => {
      return ` src=${q}${displayImageUrl(src, 900)}${q}`;
    });
    return `<img${a}>`;
  });
}

function articleImage(article) {

  if (article?.image) return article.image;
  // Fallback: first img in body HTML
  const body = displayBody(article) || article?.bodyHtmlEn || '';
  const m = String(body).match(/<img[^<>]+src=["']([^"']+)["']/i);
  return m ? m[1] : null;
}

// 2026-10-30 news-tags : sommaire inline après l'intro (façon Wowhead), plus de colonne latérale.
// Moins de 2 chapitres → pas de sommaire (Wowhead n'en affiche pas).
function renderArticleToc(headings) {
  if (!headings || headings.length < 2) return '';
  const items = headings.map((h) => {
    const cls = h.level >= 3 ? 'news-toc-inline__l3' : 'news-toc-inline__l2';
    return `<li class="${cls}"><a href="#${escapeHtml(h.id)}">${escapeHtml(h.text)}</a></li>`;
  }).join('');
  return `<nav class="news-toc-inline" aria-label="Sommaire"><p class="news-toc-inline__label" data-i18n="news.toc">Sommaire</p><ol class="news-toc-inline__list">${items}</ol></nav>`;
}

const WOWHEAD_LOGO_SRC = '/assets/wowhead-logo.png?v=20260730';

/** Lien logo Wowhead vers article.url — bas de page article seulement (t599u : ne jamais retirer). */
function renderWowheadSourceLink(url, { className = '' } = {}) {
  const href = escapeHtml(url || 'https://www.wowhead.com/news');
  const extra = className ? ` ${className}` : '';
  return `<a href="${href}" target="_blank" rel="noopener noreferrer" class="news-wowhead-link${extra}" title="Wowhead" aria-label="Wowhead" data-i18n-aria-label="news.source" data-i18n-title="news.source">
    <img src="${WOWHEAD_LOGO_SRC}" alt="Wowhead" class="news-wowhead-logo" width="171" height="100" loading="lazy" decoding="async">
  </a>`;
}

function renderNewsListItems(articles, { admin = false, csrf = '', pinnedIds = [], tag = '' } = {}) {
  if (!articles.length) {
    return `<p class="news-empty" data-i18n="news.empty">Aucune news pour ce filtre pour le moment.</p>`;
  }
  const pinnedSet = new Set((pinnedIds || []).map(String));
  return `<ul class="news-list is-feed" id="news-list">${articles.map((a, idx) => {
    const title = escapeHtml(displayTitle(a));
    const summary = escapeHtml(displaySummary(a));
    const img = articleImage(a);
    const pinned = pinnedSet.has(String(a.id));
    const pinBtn = admin
      ? renderNewsPinButton({
          articleId: a.id,
          pinned,
          csrf,
          returnTo: newsListHref({ tag }),
          compact: true
        })
      : '';
    // #147 v4: maxwidth 320 (pas le JPG plein) ; 3 premiers eager ; au-delà de 12 : data-src (pas de GET)
    const thumbLoading = idx < 3 ? 'eager' : 'lazy';
    const thumbPrio = idx === 0 ? ' fetchpriority="high"' : '';
    const thumbSrc = displayImageUrl(img, 320);
    let thumb = '';
    if (img) {
      if (idx < 12) {
        thumb = `<a class="news-item__thumb" href="/news/${encodeURIComponent(a.id)}" tabindex="-1" aria-hidden="true">
          <img src="${escapeHtml(thumbSrc)}" alt="" width="160" height="90" loading="${thumbLoading}" decoding="async" referrerpolicy="no-referrer"${thumbPrio}>
        </a>`;
      } else {
        thumb = `<a class="news-item__thumb" href="/news/${encodeURIComponent(a.id)}" tabindex="-1" aria-hidden="true">
          <img src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" data-src="${escapeHtml(thumbSrc)}" alt="" width="160" height="90" loading="lazy" decoding="async" referrerpolicy="no-referrer" class="news-item__thumb-deferred">
        </a>`;
      }
    }
    return `<li class="news-item${img ? '' : ' news-item--no-thumb'}">
      ${thumb}
      <div class="news-item__body">
        <div class="news-item__top">
          ${channelBadge(a.channel)}
          ${renderCategoryTags(a)}
          <span class="news-item__when">${localTimeTag(a.publishedAt)}</span>
        </div>
        ${pinBtn
          ? `<div class="news-item__title-row">
          <h2 class="news-item__title"><a href="/news/${encodeURIComponent(a.id)}">${title}</a></h2>
          ${pinBtn}
        </div>`
          : `<h2 class="news-item__title"><a href="/news/${encodeURIComponent(a.id)}">${title}</a></h2>`}
        ${summary ? `<p class="news-item__summary">${summary}</p>` : ''}
      </div>
    </li>`;
  }).join('')}</ul>`;
}

function renderNewsNotifyToggle(user) {
  if (!user?.id) return '';
  let on = false;
  try {
    const db = require('./db');
    on = db.userWantsNewsNotifications(user.id);
  } catch {
    on = Boolean(user.notify_news);
  }
  return `
    <div id="news-notify" class="news-notify${on ? ' is-on' : ''}" data-news-notify>
      <label class="news-notify__control" title="Bell alerts for new translated articles">
        <span class="news-notify__label" data-i18n="news.notify.label">Me notifier</span>
        <span class="news-notify__switch">
          <input type="checkbox" id="news-notify-input" ${on ? 'checked' : ''}>
          <span class="news-notify__track" aria-hidden="true"><span class="news-notify__thumb"></span></span>
        </span>
      </label>
      <span class="news-notify__status" data-news-notify-status hidden aria-live="polite"></span>
    </div>`;
}

function renderNewsViewToggle() {
  return `<div class="news-view" id="news-view" role="group" data-i18n-aria-label="news.viewAria">
      <button type="button" class="news-view__btn is-active" data-news-view="feed" aria-pressed="true" data-i18n-title="news.viewFeed" title="Classic"><i class="fa-solid fa-table-columns" aria-hidden="true"></i></button>
      <button type="button" class="news-view__btn" data-news-view="cards" aria-pressed="false" data-i18n-title="news.viewCards" title="Cards"><i class="fa-solid fa-grip" aria-hidden="true"></i></button>
      <button type="button" class="news-view__btn" data-news-view="list" aria-pressed="false" data-i18n-title="news.viewList" title="List"><i class="fa-solid fa-list" aria-hidden="true"></i></button>
    </div>`;
}

function renderNewsToolbar() {
  return `<div class="news-tabs-row">
      ${renderNewsViewToggle()}
    </div>`;
}

const NEWS_VIEW_SCRIPT = `(function () {
  var list = document.getElementById('news-list');
  var root = document.getElementById('news-view');
  if (!list || !root) return;
  var KEY = 'guez-news-view';
  var mq = window.matchMedia('(max-width: 720px)');
  function isMobile() { return mq.matches; }
  function fromStorage() {
    try { return localStorage.getItem(KEY) || 'feed'; } catch (e) { return 'feed'; }
  }
  function apply(mode) {
    var next = mode === 'list' ? 'list' : (mode === 'cards' ? 'cards' : 'feed');
    if (isMobile()) next = 'feed';
    list.classList.toggle('is-list', next === 'list');
    list.classList.toggle('is-grid', next === 'cards');
    list.classList.toggle('is-feed', next === 'feed');
    var btns = root.querySelectorAll('[data-news-view]');
    for (var i = 0; i < btns.length; i++) {
      var on = (btns[i].getAttribute('data-news-view') || '') === next;
      btns[i].classList.toggle('is-active', on);
      btns[i].setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  }
  root.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-news-view]');
    if (!btn) return;
    var next = btn.getAttribute('data-news-view') || 'feed';
    if (!isMobile()) {
      try { localStorage.setItem(KEY, next); } catch (err) {}
    }
    apply(next);
  });
  function onMq() { apply(fromStorage()); }
  if (mq.addEventListener) mq.addEventListener('change', onMq);
  else if (mq.addListener) mq.addListener(onMq);
  apply(fromStorage());
})();`;

function renderNewsListPage({
  user,
  csrf,
  csrfToken,
  cspNonce,
  tag = '',
  articles,
  facets = [],
  store,
  pinnedArticles = [],
  origin = 'https://guez.io'
}) {
  const admin = isAdmin(user);
  const pinnedIds = pinnedArticles.map((a) => String(a.id));
  const notifyScript = user
    ? `<script src="/assets/news-notify-toggle.js?v=20260731align-event" defer></script>`
    : '';
  const listPath = tag ? `/news?tag=${encodeURIComponent(tag)}` : '/news';
  const listTitle = tag ? `News · ${tag} · guez.io` : 'News · guez.io';
  const listDesc = 'Actualités World of Warcraft (Live & PTR) en français, miroir Wowhead sur guez.io.';
  // #147 v3: preload 1re miniature (candidat LCP liste)
  let listPreload = '';
  try {
    const firstImg = articles && articles[0] ? articleImage(articles[0]) : null;
    // #147 v4: preconnect seul — le preload miniature était inutilisé (LCP liste = texte)
    if (firstImg) {
      listPreload = `<link rel="preconnect" href="https://wow.zamimg.com" crossorigin>`;
    }
  } catch { /* keep */ }
  return `<!doctype html>
<html lang="fr" class="dark">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="robots" content="index,follow">
  ${renderFaviconLink(PWA_DEFAULT_THEME, origin, { includeSocial: false })}
  ${renderSocialMeta({
    title: listTitle,
    description: listDesc,
    url: listPath,
    image: SITE_ICON_URL,
    imageType: 'image/png',
    imageWidth: '512',
    imageHeight: '512',
    type: 'website',
    card: 'summary',
    origin
  })}
  <title>${escapeHtml(listTitle)}</title>
  ${listPreload}
  <style>body { background: #0a0a0a; }${AUTH_LINK_CSS}${SITE_LOGO_CSS}${SITE_FOOTER_CSS}${NEWS_CSS}${user ? ACTIVITY_NOTIFICATIONS_CSS : ''}</style>
  ${deferredStylesheet('/assets/tailwind.css?v=20261007accent')}
  ${renderSitePageHead(user)}
  ${renderClientAuthScript(user, csrfToken, cspNonce)}
  ${notifyScript}
  <script defer src="/assets/news-lazy-thumbs.js?v=20261205n147"></script>
</head>
<body class="text-white">
  <div class="${SITE_PAGE_SHELL} pt-6 pb-12 news-page">
    ${renderSiteHeader(user, 'news', { csrfInput: csrf })}
    <div class="guez-page-head">
      <div class="guez-page-head__main">
        <h1 data-i18n="news.title">News WoW</h1>
      </div>
      ${renderNewsNotifyToggle(user)}
    </div>
    ${renderPinnedNewsBanner({ articles: pinnedArticles, admin, csrf })}
    <div class="news-filters">
      ${renderNewsToolbar()}
      ${renderNewsTagFilters({ activeTag: tag, facets, orphanCount: articles.length })}
    </div>
    <div class="bg-zinc-900 border border-zinc-800 p-5 sm:p-7">
      ${renderNewsListItems(articles, { admin, csrf, pinnedIds, tag })}
    </div>
  </div>
  ${renderSiteFooterWrapped(user)}
  ${LOCAL_DATETIME_SCRIPT}
  ${inlineScript(cspNonce, NEWS_VIEW_SCRIPT)}
</body></html>`;
}

function renderNewsArticlePage({
  user,
  csrf,
  csrfToken,
  cspNonce,
  article,
  pinned = false,
  origin = 'https://guez.io',
  // 2026-10-19: optional, defaults keep /news/:id byte-identical (used by /news/preview/:id)
  robots = 'index,follow',
  extraCss = ''
}) {
  const rawTitle = displayTitle(article);
  const rawDeck = displaySummary(article);
  const title = escapeHtml(rawTitle);
  const deck = escapeHtml(rawDeck);
  let body = displayBody(article);
  // 2026-10-19: model-card CSS only on articles that use it (others unchanged)
  try {
    const { MODEL_CARD_CSS, needsModelCss } = require('../lib/wow-news-model-cards');
    if (needsModelCss(body) && !String(extraCss).includes(MODEL_CARD_CSS)) extraCss = `${MODEL_CARD_CSS}${extraCss}`;
  } catch { /* unstyled blocks still readable */ }
  const img = articleImage(article);
  // Prefer a single full-width cover under the title rule (strip in-body cover duplicate)
  let coverHtml = '';
  let coverPreload = '';
  if (img) {
    const coverRe = /<figure\b[^<>]*class="[^"]*news-figure--cover[^"]*"[^<>]*>[\s\S]*?<\/figure>\s*/i;
    if (coverRe.test(body)) {
      body = body.replace(coverRe, '');
    }
    // Jamais agrandie au-delà de sa largeur native (Wowhead n'a parfois qu'un 596 px) : cadre plafonné
    // à largeur native + bordure 2 px, centré ; inconnue → news-wowhead.js le fait au chargement.
    const dims = coverImageDims(article, img);
    // #147 v4: cadre CSS plafonné à la largeur native, mais attributs width/height = taille d'affichage
    // (maxwidth 1200) pour éviter un decode/LCP planifié en 3840×2160.
    const fit = dims ? ` news-article-cover--fit" style="max-width:${Math.min(dims.width, 1200) + 2}px` : '';
    let wh = ' width="1200" height="675"';
    if (dims && dims.width > 0 && dims.height > 0) {
      const dw = Math.min(dims.width, 1200);
      const dh = Math.max(1, Math.round((dims.height / dims.width) * dw));
      wh = ` width="${dw}" height="${dh}"`;
    }
    // #147 v3/v4: LCP — eager + high + maxwidth affichage (og:image garde le full)
    const coverSrc = displayImageUrl(img, 1200);
    coverHtml = `<figure class="news-article-cover${fit}"><img src="${escapeHtml(coverSrc)}" alt="" loading="eager" fetchpriority="high" decoding="async" referrerpolicy="no-referrer"${wh}></figure>`;
    coverPreload = `<link rel="preconnect" href="https://wow.zamimg.com" crossorigin>\n  <link rel="preload" as="image" href="${escapeHtml(coverSrc)}" fetchpriority="high">`;
    // Drop body imgs that duplicate the cover URL (would steal LCP if lazy-loaded first)
    try {
      const u = String(img);
      body = String(body).replace(/<img\b[^<>]*>/gi, (tag) => {
        const m = /\ssrc=(["'])([^"']*)\1/i.exec(tag);
        return m && m[2] === u ? '' : tag;
      });
      body = body.replace(/<figure\b([^<>]*class="[^"]*news-figure[^"]*"[^<>]*)>\s*<\/figure>\s*/gi, '');
    } catch { /* keep */ }
  }
  body = optimizeNewsBodyImages(body);
  // #146: drop body lede that restates the deck (summaryFr / summaryEn)
  if (rawDeck) {
    body = String(body || '').replace(/^\s*<p>([\s\S]*?)<\/p>\s*/, (full, inner) => {
      const p = String(inner).replace(/<[^<>]+>/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
      const s = String(rawDeck).replace(/\s+/g, ' ').trim().toLowerCase();
      if (!p) return full;
      if (p.slice(0, 40) === s.slice(0, 40)) return '';
      if (p.includes('datamin') && s.includes('datamin')) return '';
      return full;
    });
  }
  const headings = displayHeadings(article, body);
  const toc = renderArticleToc(headings);
  if (toc) body = bbClean('insertInlineToc', body, toc, headings[0].id);
  body = bbClean('youtubeFacades', body);
  const ytFacadeJs = /\bnews-yt__btn\b/.test(body) && loadBbClean()?.YT_FACADE_JS
    ? inlineScript(cspNonce, loadBbClean().YT_FACADE_JS)
    : '';
  const djJs = /\bdata-news-dj\b/.test(body)
    ? inlineScript(cspNonce, `(function(){function setOn(el,on){if(!el)return;if(on)el.classList.add('is-active');else el.classList.remove('is-active');}function setHidden(el,on){if(!el)return;if(on)el.classList.add('is-hidden');else el.classList.remove('is-hidden');}function bind(root){root.querySelectorAll('.news-dj__tab').forEach(function(tab){tab.addEventListener('click',function(){var i=tab.getAttribute('data-dj-boss');root.querySelectorAll('.news-dj__tab').forEach(function(b){setOn(b,b===tab);});root.querySelectorAll('.news-dj__boss').forEach(function(p){setHidden(p,p.getAttribute('data-dj-boss')!==i);});});});root.querySelectorAll('.news-dj__boss').forEach(function(boss){boss.querySelectorAll('.news-dj__subtab').forEach(function(tab){tab.addEventListener('click',function(){var sub=tab.getAttribute('data-dj-sub');boss.querySelectorAll('.news-dj__subtab').forEach(function(b){setOn(b,b===tab);});boss.querySelectorAll('.news-dj__subpanel').forEach(function(p){setHidden(p,p.getAttribute('data-dj-subpanel')!==sub);});});});});}document.querySelectorAll('[data-news-dj]').forEach(bind);})();`)
    : '';
  const hasWowheadTips = /news-spell|data-spell-id|data-item-id|news-tooltip-host|wowhead\.com/.test(body);
  const wowheadPower = hasWowheadTips
    ? `${inlineScript(cspNonce, 'window.whTooltips={colorLinks:false,iconizeLinks:false,renameLinks:false,domain:"fr"};')}\n  <script src="https://wow.zamimg.com/widgets/power.js" defer></script>\n  <script src="/assets/news-wowhead.js?v=20261205formula2" defer></script>`
    : `<script src="/assets/news-wowhead.js?v=20261205formula2" defer></script>`;
  const pageTitle = `${rawTitle} · News guez.io`;
  const pagePath = `/news/${encodeURIComponent(article.id)}`;
  const ogImage = absoluteUrl(img, origin) || SITE_ICON_URL;
  const hasCover = Boolean(img);

  return `<!doctype html>
<html lang="fr" class="dark">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="robots" content="${escapeHtml(robots)}">
  ${renderFaviconLink(PWA_DEFAULT_THEME, origin, { includeSocial: false })}
  ${renderSocialMeta({
    title: pageTitle,
    description: rawDeck || 'Actualité World of Warcraft sur guez.io.',
    url: pagePath,
    image: ogImage,
    imageType: hasCover ? '' : 'image/png',
    imageWidth: hasCover ? '' : '512',
    imageHeight: hasCover ? '' : '512',
    type: 'article',
    card: hasCover ? 'summary_large_image' : 'summary',
    origin
  })}
  <title>${escapeHtml(pageTitle)}</title>
  ${coverPreload}
  <style>body { background: #0a0a0a; }${AUTH_LINK_CSS}${SITE_LOGO_CSS}${SITE_FOOTER_CSS}${NEWS_CSS}${extraCss}${user ? ACTIVITY_NOTIFICATIONS_CSS : ''}</style>
  ${deferredStylesheet('/assets/tailwind.css?v=20261007accent')}
  ${deferredStylesheet('/assets/news-items.css?v=20261103align')}
  ${renderSitePageHead(user)}
  ${renderClientAuthScript(user, csrfToken, cspNonce)}
  ${wowheadPower}
  <script src="/assets/news-lightbox.js?v=20261006a" defer></script>
  <script defer src="/assets/news-lazy-thumbs.js?v=20261205n147"></script>
</head>
<body class="text-white">
  <div class="${SITE_PAGE_SHELL} pt-6 pb-12 news-page news-page--article">
    ${renderSiteHeader(user, 'news', { csrfInput: csrf })}
    <a href="/news" class="news-back" data-i18n="news.back">← Retour aux news</a>
    <div class="news-article-layout">
      <article class="news-article-main">
        <header class="news-article-header">
          <div class="news-article-kicker">
            <div class="news-article-kicker__main">
              ${channelBadge(article.channel)}
              ${renderCategoryTags(article)}
              <span class="news-item__when">${localTimeTag(article.publishedAt)}</span>
            </div>
            ${isAdmin(user) ? renderNewsPinButton({
              articleId: article.id,
              pinned,
              csrf,
              returnTo: `/news/${encodeURIComponent(article.id)}`
            }) : ''}
          </div>
          <h1 class="news-article-title">${title}</h1>
          ${deck ? `<p class="news-article-deck">${deck}</p>` : ''}
        </header>
        <hr class="news-article-rule" aria-hidden="true">
        ${coverHtml}
        <div class="news-article-body">${body}</div>
        <p class="news-source-note news-source-note--row">
          ${renderWowheadSourceLink(article.url)}
        </p>
        <a href="/news" class="news-back news-back--bottom" data-i18n="news.back">← Retour aux news</a>
      </article>
    </div>
  </div>
  ${renderSiteFooterWrapped(user)}
  ${LOCAL_DATETIME_SCRIPT}
  ${ytFacadeJs}
  ${djJs}
</body></html>`;
}

function resolveFullUser(db, sessionUser) {
  if (!sessionUser?.id) return null;
  return db.getUserById(sessionUser.id) || null;
}

function registerNewsRoutes(app, { db, getSessionUser }) {
  // Public: logged-in and guests
  function attachNewsUser(req, _res, next) {
    const sessionUser = getSessionUser(req);
    req.newsUser = resolveFullUser(db, sessionUser);
    next();
  }

  app.get(['/news', '/news/'], attachNewsUser, (req, res) => {
    const csrfToken = issueCsrfToken(req, res);
    const csrf = csrfField(csrfToken);
    const rawTag = String(req.query.tag || '').trim().toLowerCase();
    const tag = isKnownNewsTagId(rawTag) ? rawTag : '';
    const store = loadWowNewsStore();
    // Always Live + PTR mixed (channel tabs removed)
    const pool = listArticles(store, { channel: 'all', limit: 80 });
    const facets = collectNewsTagFacets(pool);
    let articles = pool;
    if (tag) {
      articles = pool.filter((a) => articleMatchesTag(a, tag));
    }
    // Keep list length reasonable
    articles = articles.slice(0, 50);
    const pinnedArticles = resolvePinnedArticles(store);
    res.send(renderNewsListPage({
      user: req.newsUser,
      csrf,
      csrfToken,
      cspNonce: res.locals.cspNonce,
      tag,
      articles,
      facets,
      store,
      pinnedArticles,
      origin: requestOrigin(req)
    }));
  });

  app.get('/news/:id', attachNewsUser, (req, res) => {
    const store = loadWowNewsStore();
    const article = getArticleById(store, req.params.id);
    // Live / PTR only, and fully translated (pending stays in background)
    if (!article || !isArticlePublicReady(article)) {
      return res.status(404).send('Not found');
    }

    const csrfToken = issueCsrfToken(req, res);
    const csrf = csrfField(csrfToken);
    res.send(renderNewsArticlePage({
      user: req.newsUser,
      csrf,
      csrfToken,
      cspNonce: res.locals.cspNonce,
      article,
      pinned: isPinned(article.id),
      origin: requestOrigin(req)
    }));
  });

  app.post('/news/:id/pin', attachNewsUser, (req, res) => {
    const user = req.newsUser;
    if (!isAdmin(user)) return res.status(403).send('Forbidden');
    const id = normalizeId(req.params.id);
    const returnTo = newsPinReturnTo(req.body?.returnTo, id ? `/news/${id}` : '/news');
    if (!id) return res.redirect('/news');
    const store = loadWowNewsStore();
    const article = getArticleById(store, id);
    const raw = req.body?.pinned;
    const currentlyPinned = isPinned(id);
    const wantPinned = raw === undefined || raw === ''
      ? !currentlyPinned
      : raw === true || raw === 1 || raw === '1' || raw === 'true' || raw === 'on';
    if (wantPinned && (!article || !isArticlePublicReady(article))) {
      return res.redirect(returnTo);
    }
    try {
      setPinned(id, { pinned: wantPinned, username: user.username });
    } catch {
      /* ignore invalid id */
    }
    res.redirect(returnTo);
  });

  app.post('/news/:id/pin-title', attachNewsUser, (req, res) => {
    const user = req.newsUser;
    if (!isAdmin(user)) return res.status(403).send('Forbidden');
    const id = normalizeId(req.params.id);
    const returnTo = newsPinReturnTo(req.body?.returnTo, '/news');
    if (!id || !isPinned(id)) return res.redirect(returnTo);
    const article = getArticleById(loadWowNewsStore(), id);
    const original = article ? displayTitle(article) : '';
    const incoming = String(req.body?.title || '');
    const sameAsOriginal = original && incoming.replace(/\s+/g, ' ').trim() === original;
    try {
      setPinnedTitle(id, sameAsOriginal ? '' : incoming, { username: user.username });
    } catch {
      /* ignore invalid id / not pinned */
    }
    res.redirect(returnTo);
  });

  app.get('/api/news', attachNewsUser, (req, res) => {
    const raw = String(req.query.channel || 'all').toLowerCase();
    const channel = ['live', 'ptr', 'all'].includes(raw) ? raw : 'all';
    const rawTag = String(req.query.tag || '').trim().toLowerCase();
    const tag = isKnownNewsTagId(rawTag) ? rawTag : '';
    const store = loadWowNewsStore();
    let list = listArticles(store, { channel, limit: 80 });
    const facets = collectNewsTagFacets(list);
    if (tag) list = list.filter((a) => articleMatchesTag(a, tag));
    const limit = Number(req.query.limit) || 40;
    const pinnedIds = listPinnedIds();
    const pinnedSet = new Set(pinnedIds);
    const articles = list.slice(0, limit).map((a) => ({
      id: a.id,
      channel: a.channel,
      categories: a.categories,
      tags: deriveNewsTags(a).map((t) => t.id),
      publishedAt: a.publishedAt,
      title: displayTitle(a),
      summary: displaySummary(a),
      url: a.url,
      translationStatus: a.translationStatus,
      pinned: pinnedSet.has(String(a.id)),
      href: `/news/${a.id}`
    }));
    const pinned = resolvePinnedArticles(store).map((a) => ({
      id: a.id,
      title: pinnedBannerTitle(a),
      href: `/news/${a.id}`
    }));
    res.json({
      fetchedAt: store.fetchedAt,
      updatedAt: store.updatedAt,
      channel,
      tag: tag || null,
      facets,
      count: articles.length,
      pinned,
      articles
    });
  });
}

module.exports = { registerNewsRoutes, renderNewsArticlePage };
