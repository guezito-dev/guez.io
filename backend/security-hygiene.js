/**
 * Periodic security hygiene for guez.io host.
 *
 * Checks (read-only / dry-run where possible):
 *  1. SSH: non-standard port + keys only (config snapshot)
 *  2. fail2ban sshd bans + recent auth journal noise
 *  3. Let’s Encrypt: cert expiry + optional certbot renew --dry-run
 *
 * Usage:
 *   node security-hygiene.js              # full (no certbot dry-run)
 *   node security-hygiene.js --dry-run-cert  # also run certbot renew --dry-run
 *
 * Cron (suggested):
 *   daily  without --dry-run-cert
 *   weekly with    --dry-run-cert
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');
const tls = require('tls');

const execFileAsync = promisify(execFile);
const ROOT = path.join(__dirname, '..');
const DATA_DIR = path.join(ROOT, 'data');
const REPORT_PATH = path.join(DATA_DIR, 'security-hygiene.json');
// GUEZ_LOG_DIR overrides; fallback is <home>/logs (no host-specific path in source).
const LOG_DIR = process.env.GUEZ_LOG_DIR || path.join(os.homedir(), 'logs');
const LOG_PATH = path.join(LOG_DIR, 'security-hygiene.log');

const DRY_RUN_CERT = process.argv.includes('--dry-run-cert');
const HOST = process.env.GUEZ_TLS_HOST || 'guez.io';

function log(line) {
  const msg = `[${new Date().toISOString()}] ${line}`;
  console.log(msg);
  try {
    fs.mkdirSync(path.dirname(LOG_PATH), { recursive: true });
    fs.appendFileSync(LOG_PATH, `${msg}\n`);
  } catch {
    /* ignore */
  }
}

async function run(cmd, args, opts = {}) {
  try {
    const { stdout, stderr } = await execFileAsync(cmd, args, {
      timeout: opts.timeout || 120000,
      maxBuffer: 2 * 1024 * 1024,
      env: { ...process.env, LANG: 'C' }
    });
    return { ok: true, code: 0, stdout: stdout || '', stderr: stderr || '' };
  } catch (err) {
    return {
      ok: false,
      code: err.code ?? err.status ?? 1,
      stdout: err.stdout || '',
      stderr: err.stderr || err.message || String(err)
    };
  }
}

async function runSudo(args, opts = {}) {
  return run('sudo', ['-n', ...args], opts);
}

function parseSshdConfig() {
  const files = ['/etc/ssh/sshd_config'];
  try {
    const dir = '/etc/ssh/sshd_config.d';
    if (fs.existsSync(dir)) {
      for (const name of fs.readdirSync(dir).filter((n) => n.endsWith('.conf')).sort()) {
        files.push(path.join(dir, name));
      }
    }
  } catch {
    /* ignore */
  }
  const map = {};
  for (const file of files) {
    let text = '';
    try {
      text = fs.readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    for (const line of text.split('\n')) {
      const t = line.trim();
      if (!t || t.startsWith('#')) continue;
      const m = t.match(/^(\w+)\s+(.+)$/);
      if (!m) continue;
      map[m[1].toLowerCase()] = m[2].trim();
    }
  }
  return map;
}

function checkSsh() {
  const ssh = parseSshdConfig();
  const port = String(ssh.port || '22');
  const passAuth = String(ssh.passwordauthentication || 'yes').toLowerCase();
  const pubkey = String(ssh.pubkeyauthentication || 'yes').toLowerCase();
  const root = String(ssh.permitrootlogin || 'yes').toLowerCase();
  const issues = [];
  if (port === '22') issues.push('SSH still on port 22');
  if (passAuth !== 'no') issues.push('PasswordAuthentication is not no');
  if (pubkey !== 'yes') issues.push('PubkeyAuthentication is not yes');
  if (root === 'yes') issues.push('PermitRootLogin is yes');
  return {
    status: issues.length ? 'warn' : 'ok',
    port,
    passwordAuthentication: passAuth,
    pubkeyAuthentication: pubkey,
    permitRootLogin: root,
    issues
  };
}

async function checkFail2ban() {
  const active = await run('systemctl', ['is-active', 'fail2ban']);
  const status = await runSudo(['fail2ban-client', 'status']);
  const sshd = await runSudo(['fail2ban-client', 'status', 'sshd']);

  const jails = [];
  const jailMatch = status.stdout.match(/Jail list:\s*(.+)/i);
  if (jailMatch) {
    jails.push(
      ...jailMatch[1]
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    );
  }

  let currentlyBanned = 0;
  let totalBanned = 0;
  let failed = 0;
  let bannedIps = [];
  if (sshd.ok) {
    const cur = sshd.stdout.match(/Currently banned:\s*(\d+)/i);
    const tot = sshd.stdout.match(/Total banned:\s*(\d+)/i);
    const fail = sshd.stdout.match(/Currently failed:\s*(\d+)/i);
    const list = sshd.stdout.match(/Banned IP list:\s*(.*)/i);
    currentlyBanned = cur ? Number(cur[1]) : 0;
    totalBanned = tot ? Number(tot[1]) : 0;
    failed = fail ? Number(fail[1]) : 0;
    bannedIps = list && list[1].trim()
      ? list[1].trim().split(/\s+/).filter(Boolean)
      : [];
  }

  // Recent auth noise (last 24h)
  const journal = await runSudo([
    'journalctl',
    '-u',
    'ssh',
    '--since',
    '24 hours ago',
    '--no-pager',
    '-o',
    'cat'
  ]);
  const lines = (journal.stdout || '').split('\n').filter(Boolean);
  const failedAuth = lines.filter((l) =>
    /Failed password|Invalid user|Connection reset|banner exchange|kex_exchange|authentication failure/i.test(l)
  ).length;
  const accepted = lines.filter((l) => /Accepted publickey/i.test(l)).length;
  const sample = lines
    .filter((l) =>
      /Failed password|Invalid user|Connection reset|banner exchange|kex_exchange|Invalid user/i.test(l)
    )
    .slice(-12);

  return {
    status: active.ok && active.stdout.trim() === 'active' ? 'ok' : 'warn',
    active: active.stdout.trim(),
    jails,
    sshd: {
      currentlyBanned,
      totalBanned,
      currentlyFailed: failed,
      bannedIps
    },
    auth24h: {
      acceptedPublickey: accepted,
      suspiciousLines: failedAuth,
      sample
    }
  };
}

function probeTlsCert(host, port = 443) {
  return new Promise((resolve) => {
    const socket = tls.connect(
      {
        host,
        port,
        servername: host,
        rejectUnauthorized: false,
        timeout: 8000
      },
      () => {
        try {
          const cert = socket.getPeerCertificate();
          socket.end();
          if (!cert || !cert.valid_to) {
            resolve({ ok: false, error: 'no certificate' });
            return;
          }
          const validTo = new Date(cert.valid_to);
          const daysLeft = Math.floor((validTo.getTime() - Date.now()) / (24 * 3600 * 1000));
          resolve({
            ok: true,
            host,
            subject: cert.subject?.CN || cert.subjectaltname || host,
            issuer: cert.issuer?.O || cert.issuer?.CN || '',
            validTo: validTo.toISOString(),
            daysLeft
          });
        } catch (err) {
          try {
            socket.destroy();
          } catch {
            /* ignore */
          }
          resolve({ ok: false, error: err.message });
        }
      }
    );
    socket.on('error', (err) => resolve({ ok: false, error: err.message }));
    socket.on('timeout', () => {
      socket.destroy();
      resolve({ ok: false, error: 'timeout' });
    });
  });
}

async function checkCerts() {
  const hosts = ['guez.io'];
  const live = [];
  for (const h of hosts) {
    live.push(await probeTlsCert(h));
  }

  const list = await runSudo(['certbot', 'certificates']);
  let dryRun = null;
  if (DRY_RUN_CERT) {
    log('Running certbot renew --dry-run …');
    // --no-random-sleep-on-renew avoids the multi-minute random delay that would
    // make cron/agent runs look like failures under a timeout.
    dryRun = await runSudo(
      ['certbot', 'renew', '--dry-run', '--no-random-sleep-on-renew'],
      { timeout: 300000 }
    );
    dryRun = {
      ok: dryRun.ok,
      code: dryRun.code,
      // keep tail only
      stdoutTail: (dryRun.stdout || '').slice(-1500),
      stderrTail: (dryRun.stderr || '').slice(-800)
    };
  }

  const timer = await run('systemctl', ['is-active', 'certbot.timer']);
  const minDays = live
    .filter((c) => c.ok)
    .reduce((min, c) => Math.min(min, c.daysLeft), Infinity);

  let status = 'ok';
  if (!Number.isFinite(minDays) || minDays < 14) status = 'fail';
  else if (minDays < 30) status = 'warn';
  if (DRY_RUN_CERT && dryRun && !dryRun.ok) status = 'warn';

  return {
    status,
    certbotTimer: timer.stdout.trim(),
    certificates: live,
    certbotListOk: list.ok,
    dryRun
  };
}

function overallStatus(parts) {
  const order = { ok: 0, warn: 1, fail: 2 };
  let worst = 'ok';
  for (const p of parts) {
    if ((order[p] || 0) > (order[worst] || 0)) worst = p;
  }
  return worst;
}

(async () => {
  log(`start hygiene dryRunCert=${DRY_RUN_CERT}`);
  const ssh = checkSsh();
  log(`SSH port=${ssh.port} passAuth=${ssh.passwordAuthentication} pubkey=${ssh.pubkeyAuthentication} root=${ssh.permitRootLogin} → ${ssh.status}`);
  if (ssh.issues.length) log(`SSH issues: ${ssh.issues.join('; ')}`);

  const fail2ban = await checkFail2ban();
  log(
    `fail2ban active=${fail2ban.active} banned=${fail2ban.sshd.currentlyBanned} ` +
      `totalBanned=${fail2ban.sshd.totalBanned} authSuspicious24h=${fail2ban.auth24h.suspiciousLines} ` +
      `acceptedKey24h=${fail2ban.auth24h.acceptedPublickey}`
  );
  if (fail2ban.sshd.bannedIps.length) {
    log(`banned IPs: ${fail2ban.sshd.bannedIps.join(', ')}`);
  }

  const certs = await checkCerts();
  for (const c of certs.certificates) {
    if (c.ok) log(`TLS ${c.host}: ${c.daysLeft}d left (exp ${c.validTo})`);
    else log(`TLS ${c.host || HOST}: error ${c.error}`);
  }
  log(`certbot.timer=${certs.certbotTimer}`);
  if (certs.dryRun) {
    log(`certbot dry-run ok=${certs.dryRun.ok} code=${certs.dryRun.code}`);
    if (!certs.dryRun.ok) log(`certbot dry-run stderr: ${certs.dryRun.stderrTail}`);
  }

  const report = {
    generatedAt: new Date().toISOString(),
    dryRunCert: DRY_RUN_CERT,
    overall: overallStatus([ssh.status, fail2ban.status, certs.status]),
    ssh,
    fail2ban,
    certs,
    notes: [
      'SSH non-standard port + keys-only is already enforced on this host when ssh.status=ok.',
      'fail2ban jail sshd listens on the configured SSH port.',
      'certbot.timer renews automatically twice daily; dry-run is an extra weekly health check.'
    ]
  };

  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2) + '\n');
  log(`report written ${REPORT_PATH} overall=${report.overall}`);
  log('done');

  // Non-zero only on hard fail (e.g. cert < 14d)
  if (report.overall === 'fail') process.exit(2);
})().catch((err) => {
  log(`FATAL ${err.stack || err.message || err}`);
  process.exit(1);
});
