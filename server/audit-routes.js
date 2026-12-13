/**
 * Admin-only Audit page: live server resources + security checks.
 * Visible only to isAdmin users (guezio by default).
 */
const {
  avatarUrl,
  escapeHtml,
  renderSiteHeader,
  renderSiteFooter,
  AUTH_LINK_CSS,
  SITE_LOGO_CSS,
  SITE_FOOTER_CSS,
  ACTIVITY_NOTIFICATIONS_CSS,
  FAVICON_LINK,
  isAdmin,
  renderActivityNotificationsAssets,
  renderFooterScrollAssets,
  renderAdminToolsNav,
  ADMIN_TOOLS_CSS
} = require('./nav');
const { issueCsrfToken, csrfField } = require('./security');
const { inlineScript, renderFormConfirmAssets } = require('../lib/csp');
const { collectServerMetrics } = require('../lib/server-metrics');
const { runSecurityAudit } = require('../lib/security-audit-checks');

// Includes disk `du` breakdown — slightly longer cache to avoid hammering I/O
const METRICS_CACHE_MS = 15000;
const SECURITY_CACHE_MS = 30000;

let metricsCache = { at: 0, data: null, pending: null };
let securityCache = { at: 0, data: null, pending: null };

async function getMetricsCached() {
  const now = Date.now();
  if (metricsCache.data && now - metricsCache.at < METRICS_CACHE_MS) {
    return metricsCache.data;
  }
  if (metricsCache.pending) return metricsCache.pending;
  metricsCache.pending = collectServerMetrics()
    .then((data) => {
      metricsCache = { at: Date.now(), data, pending: null };
      return data;
    })
    .catch((err) => {
      metricsCache.pending = null;
      throw err;
    });
  return metricsCache.pending;
}

async function getSecurityCached(dataDir, { force = false } = {}) {
  const now = Date.now();
  if (!force && securityCache.data && now - securityCache.at < SECURITY_CACHE_MS) {
    return securityCache.data;
  }
  if (securityCache.pending) return securityCache.pending;
  securityCache.pending = runSecurityAudit({ dataDir })
    .then((data) => {
      securityCache = { at: Date.now(), data, pending: null };
      return data;
    })
    .catch((err) => {
      securityCache.pending = null;
      throw err;
    });
  return securityCache.pending;
}

const AUDIT_CSS = `
  .audit-kpis {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.5rem;
    margin-bottom: 1rem;
  }
  @media (min-width: 640px) {
    .audit-kpis { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  }
  @media (min-width: 1024px) {
    .audit-kpis { grid-template-columns: repeat(6, minmax(0, 1fr)); }
  }
  .audit-kpi {
    background: #09090b;
    border: 1px solid #27272a;
    border-radius: 0.5rem;
    padding: 0.7rem 0.75rem;
  }
  .audit-kpi__label {
    font-size: 0.65rem;
    text-transform: uppercase;
    letter-spacing: 0.07em;
    color: #71717a;
    margin-bottom: 0.25rem;
  }
  .audit-kpi__value {
    font-size: 1.25rem;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    color: #fafafa;
    line-height: 1.2;
  }
  .audit-kpi__hint {
    font-size: 0.7rem;
    color: #71717a;
    margin-top: 0.2rem;
  }
  .audit-kpi--ok .audit-kpi__value { color: #6ee7b7; }
  .audit-kpi--warn .audit-kpi__value { color: #fbbf24; }
  .audit-kpi--hot .audit-kpi__value { color: #f87171; }
  .audit-kpi--info .audit-kpi__value { color: #7dd3fc; }

  .audit-panel {
    background: #18181b;
    border: 1px solid #27272a;
    border-radius: 0.5rem;
    margin-bottom: 0.85rem;
    overflow: hidden;
  }
  .audit-panel__head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    padding: 0.7rem 0.9rem;
    border-bottom: 1px solid #27272a;
  }
  .audit-panel__title {
    font-size: 0.95rem;
    font-weight: 600;
    color: #f4f4f5;
    margin: 0;
  }
  .audit-panel__sub {
    font-size: 0.75rem;
    color: #71717a;
    margin: 0.15rem 0 0;
  }
  .audit-panel__body { padding: 0.85rem 0.9rem; }

  .audit-bar {
    height: 0.45rem;
    background: #27272a;
    border-radius: 999px;
    overflow: hidden;
    margin-top: 0.35rem;
  }
  .audit-bar > span {
    display: block;
    height: 100%;
    border-radius: 999px;
    background: #10b981;
    transition: width 0.35s ease;
  }
  .audit-bar--warn > span { background: #f59e0b; }
  .audit-bar--hot > span { background: #ef4444; }

  .audit-table {
    width: 100%;
    font-size: 0.8rem;
    border-collapse: collapse;
  }
  .audit-table th {
    text-align: left;
    font-size: 0.65rem;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: #71717a;
    padding: 0.4rem 0.5rem;
    border-bottom: 1px solid #27272a;
  }
  .audit-table td {
    padding: 0.4rem 0.5rem;
    border-bottom: 1px solid #1f1f23;
    color: #d4d4d8;
    font-variant-numeric: tabular-nums;
    vertical-align: top;
  }
  .audit-table tr:last-child td { border-bottom: 0; }
  .audit-table .num { text-align: right; }
  .audit-table .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 0.75rem; }

  .audit-disk-totals {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr));
    gap: 0.5rem;
  }
  .audit-disk-totals__card {
    background: #09090b;
    border: 1px solid #27272a;
    border-radius: 0.4rem;
    padding: 0.55rem 0.65rem;
  }
  .audit-disk-totals__label {
    font-size: 0.62rem;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: #71717a;
    margin-bottom: 0.15rem;
  }
  .audit-disk-totals__value {
    font-size: 1rem;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    color: #fafafa;
  }
  .audit-disk-group {
    display: inline-block;
    font-size: 0.65rem;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    padding: 0.12rem 0.4rem;
    border-radius: 0.25rem;
    background: #27272a;
    color: #a1a1aa;
  }
  .audit-disk-group--app { background: rgba(16, 185, 129, 0.15); color: #6ee7b7; }
  .audit-disk-group--dev { background: rgba(56, 189, 248, 0.15); color: #7dd3fc; }
  .audit-disk-group--system { background: rgba(251, 191, 36, 0.12); color: #fbbf24; }
  .audit-disk-row-hot td:nth-child(3) { color: #f87171; font-weight: 600; }
  .audit-disk-row-warn td:nth-child(3) { color: #fbbf24; }

  .audit-badge {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    font-size: 0.68rem;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    padding: 0.15rem 0.45rem;
    border-radius: 999px;
    border: 1px solid #3f3f46;
    color: #a1a1aa;
  }
  .audit-badge--pass { color: #6ee7b7; border-color: rgba(16, 185, 129, 0.4); background: rgba(16, 185, 129, 0.08); }
  .audit-badge--warn { color: #fbbf24; border-color: rgba(245, 158, 11, 0.4); background: rgba(245, 158, 11, 0.08); }
  .audit-badge--fail { color: #f87171; border-color: rgba(239, 68, 68, 0.45); background: rgba(239, 68, 68, 0.08); }
  .audit-badge--info { color: #7dd3fc; border-color: rgba(56, 189, 248, 0.35); background: rgba(56, 189, 248, 0.08); }

  .audit-svc {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }
  .audit-svc span {
    font-size: 0.75rem;
    padding: 0.25rem 0.55rem;
    border-radius: 0.35rem;
    border: 1px solid #3f3f46;
    color: #a1a1aa;
    background: #09090b;
  }
  .audit-svc span.is-on {
    color: var(--guez-accent);
    border-color: rgb(var(--guez-accent-rgb) / 0.35);
  }
  .audit-svc span.is-off {
    color: #f87171;
    border-color: rgba(239, 68, 68, 0.35);
  }

  .audit-toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    margin-bottom: 1rem;
  }
  .audit-btn {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    padding: 0.4rem 0.75rem;
    font-size: 0.8rem;
    border: 1px solid #3f3f46;
    background: #18181b;
    color: #a1a1aa;
    border-radius: 0.35rem;
    cursor: pointer;
    transition: color 0.12s ease, border-color 0.12s ease;
  }
  .audit-btn:hover {
    color: var(--guez-accent);
    border-color: rgb(var(--guez-accent-rgb) / 0.5);
  }
  .audit-btn.is-active {
    color: var(--guez-accent);
    border-color: rgb(var(--guez-accent-rgb) / 0.55);
    background: rgb(var(--guez-accent-rgb) / 0.08);
  }
  .audit-meta {
    font-size: 0.75rem;
    color: #71717a;
  }
  .audit-grid-2 {
    display: grid;
    gap: 0.85rem;
  }
  @media (min-width: 1024px) {
    .audit-grid-2 { grid-template-columns: 1.15fr 1fr; }
  }
  .audit-rec {
    margin: 0;
    padding-left: 1.1rem;
    color: #a1a1aa;
    font-size: 0.82rem;
  }
  .audit-rec li { margin: 0.35rem 0; }
  .audit-finding-title { color: #e4e4e7; font-weight: 500; }
  .audit-finding-detail { color: #a1a1aa; font-size: 0.78rem; margin-top: 0.15rem; }
  .audit-finding-fix { color: #fbbf24; font-size: 0.75rem; margin-top: 0.2rem; }
  .audit-empty { color: #52525b; font-size: 0.8rem; }
  .audit-link-nav {
    color: rgba(251, 113, 133, 0.95);
  }
  .auth-link--audit { color: rgba(251, 113, 133, 0.92); }
  .auth-link--audit:hover { color: #fda4af; }
  .auth-link--audit:after { background: rgba(251, 113, 133, 0.85); }
`;

function renderAuditPageShell(user, bodyHtml, opts = {}) {
  const { csrfInput = '', csrfToken = '', cspNonce = '' } = opts;
  const authPayload = JSON.stringify({
    user: {
      id: user.id,
      username: user.username,
      avatarUrl: avatarUrl(user),
      hasEmail: Boolean(user.email),
      isAdmin: true
    },
    csrfToken
  });

  return `<!doctype html>
<html lang="fr" class="dark">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="robots" content="noindex,nofollow">
  ${FAVICON_LINK}
  <title>Audit · guez.io</title>
  <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.6.0/css/all.min.css">
  <style>
    body { background: #0a0a0a; }
    ${AUTH_LINK_CSS}
    ${SITE_LOGO_CSS}
    ${SITE_FOOTER_CSS}
    ${ACTIVITY_NOTIFICATIONS_CSS}
    ${ADMIN_TOOLS_CSS}
    ${AUDIT_CSS}
  </style>
  ${renderActivityNotificationsAssets()}
  ${renderFooterScrollAssets()}
  ${inlineScript(cspNonce, `window.__GUEZ_AUTH__=${authPayload};`)}
  ${renderFormConfirmAssets()}
  <link rel="stylesheet" href="/assets/tailwind.css?v=20261007accent">
</head>
<body class="text-white">
  <div class="max-w-7xl mx-auto px-4 sm:px-6 pt-6 pb-12">
    ${renderSiteHeader(user, 'admin', { csrfInput })}
    ${renderAdminToolsNav(user, 'audit')}
    ${bodyHtml}
    ${renderSiteFooter(user)}
  </div>
  ${inlineScript(cspNonce, AUDIT_CLIENT_SCRIPT)}
</body></html>`;
}

function renderInitialSkeleton() {
  return `
    <div class="audit-toolbar">
      <div>
        <h1 class="text-xl font-bold text-zinc-100 m-0">Audit</h1>
        <p class="audit-meta mt-1 mb-0">Ressources Linux et contrôles de sécurité (OWASP, nginx, SSH, firewall). Réservé à l’admin.</p>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <button type="button" id="audit-auto-btn" class="audit-btn is-active" aria-pressed="true">
          <i class="fa-solid fa-rotate" aria-hidden="true"></i>
          <span>Auto 5s</span>
        </button>
        <button type="button" id="audit-refresh-metrics" class="audit-btn">
          <i class="fa-solid fa-microchip" aria-hidden="true"></i>
          <span>Rafraîchir ressources</span>
        </button>
        <button type="button" id="audit-refresh-security" class="audit-btn">
          <i class="fa-solid fa-shield-halved" aria-hidden="true"></i>
          <span>Relancer audit sécu</span>
        </button>
      </div>
    </div>
    <p id="audit-status" class="audit-meta mb-4">Chargement…</p>

    <div id="audit-reboot" class="hidden mb-4 p-3 border border-amber-800/60 bg-amber-950/30 text-amber-200 text-sm rounded-md"></div>

    <div id="audit-kpis" class="audit-kpis">
      <div class="audit-kpi"><div class="audit-kpi__label">CPU</div><div class="audit-kpi__value">…</div></div>
      <div class="audit-kpi"><div class="audit-kpi__label">Charge</div><div class="audit-kpi__value">…</div></div>
      <div class="audit-kpi"><div class="audit-kpi__label">RAM</div><div class="audit-kpi__value">…</div></div>
      <div class="audit-kpi"><div class="audit-kpi__label">Disque /</div><div class="audit-kpi__value">…</div></div>
      <div class="audit-kpi"><div class="audit-kpi__label">Uptime</div><div class="audit-kpi__value">…</div></div>
      <div class="audit-kpi"><div class="audit-kpi__label">Score sécu</div><div class="audit-kpi__value">…</div></div>
    </div>

    <div class="audit-panel">
      <div class="audit-panel__head">
        <div>
          <h2 class="audit-panel__title">Services</h2>
          <p class="audit-panel__sub">État systemd</p>
        </div>
      </div>
      <div class="audit-panel__body">
        <div id="audit-services" class="audit-svc"><span>…</span></div>
      </div>
    </div>

    <div class="audit-grid-2">
      <div class="audit-panel">
        <div class="audit-panel__head">
          <div>
            <h2 class="audit-panel__title">Processus (top CPU)</h2>
            <p class="audit-panel__sub">Instantané ps</p>
          </div>
        </div>
        <div class="audit-panel__body overflow-x-auto">
          <table class="audit-table" id="audit-procs">
            <thead>
              <tr>
                <th>PID</th>
                <th>User</th>
                <th class="num">CPU%</th>
                <th class="num">MEM%</th>
                <th class="num">RSS</th>
                <th>Cmd</th>
              </tr>
            </thead>
            <tbody></tbody>
          </table>
        </div>
      </div>

      <div class="audit-panel">
        <div class="audit-panel__head">
          <div>
            <h2 class="audit-panel__title">Écoute réseau</h2>
            <p class="audit-panel__sub">ss -tlnp</p>
          </div>
        </div>
        <div class="audit-panel__body overflow-x-auto">
          <table class="audit-table" id="audit-listen">
            <thead>
              <tr>
                <th>Local</th>
                <th>Process</th>
              </tr>
            </thead>
            <tbody></tbody>
          </table>
        </div>
      </div>
    </div>

    <div class="audit-panel">
      <div class="audit-panel__head">
        <div>
          <h2 class="audit-panel__title">Hôte & Node</h2>
          <p class="audit-panel__sub" id="audit-host-sub">…</p>
        </div>
      </div>
      <div class="audit-panel__body">
        <div id="audit-host-detail" class="text-sm text-zinc-400 space-y-1"></div>
        <div class="mt-3" id="audit-disk-bars"></div>
      </div>
    </div>

    <div class="audit-panel">
      <div class="audit-panel__head">
        <div>
          <h2 class="audit-panel__title">Espace disque — qui occupe quoi</h2>
          <p class="audit-panel__sub" id="audit-disk-break-sub">
            Le KPI « Disque / » = tout le filesystem racine (<code class="text-zinc-500">df</code>), pas seulement guez.io
          </p>
        </div>
      </div>
      <div class="audit-panel__body overflow-x-auto">
        <p id="audit-disk-break-note" class="text-xs text-zinc-500 mb-3"></p>
        <div id="audit-disk-break-totals" class="audit-disk-totals mb-3"></div>
        <table class="audit-table" id="audit-disk-break">
          <thead>
            <tr>
              <th>Dossier</th>
              <th>Chemin</th>
              <th class="num">Taille</th>
              <th class="num">% du used /</th>
              <th>Groupe</th>
            </tr>
          </thead>
          <tbody></tbody>
        </table>
      </div>
    </div>

    <div class="audit-panel">
      <div class="audit-panel__head">
        <div>
          <h2 class="audit-panel__title">Contrôles de sécurité</h2>
          <p class="audit-panel__sub">Linux, SSH, UFW, fail2ban, nginx, en-têtes HTTP, secrets</p>
        </div>
        <div id="audit-sec-summary" class="flex flex-wrap gap-2"></div>
      </div>
      <div class="audit-panel__body overflow-x-auto">
        <table class="audit-table" id="audit-findings">
          <thead>
            <tr>
              <th>Statut</th>
              <th>Catégorie</th>
              <th>Contrôle</th>
            </tr>
          </thead>
          <tbody></tbody>
        </table>
      </div>
    </div>

    <div class="audit-grid-2">
      <div class="audit-panel">
        <div class="audit-panel__head">
          <div>
            <h2 class="audit-panel__title">OWASP Top 10 (contexte guez.io)</h2>
            <p class="audit-panel__sub">Checklist applicative</p>
          </div>
        </div>
        <div class="audit-panel__body overflow-x-auto">
          <table class="audit-table" id="audit-owasp">
            <thead>
              <tr>
                <th>ID</th>
                <th>Thème</th>
                <th>Note</th>
              </tr>
            </thead>
            <tbody></tbody>
          </table>
        </div>
      </div>
      <div class="audit-panel">
        <div class="audit-panel__head">
          <div>
            <h2 class="audit-panel__title">Recommandations</h2>
            <p class="audit-panel__sub">Actions prioritaires et bonnes pratiques</p>
          </div>
        </div>
        <div class="audit-panel__body">
          <ul id="audit-recs" class="audit-rec"></ul>
        </div>
      </div>
    </div>
  `;
}

const AUDIT_CLIENT_SCRIPT = `(function () {
  var auto = true;
  var timer = null;
  var metricsInflight = false;
  var securityInflight = false;

  function $(id) { return document.getElementById(id); }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function toneClass(tone) {
    return tone ? ' audit-kpi--' + tone : '';
  }

  function barClass(tone) {
    if (tone === 'hot') return 'audit-bar audit-bar--hot';
    if (tone === 'warn') return 'audit-bar audit-bar--warn';
    return 'audit-bar';
  }

  function badge(status) {
    var label = status === 'pass' ? 'OK'
      : status === 'warn' ? 'Attention'
        : status === 'fail' ? 'Échec'
          : 'Info';
    return '<span class="audit-badge audit-badge--' + esc(status) + '">' + label + '</span>';
  }

  function setStatus(text) {
    var el = $('audit-status');
    if (el) el.textContent = text;
  }

  function renderKpis(m, sec) {
    var root = m.disk && m.disk.root;
    var cpu = m.cpu || {};
    var mem = m.memory || {};
    var score = sec && typeof sec.score === 'number' ? sec.score + '%' : '…';
    var scoreTone = (sec && sec.scoreTone) || 'info';
    var html = '';
    html += '<div class="audit-kpi' + toneClass(cpu.tone) + '"><div class="audit-kpi__label">CPU</div><div class="audit-kpi__value">'
      + esc(cpu.percent != null ? cpu.percent + '%' : '…')
      + '</div><div class="audit-kpi__hint">' + esc((m.host && m.host.cpuCount) || '?') + ' cœurs</div></div>';
    html += '<div class="audit-kpi' + toneClass(cpu.tone) + '"><div class="audit-kpi__label">Charge 1m</div><div class="audit-kpi__value">'
      + esc(cpu.load ? cpu.load['1m'].toFixed(2) : '…')
      + '</div><div class="audit-kpi__hint">5m '
      + esc(cpu.load ? cpu.load['5m'].toFixed(2) : '…')
      + ' · 15m '
      + esc(cpu.load ? cpu.load['15m'].toFixed(2) : '…')
      + '</div></div>';
    html += '<div class="audit-kpi' + toneClass(mem.tone) + '"><div class="audit-kpi__label">RAM</div><div class="audit-kpi__value">'
      + esc(mem.percent != null ? mem.percent + '%' : '…')
      + '</div><div class="audit-kpi__hint">'
      + esc((mem.labels && mem.labels.used) || '') + ' / ' + esc((mem.labels && mem.labels.total) || '')
      + '</div><div class="' + barClass(mem.tone) + '"><span style="width:' + Math.min(100, mem.percent || 0) + '%"></span></div></div>';
    html += '<div class="audit-kpi' + toneClass(root && root.tone) + '"><div class="audit-kpi__label">Disque /</div><div class="audit-kpi__value">'
      + esc(root ? root.usePercent + '%' : '…')
      + '</div><div class="audit-kpi__hint">'
      + esc(root ? (root.usedLabel + ' used · ' + root.sizeLabel + ' total') : '')
      + '</div><div class="' + barClass(root && root.tone) + '"><span style="width:' + Math.min(100, (root && root.usePercent) || 0) + '%"></span></div></div>';
    html += '<div class="audit-kpi audit-kpi--info"><div class="audit-kpi__label">Uptime</div><div class="audit-kpi__value">'
      + esc((m.host && m.host.uptimeLabel) || '…')
      + '</div><div class="audit-kpi__hint">hôte</div></div>';
    html += '<div class="audit-kpi' + toneClass(scoreTone) + '"><div class="audit-kpi__label">Score sécu</div><div class="audit-kpi__value">'
      + esc(score)
      + '</div><div class="audit-kpi__hint">contrôles live</div></div>';
    $('audit-kpis').innerHTML = html;
  }

  function renderServices(list) {
    var el = $('audit-services');
    if (!el) return;
    if (!list || !list.length) {
      el.innerHTML = '<span>…</span>';
      return;
    }
    el.innerHTML = list.map(function (s) {
      var cls = s.active ? 'is-on' : (s.state === 'inactive' || s.state === 'failed' ? 'is-off' : '');
      return '<span class="' + cls + '">' + esc(s.name) + ' · ' + esc(s.state) + '</span>';
    }).join('');
  }

  function renderProcs(rows) {
    var tb = $('audit-procs') && $('audit-procs').querySelector('tbody');
    if (!tb) return;
    if (!rows || !rows.length) {
      tb.innerHTML = '<tr><td colspan="6" class="audit-empty">Aucun processus</td></tr>';
      return;
    }
    tb.innerHTML = rows.map(function (p) {
      return '<tr>'
        + '<td class="mono">' + esc(p.pid) + '</td>'
        + '<td>' + esc(p.user) + '</td>'
        + '<td class="num">' + esc(p.cpu) + '</td>'
        + '<td class="num">' + esc(p.mem) + '</td>'
        + '<td class="num">' + esc(p.rssLabel) + '</td>'
        + '<td class="mono">' + esc(p.cmd) + '</td>'
        + '</tr>';
    }).join('');
  }

  function renderListen(rows) {
    var tb = $('audit-listen') && $('audit-listen').querySelector('tbody');
    if (!tb) return;
    if (!rows || !rows.length) {
      tb.innerHTML = '<tr><td colspan="2" class="audit-empty">Aucune socket</td></tr>';
      return;
    }
    tb.innerHTML = rows.map(function (r) {
      var proc = r.process ? (r.process.name + ' #' + r.process.pid) : '…';
      return '<tr><td class="mono">' + esc(r.local) + '</td><td class="mono">' + esc(proc) + '</td></tr>';
    }).join('');
  }

  function groupLabel(g) {
    if (g === 'app') return 'App';
    if (g === 'dev') return 'Dev / outils';
    if (g === 'system') return 'Système';
    return g || '…';
  }

  function renderDiskBreakdown(bd, root) {
    var noteEl = $('audit-disk-break-note');
    var totalsEl = $('audit-disk-break-totals');
    var tb = $('audit-disk-break') && $('audit-disk-break').querySelector('tbody');
    var sub = $('audit-disk-break-sub');
    if (!tb) return;

    if (!bd || !bd.items) {
      if (noteEl) noteEl.textContent = 'Mesure en cours…';
      tb.innerHTML = '<tr><td colspan="5" class="audit-empty">Chargement du détail disque…</td></tr>';
      return;
    }

    if (sub && root) {
      sub.innerHTML = 'KPI Disque / = <strong class="text-zinc-300">'
        + esc(root.usedLabel) + '</strong> utilisés sur <strong class="text-zinc-300">'
        + esc(root.sizeLabel) + '</strong> ('
        + esc(root.usePercent) + '%) · filesystem racine <code class="text-zinc-500">df</code>';
    }
    if (noteEl) {
      noteEl.textContent = bd.note || '';
    }
    if (totalsEl && bd.totals) {
      var t = bd.totals;
      totalsEl.innerHTML = ''
        + '<div class="audit-disk-totals__card"><div class="audit-disk-totals__label">Used / (df)</div>'
        + '<div class="audit-disk-totals__value">' + esc(t.rootUsedLabel || '…') + '</div></div>'
        + '<div class="audit-disk-totals__card"><div class="audit-disk-totals__label">Top dossiers (sans double-compte)</div>'
        + '<div class="audit-disk-totals__value">' + esc(t.exclusiveSumLabel || '…') + '</div></div>'
        + '<div class="audit-disk-totals__card"><div class="audit-disk-totals__label">Reste non listé</div>'
        + '<div class="audit-disk-totals__value">' + esc(t.unaccountedLabel || '…') + '</div></div>';
    }

    var items = bd.items || [];
    if (!items.length) {
      tb.innerHTML = '<tr><td colspan="5" class="audit-empty">Aucun dossier mesuré</td></tr>';
      return;
    }
    tb.innerHTML = items.map(function (row) {
      var rowCls = row.tone === 'hot' ? ' audit-disk-row-hot'
        : (row.tone === 'warn' ? ' audit-disk-row-warn' : '');
      var g = row.group || '';
      return '<tr class="' + rowCls.trim() + '">'
        + '<td>' + esc(row.label) + '</td>'
        + '<td class="mono text-zinc-500">' + esc(row.path) + '</td>'
        + '<td class="num">' + esc(row.sizeLabel) + '</td>'
        + '<td class="num">' + esc(row.ofUsedPercent != null ? row.ofUsedPercent + '%' : '…') + '</td>'
        + '<td><span class="audit-disk-group audit-disk-group--' + esc(g) + '">'
        + esc(groupLabel(g)) + '</span></td>'
        + '</tr>';
    }).join('');
  }

  function renderHost(m) {
    var h = m.host || {};
    var n = m.node || {};
    var mem = m.memory || {};
    $('audit-host-sub').textContent = (h.hostname || '') + ' · ' + ((h.os && h.os.pretty) || '');
    var lines = [];
    lines.push('<div><span class="text-zinc-500">Kernel:</span> ' + esc(h.kernel) + ' (' + esc(h.arch) + ')</div>');
    lines.push('<div><span class="text-zinc-500">CPU:</span> ' + esc(h.cpuModel) + '</div>');
    lines.push('<div><span class="text-zinc-500">Swap:</span> ' + esc((mem.labels && mem.labels.swapUsed) || '0') + ' / ' + esc((mem.labels && mem.labels.swapTotal) || '0') + '</div>');
    lines.push('<div><span class="text-zinc-500">Process Node (guez-auth):</span> pid ' + esc(n.pid) + ' · ' + esc(n.version) + ' · RSS ' + esc((n.labels && n.labels.rss) || '') + ' · heap ' + esc((n.labels && n.labels.heapUsed) || '') + ' · uptime ' + esc(n.uptimeLabel || '') + '</div>');
    if (m.network && m.network.interfaces) {
      var ext = m.network.interfaces.filter(function (i) { return !i.internal && i.family === 'IPv4'; });
      if (ext.length) {
        lines.push('<div><span class="text-zinc-500">IPv4:</span> ' + esc(ext.map(function (i) { return i.name + ' ' + i.address; }).join(' · ')) + '</div>');
      }
    }
    $('audit-host-detail').innerHTML = lines.join('');

    var disks = (m.disk && m.disk.volumes) || [];
    $('audit-disk-bars').innerHTML = disks.map(function (d) {
      return '<div class="mb-2">'
        + '<div class="flex justify-between text-xs text-zinc-400"><span class="mono">' + esc(d.mount) + '</span><span>'
        + esc(d.usePercent) + '% · ' + esc(d.usedLabel) + ' / ' + esc(d.sizeLabel)
        + '</span></div>'
        + '<div class="' + barClass(d.tone) + '"><span style="width:' + Math.min(100, d.usePercent) + '%"></span></div>'
        + '</div>';
    }).join('');

    renderDiskBreakdown(m.disk && m.disk.breakdown, m.disk && m.disk.root);

    var reboot = $('audit-reboot');
    if (h.rebootRequired) {
      reboot.classList.remove('hidden');
      var pkgs = (h.rebootPackages || []).join(', ');
      reboot.innerHTML = '<strong>Redémarrage requis</strong> pour appliquer des mises à jour système'
        + (pkgs ? ' (' + esc(pkgs) + ')' : '')
        + '. Planifier une maintenance courte.';
    } else {
      reboot.classList.add('hidden');
      reboot.textContent = '';
    }
  }

  function renderSecurity(sec) {
    if (!sec) return;
    var sum = $('audit-sec-summary');
    if (sum) {
      var c = sec.counts || {};
      sum.innerHTML = ''
        + badge('pass') + ' <span class="text-xs text-zinc-400 mr-2">' + esc(c.pass || 0) + '</span>'
        + badge('warn') + ' <span class="text-xs text-zinc-400 mr-2">' + esc(c.warn || 0) + '</span>'
        + badge('fail') + ' <span class="text-xs text-zinc-400 mr-2">' + esc(c.fail || 0) + '</span>'
        + '<span class="text-xs text-zinc-500">score ' + esc(sec.score) + '%</span>';
    }

    var tb = $('audit-findings') && $('audit-findings').querySelector('tbody');
    if (tb) {
      var findings = sec.findings || [];
      // sort: fail, warn, pass, info
      var order = { fail: 0, warn: 1, pass: 2, info: 3 };
      findings = findings.slice().sort(function (a, b) {
        return (order[a.status] || 9) - (order[b.status] || 9);
      });
      tb.innerHTML = findings.map(function (f) {
        return '<tr>'
          + '<td>' + badge(f.status) + '</td>'
          + '<td class="text-zinc-500">' + esc(f.category) + '</td>'
          + '<td><div class="audit-finding-title">' + esc(f.title) + '</div>'
          + '<div class="audit-finding-detail">' + esc(f.detail) + '</div>'
          + (f.fix ? '<div class="audit-finding-fix">→ ' + esc(f.fix) + '</div>' : '')
          + '</td></tr>';
      }).join('');
    }

    var ot = $('audit-owasp') && $('audit-owasp').querySelector('tbody');
    if (ot) {
      ot.innerHTML = (sec.owasp || []).map(function (o) {
        return '<tr>'
          + '<td class="mono">' + esc(o.id) + '</td>'
          + '<td>' + badge(o.status === 'ok' ? 'pass' : 'info') + ' ' + esc(o.title) + '</td>'
          + '<td class="audit-finding-detail">' + esc(o.detail) + '</td>'
          + '</tr>';
      }).join('');
    }

    var rec = $('audit-recs');
    if (rec) {
      rec.innerHTML = (sec.recommendations || []).map(function (r) {
        return '<li>' + esc(r) + '</li>';
      }).join('') || '<li class="audit-empty">Aucune recommandation particulière.</li>';
    }
  }

  var lastSec = null;

  function loadMetrics() {
    if (metricsInflight) return Promise.resolve();
    metricsInflight = true;
    return fetch('/api/audit/metrics', { credentials: 'same-origin' })
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      })
      .then(function (m) {
        renderKpis(m, lastSec);
        renderServices(m.services);
        renderProcs(m.topProcesses);
        renderListen(m.network && m.network.listening);
        renderHost(m);
        setStatus('Ressources maj ' + new Date(m.collectedAt).toLocaleTimeString()
          + (lastSec ? ' · sécu ' + new Date(lastSec.collectedAt).toLocaleTimeString() : ''));
      })
      .catch(function (e) {
        setStatus('Erreur ressources: ' + (e.message || e));
      })
      .finally(function () { metricsInflight = false; });
  }

  function loadSecurity(force) {
    if (securityInflight) return Promise.resolve();
    securityInflight = true;
    var url = '/api/audit/security' + (force ? '?refresh=1' : '');
    setStatus('Audit sécurité en cours…');
    return fetch(url, { credentials: 'same-origin' })
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      })
      .then(function (sec) {
        lastSec = sec;
        renderSecurity(sec);
        // refresh kpi score
        loadMetrics();
      })
      .catch(function (e) {
        setStatus('Erreur audit sécu: ' + (e.message || e));
      })
      .finally(function () { securityInflight = false; });
  }

  function schedule() {
    if (timer) clearInterval(timer);
    timer = null;
    if (auto) {
      timer = setInterval(function () { loadMetrics(); }, 5000);
    }
  }

  function init() {
    var autoBtn = $('audit-auto-btn');
    if (autoBtn) {
      autoBtn.addEventListener('click', function () {
        auto = !auto;
        autoBtn.classList.toggle('is-active', auto);
        autoBtn.setAttribute('aria-pressed', auto ? 'true' : 'false');
        autoBtn.querySelector('span').textContent = auto ? 'Auto 5s' : 'Auto off';
        schedule();
      });
    }
    var rm = $('audit-refresh-metrics');
    if (rm) rm.addEventListener('click', function () { loadMetrics(); });
    var rs = $('audit-refresh-security');
    if (rs) rs.addEventListener('click', function () { loadSecurity(true); });

    loadMetrics().then(function () { return loadSecurity(false); });
    schedule();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();`;

function registerAuditRoutes(app, { DATA_DIR, requireAuth }) {
  function requireAdmin(req, res, next) {
    if (!isAdmin(req.user)) return res.status(403).send('Forbidden');
    next();
  }

  app.get('/audit', requireAuth, requireAdmin, (req, res) => {
    const csrfToken = issueCsrfToken(req, res);
    const csrf = csrfField(csrfToken);
    const user = req.user;
    // Ensure fresh user row if available via db is not required for shell
    res.send(renderAuditPageShell(user, renderInitialSkeleton(), {
      csrfInput: csrf,
      csrfToken,
      cspNonce: res.locals.cspNonce
    }));
  });

  app.get('/api/audit/metrics', requireAuth, requireAdmin, async (req, res) => {
    try {
      const data = await getMetricsCached();
      // Strip helpers if any leaked
      const { helpers, ...payload } = data;
      res.setHeader('Cache-Control', 'no-store');
      res.json(payload);
    } catch (e) {
      res.status(500).json({ error: e.message || 'metrics failed' });
    }
  });

  app.get('/api/audit/security', requireAuth, requireAdmin, async (req, res) => {
    try {
      const force = req.query.refresh === '1' || req.query.refresh === 'true';
      const data = await getSecurityCached(DATA_DIR, { force });
      res.setHeader('Cache-Control', 'no-store');
      res.json(data);
    } catch (e) {
      res.status(500).json({ error: e.message || 'security audit failed' });
    }
  });
}

module.exports = {
  registerAuditRoutes,
  isAdmin
};
