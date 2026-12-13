/**
 * Probe guez.io accessibility: local services, local HTTPS, public HTTPS, DNS.
 * Used by the uptime cron; results feed the guezio site bell + email alerts.
 */

const { spawn } = require('child_process');
const dns = require('dns');
const { promisify } = require('util');

const resolve4 = promisify(dns.resolve4);

const DEFAULT_HOST = 'guez.io';
const DEFAULT_EXPECTED_IP = '';
const DEFAULT_RESOLVERS = ['1.1.1.1', '8.8.8.8', '9.9.9.9'];
const DEFAULT_AUTH_NS = ['1-you.njalla.no', '2-can.njalla.in', '3-get.njalla.fo'];

function envList(name, fallback) {
  const raw = String(process.env[name] || '').trim();
  if (!raw) return fallback.slice();
  return raw.split(/[\s,]+/).map((s) => s.trim()).filter(Boolean);
}

function config() {
  return {
    host: String(process.env.SITE_UPTIME_HOST || DEFAULT_HOST).trim() || DEFAULT_HOST,
    expectedIp: String(process.env.SITE_UPTIME_EXPECTED_IP || DEFAULT_EXPECTED_IP).trim(),
    resolvers: envList('SITE_UPTIME_RESOLVERS', DEFAULT_RESOLVERS),
    authNs: envList('SITE_UPTIME_AUTH_NS', DEFAULT_AUTH_NS),
    httpsTimeoutMs: Math.max(2000, Number(process.env.SITE_UPTIME_HTTPS_TIMEOUT_MS) || 10000),
    digTimeoutMs: Math.max(1500, Number(process.env.SITE_UPTIME_DIG_TIMEOUT_MS) || 5000)
  };
}

function runCmd(cmd, args, { timeout = 8000 } = {}) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try { child.kill('SIGKILL'); } catch { /* ignore */ }
      resolve({ code: -1, stdout, stderr: stderr || 'timeout', timedOut: true });
    }, timeout);
    child.stdout.on('data', (d) => { stdout += d.toString(); });
    child.stderr.on('data', (d) => { stderr += d.toString(); });
    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code: -1, stdout, stderr: err.message || String(err), timedOut: false });
    });
    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code: code == null ? -1 : code, stdout, stderr, timedOut: false });
    });
  });
}

async function serviceActive(name) {
  const r = await runCmd('systemctl', ['is-active', name], { timeout: 2500 });
  const state = (r.stdout || r.stderr || '').trim().split('\n')[0] || 'unknown';
  return {
    id: `service:${name}`,
    label: `service ${name}`,
    ok: state === 'active',
    detail: state,
    severity: 'critical'
  };
}

async function curlHttpCode(args, timeoutMs) {
  const r = await runCmd('curl', args, { timeout: timeoutMs + 1500 });
  const code = String(r.stdout || '').trim();
  const n = Number(code);
  return {
    httpCode: Number.isFinite(n) ? n : null,
    raw: code,
    timedOut: Boolean(r.timedOut),
    stderr: (r.stderr || '').trim().slice(0, 200),
    exitCode: r.code
  };
}

async function checkLocalHttps(cfg) {
  const result = await curlHttpCode([
    '-skI',
    '--resolve', `${cfg.host}:443:127.0.0.1`,
    `https://${cfg.host}/`,
    '-o', '/dev/null',
    '-w', '%{http_code}',
    '--max-time', String(Math.ceil(cfg.httpsTimeoutMs / 1000))
  ], cfg.httpsTimeoutMs);
  const ok = result.httpCode === 200 || result.httpCode === 301 || result.httpCode === 302;
  return {
    id: 'https:local',
    label: 'HTTPS local (127.0.0.1 SNI)',
    ok,
    detail: result.timedOut
      ? 'timeout'
      : (result.httpCode != null ? `HTTP ${result.httpCode}` : (result.stderr || 'curl failed')),
    severity: 'critical',
    httpCode: result.httpCode
  };
}

async function checkPublicHttps(cfg) {
  const result = await curlHttpCode([
    '-sI',
    `https://${cfg.host}/`,
    '-o', '/dev/null',
    '-w', '%{http_code}',
    '--max-time', String(Math.ceil(cfg.httpsTimeoutMs / 1000))
  ], cfg.httpsTimeoutMs);
  const ok = result.httpCode === 200 || result.httpCode === 301 || result.httpCode === 302;
  return {
    id: 'https:public',
    label: 'HTTPS public',
    ok,
    detail: result.timedOut
      ? 'timeout'
      : (result.httpCode != null ? `HTTP ${result.httpCode}` : (result.stderr || 'curl failed')),
    severity: 'critical',
    httpCode: result.httpCode
  };
}

async function digA(host, server, timeoutMs) {
  const args = ['+short', '+time=2', '+tries=1', 'A', host];
  if (server) args.push(`@${server}`);
  const r = await runCmd('dig', args, { timeout: timeoutMs });
  const ips = String(r.stdout || '')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => /^\d+\.\d+\.\d+\.\d+$/.test(l));
  return {
    ips,
    timedOut: Boolean(r.timedOut),
    stderr: (r.stderr || '').trim().slice(0, 160),
    exitCode: r.code
  };
}

function dnsCheckResult(id, label, ips, expectedIp, meta = {}) {
  const uniq = [...new Set(ips)];
  if (!expectedIp) {
    let detail;
    if (meta.timedOut) detail = 'timeout';
    else if (!uniq.length) detail = meta.stderr || 'no A record';
    else detail = `${uniq.join(', ')} (SITE_UPTIME_EXPECTED_IP not set)`;
    return {
      id,
      label,
      ok: uniq.length > 0 && !meta.timedOut,
      detail,
      severity: uniq.length && !meta.timedOut ? 'warn' : 'critical',
      ips: uniq
    };
  }
  const ok = uniq.includes(expectedIp);
  let detail;
  if (meta.timedOut) detail = 'timeout';
  else if (!uniq.length) detail = meta.stderr || 'no A record';
  else if (!ok) detail = `got ${uniq.join(', ')} (expected ${expectedIp})`;
  else detail = uniq.join(', ');
  return {
    id,
    label,
    ok,
    detail,
    severity: 'critical',
    ips: uniq
  };
}

async function checkDnsResolvers(cfg) {
  const out = [];
  for (const resolver of cfg.resolvers) {
    const dig = await digA(cfg.host, resolver, cfg.digTimeoutMs);
    out.push(dnsCheckResult(
      `dns:resolver:${resolver}`,
      `DNS @${resolver}`,
      dig.ips,
      cfg.expectedIp,
      dig
    ));
  }
  return out;
}

async function checkDnsAuthoritative(cfg) {
  const out = [];
  for (const ns of cfg.authNs) {
    const dig = await digA(cfg.host, ns, cfg.digTimeoutMs);
    out.push(dnsCheckResult(
      `dns:auth:${ns}`,
      `DNS auth ${ns}`,
      dig.ips,
      cfg.expectedIp,
      dig
    ));
  }
  return out;
}

async function checkDnsSystem(cfg) {
  try {
    const ips = await resolve4(cfg.host);
    return dnsCheckResult('dns:system', 'DNS system resolver', ips, cfg.expectedIp);
  } catch (err) {
    return {
      id: 'dns:system',
      label: 'DNS system resolver',
      ok: false,
      detail: err.code || err.message || String(err),
      severity: 'critical',
      ips: []
    };
  }
}

/**
 * Run all probes. ok=false if any critical check fails.
 * DNS policy: alert if ALL public resolvers fail, OR any authoritative NS is wrong/empty,
 * OR majority of resolvers disagree with expected IP. A single flaky resolver alone is warn-only.
 */
async function runSiteUptimeChecks(opts = {}) {
  const cfg = { ...config(), ...opts };
  const startedAt = new Date().toISOString();

  const [
    nginx,
    guezAuth,
    localHttps,
    publicHttps,
    systemDns,
    resolverDns,
    authDns
  ] = await Promise.all([
    serviceActive('nginx'),
    serviceActive('guez-auth'),
    checkLocalHttps(cfg),
    checkPublicHttps(cfg),
    checkDnsSystem(cfg),
    checkDnsResolvers(cfg),
    checkDnsAuthoritative(cfg)
  ]);

  const checks = [
    nginx,
    guezAuth,
    localHttps,
    publicHttps,
    systemDns,
    ...resolverDns,
    ...authDns
  ];

  // Soften isolated resolver flakes: one bad public resolver is warning if others OK.
  const publicResolverChecks = checks.filter((c) => c.id.startsWith('dns:resolver:'));
  const publicOkCount = publicResolverChecks.filter((c) => c.ok).length;
  if (publicResolverChecks.length >= 2 && publicOkCount >= Math.ceil(publicResolverChecks.length / 2)) {
    for (const c of publicResolverChecks) {
      if (!c.ok) c.severity = 'warn';
    }
  }

  const criticalFailures = checks.filter((c) => !c.ok && c.severity !== 'warn');
  const warnings = checks.filter((c) => !c.ok && c.severity === 'warn');
  const ok = criticalFailures.length === 0;

  return {
    ok,
    host: cfg.host,
    expectedIp: cfg.expectedIp,
    startedAt,
    finishedAt: new Date().toISOString(),
    checks,
    failures: criticalFailures,
    warnings,
    summary: ok
      ? (warnings.length
        ? `OK with ${warnings.length} DNS resolver warning(s)`
        : 'All checks passed')
      : criticalFailures.map((f) => `${f.label}: ${f.detail}`).join(' · ').slice(0, 400)
  };
}

function fingerprintFailures(failures) {
  return (failures || [])
    .map((f) => `${f.id}=${String(f.detail || '').slice(0, 80)}`)
    .sort()
    .join('|');
}

module.exports = {
  DEFAULT_HOST,
  DEFAULT_EXPECTED_IP,
  DEFAULT_RESOLVERS,
  DEFAULT_AUTH_NS,
  config,
  runSiteUptimeChecks,
  fingerprintFailures
};
