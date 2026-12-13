const {
  renderSiteHeader,
  renderSiteFooterWrapped,
  SITE_PAGE_SHELL,
  AUTH_LINK_CSS,
  SITE_LOGO_CSS,
  SITE_FOOTER_CSS,
  FAVICON_LINK,
  ACTIVITY_NOTIFICATIONS_CSS,
  renderClientAuthScript,
  renderSitePageHead,
  renderFooterScrollAssets
} = require('./nav');
const { issueCsrfToken, csrfField } = require('./security');
const { featureGate } = require('../lib/site-access');

const RIO_CSS = `
.rio-panel {
  border: 1px solid rgba(63, 63, 70, 0.9);
  background: rgba(24, 24, 27, 0.65);
  border-radius: 0.5rem;
  padding: 1.25rem 1.5rem;
  max-width: 42rem;
}
.rio-url-input {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 0.875rem;
  line-height: 1.5;
  resize: vertical;
  min-height: 5.5rem;
  width: 100%;
  background: #09090b;
  border: 1px solid #27272a;
  color: #f4f4f5;
  padding: 0.625rem 0.75rem;
  border-radius: 0.25rem;
}
.rio-url-input:focus {
  outline: none;
  border-color: rgb(var(--guez-accent-rgb) / 0.65);
  box-shadow: 0 0 0 1px rgb(var(--guez-accent-rgb) / 0.25);
}
`;

function renderRioPage({ user, csrf, csrfToken, cspNonce }) {
  return `<!doctype html>
<html lang="en" class="dark" data-i18n-title="rio.pageTitle">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  ${FAVICON_LINK}
  <title>RIO guez.io</title>
  <style>body { background: #0a0a0a; }${AUTH_LINK_CSS}${SITE_LOGO_CSS}${SITE_FOOTER_CSS}${RIO_CSS}${ACTIVITY_NOTIFICATIONS_CSS}</style>
  ${renderSitePageHead(user)}
  ${renderClientAuthScript(user, csrfToken, cspNonce)}
  <link rel="stylesheet" href="/assets/tailwind.css?v=20261007accent">
</head>
<body class="text-white">
  <div class="${SITE_PAGE_SHELL} pt-6 pb-12">
    ${renderSiteHeader(user, 'rio', { csrfInput: csrf })}
    <div class="rio-panel">
      <h1 class="text-xl sm:text-2xl font-bold text-zinc-100 mb-1" data-i18n="rio.title">Raider.io lookup</h1>
      <p class="text-sm text-zinc-400 leading-relaxed mb-4" data-i18n="rio.lead">Paste a Raider.io character URL to open their guez.io profile. Timed keys and Warcraft Logs links load on the profile page. Any EU realm works, including non French servers.</p>
      <label for="rio-url-input" class="block text-xs uppercase tracking-wide text-zinc-500 mb-2" data-i18n="rio.label">Raider.io URL</label>
      <textarea id="rio-url-input" class="rio-url-input" rows="3" spellcheck="false" autocomplete="off" data-i18n-placeholder="rio.placeholder" placeholder="https://raider.io/characters/eu/sylvanas/Xadriell"></textarea>
      <div class="flex flex-wrap gap-2 mt-3">
        <button type="button" id="rio-paste-btn" class="inline-flex items-center gap-2 text-sm px-4 py-2 border border-zinc-700 text-zinc-300 hover:border-accent hover:text-accent transition-colors">
          <i class="fa-solid fa-paste" aria-hidden="true"></i>
          <span data-i18n="rio.paste">Paste from clipboard</span>
        </button>
        <button type="button" id="rio-open-btn" class="inline-flex items-center gap-2 text-sm px-4 py-2 bg-accent-strong hover:bg-accent font-semibold transition-colors text-zinc-950">
          <i class="fa-solid fa-arrow-right" aria-hidden="true"></i>
          <span data-i18n="rio.open">Open guez.io profile</span>
        </button>
      </div>
      <p id="rio-preview" class="hidden mt-3 text-sm text-emerald-400/90" aria-live="polite"></p>
      <p id="rio-error" class="hidden mt-3 text-sm text-red-400/90" role="alert"></p>
      <p class="mt-4 text-xs text-zinc-600 leading-relaxed" data-i18n="rio.hint">Tip: after each paste you can press Enter to open the profile. EU region only.</p>
    </div>
  </div>
  ${renderSiteFooterWrapped(user)}
  ${renderFooterScrollAssets({ rubik: false })}
  <script src="/assets/rio-lookup.js?v=20260711a" defer></script>
</body></html>`;
}

function registerRioRoutes(app, { db }) {
  app.get('/rio', featureGate('rio_lookup'), (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const csrfToken = issueCsrfToken(req, res);
    const csrf = csrfField(csrfToken);
    const user = req.user?.id ? db.getUserById(req.user.id) : null;
    res.send(renderRioPage({ user, csrf, csrfToken, cspNonce: res.locals.cspNonce }));
  });
}

module.exports = { registerRioRoutes };