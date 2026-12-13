/**
 * Human-readable daily / weekly recap reports (HTML + plain text).
 */
const fs = require('fs');
const path = require('path');
const {
  dayKeyInStatsTz,
  summarizeEventsForDay,
  summarizeEventsForRange
} = require('./site-events');
const { getAdminWclUsageReport, formatHourKeyLabel } = require('./wcl-api-usage');
const { fetchWclRateLimitData } = require('./wcl-rate-limit');

const ROOT = path.join(__dirname, '..');
const LOADS_FILE = path.join(ROOT, 'data', 'player-panel-load-times.json');
const VISITS_DASHBOARD = path.join(ROOT, 'visits-dashboard.json');

function loadJson(file, fallback = null) {
  try {
    if (!fs.existsSync(file)) return fallback;
    return JSON.parse(fs.readFileSync(file, 'utf8')) ?? fallback;
  } catch {
    return fallback;
  }
}

function dubaiDayOffset(offsetDays = 0) {
  const now = new Date();
  const dubai = new Date(now.getTime() + (4 * 60 * 60 * 1000) + (offsetDays * 24 * 60 * 60 * 1000));
  return dubai.toISOString().slice(0, 10);
}

function listDaysInclusive(fromDay, toDay) {
  const out = [];
  const start = new Date(`${fromDay}T12:00:00Z`);
  const end = new Date(`${toDay}T12:00:00Z`);
  for (let d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
    out.push(d.toISOString().slice(0, 10));
  }
  return out;
}

function formatDuration(ms) {
  if (ms == null || !Number.isFinite(Number(ms))) return '…';
  const n = Number(ms);
  if (n >= 1000) return `${(n / 1000).toFixed(1)}s`;
  return `${Math.round(n)}ms`;
}

function formatPts(n) {
  const v = Number(n) || 0;
  if (v >= 1000) return `${(v / 1000).toFixed(1)}k`;
  return String(Math.round(v));
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function visitBucketForDay(dash, dayKey) {
  if (!dash) return null;
  if (dash.date === dayKey && dash.today) return dash.today;
  const history = dash.history;
  if (Array.isArray(history)) {
    const row = history.find((h) => h && h.date === dayKey);
    if (row) return row;
  } else if (history && typeof history === 'object' && history[dayKey]) {
    return history[dayKey];
  }
  return null;
}

function aggregateVisits(days, dash) {
  const perDay = [];
  let total = 0;
  let leaderboard = 0;
  let watchlist = 0;
  let register = 0;
  let profile = 0;
  const countries = {};

  for (const day of days) {
    const b = visitBucketForDay(dash, day);
    if (!b) {
      perDay.push({ day, missing: true });
      continue;
    }
    const row = {
      day,
      total: Number(b.total) || 0,
      leaderboard: Number(b['leaderboard-fr']) || 0,
      watchlist: Number(b.watchlist) || 0,
      register: Number(b.register) || 0,
      profile: Number(b.profile) || 0,
      countries: b.countries || {}
    };
    total += row.total;
    leaderboard += row.leaderboard;
    watchlist += row.watchlist;
    register += row.register;
    profile += row.profile;
    for (const [cc, n] of Object.entries(row.countries)) {
      countries[cc] = (countries[cc] || 0) + Number(n || 0);
    }
    perDay.push(row);
  }

  const topCountries = Object.entries(countries)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([code, count]) => ({ code, count }));

  return { total, leaderboard, watchlist, register, profile, topCountries, perDay };
}

function loadsForDays(days) {
  const loads = loadJson(LOADS_FILE, []) || [];
  const daySet = new Set(days);
  const inRange = loads.filter((l) => {
    const dubaiD = new Date(Number(l.ts) + 4 * 60 * 60 * 1000).toISOString().slice(0, 10);
    return daySet.has(dubaiD);
  });

  const byUser = {};
  const byPlayer = {};
  let cold = 0;
  let sumMs = 0;
  const details = [];

  for (const l of inRange) {
    cold += l.cold ? 1 : 0;
    sumMs += Number(l.durationMs) || 0;
    const user = l.username || 'unknown';
    byUser[user] = (byUser[user] || 0) + 1;
    const pk = `${l.viewedName || '?'}-${l.viewedRealm || '?'}`;
    byPlayer[pk] = (byPlayer[pk] || 0) + 1;
    details.push(l);
  }

  details.sort((a, b) => (b.ts || 0) - (a.ts || 0));

  return {
    count: inRange.length,
    cold,
    coldPct: inRange.length ? Math.round((cold / inRange.length) * 100) : 0,
    avgMs: inRange.length ? Math.round(sumMs / inRange.length) : 0,
    topUsers: Object.entries(byUser).sort((a, b) => b[1] - a[1]).slice(0, 8)
      .map(([name, count]) => ({ name, count })),
    topPlayers: Object.entries(byPlayer).sort((a, b) => b[1] - a[1]).slice(0, 8)
      .map(([name, count]) => ({ name, count })),
    recent: details.slice(0, 12)
  };
}

function prewarmForDays(days) {
  let total = 0;
  const perDay = [];
  for (const day of days) {
    const list = loadJson(path.join(ROOT, 'data', `prewarm-${day}.json`), []) || [];
    total += list.length;
    perDay.push({ day, count: list.length });
  }
  return { total, perDay };
}

function usersSnapshot() {
  try {
    const Database = require('better-sqlite3');
    const dbPath = path.join(ROOT, 'data', 'users.db');
    if (!fs.existsSync(dbPath)) return null;
    const db = new Database(dbPath, { readonly: true });
    const users = db.prepare('SELECT COUNT(*) AS c FROM users').get()?.c || 0;
    const sessions = db.prepare(
      "SELECT COUNT(*) AS c FROM sessions WHERE datetime(expires_at) > datetime('now')"
    ).get()?.c || 0;
    let recentUsers = 0;
    try {
      recentUsers = db.prepare(
        "SELECT COUNT(*) AS c FROM users WHERE datetime(created_at) > datetime('now', '-7 days')"
      ).get()?.c || 0;
    } catch {
      recentUsers = 0;
    }
    let visits7d = 0;
    try {
      visits7d = db.prepare(
        "SELECT COUNT(*) AS c FROM user_page_visits WHERE visited_at >= datetime('now', '-7 days')"
      ).get()?.c || 0;
    } catch {
      visits7d = 0;
    }
    db.close();
    return { users, sessions, recentUsers, visits7d };
  } catch {
    return null;
  }
}

async function wclSnapshot() {
  let quota = null;
  try {
    quota = await fetchWclRateLimitData({ usageSource: 'system:quota-check', timeoutMs: 6000 });
  } catch {
    quota = null;
  }
  let report = null;
  try {
    report = getAdminWclUsageReport({ sourceLimit: 8, userLimit: 8 });
  } catch {
    report = null;
  }
  return { quota, report };
}

function friendlySourceLabel(sourceKey, label) {
  const key = String(sourceKey || label || '');
  if (key.includes('prewarm')) return 'Pré-warm auto';
  if (key.includes('log-panel')) return 'Pages joueur (membres)';
  if (key.includes('ssr')) return 'SSR /player';
  if (key.includes('recent-keys')) return 'Clés récentes (cron)';
  if (key.includes('unattributed')) return 'Non attribué';
  if (key.includes('admin')) return 'Admin';
  return label || sourceKey || 'Autre';
}

function eventTypeLabel(type) {
  const map = {
    twitch_click: 'Clics Twitch',
    board_switch: 'Changement de board',
    player_open: 'Ouverture profil',
    external_link: 'Lien externe',
    favorite_toggle: 'Favoris',
    tab_switch: 'Onglets',
    page_view: 'Pages vues',
    lookup_open: 'Lookup joueur'
  };
  return map[type] || type;
}

async function collectDailyReport(dayKey = dubaiDayOffset(-1)) {
  const days = [dayKey];
  const dash = loadJson(VISITS_DASHBOARD, null);
  const visits = aggregateVisits(days, dash);
  const events = summarizeEventsForDay(dayKey);
  const loads = loadsForDays(days);
  const prewarm = prewarmForDays(days);
  const wcl = await wclSnapshot();
  const users = usersSnapshot();

  return {
    kind: 'daily',
    dayKey,
    periodLabel: dayKey,
    timezone: 'Asia/Dubai',
    visits,
    events,
    loads,
    prewarm,
    wcl,
    users
  };
}

async function collectWeeklyReport() {
  const toDay = dubaiDayOffset(-1);
  const fromDay = dubaiDayOffset(-7);
  const days = listDaysInclusive(fromDay, toDay);
  const dash = loadJson(VISITS_DASHBOARD, null);
  const visits = aggregateVisits(days, dash);
  const events = summarizeEventsForRange(fromDay, toDay);
  const loads = loadsForDays(days);
  const prewarm = prewarmForDays(days);
  const wcl = await wclSnapshot();
  const users = usersSnapshot();

  return {
    kind: 'weekly',
    fromDay,
    toDay,
    dayKey: `${fromDay} → ${toDay}`,
    periodLabel: `${fromDay} → ${toDay}`,
    timezone: 'Asia/Dubai',
    days,
    visits,
    events,
    loads,
    prewarm,
    wcl,
    users
  };
}

/* ---------- plain text (readable, not raw dumps) ---------- */

function textKpiLine(label, value) {
  return `  • ${label}: ${value}`;
}

function textTopList(title, rows, mapFn, empty = 'aucun') {
  const lines = [`${title}:`];
  if (!rows?.length) {
    lines.push(`  (${empty})`);
    return lines.join('\n');
  }
  for (const row of rows) lines.push(`  • ${mapFn(row)}`);
  return lines.join('\n');
}

function reportToPlainText(report) {
  const isWeekly = report.kind === 'weekly';
  const title = isWeekly ? 'guez.io · Résumé hebdo' : 'guez.io · Récap du jour';
  const lines = [];

  lines.push(title);
  lines.push(`Période: ${report.periodLabel} (${report.timezone})`);
  lines.push('');
  lines.push('┌─ EN UN COUP D’ŒIL ─────────────────────────');
  lines.push(textKpiLine(
    'Visites uniques (IP)',
    String(report.visits.total)
  ));
  lines.push(textKpiLine(
    'Leaderboard',
    String(report.visits.leaderboard)
  ));
  lines.push(textKpiLine(
    'Interactions / clics',
    String(report.events.total || 0)
  ));
  lines.push(textKpiLine(
    'Clics Twitch',
    String(report.events.byType?.twitch_click || 0)
  ));
  lines.push(textKpiLine(
    'Consultations /player',
    `${report.loads.count} (froid ${report.loads.coldPct}%, moy. ${formatDuration(report.loads.avgMs)})`
  ));
  lines.push(textKpiLine('Pré-warm', String(report.prewarm.total)));
  if (report.wcl.quota?.limitPerHour) {
    const spent = Number(report.wcl.quota.pointsSpentThisHour) || 0;
    const limit = Number(report.wcl.quota.limitPerHour) || 0;
    const pct = limit ? ((spent / limit) * 100).toFixed(1) : '0';
    lines.push(textKpiLine('Quota WCL (live)', `${spent.toFixed(0)} / ${limit} pts (${pct}%)`));
  }
  if (report.users) {
    lines.push(textKpiLine('Comptes', `${report.users.users} · sessions ${report.users.sessions} · +${report.users.recentUsers} / 7j`));
  }
  lines.push('');

  lines.push('┌─ TRAFIC ───────────────────────────────────');
  if (isWeekly) {
    for (const d of report.visits.perDay) {
      if (d.missing) lines.push(`  ${d.day}: (pas de données)`);
      else lines.push(`  ${d.day}: ${d.total} uniques · lb ${d.leaderboard} · reg ${d.register}`);
    }
  } else {
    lines.push(textKpiLine('Watchlist', String(report.visits.watchlist)));
    lines.push(textKpiLine('Inscriptions', String(report.visits.register)));
    lines.push(textKpiLine('Profil', String(report.visits.profile)));
  }
  if (report.visits.topCountries.length) {
    lines.push('  Pays: ' + report.visits.topCountries.map((c) => `${c.code} ${c.count}`).join(' · '));
  }
  lines.push('');

  lines.push('┌─ INTERACTIONS ─────────────────────────────');
  const typeEntries = Object.entries(report.events.byType || {}).sort((a, b) => b[1] - a[1]);
  if (!typeEntries.length) lines.push('  Aucune interaction trackée sur la période.');
  else {
    for (const [type, count] of typeEntries) {
      lines.push(`  • ${eventTypeLabel(type)}: ${count}`);
    }
  }
  lines.push(textTopList(
    'Top Twitch',
    (report.events.topTwitch || []).slice(0, 5),
    (r) => `${r.key} (${r.count})`,
    'aucun clic'
  ));
  lines.push(textTopList(
    'Top boards',
    (report.events.topBoards || []).slice(0, 5),
    (r) => `${r.key} (${r.count})`
  ));
  lines.push(textTopList(
    'Top profils ouverts',
    (report.events.topPlayers || []).slice(0, 5),
    (r) => `${r.key} (${r.count})`
  ));
  lines.push('');

  lines.push('┌─ PAGES JOUEUR ─────────────────────────────');
  lines.push(textKpiLine('Consultations', String(report.loads.count)));
  lines.push(textKpiLine('Cache froid', `${report.loads.cold} (${report.loads.coldPct}%)`));
  lines.push(textKpiLine('Temps moyen', formatDuration(report.loads.avgMs)));
  lines.push(textTopList(
    'Qui regarde',
    report.loads.topUsers.slice(0, 5),
    (r) => `${r.name} (${r.count})`
  ));
  lines.push(textTopList(
    'Joueurs les plus vus',
    report.loads.topPlayers.slice(0, 5),
    (r) => `${r.name} (${r.count})`
  ));
  if (!isWeekly && report.loads.recent.length) {
    lines.push('Dernières consultations:');
    for (const l of report.loads.recent.slice(0, 8)) {
      const t = new Date(l.ts).toISOString().slice(11, 16);
      lines.push(
        `  ${t}  ${l.username} → ${l.viewedName}-${l.viewedRealm}  ${formatDuration(l.durationMs)}  ${l.cold ? 'froid' : 'chaud'}`
      );
    }
  }
  lines.push('');

  lines.push('┌─ WCL ──────────────────────────────────────');
  if (report.wcl.quota?.limitPerHour) {
    const spent = Number(report.wcl.quota.pointsSpentThisHour) || 0;
    const limit = Number(report.wcl.quota.limitPerHour) || 0;
    lines.push(`  Quota officiel (maintenant): ${spent.toFixed(0)} / ${limit}`);
  } else {
    lines.push('  Quota officiel: indisponible');
  }
  if (report.wcl.report) {
    lines.push(`  Estimation locale heure: ${formatPts(report.wcl.report.estimatedHourPoints)} pts`);
    lines.push(`  Estimation lifetime: ${formatPts(report.wcl.report.estimatedLifetimePoints)} pts`);
    const sources = (report.wcl.report.sources || []).slice(0, 5);
    if (sources.length) {
      lines.push('  Sources (heure):');
      for (const s of sources) {
        lines.push(`    • ${friendlySourceLabel(s.sourceKey, s.label)}: ${formatPts(s.hourPoints)} pts`);
      }
    }
  }
  lines.push('');

  lines.push('┌─ PRÉ-WARM ─────────────────────────────────');
  lines.push(textKpiLine('Joueurs préchauffés', String(report.prewarm.total)));
  if (isWeekly) {
    for (const d of report.prewarm.perDay) {
      lines.push(`  ${d.day}: ${d.count}`);
    }
  }
  lines.push('');
  lines.push('Détails live: https://guez.io/admin');
  lines.push('—');
  lines.push('Mail auto guez.io · ne pas répondre');

  return lines.join('\n');
}

/* ---------- HTML email ---------- */

function htmlShell(title, periodLabel, bodyInner) {
  return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(title)}</title>
</head>
<body style="margin:0;padding:0;background:#0a0a0a;color:#e4e4e7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0a0a0a;padding:24px 12px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:640px;background:#18181b;border:1px solid #27272a;border-radius:12px;overflow:hidden;">
        <tr>
          <td style="padding:20px 24px;background:linear-gradient(135deg,#064e3b 0%,#18181b 70%);border-bottom:1px solid #27272a;">
            <div style="font-size:13px;letter-spacing:0.08em;text-transform:uppercase;color:#6ee7b7;margin-bottom:6px;">guez.io</div>
            <div style="font-size:22px;font-weight:700;color:#fafafa;line-height:1.25;">${escapeHtml(title)}</div>
            <div style="font-size:13px;color:#a1a1aa;margin-top:6px;">${escapeHtml(periodLabel)} · heure Dubaï</div>
          </td>
        </tr>
        <tr>
          <td style="padding:20px 24px;">
            ${bodyInner}
          </td>
        </tr>
        <tr>
          <td style="padding:16px 24px;border-top:1px solid #27272a;background:#09090b;">
            <a href="https://guez.io/admin" style="color:#34d399;font-size:13px;text-decoration:none;">Ouvrir le dashboard admin →</a>
            <div style="font-size:11px;color:#52525b;margin-top:8px;">Mail automatique · contact@guez.io</div>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

function htmlKpiGrid(items) {
  const rows = [];
  for (let i = 0; i < items.length; i += 2) {
    const pair = items.slice(i, i + 2);
    const pairHtml = pair.map((item) => `
      <td width="50%" valign="top" style="padding:6px;">
        <div style="background:#09090b;border:1px solid #27272a;border-radius:10px;padding:12px 14px;">
          <div style="font-size:11px;text-transform:uppercase;letter-spacing:0.06em;color:#71717a;margin-bottom:4px;">${escapeHtml(item.label)}</div>
          <div style="font-size:22px;font-weight:700;color:${item.color || '#fafafa'};line-height:1.1;">${escapeHtml(String(item.value))}</div>
          ${item.hint ? `<div style="font-size:11px;color:#71717a;margin-top:4px;">${escapeHtml(item.hint)}</div>` : ''}
        </div>
      </td>`).join('') + (pair.length === 1 ? '<td width="50%"></td>' : '');
    rows.push(`<tr>${pairHtml}</tr>`);
  }
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 -6px 16px;">${rows.join('')}</table>`;
}

function htmlSection(title, inner) {
  return `
    <div style="margin:20px 0 8px;font-size:14px;font-weight:700;color:#e4e4e7;border-bottom:1px solid #27272a;padding-bottom:8px;">
      ${escapeHtml(title)}
    </div>
    ${inner}`;
}

function htmlTable(headers, rows) {
  if (!rows.length) {
    return `<p style="font-size:13px;color:#71717a;margin:8px 0;">Rien à afficher.</p>`;
  }
  const th = headers.map((h) =>
    `<th align="left" style="padding:8px 10px;font-size:11px;text-transform:uppercase;letter-spacing:0.05em;color:#71717a;border-bottom:1px solid #27272a;">${escapeHtml(h)}</th>`
  ).join('');
  const trs = rows.map((cells) =>
    `<tr>${cells.map((c, i) =>
      `<td style="padding:8px 10px;font-size:13px;color:${i === 0 ? '#e4e4e7' : '#a1a1aa'};border-bottom:1px solid #1f1f23;">${c}</td>`
    ).join('')}</tr>`
  ).join('');
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#09090b;border:1px solid #27272a;border-radius:8px;overflow:hidden;margin-bottom:8px;">
    <thead><tr>${th}</tr></thead>
    <tbody>${trs}</tbody>
  </table>`;
}

function reportToHtml(report) {
  const isWeekly = report.kind === 'weekly';
  const title = isWeekly ? 'Résumé hebdomadaire' : 'Récapitulatif du jour';

  const wclSpent = report.wcl.quota?.limitPerHour
    ? Math.round(Number(report.wcl.quota.pointsSpentThisHour) || 0)
    : null;
  const wclLimit = report.wcl.quota?.limitPerHour || null;
  const wclPct = wclLimit ? ((wclSpent / wclLimit) * 100).toFixed(1) : null;

  const kpis = [
    { label: 'Visites uniques', value: report.visits.total, hint: 'IP uniques (pages trackées)', color: '#6ee7b7' },
    { label: 'Leaderboard', value: report.visits.leaderboard, hint: 'Page principale' },
    { label: 'Interactions', value: report.events.total || 0, hint: 'Clics & events trackés', color: '#7dd3fc' },
    { label: 'Clics Twitch', value: report.events.byType?.twitch_click || 0, hint: 'Marquee / liste', color: '#c084fc' },
    {
      label: 'Pages /player',
      value: report.loads.count,
      hint: `froid ${report.loads.coldPct}% · moy. ${formatDuration(report.loads.avgMs)}`,
      color: '#fbbf24'
    },
    {
      label: 'Quota WCL',
      value: wclSpent != null ? `${wclSpent}` : '…',
      hint: wclLimit ? `sur ${wclLimit} pts/h (${wclPct}%) · live` : 'indisponible',
      color: wclPct != null && Number(wclPct) >= 50 ? '#f87171' : '#34d399'
    }
  ];

  if (report.users) {
    kpis.push({
      label: 'Comptes',
      value: report.users.users,
      hint: `+${report.users.recentUsers} / 7j · ${report.users.sessions} sessions`
    });
    kpis.push({
      label: 'Pré-warm',
      value: report.prewarm.total,
      hint: isWeekly ? 'sur la semaine' : 'joueurs préchauffés'
    });
  }

  let body = htmlKpiGrid(kpis);

  // Traffic
  if (isWeekly) {
    const rows = report.visits.perDay.map((d) => d.missing
      ? [escapeHtml(d.day), '—', '—', '—']
      : [escapeHtml(d.day), String(d.total), String(d.leaderboard), String(d.register)]
    );
    body += htmlSection('Trafic par jour', htmlTable(
      ['Jour', 'Uniques', 'Leaderboard', 'Register'],
      rows
    ));
  } else {
    body += htmlSection('Trafic', `
      <p style="font-size:13px;color:#a1a1aa;margin:0 0 10px;line-height:1.5;">
        Leaderboard <strong style="color:#e4e4e7;">${report.visits.leaderboard}</strong>
        · Watchlist <strong style="color:#e4e4e7;">${report.visits.watchlist}</strong>
        · Profil <strong style="color:#e4e4e7;">${report.visits.profile}</strong>
        · Inscriptions <strong style="color:#e4e4e7;">${report.visits.register}</strong>
      </p>
      ${report.visits.topCountries.length
        ? `<p style="font-size:12px;color:#71717a;margin:0;">Pays: ${report.visits.topCountries.map((c) => `${escapeHtml(c.code)} ${c.count}`).join(' · ')}</p>`
        : ''}`
    );
  }

  // Interactions
  const typeRows = Object.entries(report.events.byType || {})
    .sort((a, b) => b[1] - a[1])
    .map(([type, count]) => [escapeHtml(eventTypeLabel(type)), String(count)]);
  body += htmlSection('Interactions', htmlTable(['Type', 'Nombre'], typeRows));

  if (report.events.topTwitch?.length) {
    body += htmlSection('Top clics Twitch', htmlTable(
      ['Streamer', 'Clics'],
      report.events.topTwitch.slice(0, 6).map((r) => [escapeHtml(r.key), String(r.count)])
    ));
  }
  if (report.events.topBoards?.length) {
    body += htmlSection('Boards les plus consultés', htmlTable(
      ['Board', 'Switch'],
      report.events.topBoards.slice(0, 6).map((r) => [escapeHtml(r.key), String(r.count)])
    ));
  }

  // Player pages
  body += htmlSection('Pages joueur', `
    <p style="font-size:13px;color:#a1a1aa;margin:0 0 10px;line-height:1.5;">
      <strong style="color:#e4e4e7;">${report.loads.count}</strong> consultations
      · cache froid <strong style="color:#fbbf24;">${report.loads.coldPct}%</strong>
      · temps moyen <strong style="color:#e4e4e7;">${formatDuration(report.loads.avgMs)}</strong>
    </p>
    ${htmlTable(
      ['Membre', 'Vues'],
      report.loads.topUsers.slice(0, 6).map((r) => [escapeHtml(r.name), String(r.count)])
    )}
    ${htmlTable(
      ['Joueur vu', 'Vues'],
      report.loads.topPlayers.slice(0, 6).map((r) => [escapeHtml(r.name), String(r.count)])
    )}
  `);

  if (!isWeekly && report.loads.recent.length) {
    body += htmlSection('Dernières consultations', htmlTable(
      ['Heure', 'Qui', 'Joueur', 'Temps'],
      report.loads.recent.slice(0, 8).map((l) => {
        const t = new Date(l.ts).toISOString().slice(11, 16);
        return [
          escapeHtml(t),
          escapeHtml(l.username || '…'),
          escapeHtml(`${l.viewedName}-${l.viewedRealm}`),
          escapeHtml(`${formatDuration(l.durationMs)}${l.cold ? ' froid' : ''}`)
        ];
      })
    ));
  }

  // WCL
  let wclInner = '';
  if (wclLimit != null) {
    const barW = Math.min(100, Math.max(3, Number(wclPct) || 0));
    const barColor = Number(wclPct) >= 80 ? '#ef4444' : Number(wclPct) >= 50 ? '#f59e0b' : '#10b981';
    wclInner += `
      <p style="font-size:13px;color:#a1a1aa;margin:0 0 8px;">
        Quota officiel live: <strong style="color:#6ee7b7;">${wclSpent}</strong> / ${wclLimit} pts
        (${wclPct}%)
      </p>
      <div style="background:#27272a;border-radius:999px;height:8px;overflow:hidden;margin-bottom:12px;">
        <div style="width:${barW}%;height:8px;background:${barColor};"></div>
      </div>`;
  }
  if (report.wcl.report) {
    wclInner += `<p style="font-size:12px;color:#71717a;margin:0 0 10px;">
      Estimation locale: ${formatPts(report.wcl.report.estimatedHourPoints)} pts cette heure
      · lifetime ${formatPts(report.wcl.report.estimatedLifetimePoints)} pts
      · ${formatHourKeyLabel(report.wcl.report.hourKey)}
    </p>`;
    const srcRows = (report.wcl.report.sources || []).slice(0, 6).map((s) => [
      escapeHtml(friendlySourceLabel(s.sourceKey, s.label)),
      String(formatPts(s.hourPoints)),
      String(s.hourCalls || 0)
    ]);
    wclInner += htmlTable(['Source', 'Pts/h', 'Appels'], srcRows);
  }
  body += htmlSection('Warcraft Logs', wclInner || '<p style="font-size:13px;color:#71717a;">Pas de données WCL.</p>');

  // Prewarm
  if (isWeekly) {
    body += htmlSection('Pré-warm', htmlTable(
      ['Jour', 'Joueurs'],
      report.prewarm.perDay.map((d) => [escapeHtml(d.day), String(d.count)])
    ));
  } else {
    body += htmlSection('Pré-warm', `<p style="font-size:13px;color:#a1a1aa;margin:0;">
      <strong style="color:#e4e4e7;">${report.prewarm.total}</strong> joueurs préchauffés sur la période.
    </p>`);
  }

  return htmlShell(title, report.periodLabel, body);
}

module.exports = {
  dubaiDayOffset,
  collectDailyReport,
  collectWeeklyReport,
  reportToPlainText,
  reportToHtml,
  formatDuration,
  formatPts
};
