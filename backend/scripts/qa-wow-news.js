#!/usr/bin/env node
/** Audit / re-polish all news articles. Exit 1 if any qa_fail. */
const { loadWowNewsStore, saveWowNewsStore, isArticlePublicReady } = require('../../lib/wow-news-store');
const { gateArticleForPublish } = require('../../lib/wow-news-qa');
const { hydrateBluetweetsInHtml } = require('../../lib/wow-news-markup');

const write = process.argv.includes('--write');

async function main() {
  const store = loadWowNewsStore();
  let fail = 0;
  for (let i = 0; i < store.articles.length; i++) {
    const a = store.articles[i];
    if (!a.bodyHtmlFr && a.translationStatus !== 'done' && a.translationStatus !== 'qa_fail') continue;
    if (a.bodyHtmlEn) a.bodyHtmlEn = await hydrateBluetweetsInHtml(a.bodyHtmlEn);
    if (a.bodyHtmlFr) a.bodyHtmlFr = await hydrateBluetweetsInHtml(a.bodyHtmlFr);
    const { article, report } = gateArticleForPublish(a);
    if (!report.ok) {
      fail += 1;
      console.log(`FAIL #${a.id}`, report.errors.join(' · '));
      article.translationStatus = 'qa_fail';
      article.translationError = `QA: ${report.errors.join('; ')}`.slice(0, 500);
    } else if (article.translationStatus === 'qa_fail') {
      article.translationStatus = 'done';
      article.translationError = null;
    }
    if (write) store.articles[i] = article;
    else if (report.warnings?.length) console.log(`WARN #${a.id}`, report.warnings.join(' · '));
  }
  if (write) {
    saveWowNewsStore(store);
    console.log('saved · public', store.articles.filter(isArticlePublicReady).length);
  }
  console.log(fail ? `QA failures: ${fail}` : 'QA all clear');
  process.exit(fail ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
