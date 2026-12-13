const fs = require('fs');
const path = require('path');
const {
  escapeHtml,
  AUTH_LINK_CSS,
  SITE_LOGO_CSS,
  SITE_FOOTER_CSS,
  SITE_PROFILE_BETA_SHELL,
  renderSiteFooterWrapped,
  renderFooterScrollAssets,
  FAVICON_LINK
} = require('./nav');
const { featureGate, resolveRequestUser } = require('../lib/site-access');
const { renderRoadmapMarkdown } = require('../lib/roadmap-markdown');

const ROADMAP_CSS = `
.roadmap-doc { max-width: 52rem; }
.roadmap-doc .roadmap-h1 {
  font-size: 1.75rem;
  font-weight: 700;
  margin: 0 0 0.35rem;
  color: #f4f4f5;
}
.roadmap-doc .roadmap-h2 {
  font-size: 1.25rem;
  font-weight: 600;
  margin: 2rem 0 0.75rem;
  padding-top: 0.25rem;
  color: #e4e4e7;
  border-top: 1px solid #27272a;
}
.roadmap-doc > .roadmap-h2:first-child,
.roadmap-doc > .roadmap-h1 + .roadmap-p + .roadmap-hr + .roadmap-h2 { border-top: 0; padding-top: 0; }
.roadmap-doc .roadmap-h3 {
  font-size: 1rem;
  font-weight: 600;
  margin: 1.25rem 0 0.5rem;
  color: #d4d4d8;
}
.roadmap-doc .roadmap-p {
  font-size: 0.9375rem;
  line-height: 1.65;
  color: #a1a1aa;
  margin: 0 0 0.85rem;
}
.roadmap-doc .roadmap-hr {
  border: 0;
  border-top: 1px solid #27272a;
  margin: 1.5rem 0;
}
.roadmap-doc .roadmap-list,
.roadmap-doc .roadmap-olist,
.roadmap-doc .roadmap-checklist {
  margin: 0 0 1rem;
  padding-left: 1.25rem;
  color: #a1a1aa;
  font-size: 0.9375rem;
  line-height: 1.6;
}
.roadmap-doc .roadmap-checklist {
  list-style: none;
  padding-left: 0;
}
.roadmap-doc .roadmap-check {
  display: flex;
  gap: 0.55rem;
  align-items: flex-start;
  margin-bottom: 0.35rem;
}
.roadmap-doc .roadmap-check__box {
  flex-shrink: 0;
  width: 1rem;
  height: 1rem;
  margin-top: 0.2rem;
  border: 1px solid #3f3f46;
  background: #09090b;
  font-size: 0.625rem;
  line-height: 1rem;
  text-align: center;
  color: #6ee7b7;
}
.roadmap-doc .roadmap-check.is-done .roadmap-check__box {
  border-color: rgba(16, 185, 129, 0.45);
  background: rgba(16, 185, 129, 0.12);
}
.roadmap-doc code {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 0.84em;
  background: #18181b;
  border: 1px solid #27272a;
  padding: 0.1rem 0.35rem;
  color: #d4d4d8;
}
.roadmap-doc .roadmap-pre {
  margin: 0 0 1rem;
  padding: 0.85rem 1rem;
  background: #09090b;
  border: 1px solid #27272a;
  overflow-x: auto;
  font-size: 0.8125rem;
  line-height: 1.5;
}
.roadmap-doc .roadmap-pre code {
  border: 0;
  padding: 0;
  background: transparent;
}
.roadmap-doc .roadmap-link {
  color: #34d399;
  text-decoration: none;
}
.roadmap-doc .roadmap-link:hover { text-decoration: underline; }
.roadmap-doc .roadmap-table-wrap {
  overflow-x: auto;
  margin: 0 0 1rem;
}
.roadmap-doc .roadmap-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.875rem;
}
.roadmap-doc .roadmap-table th,
.roadmap-doc .roadmap-table td {
  border: 1px solid #27272a;
  padding: 0.5rem 0.65rem;
  text-align: left;
  vertical-align: top;
}
.roadmap-doc .roadmap-table th {
  background: #18181b;
  color: #e4e4e7;
  font-weight: 600;
}
.roadmap-doc .roadmap-table td { color: #a1a1aa; }
.roadmap-note {
  font-size: 0.75rem;
  color: #52525b;
  border-top: 1px solid #27272a;
  padding-top: 1rem;
  margin-top: 2.5rem;
}
`;

function registerRoadmapRoutes(app, { ROOT }) {
  app.get('/roadmap', featureGate('roadmap'), (req, res) => {
    const user = resolveRequestUser(req);

    const roadmapPath = path.join(ROOT, 'Roadmap.md');
    if (!fs.existsSync(roadmapPath)) {
      return res.status(404).send('Roadmap.md not found.');
    }

    const markdown = fs.readFileSync(roadmapPath, 'utf8');
    const bodyHtml = renderRoadmapMarkdown(markdown);

    res.send(`<!doctype html>
<html lang="fr" class="dark">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  ${FAVICON_LINK}
  <title>Roadmap · guez.io</title>
  <style>body { background: #0a0a0a; }${AUTH_LINK_CSS}${SITE_LOGO_CSS}${SITE_FOOTER_CSS}${ROADMAP_CSS}</style>
  ${renderFooterScrollAssets()}
  <link rel="stylesheet" href="/assets/tailwind.css?v=20261007accent">
</head>
<body class="text-white">
  <div class="${SITE_PROFILE_BETA_SHELL} pt-8 pb-16">
    <a href="/" class="text-sm text-zinc-500 hover:text-accent mb-6 inline-block">← guez.io</a>
    <article class="roadmap-doc">${bodyHtml}</article>
    <p class="roadmap-note">Page interne${user?.username ? ` (${escapeHtml(user.username)})` : ''} · source <code>Roadmap.md</code></p>
  </div>
  ${renderSiteFooterWrapped(user, SITE_PROFILE_BETA_SHELL)}
</body></html>`);
  });
}

module.exports = {
  registerRoadmapRoutes
};