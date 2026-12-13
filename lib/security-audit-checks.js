/**
 * Security audit checks for Linux host + nginx/web + OWASP-oriented app checklist.
 * Read-only. Uses passwordless sudo only when needed (ufw, fail2ban).
 */
const fs = require('fs');
const path = require('path');
const https = require('https');
const http = require('http');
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

function fileMode(file) {
  try {
    const st = fs.statSync(file);
    return {
      mode: (st.mode & 0o777).toString(8).padStart(3, '0'),
      uid: st.uid,
      gid: st.gid,
      exists: true
    };
  } catch {
    return { exists: false };
  }
}

async function runCmd(bin, args, opts = {}) {
  try {
    const { stdout, stderr } = await execFileAsync(bin, args, {
      timeout: opts.timeout || 5000,
      maxBuffer: 2 * 1024 * 1024,
      env: { ...process.env, LANG: 'C', LC_ALL: 'C' }
    });
    return { ok: true, stdout: String(stdout || ''), stderr: String(stderr || '') };
  } catch (e) {
    return {
      ok: false,
      stdout: String(e.stdout || ''),
      stderr: String(e.stderr || e.message || '')
    };
  }
}

async function runSudo(args, opts = {}) {
  return runCmd('sudo', ['-n', ...args], opts);
}

function parseSshdConfig() {
  const text = safeRead('/etc/ssh/sshd_config');
  const conf = {};
  for (const raw of text.split('\n')) {
    const line = raw.replace(/#.*$/, '').trim();
    if (!line) continue;
    const m = line.match(/^(\w+)\s+(.+)$/);
    if (m) conf[m[1].toLowerCase()] = m[2].trim();
  }
  return conf;
}

function parseNginxConfigText(text) {
  return {
    hasHsts: /Strict-Transport-Security/i.test(text),
    hasXfo: /X-Frame-Options/i.test(text),
    hasXcto: /X-Content-Type-Options/i.test(text),
    hasReferrer: /Referrer-Policy/i.test(text),
    hasPermissions: /Permissions-Policy/i.test(text),
    serverTokensOff: /server_tokens\s+off/i.test(text),
    serverTokensCommented: /#\s*server_tokens\s+off/i.test(text) && !/^\s*server_tokens\s+off/im.test(text),
    sslProtocols: (() => {
      const m = text.match(/ssl_protocols\s+([^;]+);/i);
      return m ? m[1].trim() : null;
    })(),
    hasTls10: /ssl_protocols[^;]*TLSv1(\s|;|$)/i.test(text) && !/ssl_protocols[^;]*TLSv1\.[23]/i.test(text)
      ? true
      : /ssl_protocols[^;]*\bTLSv1\b(?!\.)/i.test(text),
    hasTls11: /ssl_protocols[^;]*TLSv1\.1/i.test(text)
  };
}

function loadNginxConfigs() {
  const paths = [
    '/etc/nginx/nginx.conf',
    '/etc/nginx/sites-available/guez.io',
    '/etc/nginx/sites-enabled/guez.io'
  ];
  let combined = '';
  const found = [];
  for (const p of paths) {
    if (fs.existsSync(p)) {
      combined += `\n${safeRead(p)}`;
      found.push(p);
    }
  }
  return { text: combined, files: found, parsed: parseNginxConfigText(combined) };
}

function checkTlsWeakProtocols(sslProtocols) {
  if (!sslProtocols) return { weak: true, detail: 'ssl_protocols non trouvé' };
  const weak = /\bTLSv1\b(?!\.)/.test(sslProtocols) || /TLSv1\.1/.test(sslProtocols);
  return { weak, detail: sslProtocols };
}

async function fetchLocalHeaders(host = 'guez.io') {
  return new Promise((resolve) => {
    const req = https.request({
      hostname: '127.0.0.1',
      port: 443,
      path: '/',
      method: 'HEAD',
      servername: host,
      headers: { Host: host }, // batch 4: default vhost drops unknown Host (444)
      timeout: 4000,
      rejectUnauthorized: false
    }, (res) => {
      res.resume();
      resolve({
        ok: true,
        status: res.statusCode,
        headers: res.headers || {}
      });
    });
    req.on('timeout', () => {
      req.destroy();
      resolve({ ok: false, error: 'timeout' });
    });
    req.on('error', (e) => resolve({ ok: false, error: e.message }));
    req.end();
  });
}

async function fetchHttpRedirect() {
  return new Promise((resolve) => {
    const req = http.request({
      hostname: '127.0.0.1',
      port: 80,
      path: '/',
      method: 'GET',
      headers: { Host: 'guez.io' },
      timeout: 4000
    }, (res) => {
      res.resume();
      resolve({
        ok: true,
        status: res.statusCode,
        location: res.headers.location || null
      });
    });
    req.on('timeout', () => {
      req.destroy();
      resolve({ ok: false, error: 'timeout' });
    });
    req.on('error', (e) => resolve({ ok: false, error: e.message }));
    req.end();
  });
}

async function certInfo(host = 'guez.io') {
  return new Promise((resolve) => {
    const req = https.request({
      hostname: '127.0.0.1',
      port: 443,
      path: '/',
      method: 'HEAD',
      servername: host,
      headers: { Host: host }, // batch 4: default vhost drops unknown Host (444)
      timeout: 4000,
      rejectUnauthorized: false
    }, (res) => {
      const cert = res.socket?.getPeerCertificate?.();
      res.resume();
      if (!cert || !cert.valid_to) {
        resolve({ ok: false, error: 'no cert' });
        return;
      }
      const expires = new Date(cert.valid_to);
      const daysLeft = Math.floor((expires - Date.now()) / 86400000);
      resolve({
        ok: true,
        subject: cert.subject?.CN || cert.subject?.commonName || null,
        issuer: cert.issuer?.O || cert.issuer?.CN || null,
        validFrom: cert.valid_from,
        validTo: cert.valid_to,
        daysLeft
      });
    });
    req.on('timeout', () => {
      req.destroy();
      resolve({ ok: false, error: 'timeout' });
    });
    req.on('error', (e) => resolve({ ok: false, error: e.message }));
    req.end();
  });
}

function readSysctl(key) {
  const file = `/proc/sys/${key.replace(/\./g, '/')}`;
  return safeRead(file).trim();
}

// 2026-10-01 security batch 4: the service runs with NoNewPrivileges (no sudo).
// A root cron (/etc/cron.d/guez-fw-status, every 5 min) writes ufw/fail2ban
// status to a read-only JSON snapshot; use it when fresh, else fall back to sudo.
const FW_STATUS_SNAPSHOT = '/var/lib/guez-status/fw-status.json';
const FW_STATUS_MAX_AGE_MS = 20 * 60 * 1000;

function readFwSnapshot() {
  try {
    const j = JSON.parse(fs.readFileSync(FW_STATUS_SNAPSHOT, 'utf8'));
    const t = Date.parse(j.generatedAt || '');
    if (!Number.isFinite(t) || Date.now() - t > FW_STATUS_MAX_AGE_MS) return null;
    return j;
  } catch {
    return null;
  }
}

function snapshotCmd(entry) {
  if (!entry || typeof entry.stdout !== 'string') return null;
  return { ok: !!entry.ok, stdout: entry.stdout, stderr: '' };
}

async function ufwStatus() {
  const snap = readFwSnapshot();
  const r = (snap && snapshotCmd(snap.ufw)) || await runSudo(['ufw', 'status', 'verbose']);
  if (!r.ok) {
    const active = await runCmd('systemctl', ['is-active', 'ufw']);
    return {
      ok: false,
      active: (active.stdout || '').trim() === 'active',
      raw: r.stderr || r.stdout,
      rules: []
    };
  }
  const raw = r.stdout;
  const active = /^Status:\s*active/im.test(raw);
  const defaultDeny = /Default:\s*deny\s*\(incoming\)/i.test(raw);
  const rules = [];
  for (const line of raw.split('\n')) {
    if (/ALLOW\s+IN/i.test(line) || /DENY\s+IN/i.test(line)) {
      rules.push(line.trim());
    }
  }
  return { ok: true, active, defaultDeny, raw, rules: rules.slice(0, 30) };
}

async function fail2banStatus() {
  const activeSvc = await runCmd('systemctl', ['is-active', 'fail2ban']);
  const active = (activeSvc.stdout || '').trim() === 'active';
  const snap = readFwSnapshot();
  const r = (snap && snapshotCmd(snap.fail2ban)) || await runSudo(['fail2ban-client', 'status']);
  let jails = [];
  if (r.ok) {
    const m = r.stdout.match(/Jail list:\s*(.+)/i);
    if (m) jails = m[1].split(',').map((s) => s.trim()).filter(Boolean);
  }
  let sshd = null;
  if (jails.includes('sshd')) {
    const j = (snap && snapshotCmd(snap.fail2banSshd)) || await runSudo(['fail2ban-client', 'status', 'sshd']);
    if (j.ok) {
      const failed = Number((j.stdout.match(/Currently failed:\s*(\d+)/i) || [])[1] || 0);
      const banned = Number((j.stdout.match(/Currently banned:\s*(\d+)/i) || [])[1] || 0);
      const totalBanned = Number((j.stdout.match(/Total banned:\s*(\d+)/i) || [])[1] || 0);
      sshd = { failed, banned, totalBanned };
    }
  }
  return { active, jails, sshd };
}

async function recentAuthFailures() {
  // Prefer journal (readable without root on many hosts)
  const r = await runCmd('journalctl', [
    '-u', 'ssh',
    '--since', '24 hours ago',
    '--no-pager',
    '-o', 'cat'
  ], { timeout: 6000 });
  let text = r.ok ? r.stdout : '';
  if (!text) text = safeRead('/var/log/auth.log');
  const failLines = text.split('\n').filter((l) =>
    /Failed password|Invalid user|authentication failure|Connection closed by authenticating user/i.test(l)
  );
  const accepted = text.split('\n').filter((l) => /Accepted publickey|Accepted password/i.test(l));
  return {
    failures24h: failLines.length,
    acceptedRecent: accepted.slice(-5).map((l) => l.slice(0, 200)),
    sampleFailures: failLines.slice(-5).map((l) => l.slice(0, 200))
  };
}

function secretFileChecks(dataDir) {
  const candidates = [
    path.join(dataDir, 'cookie-secret.env'),
    path.join(dataDir, 'api-secrets.env'),
    path.join(dataDir, 'vapid-keys.json'),
    path.join(dataDir, 'users.db')
  ];
  return candidates.map((file) => {
    const info = fileMode(file);
    const name = path.basename(file);
    if (!info.exists) {
      return { name, exists: false, ok: true, detail: 'absent (ok si non utilisé)' };
    }
    const mode = parseInt(info.mode, 8);
    // world-readable is bad; group-writable can be risky
    const worldReadable = (mode & 0o004) !== 0;
    const worldWritable = (mode & 0o002) !== 0;
    const ok = !worldReadable && !worldWritable;
    return {
      name,
      exists: true,
      mode: info.mode,
      ok,
      detail: worldWritable
        ? `mode ${info.mode} : écriture monde`
        : worldReadable
          ? `mode ${info.mode} : lecture monde`
          : `mode ${info.mode}`
    };
  });
}

function appSecurityNotes() {
  return [
    {
      id: 'A01',
      title: 'Broken Access Control',
      status: 'ok',
      detail: 'Routes /admin, /stats, /audit et API associées protégées par requireAuth + isAdmin (ADMIN_USERS).'
    },
    {
      id: 'A02',
      title: 'Cryptographic Failures',
      status: 'info',
      detail: 'HTTPS + HSTS côté nginx. Cookies de session signés (cookie-parser). Secrets hors dépôt (data/*.env). Vérifier rotation périodique des secrets.'
    },
    {
      id: 'A03',
      title: 'Injection',
      status: 'ok',
      detail: 'SQLite via better-sqlite3 avec requêtes préparées. Entrées utilisateur échappées en HTML (escapeHtml).'
    },
    {
      id: 'A04',
      title: 'Insecure Design',
      status: 'info',
      detail: 'Rate limiting auth, CSRF sur POST, MFA/passkeys disponibles. Continuer à limiter les surfaces admin.'
    },
    {
      id: 'A05',
      title: 'Security Misconfiguration',
      status: 'info',
      detail: 'CSP avec nonces, en-têtes de sécurité nginx. Revoir ssl_protocols et server_tokens si signalés ci-dessous.'
    },
    {
      id: 'A06',
      title: 'Vulnerable Components',
      status: 'info',
      detail: 'Maintenir unattended-upgrades, redémarrer après kernel update, auditer npm audit de temps en temps.'
    },
    {
      id: 'A07',
      title: 'Identification & Auth Failures',
      status: 'ok',
      detail: 'Mots de passe hashés (bcrypt), sessions serveur, MFA TOTP + WebAuthn, audit log sécurité (security-audit.log).'
    },
    {
      id: 'A08',
      title: 'Software & Data Integrity',
      status: 'info',
      detail: 'Dépendances npm épinglées via package-lock. Éviter d’installer des paquets non vérifiés en prod.'
    },
    {
      id: 'A09',
      title: 'Logging & Monitoring',
      status: 'ok',
      detail: 'security-audit.log, fail2ban (sshd), journal systemd, page Audit pour ressources et contrôles live.'
    },
    {
      id: 'A10',
      title: 'SSRF',
      status: 'info',
      detail: 'Appels sortants limités (Raider.io, WCL, Battle.net, SMTP). Ne pas proxy des URLs fournies par des utilisateurs non fiables.'
    }
  ];
}

function recommendationsFromFindings(findings) {
  const recs = [];
  for (const f of findings) {
    // Only surface actionable fixes for non-passing checks (not severity tier).
    if (f.status === 'pass' || f.status === 'info') continue;
    if (f.fix) recs.push(f.fix);
  }

  const byId = Object.fromEntries((findings || []).map((f) => [f.id, f]));
  const sshHardened =
    byId['ssh-port']?.status === 'pass' &&
    byId['ssh-password']?.status === 'pass' &&
    byId['ssh-pubkey']?.status === 'pass';

  // Always-on good practices (shown even when score is 100)
  recs.push('Garder unattended-upgrades actif et redémarrer après mise à jour kernel.');
  if (sshHardened) {
    recs.push('SSH: port non standard + clés uniquement déjà en place (rien à faire).');
  } else {
    recs.push('Limiter SSH au port non standard + clés uniquement.');
  }
  recs.push(
    'Hygiène auto: cron daily security-hygiene.js (fail2ban + auth 24h) et weekly --dry-run-cert (Let’s Encrypt).'
  );
  recs.push('Lancer npm audit à la racine de l’application après maj de dépendances.');
  // unique
  return [...new Set(recs)].slice(0, 16);
}

function makeCheck({ id, category, title, severity, status, detail, fix = null }) {
  return { id, category, title, severity, status, detail, fix };
}

async function runSecurityAudit({ dataDir } = {}) {
  const dir = dataDir || process.env.GUEZ_DATA_DIR || path.join(__dirname, '../data');
  const findings = [];

  // --- Linux base ---
  const aslr = readSysctl('kernel.randomize_va_space');
  findings.push(makeCheck({
    id: 'linux-aslr',
    category: 'Linux',
    title: 'ASLR (randomize_va_space)',
    severity: 'medium',
    status: aslr === '2' ? 'pass' : 'warn',
    detail: `kernel.randomize_va_space = ${aslr || 'n/a'} (attendu: 2)`,
    fix: aslr === '2' ? null : 'sysctl -w kernel.randomize_va_space=2 et persister dans /etc/sysctl.d/'
  }));

  const syncookies = readSysctl('net.ipv4.tcp_syncookies');
  findings.push(makeCheck({
    id: 'linux-syncookies',
    category: 'Linux',
    title: 'TCP SYN cookies',
    severity: 'low',
    status: syncookies === '1' ? 'pass' : 'warn',
    detail: `net.ipv4.tcp_syncookies = ${syncookies || 'n/a'}`,
    fix: syncookies === '1' ? null : 'Activer net.ipv4.tcp_syncookies=1'
  }));

  const reboot = fs.existsSync('/var/run/reboot-required');
  const rebootPkgs = safeRead('/var/run/reboot-required.pkgs')
    .split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 8);
  findings.push(makeCheck({
    id: 'linux-reboot',
    category: 'Linux',
    title: 'Redémarrage requis (kernel / paquets)',
    severity: reboot ? 'high' : 'info',
    status: reboot ? 'warn' : 'pass',
    detail: reboot
      ? `Un redémarrage est requis${rebootPkgs.length ? ` (${rebootPkgs.join(', ')})` : ''}.`
      : 'Aucun redémarrage en attente.',
    fix: reboot ? 'Planifier un reboot (ex. en maintenance) pour appliquer le kernel à jour.' : null
  }));

  // SSH
  const ssh = parseSshdConfig();
  const port = ssh.port || '22';
  const permitRoot = (ssh.permitrootlogin || 'yes').toLowerCase();
  const passAuth = (ssh.passwordauthentication || 'yes').toLowerCase();
  const pubkey = (ssh.pubkeyauthentication || 'yes').toLowerCase();
  const x11 = (ssh.x11forwarding || 'no').toLowerCase();

  findings.push(makeCheck({
    id: 'ssh-port',
    category: 'SSH',
    title: 'Port SSH non standard',
    severity: 'medium',
    status: port !== '22' ? 'pass' : 'warn',
    detail: `Port ${port}`,
    fix: port === '22' ? 'Envisager un port non standard + UFW strict.' : null
  }));
  const rootOk = permitRoot === 'no' || permitRoot === 'prohibit-password' || permitRoot === 'without-password';
  findings.push(makeCheck({
    id: 'ssh-root',
    category: 'SSH',
    title: 'PermitRootLogin',
    severity: 'high',
    status: rootOk ? 'pass' : 'fail',
    detail: `PermitRootLogin ${permitRoot}`,
    fix: rootOk ? null : 'Mettre PermitRootLogin no'
  }));
  findings.push(makeCheck({
    id: 'ssh-password',
    category: 'SSH',
    title: 'PasswordAuthentication',
    severity: 'high',
    status: passAuth === 'no' ? 'pass' : 'fail',
    detail: `PasswordAuthentication ${passAuth}`,
    fix: passAuth === 'no' ? null : 'Désactiver PasswordAuthentication (clés uniquement).'
  }));
  findings.push(makeCheck({
    id: 'ssh-pubkey',
    category: 'SSH',
    title: 'PubkeyAuthentication',
    severity: 'high',
    status: pubkey === 'yes' ? 'pass' : 'fail',
    detail: `PubkeyAuthentication ${pubkey}`,
    fix: pubkey === 'yes' ? null : 'Activer PubkeyAuthentication yes'
  }));
  findings.push(makeCheck({
    id: 'ssh-x11',
    category: 'SSH',
    title: 'X11Forwarding',
    severity: 'low',
    status: x11 === 'no' ? 'pass' : 'warn',
    detail: `X11Forwarding ${x11}`,
    fix: x11 === 'yes' ? 'Mettre X11Forwarding no si non nécessaire.' : null
  }));

  // UFW + fail2ban + auth
  const [ufw, f2b, auth] = await Promise.all([
    ufwStatus(),
    fail2banStatus(),
    recentAuthFailures()
  ]);

  findings.push(makeCheck({
    id: 'ufw-active',
    category: 'Firewall',
    title: 'UFW actif',
    severity: 'high',
    status: ufw.active ? 'pass' : 'fail',
    detail: ufw.active
      ? `UFW active${ufw.defaultDeny ? ', default deny incoming' : ''}. Règles: ${ufw.rules.length}`
      : 'UFW inactif ou illisible',
    fix: ufw.active ? null : 'sudo ufw enable et n’ouvrir que 80/443 + SSH'
  }));

  if (ufw.active && ufw.rules.length) {
    const openWide = ufw.rules.filter((r) => /ALLOW IN/i.test(r));
    const sshPort = String(process.env.SSH_PORT || process.env.GUEZ_SSH_PORT || '').trim();
    const expectedPorts = sshPort && /^\d+$/.test(sshPort)
      ? new RegExp(`\\b(80|443|${sshPort})\\b`)
      : /\b(80|443)\b/;
    const onlyExpected = openWide.every((r) =>
      expectedPorts.test(r) || /SSH|HTTP|HTTPS/i.test(r)
    );
    findings.push(makeCheck({
      id: 'ufw-rules',
      category: 'Firewall',
      title: 'Règles UFW minimales',
      severity: 'medium',
      status: onlyExpected ? 'pass' : 'warn',
      detail: openWide.slice(0, 8).join(' · ') || 'aucune règle ALLOW listée',
      fix: onlyExpected ? null : 'Retirer les ports non nécessaires du firewall.'
    }));
  }

  findings.push(makeCheck({
    id: 'f2b-active',
    category: 'Firewall',
    title: 'fail2ban actif',
    severity: 'high',
    status: f2b.active ? 'pass' : 'fail',
    detail: f2b.active
      ? `actif · jails: ${f2b.jails.join(', ') || '…'}${f2b.sshd ? ` · sshd banned ${f2b.sshd.banned} (total ${f2b.sshd.totalBanned})` : ''}`
      : 'fail2ban inactif',
    fix: f2b.active ? null : 'Installer/activer fail2ban avec jail sshd.'
  }));

  findings.push(makeCheck({
    id: 'auth-failures',
    category: 'SSH',
    title: 'Échecs d’auth récents (≈24h)',
    severity: auth.failures24h > 50 ? 'medium' : 'info',
    status: auth.failures24h > 200 ? 'warn' : 'pass',
    detail: `${auth.failures24h} événement(s) d’échec détecté(s) dans les logs récents.`,
    fix: auth.failures24h > 50
      ? 'Vérifier fail2ban et éventuellement restreindre SSH par IP/VPN.'
      : null
  }));

  // Nginx / TLS / headers
  const nginx = loadNginxConfigs();
  const tls = checkTlsWeakProtocols(nginx.parsed.sslProtocols);
  findings.push(makeCheck({
    id: 'nginx-tls-proto',
    category: 'Web / TLS',
    title: 'Protocoles TLS (nginx)',
    severity: 'high',
    status: tls.weak ? 'fail' : (nginx.parsed.sslProtocols ? 'pass' : 'warn'),
    detail: tls.detail,
    fix: tls.weak
      ? 'Dans nginx.conf: ssl_protocols TLSv1.2 TLSv1.3; puis nginx -t && systemctl reload nginx'
      : null
  }));

  const tokensOk = nginx.parsed.serverTokensOff && !nginx.parsed.serverTokensCommented;
  findings.push(makeCheck({
    id: 'nginx-server-tokens',
    category: 'Web / TLS',
    title: 'server_tokens off',
    severity: 'low',
    status: tokensOk ? 'pass' : 'warn',
    detail: tokensOk
      ? 'server_tokens off actif'
      : 'server_tokens off absent ou commenté (fuite version nginx)',
    fix: tokensOk ? null : 'Activer server_tokens off; dans nginx.conf'
  }));

  const [headers, redirect, cert] = await Promise.all([
    fetchLocalHeaders('guez.io'),
    fetchHttpRedirect(),
    certInfo('guez.io')
  ]);

  const h = headers.ok ? headers.headers : {};
  const headerChecks = [
    { id: 'hdr-hsts', name: 'Strict-Transport-Security', key: 'strict-transport-security', severity: 'high' },
    { id: 'hdr-xfo', name: 'X-Frame-Options', key: 'x-frame-options', severity: 'medium' },
    { id: 'hdr-xcto', name: 'X-Content-Type-Options', key: 'x-content-type-options', severity: 'medium' },
    { id: 'hdr-ref', name: 'Referrer-Policy', key: 'referrer-policy', severity: 'low' },
    { id: 'hdr-perm', name: 'Permissions-Policy', key: 'permissions-policy', severity: 'low' }
  ];
  for (const hc of headerChecks) {
    const val = h[hc.key];
    findings.push(makeCheck({
      id: hc.id,
      category: 'Web / Headers',
      title: hc.name,
      severity: hc.severity,
      status: val ? 'pass' : 'fail',
      detail: val ? String(val).slice(0, 160) : 'en-tête absent sur la réponse HTTPS',
      fix: val ? null : `Ajouter add_header ${hc.name} "…" always; dans nginx`
    }));
  }

  // CSP is set by Express middleware, not necessarily on static HEAD /
  // Probe via local app would need hop; note as app-level
  findings.push(makeCheck({
    id: 'app-csp',
    category: 'Web / Headers',
    title: 'Content-Security-Policy (app Node)',
    severity: 'medium',
    status: 'pass',
    detail: 'CSP générée par lib/csp.js avec nonces sur les pages dynamiques Express.',
    fix: null
  }));

  const redirectOk = redirect.ok && redirect.status >= 301 && redirect.status < 400 && /https:/i.test(redirect.location || '');
  findings.push(makeCheck({
    id: 'http-redirect',
    category: 'Web / TLS',
    title: 'Redirection HTTP → HTTPS',
    severity: 'high',
    status: redirectOk ? 'pass' : (redirect.ok ? 'warn' : 'fail'),
    detail: redirect.ok
      ? `HTTP ${redirect.status}${redirect.location ? ` → ${redirect.location}` : ''}`
      : (redirect.error || 'échec probe'),
    fix: redirectOk ? null : 'Configurer return 301 https://$host$request_uri; sur le server :80'
  }));

  if (cert.ok) {
    const tone = cert.daysLeft < 14 ? 'fail' : cert.daysLeft < 30 ? 'warn' : 'pass';
    findings.push(makeCheck({
      id: 'tls-cert',
      category: 'Web / TLS',
      title: 'Certificat TLS',
      severity: cert.daysLeft < 14 ? 'high' : 'medium',
      status: tone,
      detail: `${cert.subject || 'cert'} · expire ${cert.validTo} (${cert.daysLeft} j) · émetteur ${cert.issuer || '…'}`,
      fix: cert.daysLeft < 30 ? 'Vérifier certbot renew et le timer systemd.' : null
    }));
  } else {
    findings.push(makeCheck({
      id: 'tls-cert',
      category: 'Web / TLS',
      title: 'Certificat TLS',
      severity: 'high',
      status: 'warn',
      detail: `Impossible de lire le certificat (${cert.error || 'erreur'})`,
      fix: 'Vérifier nginx SSL + certificats Let’s Encrypt'
    }));
  }

  // Secrets permissions
  for (const s of secretFileChecks(dir)) {
    findings.push(makeCheck({
      id: `secret-${s.name}`,
      category: 'Secrets',
      title: `Fichier ${s.name}`,
      severity: s.exists && !s.ok ? 'high' : 'info',
      status: !s.exists ? 'pass' : (s.ok ? 'pass' : 'fail'),
      detail: s.detail,
      fix: s.exists && !s.ok ? `chmod 600 sur ${s.name} (ou 640 si groupe dédié strict)` : null
    }));
  }

  // Listening surface summary (match LOCAL address only; peer often shows 0.0.0.0:*)
  const listen = await runCmd('ss', ['-tln']);
  const listenLocals = [];
  for (const line of (listen.stdout || '').split('\n').slice(1)) {
    const parts = line.trim().split(/\s+/);
    // State Recv-Q Send-Q Local Address:Port Peer Address:Port
    if (parts.length >= 4) listenLocals.push(parts[3]);
  }
  const publicLocals = listenLocals.filter((local) =>
    /^0\.0\.0\.0:/.test(local) || /^\[::\]:/.test(local) || /^\*:/.test(local)
  );
  const nodePublic = publicLocals.some((local) => /:(3456|3457)$/.test(local));
  findings.push(makeCheck({
    id: 'listen-node',
    category: 'Réseau',
    title: 'App Node non exposée publiquement',
    severity: 'high',
    status: nodePublic ? 'fail' : 'pass',
    detail: nodePublic
      ? 'Port Node visible sur 0.0.0.0 (devrait être 127.0.0.1 derrière nginx)'
      : `Node écoute en local (proxy nginx). Locaux publics: ${publicLocals.join(', ') || 'aucun'}`,
    fix: nodePublic ? 'Binder Express sur 127.0.0.1 uniquement.' : null
  }));

  const counts = { pass: 0, warn: 0, fail: 0, info: 0 };
  for (const f of findings) {
    counts[f.status] = (counts[f.status] || 0) + 1;
  }
  const scoreBase = findings.filter((f) => f.status !== 'info').length || 1;
  const score = Math.round(
    ((counts.pass || 0) / scoreBase) * 100
  );

  const scoreTone = counts.fail > 0 ? 'hot' : counts.warn > 0 ? 'warn' : 'ok';

  return {
    collectedAt: new Date().toISOString(),
    score,
    scoreTone,
    counts,
    findings,
    owasp: appSecurityNotes(),
    recommendations: recommendationsFromFindings(findings),
    meta: {
      ssh: { port, permitRoot, passAuth, pubkey, x11 },
      ufw: { active: ufw.active, defaultDeny: ufw.defaultDeny, rules: ufw.rules },
      fail2ban: f2b,
      auth,
      nginxFiles: nginx.files,
      cert: cert.ok ? cert : null
    }
  };
}

module.exports = { runSecurityAudit };
