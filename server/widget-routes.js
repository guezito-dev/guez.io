/**
 * Public stream widgets.
 * GET /widget/rank?player=Djusko-Voljin
 * GET /api/rank?player=Djusko-Voljin
 * GET /api/player-suggest?q=Dkavc
 */

const { buildWidgetPayload } = require('../lib/widget-rank-data');
const { buildRankAutocompleteChoices } = require('../lib/discord-rank-command');
const { newCspNonce, buildContentSecurityPolicy, inlineScript } = require('../lib/csp');

const REFRESH_SEC = 300;
const GUEZ_ICON = '/icon.png';
const RIO_ICON = 'https://assets.rpglogs.com/img/warcraft/raiderio_square_xl.png';
const WCL_ICON = 'https://assets.rpglogs.com/img/warcraft/favicon.png?v=4';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function playerQueryFromReq(req) {
  const q = req.query || {};
  return String(q.player || q.name || '').trim();
}

function isOverlay(req) {
  const v = String(req.query?.overlay || req.query?.obs || '').toLowerCase();
  return v === '1' || v === 'true' || v === 'yes';
}

function requestedTab(req) {
  const t = String(req.query?.tab || 'keys').toLowerCase();
  return t === 'equipment' || t === 'gear' ? 'equipment' : 'keys';
}

function renderHelpPage(overlay) {
  return `<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex">
  <title>guez.io rank widget</title>
  <style>${WIDGET_CSS}</style>
</head>
<body class="${overlay ? 'is-overlay' : ''}">
  <article class="rank-widget rank-widget--help">
    <p class="rank-widget__help-title">Rank widget</p>
    <p class="rank-widget__help-body">Add a player as Name-Realm.</p>
    <p class="rank-widget__help-url">/widget/rank?player=Djusko-Voljin</p>
    <p class="rank-widget__help-body">OBS: add Browser Source with <code>?overlay=1</code> for a transparent background. Tabs: <code>tab=keys</code> or <code>tab=equipment</code>.</p>
  </article>
</body>
</html>`;
}

function renderErrorPage(overlay, message) {
  return `<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex">
  <title>guez.io rank widget</title>
  <style>${WIDGET_CSS}</style>
</head>
<body class="${overlay ? 'is-overlay' : ''}">
  <article class="rank-widget rank-widget--error">
    <p class="rank-widget__help-title">Rank widget</p>
    <p class="rank-widget__help-body">${escapeHtml(message)}</p>
  </article>
</body>
</html>`;
}

function dash() {
  return '…';
}

function dpsTipAttrs(run) {
  if (run.parse == null) return '';
  const pct = `${run.parse}%`;
  const color = run.parseColor || run.dpsColor || '';
  const colorAttr = color ? ` data-dps-key-pct-color="${escapeHtml(color)}"` : '';
  return ` data-dps-key-pct="${escapeHtml(pct)}" data-dps-pct-metric="key"${colorAttr}`;
}

function renderKeysPanel(data) {
  const keys = data.keys || [];
  if (!keys.length) {
    return `<p class="rank-widget__empty">No timed keys.</p>`;
  }
  const rows = keys.map((run) => {
    const dpsStyle = run.dpsColor ? ` style="color:${escapeHtml(run.dpsColor)}"` : '';
    const dps = run.dps || dash();
    const tip = dpsTipAttrs(run);
    const tipClass = tip ? ' rank-widget__dps--tip' : '';
    const inner = `<img src="${escapeHtml(run.icon)}" alt="" width="20" height="20">
        <span class="rank-widget__dung" title="${escapeHtml(run.title)}">${escapeHtml(run.abbr)}</span>
        <span class="rank-widget__lvl">+${escapeHtml(String(run.level))}</span>`;
    const dung = run.wclUrl
      ? `<a class="rank-widget__dung-link" href="${escapeHtml(run.wclUrl)}" target="_blank" rel="noopener">${inner}</a>`
      : `<span class="rank-widget__dung-link">${inner}</span>`;
    return `<tr>
      <td>${dung}</td>
      <td class="rank-widget__rem">${escapeHtml(run.remaining)}</td>
      <td class="rank-widget__dps${tipClass}"${dpsStyle}${tip}>${escapeHtml(dps)}</td>
    </tr>`;
  }).join('');
  return `<table class="rank-widget__keys">
    <thead>
      <tr>
        <th>Dungeon</th>
        <th>Rem.</th>
        <th>DPS</th>
      </tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>`;
}

function renderWowheadAttrs(item) {
  if (!item?.wowheadUrl) return '';
  const data = item.wowheadData ? ` data-wowhead="${escapeHtml(item.wowheadData)}"` : '';
  return `href="${escapeHtml(item.wowheadUrl)}" target="_blank" rel="noopener noreferrer"${data}`;
}

function renderWowheadTooltipAssets(nonce) {
  return `${inlineScript(nonce, 'window.whTooltips={colorLinks:false,iconizeLinks:false,renameLinks:false,domain:"fr"};')}
  <script src="https://wow.zamimg.com/widgets/power.js" defer></script>`;
}

function renderEquipmentPanel(data) {
  const gear = data.gear || { slots: [], sets: [] };
  if (!gear.slots?.length) {
    return `<p class="rank-widget__empty">No equipment.</p>`;
  }
  const sets = (gear.sets || []).map((s) =>
    `<span class="rank-widget__set">${escapeHtml(s.label)}</span>`
  ).join('');
  const ilvl = gear.itemLevel
    ? `<span class="rank-widget__ilvl">${escapeHtml(gear.itemLevel)} ilvl</span>`
    : '';
  const rows = gear.slots.map((item) => {
    const nameInner = `<img src="${escapeHtml(item.icon)}" alt="" width="24" height="24">
        <span class="rank-widget__item-name" style="color:${escapeHtml(item.qualityColor)}">${escapeHtml(item.name)}</span>`;
    const wowheadAttrs = renderWowheadAttrs(item);
    const name = wowheadAttrs
      ? `<a class="rank-widget__item-main" ${wowheadAttrs}>${nameInner}</a>`
      : `<span class="rank-widget__item-main">${nameInner}</span>`;
    const upgrade = item.upgradeTrack
      ? ` <span class="rank-widget__item-upgrade rank-widget__item-upgrade--${escapeHtml(item.upgradeTrack.id)}">${escapeHtml(item.upgradeTrack.display)}</span>`
      : '';
    return `<li>
      ${name}
      <span class="rank-widget__item-ilvl">${escapeHtml(item.itemLevel || '')}${upgrade}</span>
    </li>`;
  }).join('');
  return `<div class="rank-widget__gear-meta">${ilvl}${sets}</div>
    <ul class="rank-widget__gear">${rows}</ul>`;
}

function renderRankWidget(data, { overlay, nonce, tab }) {
  const color = escapeHtml(data.classColor || '#34d399');
  const avatar = data.thumbnailUrl
    ? `<img class="rank-widget__avatar" src="${escapeHtml(data.thumbnailUrl)}" alt="" width="72" height="72">`
    : `<div class="rank-widget__avatar rank-widget__avatar--empty" aria-hidden="true"></div>`;
  const spec = data.specName ? `<span class="rank-widget__spec">${escapeHtml(data.specName)}</span>` : '';
  const vipTip = 'Utilisateur VIP ayant fourni une grande aide à la contribution du site.';
  const vipBadge = data.isVip
    ? `<span class="rank-widget__vip" title="${escapeHtml(vipTip)}" aria-label="${escapeHtml(vipTip)}">VIP</span>`
    : '';
  const missing = dash();
  const ilvl = data.itemLevel
    ? `<div class="rank-widget__ilvl-head">${escapeHtml(data.itemLevel)} ilvl</div>`
    : '';
  const scoreColor = escapeHtml(data.scoreColor || '#ffffff');
  const score = data.score != null
    ? `<div class="rank-widget__score-wrap"><div class="rank-widget__score" style="color:${scoreColor}">${escapeHtml(String(data.score))}</div>${ilvl}</div>`
    : ilvl;
  const links = `<nav class="rank-widget__links">
      <a href="${escapeHtml(data.guezUrl)}"><img src="${GUEZ_ICON}" alt="" width="16" height="16">guez.io</a>
      <a href="${escapeHtml(data.rioUrl)}" rel="noopener" target="_blank"><img src="${RIO_ICON}" alt="" width="16" height="16">Raider.io</a>
      ${data.wclUrl ? `<a href="${escapeHtml(data.wclUrl)}" rel="noopener" target="_blank"><img src="${WCL_ICON}" alt="" width="16" height="16">Warcraft Logs</a>` : ''}
    </nav>`;
  const keysActive = tab !== 'equipment';
  const tabScript = inlineScript(nonce, `document.querySelectorAll('[data-tab]').forEach(function (btn) {
  btn.addEventListener('click', function () {
    var tab = btn.getAttribute('data-tab');
    document.querySelectorAll('[data-tab]').forEach(function (b) {
      var on = b === btn;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    document.querySelectorAll('[data-panel]').forEach(function (p) {
      p.hidden = p.getAttribute('data-panel') !== tab;
    });
  });
});
(function () {
  var tip = null;
  var active = null;
  function ensure() {
    if (tip) return tip;
    tip = document.createElement('div');
    tip.className = 'rank-widget__dps-tip';
    document.body.appendChild(tip);
    return tip;
  }
  function hide() {
    if (!tip) return;
    tip.classList.remove('is-visible');
    active = null;
  }
  function show(slot) {
    var pct = slot.getAttribute('data-dps-key-pct');
    if (!pct) return;
    var color = slot.getAttribute('data-dps-key-pct-color') || slot.style.color || '';
    var el = ensure();
    el.innerHTML = '<span>Parse %: </span><span style="color:' + color + '">' + pct + '</span>';
    var rect = slot.getBoundingClientRect();
    el.classList.add('is-visible');
    el.style.left = (rect.left + rect.width / 2) + 'px';
    el.style.top = (rect.bottom + 8) + 'px';
    active = slot;
  }
  document.addEventListener('mouseover', function (e) {
    var slot = e.target && e.target.closest ? e.target.closest('[data-dps-key-pct]') : null;
    if (!slot) return;
    show(slot);
  });
  document.addEventListener('mouseout', function (e) {
    var slot = e.target && e.target.closest ? e.target.closest('[data-dps-key-pct]') : null;
    if (!slot || active !== slot) return;
    if (e.relatedTarget && slot.contains(e.relatedTarget)) return;
    hide();
  });
})();`);

  return `<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex">
  <meta http-equiv="refresh" content="${REFRESH_SEC}">
  <title>${escapeHtml(data.title)} guez.io</title>
  <style>${WIDGET_CSS}</style>
</head>
<body class="${overlay ? 'is-overlay' : ''}">
  <article class="rank-widget">
    <header class="rank-widget__head">
      ${avatar}
      <div class="rank-widget__id">
        <h1 class="rank-widget__name"><span class="rank-widget__name-text" style="color:${color}">${escapeHtml(data.name)}</span>${vipBadge}</h1>
        <p class="rank-widget__realm">${escapeHtml(data.realm)}${spec ? ` ${spec}` : ''}</p>
      </div>
      ${score}
    </header>
    <dl class="rank-widget__ranks">
      <div>
        <dt>FR</dt>
        <dd>${escapeHtml(data.rankFr || missing)}</dd>
      </div>
      <div>
        <dt>ALL SPECS</dt>
        <dd>${escapeHtml(data.rankAllSpecs || missing)}</dd>
      </div>
      <div>
        <dt>EU</dt>
        <dd>${escapeHtml(data.rankEu || missing)}</dd>
      </div>
    </dl>
    <div class="rank-widget__tabs" role="tablist">
      <button type="button" class="rank-widget__tab${keysActive ? ' is-active' : ''}" data-tab="keys" role="tab" aria-selected="${keysActive ? 'true' : 'false'}">Keys</button>
      <button type="button" class="rank-widget__tab${!keysActive ? ' is-active' : ''}" data-tab="equipment" role="tab" aria-selected="${keysActive ? 'false' : 'true'}">Equipment</button>
    </div>
    <div class="rank-widget__panel" data-panel="keys" ${keysActive ? '' : 'hidden'}>
      ${renderKeysPanel(data)}
    </div>
    <div class="rank-widget__panel" data-panel="equipment" ${keysActive ? 'hidden' : ''}>
      ${renderEquipmentPanel(data)}
    </div>
    ${links}
  </article>
  ${tabScript}
  ${renderWowheadTooltipAssets(nonce)}
</body>
</html>`;
}

const WIDGET_CSS = `
  html, body {
    margin: 0;
    padding: 0;
    background: #0a0a0a;
    color: #fafafa;
    font-family: Inter, system-ui, sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  body {
    min-height: 100vh;
    display: flex;
    align-items: flex-start;
    justify-content: flex-start;
    padding: 12px;
    box-sizing: border-box;
  }
  body.is-overlay {
    background: transparent;
    min-height: 0;
  }
  .rank-widget {
    width: 480px;
    max-width: 100%;
    background: rgba(24, 24, 27, 0.94);
    border: 1px solid #3f3f46;
    border-radius: 2px;
    padding: 14px 16px 12px;
    box-sizing: border-box;
  }
  body.is-overlay .rank-widget {
    background: rgba(9, 9, 11, 0.78);
    backdrop-filter: blur(8px);
  }
  .rank-widget__head {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .rank-widget__avatar {
    width: 64px;
    height: 64px;
    border-radius: 2px;
    object-fit: cover;
    border: 1px solid #3f3f46;
    background: #18181b;
    flex-shrink: 0;
  }
  .rank-widget__avatar--empty { display: none; }
  .rank-widget__id { min-width: 0; flex: 1; }
  .rank-widget__name {
    margin: 0;
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.35rem 0.4rem;
    font-size: 1.25rem;
    line-height: 1.15;
    font-weight: 700;
  }
  .rank-widget__name-text {
    overflow-wrap: anywhere;
  }
  .rank-widget__vip {
    display: inline-flex;
    align-items: center;
    padding: 0.1rem 0.34rem;
    font-size: 0.62rem;
    font-weight: 800;
    letter-spacing: 0.08em;
    line-height: 1.15;
    color: #78350f;
    background: #fbbf24;
    border-radius: 2px;
    flex-shrink: 0;
    cursor: help;
  }
  .rank-widget__realm {
    margin: 4px 0 0;
    font-size: 0.75rem;
    color: #a1a1aa;
  }
  .rank-widget__spec { color: #d4d4d8; }
  .rank-widget__score-wrap { text-align: right; flex-shrink: 0; }
  .rank-widget__score {
    font-family: ui-monospace, monospace;
    font-size: 1.35rem;
    font-weight: 700;
  }
  .rank-widget__ilvl-head {
    font-size: 0.6875rem;
    color: #a1a1aa;
    margin-top: 2px;
  }
  .rank-widget__ranks {
    display: grid;
    grid-template-columns: 1fr 1fr 1fr;
    gap: 8px;
    margin: 14px 0 0;
  }
  .rank-widget__ranks div {
    background: #18181b;
    border: 1px solid #27272a;
    border-radius: 2px;
    padding: 8px 6px;
    text-align: center;
  }
  .rank-widget__ranks dt {
    font-size: 0.625rem;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: #71717a;
  }
  .rank-widget__ranks dd {
    margin: 4px 0 0;
    font-size: 1.05rem;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }
  .rank-widget__tabs {
    display: flex;
    gap: 6px;
    margin-top: 12px;
  }
  .rank-widget__tab {
    flex: 1;
    appearance: none;
    border: 1px solid #3f3f46;
    background: #18181b;
    color: #a1a1aa;
    font: inherit;
    font-size: 0.75rem;
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    padding: 7px 8px;
    border-radius: 2px;
    cursor: pointer;
  }
  .rank-widget__tab.is-active {
    color: #ecfccb;
    border-color: #4ade80;
    background: #14532d;
  }
  .rank-widget__panel { margin-top: 10px; }
  .rank-widget__empty {
    margin: 0;
    padding: 12px 0;
    text-align: center;
    color: #71717a;
    font-size: 0.8125rem;
  }
  .rank-widget__keys {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.9rem;
  }
  .rank-widget__keys th {
    color: #71717a;
    font-weight: 600;
    font-size: 0.75rem;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    text-align: center;
    padding: 0 4px 8px;
  }
  .rank-widget__keys td {
    text-align: center;
    padding: 7px 6px;
    border-top: 1px solid #27272a;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    font-size: 0.9rem;
  }
  .rank-widget__keys td:first-child { text-align: left; }
  .rank-widget__dung-link {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: inherit;
    text-decoration: none;
  }
  .rank-widget__dung-link img {
    width: 24px;
    height: 24px;
    border-radius: 2px;
  }
  .rank-widget__dung { font-weight: 600; font-size: 0.9rem; }
  .rank-widget__lvl { color: #34d399; font-weight: 700; }
  .rank-widget__rem { color: #6ee7b7; }
  .rank-widget__dps { font-weight: 700; }
  .rank-widget__dps--tip { cursor: help; }
  .rank-widget__dps-tip {
    position: fixed;
    left: 0;
    top: 0;
    transform: translate(-50%, 0);
    display: inline-flex;
    align-items: center;
    gap: 0.2rem;
    padding: 0.4rem 0.5rem;
    border: 1px solid #3f3f46;
    background: #18181b;
    color: #d4d4d8;
    font-size: 0.8125rem;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    line-height: 1.25;
    white-space: nowrap;
    border-radius: 2px;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45);
    opacity: 0;
    visibility: hidden;
    pointer-events: none;
    z-index: 50;
  }
  .rank-widget__dps-tip.is-visible {
    opacity: 1;
    visibility: visible;
  }
  .rank-widget__gear-meta {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: center;
    margin-bottom: 8px;
  }
  .rank-widget__ilvl, .rank-widget__set {
    font-size: 0.8125rem;
    font-weight: 700;
    padding: 4px 8px;
    border-radius: 2px;
    background: #000;
    border: 1px solid #22c55e;
    color: #fff;
  }
  .rank-widget__gear {
    list-style: none;
    margin: 0;
    padding: 0 14px 0 0;
    max-height: 280px;
    overflow: auto;
    scrollbar-gutter: stable;
    scrollbar-width: thin;
    scrollbar-color: #52525b #18181b;
  }
  .rank-widget__gear::-webkit-scrollbar {
    width: 8px;
  }
  .rank-widget__gear::-webkit-scrollbar-track {
    background: #18181b;
    border: 1px solid #27272a;
    border-radius: 2px;
  }
  .rank-widget__gear::-webkit-scrollbar-thumb {
    background: #52525b;
    border: 1px solid #27272a;
    border-radius: 2px;
  }
  .rank-widget__gear::-webkit-scrollbar-thumb:hover {
    background: #71717a;
  }
  .rank-widget__gear li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 5px 4px 5px 0;
    border-top: 1px solid #27272a;
  }
  .rank-widget__item-main {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    text-decoration: none;
  }
  .rank-widget__item-main img {
    width: 24px;
    height: 24px;
    border-radius: 2px;
    flex-shrink: 0;
  }
  .rank-widget__item-name {
    font-size: 0.75rem;
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .rank-widget__item-ilvl {
    font-size: 1rem;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    color: #fff;
    min-width: 2.4rem;
    text-align: right;
    flex-shrink: 0;
    white-space: nowrap;
  }
  .rank-widget__item-upgrade {
    font-size: 0.7rem;
    font-weight: 700;
    margin-left: 0.25rem;
  }
  .rank-widget__item-upgrade--adventurer,
  .rank-widget__item-upgrade--veteran { color: #a1a1aa; }
  .rank-widget__item-upgrade--champion { color: #4ade80; }
  .rank-widget__item-upgrade--crafted { color: #facc15; }
  .rank-widget__item-upgrade--hero { color: #60a5fa; }
  .rank-widget__item-upgrade--myth { color: #fb923c; }
  .rank-widget__links {
    display: flex;
    flex-wrap: wrap;
    gap: 12px 16px;
    margin-top: 10px;
    font-size: 0.95rem;
    font-weight: 600;
  }
  .rank-widget__links a {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    color: #34d399;
    text-decoration: none;
  }
  .rank-widget__links img {
    width: 20px;
    height: 20px;
    border-radius: 2px;
    object-fit: cover;
  }
  .rank-widget--help .rank-widget__help-title,
  .rank-widget--error .rank-widget__help-title {
    margin: 0;
    font-weight: 700;
    font-size: 1rem;
  }
  .rank-widget__help-body { margin: 8px 0 0; color: #a1a1aa; font-size: 0.875rem; }
  .rank-widget__help-url {
    margin: 10px 0 0;
    font-family: ui-monospace, monospace;
    font-size: 0.75rem;
    color: #e4e4e7;
    overflow-wrap: anywhere;
  }
  code { font-family: ui-monospace, monospace; color: #e4e4e7; }
`;

function sendWidgetHtml(res, html, nonce) {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex');
  res.setHeader('Content-Security-Policy', buildContentSecurityPolicy(nonce));
  res.send(html);
}

function corsJsonHeaders(res, maxAge) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (maxAge != null) res.setHeader('Cache-Control', `public, max-age=${maxAge}`);
}

function registerWidgetRoutes(app) {
  app.options('/api/rank', (req, res) => {
    corsJsonHeaders(res);
    return res.status(204).end();
  });

  app.options('/api/player-suggest', (req, res) => {
    corsJsonHeaders(res);
    return res.status(204).end();
  });

  app.get('/api/rank', async (req, res) => {
    const player = playerQueryFromReq(req);
    corsJsonHeaders(res, 30);
    if (!player) {
      return res.status(400).json({
        ok: false,
        error: 'Use ?player=Name-Realm (example: Djusko-Voljin).'
      });
    }
    try {
      const data = await buildWidgetPayload(player);
      const status = data.ok ? 200 : (data.code === 'not_found' ? 404 : 400);
      return res.status(status).json(data);
    } catch (err) {
      console.error('[widget] /api/rank', err.message);
      return res.status(500).json({ ok: false, error: 'Failed to load ranks.' });
    }
  });

  /** Autocomplete for Twitch config / widgets: same index as Discord /rank. */
  app.get('/api/player-suggest', (req, res) => {
    corsJsonHeaders(res, 15);
    const q = String(req.query?.q || req.query?.query || '').trim();
    if (q.length < 2) {
      return res.json({ ok: true, suggestions: [] });
    }
    try {
      const choices = buildRankAutocompleteChoices(q);
      const suggestions = choices.map((c) => ({
        value: c.value,
        label: c.name
      }));
      return res.json({ ok: true, suggestions });
    } catch (err) {
      console.error('[widget] /api/player-suggest', err.message);
      return res.status(500).json({ ok: false, suggestions: [], error: 'Suggest failed.' });
    }
  });

  app.get('/widget/rank', async (req, res) => {
    const nonce = newCspNonce();
    const overlay = isOverlay(req);
    const tab = requestedTab(req);
    const player = playerQueryFromReq(req);
    if (!player) {
      return sendWidgetHtml(res, renderHelpPage(overlay), nonce);
    }
    try {
      const data = await buildWidgetPayload(player);
      if (!data.ok) {
        const status = data.code === 'not_found' ? 404 : 400;
        res.status(status);
        return sendWidgetHtml(res, renderErrorPage(overlay, data.error), nonce);
      }
      return sendWidgetHtml(res, renderRankWidget(data, { overlay, nonce, tab }), nonce);
    } catch (err) {
      console.error('[widget] /widget/rank', err.message);
      res.status(500);
      return sendWidgetHtml(res, renderErrorPage(overlay, 'Failed to load ranks.'), nonce);
    }
  });
}

module.exports = { registerWidgetRoutes };
