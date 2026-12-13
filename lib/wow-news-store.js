const fs = require('fs');
const path = require('path');

const DEFAULT_STORE_PATH = path.join(__dirname, '../data/wow-news.json');

function emptyStore() {
  return {
    updatedAt: null,
    fetchedAt: null,
    source: 'https://www.wowhead.com/news&rss',
    articles: []
  };
}

function loadWowNewsStore(storePath = DEFAULT_STORE_PATH) {
  try {
    if (!fs.existsSync(storePath)) return emptyStore();
    const raw = JSON.parse(fs.readFileSync(storePath, 'utf8'));
    if (!raw || !Array.isArray(raw.articles)) return emptyStore();
    return {
      ...emptyStore(),
      ...raw,
      articles: raw.articles
    };
  } catch {
    return emptyStore();
  }
}

function saveWowNewsStore(store, storePath = DEFAULT_STORE_PATH) {
  const dir = path.dirname(storePath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const payload = {
    ...store,
    updatedAt: new Date().toISOString()
  };
  const tmp = `${storePath}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(payload, null, 2));
  fs.renameSync(tmp, storePath);
  return payload;
}

function getArticleById(store, id) {
  const key = String(id || '');
  return (store.articles || []).find((a) => String(a.id) === key) || null;
}

/**
 * Public /news only shows fully translated FR articles.
 * Pending / error / missing body stay in the store for the translate cron.
 */
function isArticlePublicReady(article) {
  if (!article) return false;
  if (article.channel !== 'live' && article.channel !== 'ptr') return false;
  if (String(article.translationStatus || '') !== 'done') return false;
  // QA gate failed after translate — hide from public /news
  if (String(article.qaStatus || '') === 'fail') return false;
  // Require explicit QA pass when the gate has run (legacy articles without qaStatus still OK)
  if (article.qaStatus != null && String(article.qaStatus) !== 'pass') return false;
  if (!String(article.titleFr || '').trim()) return false;
  if (!String(article.bodyHtmlFr || '').trim()) return false;
  // Never surface RSS stubs (missing tables / YouTube / real CTAs)
  try {
    const { isEnrichedEnough } = require('./wow-news-qa');
    if (!isEnrichedEnough(article)) return false;
  } catch {
    if (article.markupSource && article.markupSource !== 'wowhead-page') return false;
  }
  return true;
}

function listArticles(store, { channel = 'all', limit = 40, readyOnly = true } = {}) {
  // Always Live + PTR only (Classic / other never shown)
  let items = (store.articles || []).filter(
    (a) => a.channel === 'live' || a.channel === 'ptr'
  );
  // Hide unreadable datamine dumps still sitting in the store
  try {
    const { shouldSkipWowheadArticle } = require('./wow-news-fetch');
    items = items.filter((a) => !shouldSkipWowheadArticle(a).skip);
  } catch {
    /* ignore */
  }
  // Public list: hide "translation in progress" until FR is ready
  if (readyOnly) {
    items = items.filter(isArticlePublicReady);
  }
  if (channel === 'live') {
    items = items.filter((a) => a.channel === 'live');
  } else if (channel === 'ptr') {
    items = items.filter((a) => a.channel === 'ptr');
  }
  items.sort((a, b) => {
    const ta = Date.parse(a.publishedAt || 0) || 0;
    const tb = Date.parse(b.publishedAt || 0) || 0;
    return tb - ta;
  });
  if (limit > 0) items = items.slice(0, limit);
  return items;
}

module.exports = {
  DEFAULT_STORE_PATH,
  emptyStore,
  loadWowNewsStore,
  saveWowNewsStore,
  getArticleById,
  isArticlePublicReady,
  listArticles
};
