/**
 * PM media + disk storage audit for guez.io.
 *
 * Monitors:
 *  - Root filesystem free space / use %
 *  - data/pm-media size, file count, largest files
 *  - Optional warn/crit thresholds (env or defaults)
 *
 * Writes: data/pm-storage-audit.json
 * Log:    $GUEZ_LOG_DIR/pm-storage-audit.log (fallback: <home>/logs)
 *
 * Usage:
 *   node pm-storage-audit.js
 *   node pm-storage-audit.js --json   # print report only
 *
 * Cron (suggested daily):
 *   20 4 * * * cd "$GUEZ_APP_ROOT/backend" && /usr/bin/node pm-storage-audit.js >> "$GUEZ_LOG_DIR/pm-storage-audit.log" 2>&1
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const DATA_DIR = path.join(ROOT, 'data');
const PM_MEDIA_DIR = path.join(DATA_DIR, 'pm-media');
const REPORT_PATH = path.join(DATA_DIR, 'pm-storage-audit.json');
// GUEZ_LOG_DIR overrides; fallback is <home>/logs (no host-specific path in source).
const LOG_DIR = process.env.GUEZ_LOG_DIR || path.join(os.homedir(), 'logs');
const LOG_PATH = path.join(LOG_DIR, 'pm-storage-audit.log');

// Defaults: disk use % and absolute pm-media size (bytes)
const DISK_WARN_PCT = Number(process.env.PM_DISK_WARN_PCT) || 80;
const DISK_CRIT_PCT = Number(process.env.PM_DISK_CRIT_PCT) || 90;
const PM_MEDIA_WARN_BYTES = Number(process.env.PM_MEDIA_WARN_BYTES) || 5 * 1024 * 1024 * 1024; // 5 GiB
const PM_MEDIA_CRIT_BYTES = Number(process.env.PM_MEDIA_CRIT_BYTES) || 20 * 1024 * 1024 * 1024; // 20 GiB
const JSON_ONLY = process.argv.includes('--json');

function log(line) {
  const msg = `[${new Date().toISOString()}] ${line}`;
  if (!JSON_ONLY) console.log(msg);
  try {
    fs.mkdirSync(path.dirname(LOG_PATH), { recursive: true });
    fs.appendFileSync(LOG_PATH, `${msg}\n`);
  } catch {
    /* ignore */
  }
}

function formatBytes(n) {
  const v = Number(n) || 0;
  if (v < 1024) return `${v} B`;
  if (v < 1024 * 1024) return `${(v / 1024).toFixed(1)} KiB`;
  if (v < 1024 * 1024 * 1024) return `${(v / (1024 * 1024)).toFixed(1)} MiB`;
  return `${(v / (1024 * 1024 * 1024)).toFixed(2)} GiB`;
}

function parseDf() {
  // df -kP /  → portable, 1K-blocks
  const out = execFileSync('df', ['-kP', '/'], { encoding: 'utf8' });
  const lines = out.trim().split('\n');
  if (lines.length < 2) throw new Error('df output unexpected');
  const parts = lines[1].split(/\s+/);
  // Filesystem 1024-blocks Used Available Capacity Mounted
  const totalKb = Number(parts[1]);
  const usedKb = Number(parts[2]);
  const availKb = Number(parts[3]);
  const usePct = Number(String(parts[4]).replace('%', ''));
  return {
    filesystem: parts[0],
    mount: parts[5] || '/',
    totalBytes: totalKb * 1024,
    usedBytes: usedKb * 1024,
    availableBytes: availKb * 1024,
    usePercent: usePct
  };
}

function walkDirStats(dir) {
  let totalBytes = 0;
  let fileCount = 0;
  const largest = [];
  const byExt = {};

  function pushLargest(entry) {
    largest.push(entry);
    largest.sort((a, b) => b.bytes - a.bytes);
    if (largest.length > 15) largest.length = 15;
  }

  function walk(d) {
    let entries;
    try {
      entries = fs.readdirSync(d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const ent of entries) {
      const full = path.join(d, ent.name);
      if (ent.isDirectory()) {
        walk(full);
        continue;
      }
      if (!ent.isFile()) continue;
      let st;
      try {
        st = fs.statSync(full);
      } catch {
        continue;
      }
      const bytes = st.size;
      totalBytes += bytes;
      fileCount += 1;
      const ext = (path.extname(ent.name) || '').toLowerCase() || '(none)';
      byExt[ext] = (byExt[ext] || 0) + bytes;
      pushLargest({
        name: ent.name,
        path: full.replace(ROOT + path.sep, ''),
        bytes,
        mtime: st.mtime.toISOString()
      });
    }
  }

  if (fs.existsSync(dir)) walk(dir);

  return {
    path: dir,
    exists: fs.existsSync(dir),
    totalBytes,
    fileCount,
    byExt,
    largest
  };
}

function levelForDisk(usePercent) {
  if (usePercent >= DISK_CRIT_PCT) return 'crit';
  if (usePercent >= DISK_WARN_PCT) return 'warn';
  return 'ok';
}

function levelForPmMedia(bytes) {
  if (bytes >= PM_MEDIA_CRIT_BYTES) return 'crit';
  if (bytes >= PM_MEDIA_WARN_BYTES) return 'warn';
  return 'ok';
}

function worstLevel(a, b) {
  const rank = { ok: 0, warn: 1, crit: 2 };
  return rank[a] >= rank[b] ? a : b;
}

function main() {
  const disk = parseDf();
  const pm = walkDirStats(PM_MEDIA_DIR);

  const diskLevel = levelForDisk(disk.usePercent);
  const pmLevel = levelForPmMedia(pm.totalBytes);
  const overall = worstLevel(diskLevel, pmLevel);

  const report = {
    ok: overall === 'ok',
    level: overall,
    checkedAt: new Date().toISOString(),
    thresholds: {
      diskWarnPercent: DISK_WARN_PCT,
      diskCritPercent: DISK_CRIT_PCT,
      pmMediaWarnBytes: PM_MEDIA_WARN_BYTES,
      pmMediaCritBytes: PM_MEDIA_CRIT_BYTES,
      pmMediaWarnLabel: formatBytes(PM_MEDIA_WARN_BYTES),
      pmMediaCritLabel: formatBytes(PM_MEDIA_CRIT_BYTES)
    },
    disk: {
      ...disk,
      totalLabel: formatBytes(disk.totalBytes),
      usedLabel: formatBytes(disk.usedBytes),
      availableLabel: formatBytes(disk.availableBytes),
      level: diskLevel
    },
    pmMedia: {
      dir: path.relative(ROOT, PM_MEDIA_DIR) || 'data/pm-media',
      exists: pm.exists,
      totalBytes: pm.totalBytes,
      totalLabel: formatBytes(pm.totalBytes),
      fileCount: pm.fileCount,
      byExt: pm.byExt,
      largest: pm.largest.map((f) => ({
        ...f,
        sizeLabel: formatBytes(f.bytes)
      })),
      level: pmLevel
    },
    notes: []
  };

  if (diskLevel !== 'ok') {
    report.notes.push(
      `Disk ${disk.mount} at ${disk.usePercent}% used (${disk.availableLabel} free) — ${diskLevel.toUpperCase()}`
    );
  }
  if (pmLevel !== 'ok') {
    report.notes.push(
      `PM media storage ${report.pmMedia.totalLabel} / ${pm.fileCount} files — ${pmLevel.toUpperCase()}`
    );
  }
  if (!report.notes.length) {
    report.notes.push('Storage within thresholds.');
  }

  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`);

  if (JSON_ONLY) {
    process.stdout.write(JSON.stringify(report, null, 2) + '\n');
  } else {
    log(
      `level=${overall} disk=${disk.usePercent}% free=${formatBytes(disk.availableBytes)} ` +
      `pmMedia=${formatBytes(pm.totalBytes)} files=${pm.fileCount}`
    );
    for (const n of report.notes) log(n);
    log(`report written ${REPORT_PATH}`);
  }

  // Non-zero exit on crit so monitoring/cron can alert if desired.
  if (overall === 'crit') process.exitCode = 2;
  else if (overall === 'warn') process.exitCode = 1;
}

try {
  main();
} catch (err) {
  log(`ERROR ${err && err.message ? err.message : err}`);
  process.exitCode = 3;
}
