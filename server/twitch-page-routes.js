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
const path = require('path');
const { loadStore } = require('../lib/site-access');
const {
  getTwitchLiveSummaryResponse,
  twitchLiveSummaryPath,
  normalizeRegionId
} = require('../lib/twitch-handles');

function publicVipHandles() {
  try {
    const vips = loadStore().vips || [];
    return vips
      .map((row) => String(row && row.handle || '').trim().toLowerCase())
      .filter(Boolean);
  } catch {
    return [];
  }
}

function bootScript(boot, cspNonce) {
  if (!boot) return '';
  const json = JSON.stringify(boot).replace(/</g, '\\u003c');
  return inlineScript(cspNonce, `window.__GUEZ_TWITCH_BOOT__=${json};`);
}

const TWITCH_PAGE_CSS = `
.gt-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 14px;
  margin: 0 0 12px;
}
.gt-head h1 { margin: 0; font-size: 17px; font-weight: 600; letter-spacing: -0.02em; }
.gt-view {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  margin-left: auto;
}
.gt-view__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 2.15rem;
  height: 2.15rem;
  padding: 0;
  border: 1px solid #3f3f46;
  border-radius: 0;
  background: rgba(39, 39, 42, 0.55);
  color: #a1a1aa;
  cursor: pointer;
}
.gt-view__btn:hover { color: #e4e4e7; border-color: #52525b; }
.gt-view__btn.is-active {
  color: var(--guez-accent);
  border-color: rgb(var(--guez-accent-rgb) / 0.55);
  background: rgba(6, 78, 59, 0.28);
}
.gt-sub { color: #8a8a8a; font-size: 14px; }
.gt-filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin: 0 0 14px;
  padding-bottom: 12px;
  border-bottom: 1px solid #1a1a1e;
}
.gt-filters:empty { display: none; }
.gt-filter { display: inline-flex; align-items: center; gap: 6px; color: #8a8a8a; font-size: 12.5px; }
.gt-filter select {
  height: 34px;
  padding: 0 28px 0 10px;
  background: #1a1a1a url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='10' viewBox='0 0 24 24' fill='none' stroke='%238a8a8a' stroke-width='2.4'%3E%3Cpath d='M6 9l6 6 6-6'/%3E%3C/svg%3E") no-repeat right 10px center;
  color: #f0f0f0;
  border: 1px solid #2e2e2e;
  border-radius: 2px;
  font: 13px inherit;
  -webkit-appearance: none;
  appearance: none;
  cursor: pointer;
}
.gt-class-row { display: inline-flex; flex-wrap: wrap; gap: 4px; }
.gt-class {
  width: 26px;
  height: 26px;
  padding: 2px;
  border: 1px solid transparent;
  background: transparent;
  border-radius: 2px;
  opacity: 0.38;
  cursor: pointer;
}
.gt-class img { width: 20px; height: 20px; display: block; object-fit: cover; }
.gt-class.is-live { opacity: 1; }
.gt-class.is-active { opacity: 1; border-color: var(--class-accent, #f0f0f0); }
.gt-filter-meta { margin-left: auto; color: #5c5c5c; font-size: 12px; font-variant-numeric: tabular-nums; }
.gt-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(186px, 1fr)); gap: 6px; }
.gt-app[data-view="list"] .gt-grid { display: none; }
.gt-app[data-view="grid"] .gt-list { display: none; }
.gt-card, .gt-row {
  background: #0e0e10;
  border: 1px solid #1a1a1e;
  border-radius: 2px;
  min-width: 0;
  color: #f0f0f0;
}
.gt-card {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px 10px 40px;
}
.gt-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border-radius: 0;
  border-left: 0;
  border-right: 0;
  border-top: 0;
}
.gt-list { border: 1px solid #1a1a1e; border-radius: 2px; background: #0e0e10; }
.gt-spec { width: 34px; height: 34px; object-fit: cover; flex-shrink: 0; background: #1c1c1c; }
.gt-row .gt-spec { width: 28px; height: 28px; }
.gt-identity { display: flex; align-items: center; gap: 8px; min-width: 0; }
.gt-row .gt-identity { flex: 1 1 auto; min-width: 0; overflow: hidden; }
.gt-idtext { display: flex; flex-direction: column; justify-content: center; min-width: 0; gap: 1px; flex: 1; }
.gt-name-row { display: flex; align-items: center; gap: 6px; min-width: 0; }
.gt-idline { display: flex; align-items: baseline; gap: 6px; min-width: 0; flex: 1; }
.gt-idtext .gt-name, .gt-idtext .gt-handle, .gt-idline .gt-name, .gt-idline .gt-handle {
  min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.gt-idline .gt-name { flex: 0 0 auto; }
.gt-idline .gt-handle { flex: 0 1 auto; }
.gt-row .gt-viewers {
  flex: 0 2 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.gt-vip {
  position: relative;
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  height: 14px;
  padding: 0 4px;
  border: 1px solid rgba(251, 191, 36, 0.7);
  background: rgba(76, 29, 149, 0.45);
  color: #fbbf24;
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 0.04em;
  line-height: 1;
  cursor: help;
}
.gt-vip-pop {
  position: fixed;
  z-index: 80;
  width: max-content;
  max-width: 16.5rem;
  padding: 6px 8px;
  background: #0a0a0c;
  border: 1px solid rgba(251, 191, 36, 0.45);
  color: #e4e4e7;
  font-size: 11px;
  font-weight: 500;
  letter-spacing: 0;
  line-height: 1.35;
  text-transform: none;
  white-space: normal;
  text-align: left;
  pointer-events: none;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45);
}
.gt-vip-pop[hidden] { display: none; }
.gt-idline .gt-vip { align-self: center; }
/* WoW Forever : logo officiel après le nom / handle (stream Forever dans la catégorie WoW de Twitch) */
.gt-forever {
  flex: 0 0 auto;
  display: block;
  width: 37px;
  height: 30px;
  margin: -4px 0;
  cursor: help;
}
.gt-idline .gt-forever { align-self: center; }
.gt-card .gt-handle { font-size: 12px; line-height: 1.2; }
.gt-main { min-width: 0; display: flex; flex-direction: column; gap: 2px; flex: 1; }
.gt-row .gt-main { flex-direction: row; align-items: baseline; gap: 8px; flex-wrap: wrap; }
.gt-name { color: #f0f0f0; font-size: 15px; font-weight: 600; line-height: 1.25; text-decoration: none; }
.gt-name:hover { text-decoration: underline; }
.gt-handle, .gt-meta, .gt-viewers { color: #8a8a8a; font-size: 11px; }
.gt-score { font-weight: 600; font-size: 15px; font-variant-numeric: tabular-nums; }
.gt-row .gt-score { margin-left: auto; font-size: 14px; }
.gt-card-foot {
  position: absolute;
  left: 10px;
  right: 8px;
  bottom: 8px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.gt-card-foot .gt-viewers {
  margin: 0;
  min-width: 0;
  flex: 1 1 auto;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.gt-card-foot-end {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin-left: auto;
  flex: 0 0 auto;
}
.gt-card-foot .gt-score { margin: 0; font-size: 14px; }
.gt-card-foot .gt-g { position: static; }
.gt-g {
  width: 30px;
  height: 30px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1px solid #2e2e2e;
  border-radius: 2px;
  background: #1c1c1c;
  color: #f0f0f0;
  text-decoration: none;
  font-weight: 700;
  flex-shrink: 0;
}
.gt-g:hover { border-color: #8a8a8a; }
.gt-empty { color: #8a8a8a; margin: 12px 0; }
/* twitch-row-g 2026-10-08 : G plus grand dans les lignes (vue liste, mobile ET desktop, même composant .gt-row) :
   glyphe 18px dans une boîte de 20px, sans cadre, zone tactile 30x30 conservée (hauteur de ligne inchangée). */
.gt-row .gt-g {
  box-sizing: border-box;
  width: 30px;
  min-width: 30px;
  height: 30px;
  padding: 5px;
  border: 0;
  border-radius: 0;
  background: transparent;
  color: #8a8a8a;
  font-size: 18px;
  line-height: 20px;
  transition: color 0.15s ease;
}
.gt-row .gt-g:hover, .gt-row .gt-g:focus, .gt-row .gt-g:focus-visible, .gt-row .gt-g:active { color: #ff8000; border: 0; background: transparent; outline: none; }
/* twitch-mobile-g 2026-10-08 : sur mobile, G nu (sans cadre), gris puis orange au survol/focus */
@media (max-width: 767px) {
  .gt-g {
    width: auto;
    min-width: 24px;
    height: 30px;
    padding: 0 4px;
    border: 0;
    border-radius: 0;
    background: transparent;
    color: #8a8a8a;
    font-size: 15px;
    line-height: 1;
    transition: color 0.15s ease;
    -webkit-tap-highlight-color: transparent;
  }
  .gt-g:hover, .gt-g:focus, .gt-g:focus-visible, .gt-g:active { color: #ff8000; border: 0; background: transparent; outline: none; }
}
/* twitch-mobile 2026-10-08 : mise en page mobile façon guez.dev/twitch (liste compacte), identité guez.io. Desktop inchangé. */
.gt-filters-toggle, .gt-row .gt-vs { display: none; }
@media (max-width: 767px) {
  body .gt-shell { padding-left: 10px; padding-right: 10px; }
  .gt-app { overflow-x: clip; }
  .gt-head { gap: 8px; margin: 0 0 12px; }
  .gt-head h1 { order: 1; font-size: 17px; font-weight: 600; }
  /* mobile : liste uniquement, sélecteur grille/liste masqué (le choix desktop reste enregistré) */
  .gt-view { display: none; }
  .gt-app[data-view] .gt-grid { display: none; }
  .gt-app[data-view] .gt-list { display: block; }
  .gt-sub { order: 2; flex: 1 0 100%; font-size: 14px; color: #8a8a8a; }
  .gt-filters-toggle {
    display: inline-flex;
    align-items: center;
    height: 32px;
    margin: 0 0 8px;
    padding: 0 10px;
    border: 1px solid #2e2e2e;
    border-radius: 0;
    background: #1a1a1e;
    color: #f0f0f0;
    font-family: inherit;
    font-size: 12px;
    font-weight: 600;
    line-height: 1;
    cursor: pointer;
  }
  .gt-filters-toggle[hidden] { display: none; }
  .gt-filters-toggle:hover, .gt-filters-toggle:focus-visible { border-color: #ff8000; color: #ff8000; outline: none; }
  .gt-app.gt-filters-collapsed .gt-filters { display: none; }
  .gt-filters {
    gap: 8px 12px;
    margin: 0 0 12px;
    padding: 8px 10px;
    border: 1px solid #1a1a1e;
    border-radius: 0;
    background: #0e0e10;
  }
  .gt-filter { font-size: 12px; }
  .gt-filter select { height: 28px; padding: 0 24px 0 8px; border-radius: 0; font-size: 12px; background-position: right 8px center; }
  .gt-filter select:hover, .gt-filter select:focus-visible { border-color: #ff8000; outline: none; }
  .gt-class { border-radius: 0; }
  .gt-filter-meta { flex: 1 0 100%; margin-left: 0; }
  .gt-list, .gt-card { border-radius: 0; }
  .gt-row { gap: 8px; padding: 8px; }
  .gt-row:last-child { border-bottom: 0; }
  .gt-row .gt-spec { width: 28px; height: 28px; }
  .gt-row .gt-identity { gap: 8px; }
  .gt-row .gt-name { font-size: 14px; }
  .gt-row .gt-idline .gt-name { flex: 0 1 auto; }
  .gt-row .gt-handle { display: none; }
  .gt-row .gt-forever { width: 31px; height: 25px; margin: 0; }
  .gt-row .gt-viewers { font-size: 11px; color: #8a8a8a; }
  .gt-row .gt-vl { display: none; }
  .gt-row .gt-vs { display: inline; }
  .gt-row .gt-score { font-size: 14px; font-weight: 600; }
  .gt-row.is-vip { box-shadow: inset 2px 0 0 #ff8000; }
  body:has(.guez-rail) .gt-app .gt-row:is(:hover, :focus-within) { border-color: #1a1a1e !important; box-shadow: inset 0 0 0 1px #ff8000; }
  body:has(.guez-rail) .gt-app .gt-row:last-child:is(:hover, :focus-within) { border-color: transparent !important; }
}
`;

function renderTwitchPage({ user, csrf, csrfToken, cspNonce, boot }) {
  // #150 : boot + guez-twitch.js right after #guez-twitch-app (classic, no defer).
  // defer-at-end waited for full parse (footer) + late script discovery; empty shell until DCL.
  // Header still injects blocking guez-rail.js (ticker) before the app — out of this file.
  return `<!doctype html>
<html lang="en" class="dark">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  ${FAVICON_LINK}
  <title>Twitch · guez.io</title>
  <style>body { background: #0a0a0a; }${AUTH_LINK_CSS}${SITE_LOGO_CSS}${SITE_FOOTER_CSS}${TWITCH_PAGE_CSS}${ACTIVITY_NOTIFICATIONS_CSS}</style>
  ${renderSitePageHead(user)}
  ${renderClientAuthScript(user, csrfToken, cspNonce)}
  <link rel="stylesheet" href="/assets/tailwind.css?v=20261007accent">
  <link rel="preload" href="/assets/guez-twitch.js?v=20261206early" as="script">
</head>
<body class="text-white">
  <div class="${SITE_PAGE_SHELL} gt-shell pt-6 pb-12">
    ${renderSiteHeader(user, 'twitch', { csrfInput: csrf })}
    <div id="guez-twitch-app" class="gt-app" data-view="grid">
      <div class="gt-head">
        <h1>Twitch</h1>
        <span class="gt-sub" id="gt-sub"></span>
        <div class="gt-view" role="group" aria-label="Display">
          <button type="button" class="gt-view__btn is-active" data-gt-view="grid" aria-pressed="true" title="Grid" aria-label="Grid"><i class="fa-solid fa-grip" aria-hidden="true"></i></button>
          <button type="button" class="gt-view__btn" data-gt-view="list" aria-pressed="false" title="List" aria-label="List"><i class="fa-solid fa-list" aria-hidden="true"></i></button>
        </div>
      </div>
      <button type="button" class="gt-filters-toggle" id="gt-filters-toggle" data-gt-filters-toggle aria-controls="gt-filters" aria-expanded="true" hidden>Filters</button>
      <div class="gt-filters" id="gt-filters" role="group" aria-label="Stream filters"></div>
      <div id="gt-grid" class="gt-grid"></div>
      <div id="gt-list" class="gt-list"></div>
      <p id="gt-empty" class="gt-empty" hidden></p>
    </div>
  ${bootScript(boot, cspNonce)}
  <script src="/assets/guez-twitch.js?v=20261206early"></script>
  </div>
  ${renderSiteFooterWrapped(user)}
</body></html>`;
}

function registerTwitchPageRoutes(app, { db, getSessionUser, ROOT, DATA_DIR }) {
  const cachePath = path.join(DATA_DIR, 'twitch-profiles-cache.json');

  app.get('/twitch', async (req, res) => {
    const sessionUser = getSessionUser(req);
    const user = sessionUser ? db.getUserById(sessionUser.id) : null;
    const csrfToken = issueCsrfToken(req, res);
    const csrf = csrfField(csrfToken);
    let boot = null;
    try {
      const regionId = normalizeRegionId(req.query.region);
      const summaryPath = twitchLiveSummaryPath(DATA_DIR, regionId);
      // Same fast path as /api/twitch-live-summary without refresh=1: read cache file only.
      const summary = await getTwitchLiveSummaryResponse(ROOT, cachePath, summaryPath, {
        refreshLive: false,
        regionId
      });
      if (summary && Array.isArray(summary.liveEntries)) {
        boot = {
          liveCount: summary.liveCount,
          liveEntries: summary.liveEntries,
          liveCharacters: summary.liveCharacters,
          updatedAt: summary.updatedAt || null,
          vipHandles: publicVipHandles()
        };
      }
    } catch (err) {
      console.error('[twitch-page-boot]', err);
    }
    res.setHeader('Cache-Control', 'no-store');
    res.send(renderTwitchPage({
      user,
      csrf,
      csrfToken,
      cspNonce: res.locals.cspNonce,
      boot
    }));
  });
}

module.exports = { registerTwitchPageRoutes };
