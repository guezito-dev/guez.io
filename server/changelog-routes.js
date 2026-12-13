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
const { localTimeTag, LOCAL_DATETIME_SCRIPT } = require('../lib/datetime-markup');
const { CHANGELOG_ENTRIES } = require('../lib/changelog');

const CHANGELOG_CSS = `
.changelog-list { list-style: none; margin: 0; padding: 0; }
.changelog-item { border-bottom: 1px solid #27272a; padding: 1.25rem 0; }
.changelog-item:first-child { padding-top: 0; }
.changelog-item:last-child { border-bottom: 0; padding-bottom: 0; }
.changelog-item__when {
  font-size: 0.8125rem;
  color: #71717a;
  margin-bottom: 0.45rem;
}
.changelog-item__title {
  font-size: 1rem;
  font-weight: 600;
  color: #f4f4f5;
  margin: 0 0 0.45rem;
}
.changelog-item__body {
  font-size: 0.9375rem;
  line-height: 1.65;
  color: #d4d4d8;
  margin: 0;
}
.changelog-item__body a.changelog-link {
  color: #6ee7b7;
  text-decoration: none;
  font-weight: 600;
}
.changelog-item__body a.changelog-link:hover {
  text-decoration: underline;
  color: var(--guez-accent);
}
.changelog-intro {
  font-size: 0.9375rem;
  color: #a1a1aa;
  line-height: 1.65;
  margin-bottom: 1.25rem;
}
`;

function renderChangelogItems() {
  return CHANGELOG_ENTRIES.map((entry) => `
    <li class="changelog-item">
      <p class="changelog-item__when">${localTimeTag(entry.at)}</p>
      <h2 class="changelog-item__title" data-i18n="changelog.${entry.id}.title">Update</h2>
      <p class="changelog-item__body" data-i18n-html="changelog.${entry.id}.body">Details</p>
    </li>`).join('');
}

function renderChangelogPage({ user, csrf, csrfToken, cspNonce }) {
  return `<!doctype html>
<html lang="en" class="dark">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  ${FAVICON_LINK}
  <title>Changelog guez.io</title>
  <style>body { background: #0a0a0a; }${AUTH_LINK_CSS}${SITE_LOGO_CSS}${SITE_FOOTER_CSS}${CHANGELOG_CSS}${user ? ACTIVITY_NOTIFICATIONS_CSS : ''}</style>
  ${renderSitePageHead(user)}
  ${renderClientAuthScript(user, csrfToken, cspNonce)}
  <link rel="stylesheet" href="/assets/tailwind.css?v=20261007accent">
</head>
<body class="text-white">
  <div class="${SITE_PAGE_SHELL} pt-6 pb-12">
    ${renderSiteHeader(user, SITE_CONTENT_PAGE, { csrfInput: csrf })}
    <h1 class="text-2xl font-bold mb-2" data-i18n="changelog.title">Changelog</h1>
    <p class="changelog-intro" data-i18n="changelog.intro">Recent updates and new features on guez.io.</p>
    <div class="bg-zinc-900 border border-zinc-800 p-6 sm:p-8">
      <ol class="changelog-list">${renderChangelogItems()}</ol>
    </div>
  </div>
  ${renderSiteFooterWrapped(user)}
  ${LOCAL_DATETIME_SCRIPT}
</body></html>`;
}

function registerChangelogRoutes(app, { db, getSessionUser }) {
  app.get('/changelog', (req, res) => {
    const csrfToken = issueCsrfToken(req, res);
    const csrf = csrfField(csrfToken);
    const sessionUser = getSessionUser(req);
    const user = sessionUser ? db.getUserById(sessionUser.id) : null;
    res.send(renderChangelogPage({ user, csrf, csrfToken, cspNonce: res.locals.cspNonce }));
  });
}

module.exports = { registerChangelogRoutes };