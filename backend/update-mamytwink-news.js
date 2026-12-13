#!/usr/bin/env node
/**
 * Fetch Mamytwink RSS and post new items to Discord news webhooks.
 *
 *   node update-mamytwink-news.js                 # pending only
 *   node update-mamytwink-news.js --last=3        # test: 3 most recent
 *   node update-mamytwink-news.js --seed-only     # claim current catalog, send nothing
 *
 * Cron (prod): every 30 min, offset from Wowhead news
 *   10,40 * * * * cd "$GUEZ_APP_ROOT/backend" && /usr/bin/node update-mamytwink-news.js >> "$GUEZ_LOG_DIR/mamytwink-news.log" 2>&1
 */

require('../server/load-env');

const { runMamytwinkDiscordSync } = require('../lib/mamytwink-discord');
const { getMamytwinkWebhookTargets } = require('../lib/mamytwink-discord');

function parseArgs(argv) {
  const opts = { last: 0, seedOnly: false, force: false, webhookId: null, limit: 6 };
  for (const arg of argv) {
    if (arg === '--seed-only') opts.seedOnly = true;
    else if (arg === '--force') opts.force = true;
    else if (arg === '--help' || arg === '-h') opts.help = true;
    else if (arg.startsWith('--last=')) opts.last = Math.max(1, Number(arg.slice(7)) || 3);
    else if (arg.startsWith('--limit=')) opts.limit = Math.max(1, Number(arg.slice(8)) || 6);
    else if (arg.startsWith('--webhook-id=')) opts.webhookId = arg.slice(13).trim() || null;
  }
  return opts;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    console.log(
      'Usage: node update-mamytwink-news.js [--last=3] [--seed-only] [--webhook-id=wh_…] [--limit=6]'
    );
    return;
  }
  if (!getMamytwinkWebhookTargets().length) {
    console.error('no Mamytwink Discord webhook configured (Nirinah)');
    process.exitCode = 1;
    return;
  }

  const res = await runMamytwinkDiscordSync(opts);
  if (!res.ok) {
    console.error(`[mamytwink] fetch failed: ${res.error || 'unknown'}`);
    process.exitCode = 1;
    return;
  }
  const bits = [
    `source=${res.source || '?'}`,
    `feed=${res.items || 0}`,
    `sent=${res.sent || 0}`,
    `failed=${res.failed || 0}`
  ];
  if (res.seeded) bits.push(`seeded=${res.seeded}`);
  if (res.pending != null) bits.push(`pending=${res.pending}`);
  console.log(`[mamytwink] ${bits.join(' ')}`);
  if (res.titles?.length) {
    for (const t of res.titles) console.log(`  • ${t}`);
  }
  if (res.failed) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
