#!/usr/bin/env node
/**
 * Post /news embeds to the Discord news webhook.
 *
 *   node send-news-discord.js --last=3          # test: 3 most recent public articles
 *   node send-news-discord.js --id=382503
 *   node send-news-discord.js --seed-only       # claim current catalog, send nothing
 */
require('../../server/load-env');

const {
  sendLatestNewsToDiscord,
  notifyDiscordNewsArticle,
  seedExistingNewsDiscordClaims,
  getNewsWebhookTargets
} = require('../../lib/news-discord-webhook');
const { loadWowNewsStore, getArticleById } = require('../../lib/wow-news-store');

function parseArgs(argv) {
  const opts = { last: 0, ids: [], seedOnly: false, force: true };
  for (const arg of argv) {
    if (arg === '--seed-only') opts.seedOnly = true;
    else if (arg === '--no-force') opts.force = false;
    else if (arg.startsWith('--last=')) opts.last = Math.max(1, Number(arg.slice(7)) || 3);
    else if (arg.startsWith('--id=')) opts.ids.push(arg.slice(5));
    else if (arg === '--help' || arg === '-h') opts.help = true;
  }
  return opts;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    console.log(`Usage: node send-news-discord.js [--last=3] [--id=N] [--seed-only]`);
    return;
  }
  if (!getNewsWebhookTargets().length) {
    console.error('no Discord news webhook configured');
    process.exitCode = 1;
    return;
  }

  const seeded = seedExistingNewsDiscordClaims();
  if (seeded) console.log(`seeded ${seeded} existing public articles (no flood)`);
  if (opts.seedOnly) return;

  if (opts.ids.length) {
    const store = loadWowNewsStore();
    let sent = 0;
    let failed = 0;
    for (const id of opts.ids) {
      const article = getArticleById(store, id);
      if (!article) {
        console.error(`missing #${id}`);
        failed += 1;
        continue;
      }
      // eslint-disable-next-line no-await-in-loop
      const res = await notifyDiscordNewsArticle(article, { force: opts.force });
      if (res.sent) sent += 1;
      else if (res.failed) failed += 1;
      else console.log(`#${id} skipped ${res.skipped || ''}`);
    }
    console.log(`done sent=${sent} failed=${failed}`);
    if (failed) process.exitCode = 1;
    return;
  }

  const n = opts.last || 3;
  const res = await sendLatestNewsToDiscord(n, { force: opts.force });
  console.log(`done last=${n} sent=${res.sent} failed=${res.failed} ids=${res.ids.join(',')}`);
  if (res.failed) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
