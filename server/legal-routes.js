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
  SITE_CONTENT_PAGE,
  renderClientAuthScript,
  renderSitePageHead
} = require('./nav');
const { issueCsrfToken, csrfField } = require('./security');

const LEGAL_PROSE_CSS = `
.legal-prose { color: #d4d4d8; font-size: 0.9375rem; line-height: 1.7; }
.legal-prose h2 { color: #fafafa; font-size: 1.05rem; font-weight: 600; margin: 1.75rem 0 0.65rem; }
.legal-prose h2:first-child { margin-top: 0; }
.legal-prose p { margin: 0 0 0.85rem; }
.legal-prose ul { margin: 0 0 0.85rem; padding-left: 1.2rem; }
.legal-prose li { margin: 0.35rem 0; }
.legal-prose a { color: #34d399; text-decoration: none; }
.legal-prose a:hover { text-decoration: underline; }
.legal-updated { font-size: 0.8125rem; color: #71717a; margin-bottom: 1.25rem; }
.legal-nav { display: flex; flex-wrap: wrap; gap: 0.75rem 1.25rem; margin-bottom: 1.5rem; font-size: 0.875rem; }
.legal-nav a { color: #a1a1aa; }
.legal-nav a.is-active { color: var(--guez-accent); }
`;

const LEGAL_UPDATED = '2026-07-09';
const TERMS_UPDATED = '2026-11-29';
const PRIVACY_UPDATED = '2026-12-02';

function renderLegalShell({ user, csrf, csrfToken, cspNonce, title, titleKey, active, bodyHtml }) {
  const titleAttr = titleKey ? ` data-i18n="${escapeHtml(titleKey)}"` : '';
  return `<!doctype html>
<html lang="en" class="dark">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  ${FAVICON_LINK}
  <title>${escapeHtml(title)}</title>
  <style>body { background: #0a0a0a; }${AUTH_LINK_CSS}${SITE_LOGO_CSS}${SITE_FOOTER_CSS}${LEGAL_PROSE_CSS}${user ? ACTIVITY_NOTIFICATIONS_CSS : ''}</style>
  ${renderSitePageHead(user)}
  ${renderClientAuthScript(user, csrfToken, cspNonce)}
  <link rel="stylesheet" href="/assets/tailwind.css?v=20261007accent">
</head>
<body class="text-white">
  <div class="${SITE_PAGE_SHELL} pt-6 pb-12">
    ${renderSiteHeader(user, SITE_CONTENT_PAGE, { csrfInput: csrf })}
    <nav class="legal-nav" aria-label="Legal">
      <a href="/legal" class="${active === 'legal' ? 'is-active' : ''}" data-i18n="footer.legalNotice">Legal notice</a>
      <a href="/privacy" class="${active === 'privacy' ? 'is-active' : ''}" data-i18n="footer.privacy">Privacy policy</a>
      <a href="/terms" class="${active === 'terms' ? 'is-active' : ''}" data-i18n="footer.terms">Terms of use</a>
    </nav>
    <h1 class="text-2xl font-bold mb-2"${titleAttr}>${escapeHtml(title)}</h1>
    <p class="legal-updated"><span data-i18n="legal.updated">Last updated:</span> ${active === 'terms' ? TERMS_UPDATED : active === 'privacy' ? PRIVACY_UPDATED : LEGAL_UPDATED}</p>
    <div class="legal-prose bg-zinc-900 border border-zinc-800 p-6 sm:p-8">
      ${bodyHtml}
    </div>
  </div>
  ${renderSiteFooterWrapped(user)}
</body></html>`;
}

function renderLegalNoticeBody() {
  return `
    <div data-i18n-html="legal.notice.body"></div>`;
}

function renderPrivacyBody() {
  return `
    <div data-i18n-html="legal.privacy.body"></div>`;
}


function renderTermsBody() {
  return `
    <div data-i18n-html="legal.terms.body"></div>`;
}

function registerLegalRoutes(app, { db, getSessionUser }) {
  app.get(['/legal', '/mentions-legales'], (req, res) => {
    const csrfToken = issueCsrfToken(req, res);
    const csrf = csrfField(csrfToken);
    const sessionUser = getSessionUser(req);
    const user = sessionUser ? db.getUserById(sessionUser.id) : null;
    if (req.path === '/mentions-legales') {
      return res.redirect(301, '/legal');
    }
    res.send(renderLegalShell({
      user,
      csrf,
      csrfToken,
      cspNonce: res.locals.cspNonce,
      title: 'Legal notice',
      titleKey: 'legal.notice.title',
      active: 'legal',
      bodyHtml: renderLegalNoticeBody()
    }));
  });

  app.get(['/privacy', '/confidentialite'], (req, res) => {
    const csrfToken = issueCsrfToken(req, res);
    const csrf = csrfField(csrfToken);
    const sessionUser = getSessionUser(req);
    const user = sessionUser ? db.getUserById(sessionUser.id) : null;
    if (req.path === '/confidentialite') {
      return res.redirect(301, '/privacy');
    }
    res.send(renderLegalShell({
      user,
      csrf,
      csrfToken,
      cspNonce: res.locals.cspNonce,
      title: 'Privacy policy',
      titleKey: 'legal.privacy.title',
      active: 'privacy',
      bodyHtml: renderPrivacyBody()
    }));
  });

  app.get(['/terms', '/cgu', '/terms-of-service'], (req, res) => {
    const csrfToken = issueCsrfToken(req, res);
    const csrf = csrfField(csrfToken);
    const sessionUser = getSessionUser(req);
    const user = sessionUser ? db.getUserById(sessionUser.id) : null;
    if (req.path === '/cgu' || req.path === '/terms-of-service') {
      return res.redirect(301, '/terms');
    }
    res.send(renderLegalShell({
      user,
      csrf,
      csrfToken,
      cspNonce: res.locals.cspNonce,
      title: 'Terms of use',
      titleKey: 'legal.terms.title',
      active: 'terms',
      bodyHtml: renderTermsBody()
    }));
  });
}

module.exports = { registerLegalRoutes };