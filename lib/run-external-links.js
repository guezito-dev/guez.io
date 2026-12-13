const { WCL_ICON, renderGuezPlayerLink } = require('./player-external-links');

const RIO_ICON = 'https://assets.rpglogs.com/img/warcraft/raiderio_square_xl.png';


function escapeAttr(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function runExternalLinkCss() {
  return `
    .run-link-pair {
      display: inline-flex !important;
      align-items: center !important;
      gap: 10px !important;
      justify-content: center !important;
    }
    .run-ext-link {
      display: inline-flex !important;
      align-items: center !important;
      justify-content: center !important;
      padding: 0 !important;
      border: none !important;
      background: transparent !important;
      text-decoration: none !important;
      line-height: 0 !important;
      transition: transform .15s ease, opacity .15s ease !important;
    }
    .run-ext-link:hover {
      transform: scale(1.1) !important;
      opacity: .95 !important;
    }
    .run-ext-link img {
      width: 20px !important;
      height: 20px !important;
      max-width: none !important;
      display: block !important;
    }
    a.run-ext-link--wcl img {
      filter: none !important;
    }
    .run-wcl-slot--loading .run-ext-link--pending {
      opacity: 0.35;
      animation: run-wcl-pulse 1.2s ease-in-out infinite;
    }
    @keyframes run-wcl-pulse {
      0%, 100% { opacity: 0.25; }
      50% { opacity: 0.55; }
    }
    .run-wcl-metric-slot--loading {
      display: inline-flex !important;
      align-items: center !important;
      justify-content: center !important;
      gap: 0.375rem !important;
      min-width: 4.5rem;
    }
    .run-wcl-metric-slot--loading .run-wcl-metric-loading-text {
      font-size: 0.6875rem;
      font-weight: 500;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      color: #71717a;
      animation: run-wcl-metric-pulse 1.2s ease-in-out infinite;
    }
    .run-wcl-metric-slot--loading .run-wcl-metric-spinner {
      font-size: 0.625rem;
      color: #71717a;
    }
    @keyframes run-wcl-metric-pulse {
      0%, 100% { opacity: 0.45; }
      50% { opacity: 1; }
    }
  `;
}

function renderRunExternalLinkStyles() {
  return `<style id="run-external-link-styles">${runExternalLinkCss()}</style>`;
}

function renderRioRunLink(url) {
  if (!url) return '';
  return `<a href="${escapeAttr(url)}" target="_blank" rel="noopener" title="Raider.io run"
    class="run-ext-link run-ext-link--rio" aria-label="Raider.io run">
    <img src="${RIO_ICON}" alt="" width="20" height="20">
  </a>`;
}

function wclRunLinkHref(wclUrl) {
  const value = String(wclUrl || '').trim();
  if (!value) return value;
  if (/type=damage-done/i.test(value)) return value;
  return `${value}&type=damage-done`;
}

function renderWclRunLink(wclUrl) {
  if (!wclUrl) return '';
  const href = wclRunLinkHref(wclUrl);
  return `<a href="${escapeAttr(href)}" target="_blank" rel="noopener" title="Warcraft Logs report"
    class="run-ext-link run-ext-link--wcl" aria-label="Warcraft Logs report">
    <img src="${WCL_ICON}" alt="" width="20" height="20">
  </a>`;
}

function renderRunLinkPair(rioUrl, wclUrl, { runId } = {}) {
  let wclHtml = '';
  if (wclUrl) {
    wclHtml = renderWclRunLink(wclUrl);
  } else if (wclUrl === undefined && runId != null) {
    wclHtml = `<span class="run-wcl-slot run-wcl-slot--loading" data-wcl-run-id="${escapeAttr(String(runId))}" aria-hidden="true">
      <span class="run-ext-link run-ext-link--wcl run-ext-link--pending" title="Loading Warcraft Logs…">
        <img src="${WCL_ICON}" alt="" width="20" height="20">
      </span>
    </span>`;
  }
  return `<span class="run-link-pair">${renderRioRunLink(rioUrl)}${wclHtml}</span>`;
}

function renderRunLinkGroup(rioUrl, wclUrl, playerPageUrl) {
  const parts = [
    renderGuezPlayerLink(playerPageUrl),
    renderRioRunLink(rioUrl),
    renderWclRunLink(wclUrl)
  ].filter(Boolean);
  if (!parts.length) return '';
  return `<span class="run-link-pair">${parts.join('')}</span>`;
}

module.exports = {
  runExternalLinkCss,
  renderRunExternalLinkStyles,
  renderRioRunLink,
  wclRunLinkHref,
  renderWclRunLink,
  renderRunLinkPair,
  renderRunLinkGroup
};