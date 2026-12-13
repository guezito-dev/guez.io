#!/usr/bin/env node
/**
 * Cron: probe guez.io accessibility and alert via site bell (guezio) + email.
 *
 * Usage:
 *   node check-site-uptime.js
 *   node check-site-uptime.js --force          # ignore fail streak / remind window
 *   node check-site-uptime.js --force-email    # force email even if recently sent
 *   node check-site-uptime.js --dry-run        # run checks only, no state/email
 */

const path = require('path');
const { loadApiSecrets } = require('../lib/load-api-secrets');

loadApiSecrets();

const { runSiteUptimeChecks } = require('../lib/site-uptime-monitor');
const { maybeAlertSiteUptime } = require('../lib/site-uptime-alert');

function parseArgs(argv) {
  const opts = { force: false, forceEmail: false, dryRun: false };
  for (const a of argv.slice(2)) {
    if (a === '--force') opts.force = true;
    else if (a === '--force-email') opts.forceEmail = true;
    else if (a === '--dry-run' || a === '--check-only') opts.dryRun = true;
    else if (a === '--help' || a === '-h') opts.help = true;
  }
  return opts;
}

async function main() {
  const opts = parseArgs(process.argv);
  if (opts.help) {
    console.log('Usage: node check-site-uptime.js [--force] [--force-email] [--dry-run]');
    process.exit(0);
  }

  if (opts.dryRun) {
    const report = await runSiteUptimeChecks();
    console.log(JSON.stringify({
      ok: report.ok,
      summary: report.summary,
      failures: report.failures.map((f) => ({ id: f.id, detail: f.detail })),
      warnings: report.warnings.map((f) => ({ id: f.id, detail: f.detail })),
      checks: report.checks.map((c) => ({
        id: c.id,
        ok: c.ok,
        detail: c.detail,
        severity: c.severity
      }))
    }, null, 2));
    process.exit(report.ok ? 0 : 2);
  }

  const result = await maybeAlertSiteUptime({
    force: opts.force,
    forceEmail: opts.forceEmail
  });

  const line = [
    `[site-uptime] ok=${result.ok}`,
    `alerted=${Boolean(result.alerted)}`,
    result.cleared ? 'cleared=1' : null,
    result.skipped ? `skipped=${result.skipped}` : null,
    result.failStreak != null ? `streak=${result.failStreak}` : null,
    result.email?.sent ? 'email=sent' : (result.email?.skipped ? `email=${result.email.skipped}` : (result.email?.error ? `email_err=${result.email.error}` : null)),
    result.report?.summary ? `summary=${result.report.summary}` : null
  ].filter(Boolean).join(' · ');
  console.log(line);

  process.exit(result.ok ? 0 : 2);
}

main().catch((err) => {
  console.error('[site-uptime] fatal:', err && err.stack ? err.stack : err);
  process.exit(1);
});
