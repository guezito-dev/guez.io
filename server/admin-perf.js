'use strict';
/**
 * 2026-10-27 perf-monitor : section /admin « Performance » (#overview-perf).
 * Lecture seule de lib/perf-monitor.dashboard() : tuiles KPI, tableau par onglet (24 h / 7 j),
 * 2 petits graphes SVG (p95 par heure sur 7 j, dernières 24 h en orange). Aucun JS.
 * Style guez.io scopé .admin-perf : fond #0e0e10, bordures #1a1a1e, orange #ff8000, Rubik, angles droits.
 */
const perf = require('../lib/perf-monitor');

const HOUR = 60 * 60 * 1000;

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const fmt = (ms) => (Number.isFinite(ms) ? perf.fmtMs(ms) : '…');

function ago(ts, now) {
  if (!ts) return 'jamais';
  const min = Math.max(0, Math.round((now - ts) / 60000));
  if (min < 60) return `il y a ${min} min`;
  const h = Math.round(min / 60);
  if (h < 48) return `il y a ${h} h`;
  return `il y a ${Math.round(h / 24)} j`;
}

const ADMIN_PERF_CSS = `
  .admin-perf { font-family: 'Rubik', system-ui, sans-serif; color: #d4d4d8; }
  .admin-perf__kpis { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.5rem; }
  @media (min-width: 768px) { .admin-perf__kpis { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
  .admin-perf__kpi { background: #0e0e10; border: 1px solid #1a1a1e; border-left: 2px solid #1a1a1e; border-radius: 0; padding: 0.65rem 0.75rem; min-width: 0; }
  .admin-perf__kpi--hot { border-left-color: #ff8000; }
  .admin-perf__kpi--hot .admin-perf__kpi-value { color: #ff8000; }
  .admin-perf__kpi-label { font-size: 0.65rem; text-transform: uppercase; letter-spacing: 0.06em; color: #71717a; line-height: 1.2; }
  .admin-perf__kpi-value { font-size: 1.3rem; font-weight: 600; color: #f0f0f0; line-height: 1.15; margin-top: 0.2rem; font-variant-numeric: tabular-nums; }
  .admin-perf__kpi-hint { font-size: 0.68rem; color: #71717a; margin-top: 0.2rem; line-height: 1.3; }
  .admin-perf__charts { display: grid; grid-template-columns: 1fr; gap: 0.5rem; margin-top: 0.6rem; }
  @media (min-width: 900px) { .admin-perf__charts { grid-template-columns: 1fr 1fr; } }
  .admin-perf__chart { background: #0e0e10; border: 1px solid #1a1a1e; border-radius: 0; padding: 0.6rem 0.7rem 0.45rem; min-width: 0; }
  .admin-perf__chart-title { font-size: 0.72rem; color: #a1a1aa; display: flex; justify-content: space-between; gap: 0.5rem; }
  .admin-perf__chart-title b { color: #f0f0f0; font-weight: 500; }
  .admin-perf__chart svg { display: block; width: 100%; height: 72px; margin-top: 0.4rem; }
  .admin-perf__axis { display: flex; justify-content: space-between; font-size: 0.62rem; color: #52525b; margin-top: 0.2rem; }
  .admin-perf__tablewrap { margin-top: 0.6rem; border: 1px solid #1a1a1e; background: #0e0e10; overflow-x: auto; }
  .admin-perf table { width: 100%; border-collapse: collapse; font-size: 0.78rem; font-variant-numeric: tabular-nums; }
  .admin-perf th { text-align: right; font-weight: 500; font-size: 0.64rem; text-transform: uppercase; letter-spacing: 0.05em; color: #71717a; padding: 0.45rem 0.6rem; border-bottom: 1px solid #1a1a1e; white-space: nowrap; }
  .admin-perf td { text-align: right; padding: 0.42rem 0.6rem; border-bottom: 1px solid #1a1a1e; white-space: nowrap; color: #d4d4d8; }
  .admin-perf th:first-child, .admin-perf td:first-child { text-align: left; position: sticky; left: 0; background: #0e0e10; }
  .admin-perf tr:last-child td { border-bottom: 0; }
  .admin-perf td.admin-perf__muted { color: #52525b; }
  .admin-perf td.admin-perf__slow { color: #ff8000; }
  .admin-perf__group { border-left: 1px solid #1a1a1e; }
  .admin-perf__state { display: inline-block; width: 0.5rem; height: 0.5rem; background: #3f3f46; margin-right: 0.45rem; vertical-align: 0.05rem; }
  .admin-perf__state--ok { background: #52525b; }
  .admin-perf__state--hot { background: #ff8000; }
  .admin-perf__note { font-size: 0.7rem; color: #71717a; margin-top: 0.55rem; line-height: 1.45; }
  .admin-perf__note b { color: #a1a1aa; font-weight: 500; }
  .admin-perf__empty { font-size: 0.8rem; color: #71717a; padding: 0.6rem 0.7rem; }
`;

function kpi(label, value, hint, hot) {
  return `<div class="admin-perf__kpi${hot ? ' admin-perf__kpi--hot' : ''}">
    <div class="admin-perf__kpi-label">${esc(label)}</div>
    <div class="admin-perf__kpi-value">${esc(value)}</div>
    ${hint ? `<div class="admin-perf__kpi-hint">${esc(hint)}</div>` : ''}
  </div>`;
}

/** 168 barres (1/heure sur 7 j) ; les 24 dernières en orange. Échelle bornée au p95 des valeurs (un pic n'écrase pas le reste). */
function chart(title, points, now, absMs) {
  const W = 336;
  const H = 72;
  const startHour = Math.floor(now / HOUR) * HOUR - 167 * HOUR;
  const byHour = new Map(points.map((p) => [p.hour, p.p95]));
  const values = points.map((p) => p.p95).filter(Number.isFinite).sort((a, b) => a - b);
  const cap = values.length ? Math.max(values[Math.min(values.length - 1, Math.floor(values.length * 0.95))] * 1.15, 1) : 1;
  const last = [...points].reverse().find((p) => Number.isFinite(p.p95));
  let bars = '';
  for (let i = 0; i < 168; i += 1) {
    const v = byHour.get(startHour + i * HOUR);
    if (!Number.isFinite(v)) continue;
    const h = Math.max(1, Math.round((Math.min(v, cap) / cap) * (H - 2)));
    const fill = i >= 144 ? '#ff8000' : '#3f3f46';
    bars += `<rect x="${i * 2}" y="${H - h}" width="1.4" height="${h}" fill="${fill}"><title>${esc(fmt(v))}</title></rect>`;
  }
  const lineY = absMs && absMs < cap ? Math.round(H - (absMs / cap) * (H - 2)) : null;
  const line = lineY != null ? `<line x1="0" x2="${W}" y1="${lineY}" y2="${lineY}" stroke="#71717a" stroke-width="0.6" stroke-dasharray="2 3"/>` : '';
  return `<div class="admin-perf__chart">
    <div class="admin-perf__chart-title"><span>${esc(title)}</span><b>${last ? `dernière heure ${esc(fmt(last.p95))}` : 'pas encore de mesure'}</b></div>
    <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${esc(title)}">${line}${bars}</svg>
    <div class="admin-perf__axis"><span>−7 j</span><span>−24 h</span><span>maintenant</span></div>
  </div>`;
}

function cell(ms, slowAt) {
  if (!Number.isFinite(ms)) return '<td class="admin-perf__muted">…</td>';
  return `<td${slowAt && ms > slowAt ? ' class="admin-perf__slow"' : ''}>${esc(fmt(ms))}</td>`;
}

function renderPerfBody(data) {
  if (!data) return '<p class="admin-perf__empty">Suivi des temps de chargement désactivé (GUEZ_PERF=0 ou base indisponible).</p>';
  const { kpi: k, tabs, hourly, cfg, now } = data;
  const alerting = k.alerting || [];
  const kpis = [
    kpi('Serveur · p95 24 h', fmt(k.probeP95), k.probeN ? `${k.probeN} sondes · ${k.probeErrors} échec(s)` : 'sonde toutes les 5 min', k.probeErrors > 0),
    kpi('Navigateur · chargement médian 24 h', fmt(k.rumP50), k.rumN ? `mobile ${fmt(k.rumMobileP50)} · desktop ${fmt(k.rumDesktopP50)}` : 'aucune mesure visiteur', false),
    kpi('Mesures visiteurs 24 h', String(k.rumN || 0), k.rumN ? `${k.mobileShare}% mobile` : 'beacon après chargement', false),
    kpi('Onglets en alerte', String(alerting.length), alerting.length ? alerting.map((a) => a.label).join(', ') : `dernière alerte ${ago(k.lastAlertAt, now)}`, alerting.length > 0)
  ].join('');
  const rows = tabs.map((t) => {
    const hot = t.alert && t.alert.alerting === 1;
    const state = `<span class="admin-perf__state ${hot ? 'admin-perf__state--hot' : (t.probe24.n || t.rum24.n ? 'admin-perf__state--ok' : '')}" title="${esc(hot ? (t.alert.last_reason || 'en alerte') : 'normal')}"></span>`;
    return `<tr>
      <td>${state}${esc(t.label)}</td>
      ${t.probed ? cell(t.probe24.p50) : '<td class="admin-perf__muted">–</td>'}
      ${t.probed ? cell(t.probe24.p95, cfg.abs.probe_total) : '<td class="admin-perf__muted">–</td>'}
      ${t.probed ? cell(t.probe7.p95, cfg.abs.probe_total) : '<td class="admin-perf__muted">–</td>'}
      <td class="admin-perf__group${t.rum24.n ? '' : ' admin-perf__muted'}">${t.rum24.n}</td>
      ${cell(t.rum24.p50)}
      ${cell(t.rum24.p95, cfg.abs.rum_load)}
      ${cell(t.rum24.ttfb50, cfg.abs.rum_ttfb)}
      ${cell(t.rum24.lcp50)}
      ${cell(t.rum7.p50)}
    </tr>`;
  }).join('');
  return `<style>${ADMIN_PERF_CSS}</style>
  <div class="admin-perf">
    <div class="admin-perf__kpis">${kpis}</div>
    <div class="admin-perf__charts">
      ${chart('Navigateur · chargement p95 / heure', hourly.rum, now, cfg.abs.rum_load)}
      ${chart('Serveur · réponse p95 / heure', hourly.probe, now, cfg.abs.probe_total)}
    </div>
    <div class="admin-perf__tablewrap">
      <table>
        <thead><tr>
          <th>Onglet</th><th>Serveur méd. 24 h</th><th>p95 24 h</th><th>p95 7 j ≈</th>
          <th class="admin-perf__group">Visites mesurées</th><th>Charg. méd.</th><th>p95</th><th>1er octet</th><th>LCP</th><th>Méd. 7 j</th>
        </tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
    <p class="admin-perf__note"><b>Serveur</b> : sonde interne via nginx toutes les 5 min (temps de réponse complet). <b>Navigateur</b> : mesures envoyées par les visiteurs après chargement (onglet + durées seulement, ni IP ni compte). Alerte push (sonde serveur seulement) si le p95 sur 15 min dépasse ${cfg.factor}× la médiane 7 j <b>et</b> ${esc(fmt(cfg.abs.probe_total))}, ou 2 échecs serveur de suite. Les mesures navigateur sont affichées ici mais ne déclenchent jamais d’alerte. 1 alerte max par onglet toutes les ${cfg.cooldownH} h. Pointillés = seuil absolu.</p>
  </div>`;
}

function renderPerfSection(renderAdminSection, now = Date.now()) {
  let data = null;
  try {
    data = perf.dashboard(now);
  } catch (err) {
    console.warn('[perf] dashboard', err && err.message);
    return renderAdminSection('overview-perf', 'Performance', '<p class="admin-perf__empty">Lecture des mesures impossible (voir journal guez-auth).</p>', { subtitle: 'temps de chargement par onglet', defaultOpen: true });
  }
  const alerting = data && data.kpi.alerting.length;
  const subtitle = !data
    ? 'désactivé'
    : (alerting ? `${alerting} onglet(s) en alerte` : `serveur p95 ${fmt(data.kpi.probeP95)} · navigateur médiane ${fmt(data.kpi.rumP50)} (24 h)`);
  return renderAdminSection('overview-perf', 'Performance', renderPerfBody(data), { subtitle: esc(subtitle), defaultOpen: true });
}

module.exports = { renderPerfSection, renderPerfBody, ADMIN_PERF_CSS };
