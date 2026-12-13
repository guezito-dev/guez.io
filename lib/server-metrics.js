/**
 * Live Linux host metrics for the admin Audit page.
 * Read-only; no package installs. Prefer /proc and non-destructive commands.
 */
const os = require('os');
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');

const execFileAsync = promisify(execFile);

function safeRead(file, fallback = '') {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return fallback;
  }
}

function parseMeminfo() {
  const text = safeRead('/proc/meminfo');
  const map = {};
  for (const line of text.split('\n')) {
    const m = line.match(/^(\w+):\s+(\d+)/);
    if (m) map[m[1]] = Number(m[2]) * 1024; // kB → bytes
  }
  return map;
}

function readLoadavg() {
  const parts = safeRead('/proc/loadavg').trim().split(/\s+/);
  return {
    '1m': Number(parts[0]) || 0,
    '5m': Number(parts[1]) || 0,
    '15m': Number(parts[2]) || 0,
    running: parts[3] || null
  };
}

function readCpuTimes() {
  const line = safeRead('/proc/stat').split('\n').find((l) => l.startsWith('cpu '));
  if (!line) return null;
  const nums = line.trim().split(/\s+/).slice(1).map(Number);
  const [user, nice, system, idle, iowait = 0, irq = 0, softirq = 0, steal = 0] = nums;
  const idleAll = idle + iowait;
  const nonIdle = user + nice + system + irq + softirq + steal;
  return { idle: idleAll, total: idleAll + nonIdle };
}

let lastCpuSample = null;

function sampleCpuPercent() {
  const now = readCpuTimes();
  if (!now) return null;
  if (!lastCpuSample) {
    lastCpuSample = now;
    return null;
  }
  const totalDelta = now.total - lastCpuSample.total;
  const idleDelta = now.idle - lastCpuSample.idle;
  lastCpuSample = now;
  if (totalDelta <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round(((totalDelta - idleDelta) / totalDelta) * 1000) / 10));
}

async function runCmd(bin, args, opts = {}) {
  try {
    const { stdout } = await execFileAsync(bin, args, {
      timeout: opts.timeout || 4000,
      maxBuffer: 1024 * 1024,
      env: { ...process.env, LANG: 'C', LC_ALL: 'C' }
    });
    return { ok: true, stdout: String(stdout || '') };
  } catch (e) {
    return { ok: false, stdout: String(e.stdout || ''), stderr: String(e.stderr || e.message || '') };
  }
}

async function collectDisks() {
  const r = await runCmd('df', ['-B1', '-P', '-x', 'tmpfs', '-x', 'devtmpfs', '-x', 'squashfs']);
  if (!r.ok) return [];
  const lines = r.stdout.trim().split('\n').slice(1);
  const seen = new Set();
  const disks = [];
  for (const line of lines) {
    const parts = line.trim().split(/\s+/);
    if (parts.length < 6) continue;
    const [filesystem, size, used, avail, usePct, mount] = parts;
    if (seen.has(mount)) continue;
    seen.add(mount);
    disks.push({
      filesystem,
      mount,
      size: Number(size) || 0,
      used: Number(used) || 0,
      avail: Number(avail) || 0,
      usePercent: Number(String(usePct).replace('%', '')) || 0
    });
  }
  return disks;
}

/**
 * Paths that typically explain most of root disk use on this host.
 * Read-only `du`; missing paths are skipped.
 *
 * App/home paths come from env when set, otherwise from the process home
 * directory and this application's root (no host-specific path in source):
 *   GUEZ_METRICS_HOME  fallback: os.homedir()
 *   GUEZ_APP_ROOT      fallback: directory containing this module's parent
 *   GUEZ_LOG_DIR       fallback: <metrics home>/logs
 *   GUEZ_STAGING_ROOT  fallback: sibling "test.guez.io" next to the app root
 * Optional GUEZ_DISK_BREAKDOWN_TARGETS: JSON array of { path, label, group }
 * prepended to the default list (invalid JSON is ignored).
 */
const METRICS_HOME = process.env.GUEZ_METRICS_HOME || os.homedir();
const APP_ROOT = process.env.GUEZ_APP_ROOT || path.resolve(__dirname, '..');
const APP_LOG_DIR = process.env.GUEZ_LOG_DIR || path.join(METRICS_HOME, 'logs');
const STAGING_ROOT = process.env.GUEZ_STAGING_ROOT || path.join(path.dirname(APP_ROOT), 'test.guez.io');

function extraDiskBreakdownTargets() {
  const raw = process.env.GUEZ_DISK_BREAKDOWN_TARGETS;
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((t) => t && typeof t.path === 'string' && t.path)
      .map((t) => ({
        path: t.path,
        label: t.label || t.path,
        group: t.group || 'app'
      }));
  } catch {
    return [];
  }
}

const DISK_BREAKDOWN_TARGETS = [
  ...extraDiskBreakdownTargets(),
  { path: METRICS_HOME, label: 'Home', group: 'app' },
  { path: path.join(METRICS_HOME, 'backups'), label: 'Backups', group: 'app' },
  { path: APP_ROOT, label: 'Application (source)', group: 'app' },
  { path: path.join(APP_ROOT, 'data'), label: 'Application · data', group: 'app' },
  { path: path.join(APP_ROOT, 'data', 'pm-media'), label: 'Application · médias PM', group: 'app' },
  { path: STAGING_ROOT, label: 'Staging app', group: 'app' },
  { path: path.join(METRICS_HOME, '.vscode-server'), label: 'VS Code Server', group: 'dev' },
  { path: path.join(METRICS_HOME, '.cache'), label: 'Cache user (~/.cache)', group: 'dev' },
  { path: path.join(METRICS_HOME, '.hermes'), label: 'Hermes', group: 'dev' },
  { path: path.join(METRICS_HOME, '.grok'), label: 'Grok / AI tools', group: 'dev' },
  { path: path.join(METRICS_HOME, '.npm'), label: 'npm cache', group: 'dev' },
  { path: APP_LOG_DIR, label: 'Logs app', group: 'app' },
  { path: '/var/www', label: 'Sites nginx (/var/www)', group: 'app' },
  { path: '/var/log', label: 'Logs système (/var/log)', group: 'system' },
  { path: '/var/log/journal', label: 'Journal systemd', group: 'system' },
  { path: '/var/lib', label: 'Données packages (/var/lib)', group: 'system' },
  { path: '/var/cache', label: 'Cache système (/var/cache)', group: 'system' },
  { path: '/usr', label: 'Logiciels (/usr)', group: 'system' },
  { path: '/opt', label: '/opt', group: 'system' },
  { path: '/root', label: '/root', group: 'system' }
];

async function duBytes(dirPath) {
  if (!dirPath || !fs.existsSync(dirPath)) {
    return { ok: false, bytes: 0, missing: true };
  }
  // -s summary, -B1 bytes (GNU coreutils)
  const r = await runCmd('du', ['-sb', dirPath], { timeout: 20000 });
  if (!r.ok) {
    // Fallback: du -sk (KiB)
    const r2 = await runCmd('du', ['-sk', dirPath], { timeout: 20000 });
    if (!r2.ok) return { ok: false, bytes: 0, error: r2.stderr || r.stderr || 'du failed' };
    const kb = Number(String(r2.stdout).trim().split(/\s+/)[0]) || 0;
    return { ok: true, bytes: kb * 1024 };
  }
  const bytes = Number(String(r.stdout).trim().split(/\s+/)[0]) || 0;
  return { ok: true, bytes };
}

/**
 * Breakdown of what eats disk on /. Explains the KPI "Disque / used"
 * (df used ≠ only the app — whole filesystem).
 */
async function collectDiskBreakdown(rootUsedBytes = 0) {
  const results = await Promise.all(
    DISK_BREAKDOWN_TARGETS.map(async (t) => {
      const du = await duBytes(t.path);
      return {
        path: t.path,
        label: t.label,
        group: t.group,
        bytes: du.bytes || 0,
        ok: Boolean(du.ok),
        missing: Boolean(du.missing),
        error: du.error || null,
        sizeLabel: formatBytes(du.bytes || 0),
        // % of root df "used" (not of total capacity)
        ofUsedPercent: rootUsedBytes > 0
          ? Math.round(((du.bytes || 0) / rootUsedBytes) * 1000) / 10
          : 0
      };
    })
  );

  const present = results.filter((r) => r.ok && !r.missing && r.bytes > 0);
  present.sort((a, b) => b.bytes - a.bytes);

  const accounted = present.reduce((s, r) => s + r.bytes, 0);
  // Nested paths double-count (e.g. guez.io inside home). Prefer top-level exclusive
  // estimate: sum only non-nested among listed, or show both with a note.
  // We list nested intentionally for visibility; compute exclusive for top-level only.
  const exclusivePaths = new Set([
    METRICS_HOME,
    '/var/www',
    '/var/log',
    '/var/lib',
    '/var/cache',
    '/usr',
    '/opt',
    '/root'
  ]);
  // Refine: the home directory already includes backups, the app root, caches — so exclusive top is those.
  const exclusive = present.filter((r) => exclusivePaths.has(r.path));
  const exclusiveSum = exclusive.reduce((s, r) => s + r.bytes, 0);

  return {
    collectedAt: new Date().toISOString(),
    note:
      'Le KPI « Disque / » vient de `df` (tout le filesystem racine). '
      + 'Les lignes ci-dessous sont des `du` sur des dossiers clés (certains s’emboîtent, ex. application ⊂ home).',
    items: present.map((r) => ({
      ...r,
      tone: r.bytes >= 5 * 1024 ** 3 ? 'hot' : r.bytes >= 1 * 1024 ** 3 ? 'warn' : 'ok'
    })),
    totals: {
      listedSumBytes: accounted,
      listedSumLabel: formatBytes(accounted),
      exclusiveSumBytes: exclusiveSum,
      exclusiveSumLabel: formatBytes(exclusiveSum),
      rootUsedBytes,
      rootUsedLabel: formatBytes(rootUsedBytes),
      unaccountedBytes: Math.max(0, rootUsedBytes - exclusiveSum),
      unaccountedLabel: formatBytes(Math.max(0, rootUsedBytes - exclusiveSum))
    }
  };
}

async function collectTopProcesses(limit = 12) {
  // pid, user, %cpu, %mem, rss(kb), etime, cmd
  const r = await runCmd('ps', ['-eo', 'pid,user,pcpu,pmem,rss,etime,comm', '--sort=-pcpu']);
  if (!r.ok) return [];
  const lines = r.stdout.trim().split('\n').slice(1);
  return lines.slice(0, limit).map((line) => {
    const m = line.trim().match(/^(\d+)\s+(\S+)\s+([\d.]+)\s+([\d.]+)\s+(\d+)\s+(\S+)\s+(.+)$/);
    if (!m) return null;
    return {
      pid: Number(m[1]),
      user: m[2],
      cpu: Number(m[3]),
      mem: Number(m[4]),
      rssBytes: Number(m[5]) * 1024,
      etime: m[6],
      cmd: m[7].trim()
    };
  }).filter(Boolean);
}

async function collectListeningPorts() {
  const r = await runCmd('ss', ['-tlnp']);
  if (!r.ok) {
    const r2 = await runCmd('ss', ['-tln']);
    if (!r2.ok) return [];
    return parseSs(r2.stdout, false);
  }
  return parseSs(r.stdout, true);
}

function parseSs(stdout, withProcess) {
  const rows = [];
  for (const line of stdout.split('\n').slice(1)) {
    const parts = line.trim().split(/\s+/);
    if (parts.length < 4) continue;
    const local = parts[3] || '';
    let process = null;
    if (withProcess) {
      const procField = parts.slice(5).join(' ');
      const pm = procField.match(/users:\(\("([^"]+)",pid=(\d+)/);
      if (pm) process = { name: pm[1], pid: Number(pm[2]) };
    }
    rows.push({ local, process });
  }
  return rows;
}

async function serviceActive(name) {
  const r = await runCmd('systemctl', ['is-active', name], { timeout: 2500 });
  const state = (r.stdout || r.stderr || '').trim().split('\n')[0] || 'unknown';
  return { name, state, active: state === 'active' };
}

async function collectServices() {
  const names = ['nginx', 'guez-auth', 'fail2ban', 'ufw', 'ssh', 'cron', 'unattended-upgrades'];
  const list = await Promise.all(names.map(serviceActive));
  return list;
}

function networkInterfaces() {
  const ifs = os.networkInterfaces();
  const out = [];
  for (const [name, addrs] of Object.entries(ifs || {})) {
    for (const a of addrs || []) {
      if (a.internal && a.family !== 'IPv4') continue;
      out.push({
        name,
        family: a.family,
        address: a.address,
        internal: Boolean(a.internal),
        mac: a.mac || null
      });
    }
  }
  return out;
}

function rebootRequired() {
  try {
    return fs.existsSync('/var/run/reboot-required');
  } catch {
    return false;
  }
}

function rebootPackages() {
  const text = safeRead('/var/run/reboot-required.pkgs');
  if (!text) return [];
  return text.split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 20);
}

function osRelease() {
  const text = safeRead('/etc/os-release');
  const map = {};
  for (const line of text.split('\n')) {
    const eq = line.indexOf('=');
    if (eq < 0) continue;
    const k = line.slice(0, eq);
    let v = line.slice(eq + 1).replace(/^"|"$/g, '');
    map[k] = v;
  }
  return {
    pretty: map.PRETTY_NAME || map.NAME || 'Linux',
    versionId: map.VERSION_ID || null
  };
}

function formatBytes(n) {
  const v = Number(n) || 0;
  if (v < 1024) return `${v} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let x = v;
  let i = -1;
  do {
    x /= 1024;
    i += 1;
  } while (x >= 1024 && i < units.length - 1);
  return `${x.toFixed(x >= 10 || i === 0 ? 1 : 2)} ${units[i]}`;
}

function formatUptime(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d}j ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

async function collectServerMetrics() {
  const mem = parseMeminfo();
  const total = mem.MemTotal || os.totalmem();
  const available = mem.MemAvailable != null ? mem.MemAvailable : os.freemem();
  const used = Math.max(0, total - available);
  const swapTotal = mem.SwapTotal || 0;
  const swapFree = mem.SwapFree || 0;
  const swapUsed = Math.max(0, swapTotal - swapFree);

  // Double-sample CPU when first call has no baseline
  let cpuPercent = sampleCpuPercent();
  if (cpuPercent == null) {
    await new Promise((r) => setTimeout(r, 120));
    cpuPercent = sampleCpuPercent();
  }

  const [disks, topProcesses, listening, services] = await Promise.all([
    collectDisks(),
    collectTopProcesses(12),
    collectListeningPorts(),
    collectServices()
  ]);

  const load = readLoadavg();
  const cpuCount = os.cpus()?.length || 1;
  const loadRatio = load['1m'] / cpuCount;
  const memPercent = total > 0 ? Math.round((used / total) * 1000) / 10 : 0;
  const rootDisk = disks.find((d) => d.mount === '/') || disks[0] || null;

  // Breakdown after we know root used (df)
  const diskBreakdown = await collectDiskBreakdown(rootDisk?.used || 0);

  const mu = process.memoryUsage();

  return {
    collectedAt: new Date().toISOString(),
    host: {
      hostname: os.hostname(),
      os: osRelease(),
      kernel: os.release(),
      arch: os.arch(),
      uptimeSec: os.uptime(),
      uptimeLabel: formatUptime(os.uptime()),
      cpuCount,
      cpuModel: (os.cpus()?.[0]?.model || '').replace(/\s+/g, ' ').trim(),
      rebootRequired: rebootRequired(),
      rebootPackages: rebootPackages()
    },
    cpu: {
      percent: cpuPercent,
      load,
      loadRatio: Math.round(loadRatio * 100) / 100,
      tone: loadRatio >= 0.9 ? 'hot' : loadRatio >= 0.6 ? 'warn' : 'ok'
    },
    memory: {
      total,
      used,
      available,
      percent: memPercent,
      swapTotal,
      swapUsed,
      tone: memPercent >= 90 ? 'hot' : memPercent >= 75 ? 'warn' : 'ok',
      labels: {
        total: formatBytes(total),
        used: formatBytes(used),
        available: formatBytes(available),
        swapUsed: formatBytes(swapUsed),
        swapTotal: formatBytes(swapTotal)
      }
    },
    disk: {
      volumes: disks.map((d) => ({
        ...d,
        sizeLabel: formatBytes(d.size),
        usedLabel: formatBytes(d.used),
        availLabel: formatBytes(d.avail),
        tone: d.usePercent >= 90 ? 'hot' : d.usePercent >= 75 ? 'warn' : 'ok'
      })),
      root: rootDisk
        ? {
            ...rootDisk,
            sizeLabel: formatBytes(rootDisk.size),
            usedLabel: formatBytes(rootDisk.used),
            availLabel: formatBytes(rootDisk.avail),
            tone: rootDisk.usePercent >= 90 ? 'hot' : rootDisk.usePercent >= 75 ? 'warn' : 'ok'
          }
        : null,
      breakdown: diskBreakdown
    },
    node: {
      version: process.version,
      pid: process.pid,
      uptimeSec: process.uptime(),
      uptimeLabel: formatUptime(process.uptime()),
      rss: mu.rss,
      heapUsed: mu.heapUsed,
      heapTotal: mu.heapTotal,
      external: mu.external,
      labels: {
        rss: formatBytes(mu.rss),
        heapUsed: formatBytes(mu.heapUsed),
        heapTotal: formatBytes(mu.heapTotal)
      }
    },
    services,
    topProcesses: topProcesses.map((p) => ({
      ...p,
      rssLabel: formatBytes(p.rssBytes)
    })),
    network: {
      interfaces: networkInterfaces(),
      listening
    },
    helpers: { formatBytes, formatUptime }
  };
}

module.exports = {
  collectServerMetrics,
  collectDiskBreakdown,
  formatBytes,
  formatUptime
};
