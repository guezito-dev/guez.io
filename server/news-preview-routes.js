'use strict';
/**
 * 2026-10-19 — Non-public previews of improved news articles (noindex, unlisted).
 * GET /news/preview/:id renders data/news-previews/<id>.json with the normal article
 * renderer + MODEL_CARD_CSS. The prod store (data/wow-news.json) is never read for the
 * body and never written. No link from menu/rail/sitemap. Remove = delete this module,
 * its require line in server/index.js and data/news-previews/.
 */
const fs = require('fs');
const path = require('path');
const { issueCsrfToken, csrfField } = require('./security');
const { renderNewsArticlePage } = require('./news-routes');
const { MODEL_CARD_CSS, protectModelBlocks, finalizeModelBlock } = require('../lib/wow-news-model-cards');
const { sanitizeNewsHtml } = require('../lib/wow-news-sanitize');
const { forceFrenchWowheadHrefs } = require('../lib/wow-news-wowhead');

const PREVIEW_DIR = path.join(__dirname, '..', 'data', 'news-previews');

const PREVIEW_BANNER_CSS = `
.news-page--article::before {
  content: "Aperçu non publié · version améliorée de l’article (non indexée)";
  display: block;
  margin: 0 0 0.75rem;
  padding: 0.4rem 0.65rem;
  border: 1px solid #1a1a1e;
  border-left: 3px solid #ff8000;
  background: #0e0e10;
  color: #a1a1aa;
  font-size: 0.75rem;
}
`;

function loadPreview(id) {
  const clean = String(id || '').replace(/\D/g, '');
  if (!clean || clean.length > 9) return null;
  const file = path.join(PREVIEW_DIR, `${clean}.json`);
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function registerNewsPreviewRoutes(app, { db, getSessionUser }) {
  app.get('/news/preview/:id', (req, res) => {
    const article = loadPreview(req.params.id);
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('Cache-Control', 'no-store');
    if (!article) return res.status(404).send('Not found');
    let user = null;
    try {
      const su = getSessionUser(req);
      user = su && su.id ? db.getUserById(su.id) || null : null;
    } catch {
      user = null;
    }
    const csrfToken = issueCsrfToken(req, res);
    // Model grids / vendor diff lists / item chips bypass the display-time FR polish
    // (glossary on proper item names), then get the same href + sanitize treatment.
    const prot = protectModelBlocks(article.bodyHtmlFr || article.bodyHtmlEn || '');
    const view = article.bodyHtmlFr ? { ...article, bodyHtmlFr: prot.html } : { ...article, bodyHtmlEn: prot.html };
    const page = renderNewsArticlePage({
      user,
      csrf: csrfField(csrfToken),
      csrfToken,
      cspNonce: res.locals.cspNonce,
      article: view,
      pinned: false,
      origin: 'https://guez.io',
      robots: 'noindex,nofollow',
      extraCss: MODEL_CARD_CSS + PREVIEW_BANNER_CSS
    });
    res.send(prot.restore(page, (b) => finalizeModelBlock(b, { forceFrench: forceFrenchWowheadHrefs, sanitize: sanitizeNewsHtml })));
  });
}

module.exports = { registerNewsPreviewRoutes };
