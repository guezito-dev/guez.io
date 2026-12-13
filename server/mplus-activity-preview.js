'use strict';
/**
 * 2026-10-20 — Aperçu NON PUBLIC « Activité FR en Mythique+ » (noindex, hors menu / sitemap).
 * GET /stats/activite-mplus           : compte admin connecté seulement (sinon 404).
 * GET /stats/activite-mplus/:token    : lien privé (jeton aléatoire, data/mplus-activity/preview-token, 600).
 * Données : data/mplus-activity/aggregate.json (backend/build-mplus-activity.js, aucun appel réseau ici).
 * Graphiques en HTML/SVG rendus côté serveur : aucun JS ajouté (CSP stricte respectée).
 * Retrait : supprimer ce module, sa ligne require dans server/index.js (rollback.sh du backup).
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const {
  escapeHtml,
  renderSiteHeader,
  renderSiteFooterWrapped,
  SITE_PAGE_SHELL,
  AUTH_LINK_CSS,
  SITE_LOGO_CSS,
  SITE_FOOTER_CSS,
  FAVICON_LINK,
  ACTIVITY_NOTIFICATIONS_CSS,
  renderClientAuthScript,
  renderSitePageHead
} = require('./nav');
const { issueCsrfToken, csrfField } = require('./security');
const { localTimeTag, LOCAL_DATETIME_SCRIPT } = require('../lib/datetime-markup');
const { isAdminUser } = require('../lib/admin-auth');
const { playerPagePath } = require('../lib/player-profile');
const { SEASON_MN_2_DUNGEONS } = require('../lib/dungeon-display');

const DIR = path.join(__dirname, '..', 'data', 'mplus-activity');
const AGG = path.join(DIR, 'aggregate.json');
const TOKEN_FILE = path.join(DIR, 'preview-token');

const e = (s) => escapeHtml(String(s == null ? '' : s));
const NF = new Intl.NumberFormat('fr-FR');
const n0 = (v) => (v == null || Number.isNaN(v) ? '…' : NF.format(Math.round(v)));
const p1 = (v) => (v == null ? '…' : `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 }).format(v)}\u00a0%`);
const DATE_FR = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'long' });
const DATE_SHORT = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: '2-digit' });
const dLong = (iso) => DATE_FR.format(new Date(iso));
const dShort = (iso) => DATE_SHORT.format(new Date(iso));
const DUNGEON_BY_ABBR = Object.fromEntries(Object.entries(SEASON_MN_2_DUNGEONS).map(([name, d]) => [d.abbr, { name, icon: d.icon }]));

let aggCache = { mtimeMs: 0, data: null };
function loadAggregate() {
  try {
    const st = fs.statSync(AGG);
    if (aggCache.data && aggCache.mtimeMs === st.mtimeMs) return aggCache.data;
    aggCache = { mtimeMs: st.mtimeMs, data: JSON.parse(fs.readFileSync(AGG, 'utf8')) };
  } catch {
    aggCache = { mtimeMs: 0, data: null };
  }
  return aggCache.data;
}

function previewToken() {
  try {
    const t = fs.readFileSync(TOKEN_FILE, 'utf8').trim();
    return /^[a-f0-9]{32,}$/.test(t) ? t : null;
  } catch {
    return null;
  }
}
function tokenMatches(given) {
  const want = previewToken();
  if (!want || typeof given !== 'string' || given.length !== want.length) return false;
  return crypto.timingSafeEqual(Buffer.from(given), Buffer.from(want));
}

/* ---------- CSS ---------- */
const CSS = `
  .ma { color: #f4f4f5; font-size: 14px; line-height: 1.5; }
  .ma *, .ma *::before, .ma *::after { border-radius: 0 !important; box-shadow: none !important; }
  .ma a { color: inherit; text-decoration: none; }
  .ma a:hover { color: #ff8000; }
  .ma a:focus-visible, .ma summary:focus-visible { outline: 1px solid #ff8000; outline-offset: 2px; }
  .ma-num, .ma b, .ma td, .ma .ma-v { font-variant-numeric: tabular-nums; }
  .ma-muted { color: #a1a1aa; }
  .ma-dim { color: #71717a; }
  .ma-note { display: flex; flex-wrap: wrap; gap: 0.25rem 1rem; align-items: baseline; margin: 0 0 1.25rem; padding: 0.45rem 0.75rem; border: 1px solid #1a1a1e; border-left: 2px solid #ff8000; font-size: 12.5px; color: #a1a1aa; }
  .ma .guez-page-head { margin-bottom: 1rem; }
  .ma-lede { margin: 0.35rem 0 0; color: #a1a1aa; font-size: 13.5px; max-width: 80ch; text-wrap: pretty; }
  .ma-lede time { color: #d4d4d8; }

  .ma-tiles { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 1px; background: #1a1a1e; border: 1px solid #1a1a1e; margin: 0 0 1.5rem; }
  .ma-tile { background: #0e0e10; padding: 0.9rem 1rem 0.85rem; min-width: 0; display: flex; flex-direction: column; gap: 0.3rem; }
  .ma-tile__k { font-size: 12.5px; color: #a1a1aa; }
  .ma-tile__v { font-size: 28px; line-height: 1.1; font-weight: 700; letter-spacing: -0.01em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .ma-tile__s { font-size: 12.5px; color: #71717a; overflow-wrap: anywhere; }
  .ma-tile__s b { color: #d4d4d8; font-weight: 600; }
  .ma-up { color: #d4d4d8; }

  .ma-grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 1.5rem; margin: 0 0 1.5rem; }
  .ma-panel { border: 1px solid #1a1a1e; min-width: 0; margin: 0 0 1.5rem; }
  .ma-grid > .ma-panel { margin: 0; }
  .ma-panel > header { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 0.25rem 1rem; padding: 0.6rem 0.9rem; border-bottom: 1px solid #1a1a1e; }
  .ma-panel h2 { margin: 0; font-size: 14px; font-weight: 600; color: #f4f4f5; text-wrap: balance; }
  .ma-panel header p { margin: 0; font-size: 12.5px; color: #71717a; }
  .ma-body { padding: 0.9rem; }
  .ma-foot { padding: 0.55rem 0.9rem; border-top: 1px solid #1a1a1e; font-size: 12.5px; color: #71717a; }
  .ma-foot b { color: #d4d4d8; font-weight: 600; }

  .ma-legend { display: flex; flex-wrap: wrap; gap: 0.3rem 1rem; font-size: 12.5px; color: #a1a1aa; margin: 0 0 0.75rem; }
  .ma-legend span { display: inline-flex; align-items: center; gap: 0.4rem; }
  .ma-sw { display: inline-block; width: 10px; height: 10px; flex: 0 0 10px; }
  .ma-sw--line { height: 2px; width: 14px; }
  .ma-sw--dash { height: 0; width: 14px; border-top: 2px dashed #71717a; }
  .ma-sw--hollow { border: 1px solid #ff8000; background: #0e0e10; }

  /* courbe de rétention */
  .ma-line { display: grid; grid-template-columns: 2.6rem minmax(0, 1fr); grid-template-rows: 240px auto; }
  .ma-line__y { position: relative; font-size: 11.5px; color: #71717a; }
  .ma-line__y span { position: absolute; right: 0.45rem; transform: translateY(-50%); }
  .ma-line__plot { position: relative; border-left: 1px solid #1a1a1e; border-bottom: 1px solid #27272a; }
  .ma-line__plot svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
  .ma-pt { position: absolute; width: 7px; height: 7px; margin: -3.5px 0 0 -3.5px; background: #f4f4f5; }
  .ma-pt--a { background: #71717a; }
  .ma-pt--m { width: 11px; height: 11px; margin: -5.5px 0 0 -5.5px; background: transparent; border: 1px solid #ff8000; }
  .ma-pt__lbl { position: absolute; transform: translate(-50%, -150%); font-size: 11.5px; color: #d4d4d8; white-space: nowrap; font-variant-numeric: tabular-nums; }
  .ma-pt__lbl--a { color: #71717a; transform: translate(-50%, 45%); }
  .ma-line__x { grid-column: 2; position: relative; height: 1.6rem; font-size: 11.5px; color: #71717a; }
  .ma-line__x span { position: absolute; top: 0.35rem; transform: translateX(-50%); white-space: nowrap; }
  .ma-line__x span.is-now { color: #ff8000; }
  .ma-xcap { grid-column: 2; font-size: 11.5px; color: #71717a; text-align: center; margin-top: 0.15rem; }

  /* barres horizontales */
  .ma-hbars { display: grid; gap: 0.55rem; }
  .ma-hrow { display: grid; grid-template-columns: 8.5rem minmax(0, 1fr); gap: 0.75rem; align-items: center; font-size: 13px; }
  .ma-hrow__l { color: #d4d4d8; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .ma-hrow__bars { display: grid; gap: 3px; min-width: 0; }
  .ma-hbar { display: flex; align-items: center; gap: 0.5rem; min-width: 0; }
  .ma-hbar i { display: block; height: 9px; background: #f4f4f5; min-width: 1px; }
  .ma-hbar--a i { background: #52525b; }
  .ma-hbar em { font-style: normal; font-size: 12px; color: #a1a1aa; white-space: nowrap; font-variant-numeric: tabular-nums; }

  /* histogrammes verticaux */
  .ma-cols { display: grid; grid-template-columns: 2.2rem minmax(0, 1fr); }
  .ma-cols__y { position: relative; font-size: 11px; color: #71717a; }
  .ma-cols__y span { position: absolute; right: 0.4rem; transform: translateY(-50%); }
  .ma-cols__plot { position: relative; height: 190px; display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 2px; align-items: end; border-bottom: 1px solid #27272a; }
  .ma-cols__plot::before { content: ""; position: absolute; inset: 0; border-left: 1px solid #1a1a1e; pointer-events: none; }
  .ma-col { display: flex; align-items: flex-end; justify-content: center; gap: 1px; height: 100%; min-width: 0; }
  .ma-col i { display: block; flex: 1 1 0; max-width: 18px; background: #f4f4f5; min-height: 0; }
  .ma-col i.is-before { background: #52525b; }
  .ma-col i.is-now { background: #ff8000; }
  .ma-col:hover i { opacity: 0.85; }
  .ma-cols__x { grid-column: 2; display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 2px; font-size: 11px; color: #71717a; padding-top: 0.3rem; }
  .ma-cols__x span { text-align: center; white-space: nowrap; overflow: hidden; }
  .ma-cols__x span.is-skip { visibility: hidden; }

  .ma-pair { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 1px; background: #1a1a1e; border-top: 1px solid #1a1a1e; }
  .ma-pair div { background: #0e0e10; padding: 0.6rem 0.9rem; min-width: 0; }
  .ma-pair span { display: block; font-size: 12px; color: #71717a; }
  .ma-pair b { font-size: 17px; font-weight: 700; }
  .ma-pair .ma-arrow { color: #71717a; font-weight: 400; }

  /* tables */
  .ma-table { width: 100%; border-collapse: collapse; font-size: 13px; }
  .ma-table th { text-align: left; font-weight: 400; font-size: 12px; color: #71717a; padding: 0.45rem 0.9rem; border-bottom: 1px solid #1a1a1e; white-space: nowrap; }
  .ma-table td { padding: 0.5rem 0.9rem; border-bottom: 1px solid #141417; vertical-align: middle; }
  .ma-table tr:last-child td { border-bottom: 0; }
  .ma-table .r { text-align: right; }
  .ma-table td.ma-dim { color: #71717a; }
  .ma-dg { display: flex; align-items: center; gap: 0.6rem; min-width: 0; }
  .ma-dg img { width: 22px; height: 22px; flex: 0 0 22px; border: 1px solid #1a1a1e; }
  .ma-dg span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .ma-meter { display: flex; align-items: center; gap: 0.5rem; }
  .ma-meter i { display: block; height: 7px; background: #a1a1aa; width: calc(var(--w, 0) * 5rem); }
  .ma-scroll { overflow-x: auto; }

  .ma-keys { display: grid; }
  .ma-key { display: grid; grid-template-columns: 4.2rem 8.5rem minmax(0, 1fr); gap: 0.9rem; align-items: center; padding: 0.6rem 0.9rem; border-bottom: 1px solid #141417; font-size: 13px; }
  .ma-key:last-child { border-bottom: 0; }
  .ma-key__lvl { font-size: 18px; font-weight: 700; }
  .ma-key__lvl small { font-size: 12px; font-weight: 400; color: #a1a1aa; margin-left: 0.2rem; }
  .ma-key__dg { color: #d4d4d8; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .ma-key__dg span { display: block; font-size: 12px; color: #71717a; }
  .ma-key__who { display: flex; flex-wrap: wrap; gap: 0.15rem 0.85rem; min-width: 0; }
  .ma-key__who a { font-weight: 600; }

  .ma-specs { display: grid; gap: 0.4rem; }
  .ma-spec { display: grid; grid-template-columns: 13.5rem minmax(0, 1fr) 6.5rem; gap: 0.75rem; align-items: center; font-size: 13px; }
  .ma-spec__l { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-weight: 600; }
  .ma-spec__bar { position: relative; height: 12px; min-width: 0; }
  .ma-spec__bar i { position: absolute; left: 0; top: 0; bottom: 0; display: block; }
  .ma-spec__bar b { position: absolute; top: -3px; bottom: -3px; width: 2px; margin-left: -1px; background: #a1a1aa; }
  .ma-spec__v { text-align: right; color: #a1a1aa; white-space: nowrap; font-size: 12.5px; }
  .ma-spec__v .ma-up { font-weight: 600; }
  .ma-more { margin-top: 0.6rem; }
  .ma-more > summary { cursor: pointer; font-size: 13px; color: #a1a1aa; list-style: none; padding: 0.35rem 0; }
  .ma-more > summary::-webkit-details-marker { display: none; }
  .ma-more > summary::before { content: "+ "; }
  .ma-more[open] > summary::before { content: "− "; }
  .ma-more > summary:hover { color: #ff8000; }
  .ma-more[open] > .ma-specs { margin-top: 0.4rem; }
  .ma-stack { display: flex; height: 14px; margin: 0 0 0.6rem; }
  .ma-stack i { display: block; height: 100%; }
  .ma-stack-legend { display: grid; grid-template-columns: repeat(auto-fill, minmax(10.5rem, 1fr)); gap: 0.25rem 1rem; font-size: 12.5px; }
  .ma-stack-legend span { display: flex; justify-content: space-between; gap: 0.5rem; }
  .ma-stack-legend em { font-style: normal; color: #71717a; }

  .ma-method { border: 1px solid #1a1a1e; margin-top: 0.5rem; }
  .ma-method > summary { cursor: pointer; padding: 0.6rem 0.9rem; font-size: 13.5px; font-weight: 600; list-style: none; }
  .ma-method > summary::-webkit-details-marker { display: none; }
  .ma-method > summary:hover { color: #ff8000; }
  .ma-method ul { margin: 0; padding: 0.2rem 0.9rem 0.9rem 2rem; list-style: disc; color: #a1a1aa; font-size: 13px; display: grid; gap: 0.35rem; max-width: 92ch; }
  .ma-method b { color: #d4d4d8; font-weight: 600; }

  @media (max-width: 1100px) { .ma-grid { grid-template-columns: minmax(0, 1fr); } }
  @media (max-width: 900px) { .ma-tiles { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  @media (max-width: 640px) {
    .ma-tile { padding: 0.75rem; }
    .ma-tile__v { font-size: 22px; }
    .ma-line { grid-template-columns: 2.2rem minmax(0, 1fr); grid-template-rows: 200px auto; }
    .ma-hrow { grid-template-columns: 6.6rem minmax(0, 1fr); gap: 0.5rem; font-size: 12.5px; }
    .ma-spec { grid-template-columns: minmax(0, 1fr) 4.6rem; column-gap: 0.5rem; row-gap: 0.25rem; font-size: 12.5px; }
    .ma-spec__l { grid-column: 1 / -1; }
    .ma-specs { gap: 0.6rem; }
    .ma-spec__v .ma-was { display: none; }
    .ma-key { grid-template-columns: 3.4rem minmax(0, 1fr); gap: 0.15rem 0.75rem; }
    .ma-key__who { grid-column: 2; }
    .ma-cols__plot { height: 150px; }
    .ma-pair { grid-template-columns: minmax(0, 1fr); }
    .ma-table th, .ma-table td { padding-left: 0.6rem; padding-right: 0.6rem; }
    .ma-table .ma-hide-sm { display: none; }
    .ma-meter i { width: calc(var(--w, 0) * 1.5rem); }
    .ma-dg { gap: 0.45rem; }
    .ma-dg img { width: 20px; height: 20px; flex-basis: 20px; }
    .ma-dg span { max-width: 8.6rem; }
    .ma-dgtable th, .ma-dgtable td { padding-left: 0.4rem; padding-right: 0.4rem; }
    .ma-table { font-size: 12.5px; }
    .ma-pt__lbl { font-size: 10.5px; }
    .ma-pt__lbl.is-odd { display: none; }
  }
  @media (prefers-reduced-motion: reduce) { .ma * { transition: none !important; animation: none !important; } }
`;

/* ---------- composants ---------- */
function tile(k, v, s, style = '') {
  return `<div class="ma-tile"><span class="ma-tile__k">${k}</span><b class="ma-tile__v"${style}>${v}</b><span class="ma-tile__s">${s}</span></div>`;
}
function diffPct(now, before) {
  if (!before) return '';
  const d = ((now - before) / before) * 100;
  const sign = d > 0 ? '+' : d < 0 ? '−' : '';
  return `${sign}${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 }).format(Math.abs(d))}\u00a0%`;
}

function retentionChart(agg) {
  const pts = agg.retention;
  const W = pts.length;
  const x = (i) => (W === 1 ? 50 : (i / (W - 1)) * 100);
  const vals = pts.flatMap((p) => [p.A, p.B]).filter((v) => v != null);
  const yMin = Math.max(0, Math.floor((Math.min(...vals) - 5) / 10) * 10);
  const y = (v) => 10 + (1 - (v - yMin) / (100 - yMin || 1)) * 90;
  const poly = (key) => pts.map((p, i) => `${x(i).toFixed(2)},${y(p[key] ?? 0).toFixed(2)}`).join(' ');
  const area = `0,100 ${poly('B')} 100,100`;
  const lastW = agg.weekly.thisWeek;
  const meas = [];
  const B = agg.weekly.B;
  if (B.n) {
    meas.push({ w: agg.weekly.lastWeek, v: (B.activeLast / B.n) * 100 });
    meas.push({ w: lastW, v: (B.active / B.n) * 100 });
  }
  const step = (100 - yMin) / 4;
  const grid = [0, 1, 2, 3, 4].map((i) => Math.round(yMin + i * step));
  return `
  <div class="ma-legend">
    <span><i class="ma-sw ma-sw--line" style="background:#f4f4f5"></i>Joueurs de la semaine 1, tous niveaux (échantillon de ${n0(agg.cohorts.B)})</span>
    <span><i class="ma-sw ma-sw--dash"></i>Joueurs à 3000 et plus aujourd’hui (${n0(agg.cohorts.A)})</span>
    <span><i class="ma-sw ma-sw--hollow"></i>Ont vraiment joué cette semaine-là</span>
  </div>
  <div class="ma-line" role="img" aria-label="Part des joueurs de la semaine 1 qui jouent encore, semaine par semaine">
    <div class="ma-line__y">${grid.map((g) => `<span style="top:${y(g)}%">${g}\u00a0%</span>`).join('')}</div>
    <div class="ma-line__plot">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        ${grid.slice(1).map((g) => `<line x1="0" x2="100" y1="${y(g)}" y2="${y(g)}" stroke="#1a1a1e" stroke-width="1" vector-effect="non-scaling-stroke"/>`).join('')}
        <polygon points="${area}" fill="#f4f4f5" fill-opacity="0.04"/>
        <polyline points="${poly('A')}" fill="none" stroke="#71717a" stroke-width="1.5" stroke-dasharray="5 4" vector-effect="non-scaling-stroke"/>
        <polyline points="${poly('B')}" fill="none" stroke="#f4f4f5" stroke-width="2" vector-effect="non-scaling-stroke"/>
      </svg>
      ${pts.map((p, i) => `<i class="ma-pt" style="left:${x(i)}%;top:${y(p.B)}%" title="Semaine ${p.week} : ${p1(p.B)}"></i><span class="ma-pt__lbl${i % 2 && i !== W - 1 ? ' is-odd' : ''}" style="left:${x(i)}%;top:${y(p.B)}%">${p1(p.B)}</span>`).join('')}
      ${pts.map((p, i) => `<i class="ma-pt ma-pt--a" style="left:${x(i)}%;top:${y(p.A)}%" title="Semaine ${p.week}, joueurs à 3000+ : ${p1(p.A)}"></i>`).join('')}
      ${meas.map((m) => `<i class="ma-pt ma-pt--m" style="left:${x(m.w - 1)}%;top:${y(m.v)}%" title="Semaine ${m.w} : ${p1(m.v)} ont joué au moins une clé"></i>`).join('')}
    </div>
    <div class="ma-line__x">${pts.map((p, i) => `<span${p.week === lastW ? ' class="is-now"' : ''} style="left:${x(i)}%">${p.week}</span>`).join('')}</div>
    <div class="ma-xcap">Semaine de la saison, début le ${e(dLong(agg.season.startEu))}. La semaine ${lastW} (orange) est en cours.</div>
  </div>`;
}

function hbars(rows, max) {
  return `<div class="ma-hbars">${rows.map((r) => `
    <div class="ma-hrow"><span class="ma-hrow__l">${e(r.label)}</span><div class="ma-hrow__bars">
      <span class="ma-hbar"><i style="width:${((r.b || 0) / max) * 100}%"></i><em>${p1(r.b)}</em></span>
      <span class="ma-hbar ma-hbar--a"><i style="width:${((r.a || 0) / max) * 100}%"></i><em>${p1(r.a)}</em></span>
    </div></div>`).join('')}</div>`;
}

function columns(series, labels, { yMax, yFmt = n0, skipEvery = 1, titleFor }) {
  const ticks = [0, 0.5, 1].map((f) => f * yMax);
  const nCols = labels.length;
  return `<div class="ma-cols">
    <div class="ma-cols__y">${ticks.map((t) => `<span style="top:${100 - (t / yMax) * 100}%">${yFmt(t)}</span>`).join('')}</div>
    <div class="ma-cols__plot">${labels.map((_, i) => `<div class="ma-col" title="${e(titleFor(i))}">${series.map((s) => `<i class="${s.cls || ''}" style="height:${Math.max(0, (s.values[i] || 0) / yMax) * 100}%${s.color ? `;background:${s.color}` : ''}"></i>`).join('')}</div>`).join('')}</div>
    <div class="ma-cols__x">${labels.map((l, i) => `<span${i % skipEvery ? ' class="is-skip"' : ''}>${e(l)}</span>`).join('')}</div>
  </div>`;
}

function niceMax(v) {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  for (const m of [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}

function playerLink(p) {
  let href = '/';
  try { href = playerPagePath(p.name, p.realm); } catch { href = '/'; }
  return `<a href="${e(href)}" style="color:${e(p.color)}" title="${e(p.realm)}">${e(p.name)}</a>`;
}

/* ---------- page ---------- */
function renderBody(agg) {
  const wk = agg.weekly;
  const A = wk.A, B = wk.B;
  const top = agg.topKeys[0];
  const topDg = top ? (DUNGEON_BY_ABBR[top.dungeon]?.name || top.dungeon) : '';
  const weekEndIso = agg.season.weekEnd;

  // tuiles
  const tiles = [
    tile('Joueurs actifs cette semaine', n0(A.active), `sur ${n0(A.n)} joueurs à 3000+. Semaine ${wk.lastWeek} : <b>${n0(A.activeLast)}</b>`),
    tile('Joueurs de la semaine 1 encore là', p1(B.n ? (B.active / B.n) * 100 : null), `ont joué une clé cette semaine (${n0(B.active)} sur ${n0(B.n)}, tous niveaux)`),
    tile('Clés jouées cette semaine', n0(wk.runsThisWeek), `par ces joueurs, au moins. Semaine ${wk.lastWeek} : <b>${n0(wk.runsLastWeek)}</b> (${diffPct(wk.runsThisWeek, wk.runsLastWeek)})`),
    tile('Plus haute clé timée', top ? `+${top.level} <span class="ma-dim" style="font-size:15px;font-weight:600">${e(top.dungeon)}</span>` : '…', top ? `${e(topDg)} : ${top.players.slice(0, 3).map(playerLink).join(', ')}${top.players.length > 3 ? '…' : ''}` : 'Aucune cette semaine')
  ].join('');

  // dernière clé
  const lr = agg.lastRun.B.map((b, i) => ({ label: b.label, b: b.pct, a: agg.lastRun.A[i].pct }));
  const lrMax = niceMax(Math.max(...lr.map((r) => Math.max(r.b || 0, r.a || 0))));

  // scores 27/08 vs aujourd'hui
  const sc = agg.scoreCompare;
  const binsFrom = sc.now.hist.map((h) => h.from);
  let firstBin = binsFrom.findIndex((_, i) => sc.now.hist[i].n || sc.before.hist[i].n);
  if (firstBin < 0) firstBin = 0;
  const lastBin = sc.now.hist.length - 1 - [...sc.now.hist].reverse().findIndex((h, j) => h.n || sc.before.hist[sc.now.hist.length - 1 - j].n);
  const idx = binsFrom.map((_, i) => i).filter((i) => i >= firstBin && i <= lastBin);
  const toPct = (h) => idx.map((i) => (h[i].n / (sc.n || 1)) * 100);
  const scBefore = toPct(sc.before.hist), scNow = toPct(sc.now.hist);
  const scMax = niceMax(Math.max(...scBefore, ...scNow));
  const scLabels = idx.map((i) => (binsFrom[i] >= 1000 ? `${binsFrom[i] / 1000}k` : String(binsFrom[i])).replace('.', ','));

  // niveaux de clé cette semaine
  const lv = agg.levelsThisWeek;
  const lvKeys = Object.keys(lv).map(Number).sort((a, b) => a - b);
  const lvFrom = lvKeys[0] || 2, lvTo = lvKeys[lvKeys.length - 1] || 2;
  const lvRange = []; for (let l = lvFrom; l <= lvTo; l++) lvRange.push(l);
  const lvVals = lvRange.map((l) => lv[l] || 0);
  const lvMax = niceMax(Math.max(...lvVals));
  let lvMedian = null; { const tot = lvVals.reduce((a, b) => a + b, 0); let acc = 0; for (let i = 0; i < lvRange.length; i++) { acc += lvVals[i]; if (acc >= tot / 2) { lvMedian = lvRange[i]; break; } } }
  const kc = agg.keyCompare;

  // donjons
  const dMax = Math.max(...agg.dungeonsThisWeek.map((d) => d.runs), 1);

  // meilleurs runs par semaine
  const bb = agg.bestByWeek;
  const bbMax = niceMax(Math.max(...bb.map((b) => b.pct || 0)));

  // spés
  const specMax = Math.max(...agg.specs.map((s) => Math.max(s.pct || 0, s.pctBefore || 0)), 1);
  const specRow = (s) => {
    const d = (s.pct || 0) - (s.pctBefore || 0);
    const ds = `${d > 0 ? '+' : d < 0 ? '−' : ''}${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 }).format(Math.abs(d))}`;
    return `<div class="ma-spec" title="${e(s.label)} : ${n0(s.n)} joueurs, ${p1(s.pct)} (27/08 : ${p1(s.pctBefore)})">
      <span class="ma-spec__l" style="color:${e(s.color)}">${e(s.label)}</span>
      <span class="ma-spec__bar"><i style="width:${(s.pct / specMax) * 100}%;background:${e(s.color)}"></i><b style="left:${(s.pctBefore / specMax) * 100}%"></b></span>
      <span class="ma-spec__v"><span class="ma-up">${p1(s.pct)}</span> <span class="ma-was">(${ds})</span></span>
    </div>`;
  };
  const specsTop = agg.specs.slice(0, 12), specsRest = agg.specs.slice(12);

  // instantanés
  const snapRows = agg.snapshots.map((s) => `<tr><td>${e(dLong(s.day + 'T12:00:00Z'))}</td><td class="ma-dim">${s.week}</td><td class="r">${n0(s.tracked)}</td>${[2500, 3000, 3500, 4000].map((t) => `<td class="r${t === 2500 ? ' ma-hide-sm' : ''}${s.th[t] == null ? ' ma-dim' : ''}">${s.th[t] == null ? 'non suivi' : n0(s.th[t])}</td>`).join('')}</tr>`).join('');

  return `
  <p class="ma-note" role="note"><span>Aperçu non public. Lien privé, non indexé, absent des menus.</span></p>
  <div class="guez-page-head"><div class="guez-page-head__main">
    <h1>Activité FR en Mythique+</h1>
    <p class="ma-lede">Saison 2 de Midnight, semaine ${agg.season.week}. La saison a commencé le ${e(dLong(agg.season.startEu))}, la semaine se termine au reset du ${e(dLong(weekEndIso))}. Données Raider.io relevées le ${localTimeTag(agg.collectedAt)}.</p>
  </div></div>

  <section class="ma-tiles" aria-label="Chiffres clés">${tiles}</section>

  <section class="ma-panel" aria-labelledby="ma-ret">
    <header><h2 id="ma-ret">Qui joue encore depuis le début de la saison ?</h2><p>Part des joueurs qui ont joué une clé cette semaine-là ou plus tard</p></header>
    <div class="ma-body">${retentionChart(agg)}</div>
    <div class="ma-foot">Cette semaine, <b>${p1(B.n ? (B.active / B.n) * 100 : null)}</b> des joueurs de la semaine 1 ont joué au moins une clé. Chez les joueurs à 3000 et plus : <b>${p1(A.n ? (A.active / A.n) * 100 : null)}</b>.</div>
  </section>

  <div class="ma-grid">
    <section class="ma-panel" aria-labelledby="ma-last">
      <header><h2 id="ma-last">Dernière clé jouée</h2><p>Il y a combien de temps</p></header>
      <div class="ma-body">
        <div class="ma-legend"><span><i class="ma-sw" style="background:#f4f4f5"></i>Joueurs de la semaine 1</span><span><i class="ma-sw" style="background:#52525b"></i>Joueurs à 3000+</span></div>
        ${hbars(lr, lrMax)}
      </div>
    </section>

    <section class="ma-panel" aria-labelledby="ma-score">
      <header><h2 id="ma-score">Score Raider.io : 27 août et aujourd’hui</h2><p>Mêmes ${n0(sc.n)} joueurs</p></header>
      <div class="ma-body">
        <div class="ma-legend"><span><i class="ma-sw" style="background:#52525b"></i>27 août (semaine 2)</span><span><i class="ma-sw" style="background:#f4f4f5"></i>Aujourd’hui</span></div>
        ${columns([{ cls: 'is-before', values: scBefore }, { values: scNow }], scLabels, { yMax: scMax, yFmt: (v) => `${Math.round(v)}\u00a0%`, skipEvery: 2, titleFor: (i) => `${binsFrom[idx[i]]} à ${binsFrom[idx[i]] + 249} : ${p1(scBefore[i])} le 27/08, ${p1(scNow[i])} aujourd’hui` })}
      </div>
      <div class="ma-pair">
        <div><span>Score médian</span><b>${n0(sc.before.median)}</b> <span class="ma-arrow" style="display:inline" aria-label="puis">→</span> <b>${n0(sc.now.median)}</b></div>
        <div><span>À 3000 ou plus</span><b>${n0(sc.above3000.before)}</b> <span class="ma-arrow" style="display:inline" aria-label="puis">→</span> <b>${n0(sc.above3000.now)}</b></div>
        <div><span>Ont progressé depuis</span><b>${p1(sc.n ? (sc.gained / sc.n) * 100 : null)}</b></div>
      </div>
    </section>
  </div>

  <div class="ma-grid">
    <section class="ma-panel" aria-labelledby="ma-lvl">
      <header><h2 id="ma-lvl">Niveaux de clé joués cette semaine</h2><p>Joueurs à 3000+, ${n0(wk.runsThisWeek)} clés</p></header>
      <div class="ma-body">
        ${columns([{ cls: '', values: lvVals }], lvRange.map((l) => `+${l}`), { yMax: lvMax, skipEvery: lvRange.length > 16 ? 2 : 1, titleFor: (i) => `+${lvRange[i]} : ${n0(lvVals[i])} clés` })}
      </div>
      <div class="ma-pair">
        <div><span>Clé médiane cette semaine</span><b>+${n0(lvMedian)}</b></div>
        <div><span>Plus haute de leurs 5 dernières clés, 27 août → aujourd’hui (${n0(sc.n)} joueurs de la semaine 1)</span><b>+${n0(kc.before.median)}</b> <span class="ma-arrow" style="display:inline" aria-label="puis">→</span> <b>+${n0(kc.now.median)}</b></div>
        <div><span>Timées cette semaine</span><b>${p1(agg.dungeonsThisWeek.reduce((s, d) => s + d.runs * (d.timedPct || 0), 0) / (wk.runsThisWeek || 1))}</b></div>
      </div>
    </section>

    <section class="ma-panel" aria-labelledby="ma-dg">
      <header><h2 id="ma-dg">Donjons cette semaine</h2><p>Joueurs à 3000+</p></header>
      <div class="ma-scroll"><table class="ma-table ma-dgtable">
        <thead><tr><th>Donjon</th><th>Clés</th><th class="r">Médiane</th><th class="r ma-hide-sm">Max</th><th class="r">Timées</th></tr></thead>
        <tbody>${agg.dungeonsThisWeek.map((d) => { const m = DUNGEON_BY_ABBR[d.abbr] || { name: d.abbr }; return `<tr>
          <td><span class="ma-dg">${m.icon ? `<img src="${e(m.icon)}" alt="" width="22" height="22" decoding="async">` : ''}<span>${e(m.name)}</span></span></td>
          <td><span class="ma-meter"><i style="--w:${(d.runs / dMax).toFixed(3)}"></i><span class="ma-num">${n0(d.runs)}</span></span></td>
          <td class="r">+${n0(d.medianLevel)}</td><td class="r ma-hide-sm">+${n0(d.maxLevel)}</td><td class="r">${p1(d.timedPct)}</td></tr>`; }).join('')}</tbody>
      </table></div>
    </section>
  </div>

  <section class="ma-panel" aria-labelledby="ma-top">
    <header><h2 id="ma-top">Plus hautes clés timées de la semaine</h2><p>Joueurs FR du classement présents dans le groupe</p></header>
    <div class="ma-keys">${agg.topKeys.length ? agg.topKeys.map((k) => { const m = DUNGEON_BY_ABBR[k.dungeon] || { name: k.dungeon }; return `<div class="ma-key">
      <span class="ma-key__lvl">+${k.level}${k.upgrades > 1 ? `<small>+${k.upgrades} paliers</small>` : ''}</span>
      <span class="ma-key__dg">${e(m.name)}<span>${localTimeTag(k.t, { format: 'date' })}</span></span>
      <span class="ma-key__who">${k.players.map(playerLink).join('')}</span></div>`; }).join('') : '<p class="ma-body ma-dim">Aucune clé timée relevée cette semaine.</p>'}</div>
  </section>

  <section class="ma-panel" aria-labelledby="ma-spec">
    <header><h2 id="ma-spec">Classes et spés</h2><p>${n0(agg.leaderboard.n)} joueurs à 3000+ du classement. Trait gris : part au 27 août</p></header>
    <div class="ma-body">
      <div class="ma-stack" role="img" aria-label="Répartition par classe">${agg.classes.map((c) => `<i style="width:${c.pct}%;background:${e(c.color)}" title="${e(c.label)} : ${p1(c.pct)}"></i>`).join('')}</div>
      <div class="ma-stack-legend">${agg.classes.map((c) => `<span><span style="color:${e(c.color)}">${e(c.label)}</span><em>${p1(c.pct)}</em></span>`).join('')}</div>
    </div>
    <div class="ma-body" style="border-top:1px solid #1a1a1e">
      <div class="ma-specs">${specsTop.map(specRow).join('')}</div>
      ${specsRest.length ? `<details class="ma-more"><summary>Voir les ${specsRest.length} autres spés</summary><div class="ma-specs">${specsRest.map(specRow).join('')}</div></details>` : ''}
    </div>
    <div class="ma-foot">Entre parenthèses : écart en points avec le 27 août (les ${n0(agg.leaderboard.n)} meilleurs scores FR de ce jour-là).</div>
  </section>

  <div class="ma-grid">
    <section class="ma-panel" aria-labelledby="ma-best">
      <header><h2 id="ma-best">Quand les meilleurs runs actuels ont été faits</h2><p>Joueurs à 3000+, un run par donjon</p></header>
      <div class="ma-body">
        ${columns([{ cls: '', values: bb.map((b) => b.pct || 0), color: '#a1a1aa' }], bb.map((b) => String(b.week)), { yMax: bbMax, yFmt: (v) => `${Math.round(v)}\u00a0%`, titleFor: (i) => `Semaine ${bb[i].week} : ${p1(bb[i].pct)} des meilleurs runs (${n0(bb[i].n)})` })}
      </div>
      <div class="ma-foot">Une semaine haute veut dire que beaucoup de joueurs y ont battu leur record sur un donjon. La semaine ${agg.season.week} est en cours.</div>
    </section>

    <section class="ma-panel" aria-labelledby="ma-snap">
      <header><h2 id="ma-snap">Le classement guez.io au fil de la saison</h2><p>Joueurs FR suivis par le site</p></header>
      <div class="ma-scroll"><table class="ma-table">
        <thead><tr><th>Relevé</th><th>Sem.</th><th class="r">Suivis</th><th class="r ma-hide-sm">2500+</th><th class="r">3000+</th><th class="r">3500+</th><th class="r">4000+</th></tr></thead>
        <tbody>${snapRows}</tbody>
      </table></div>
      <div class="ma-foot">Depuis septembre, le classement ne garde que les joueurs à 3000 et plus. Un relevé est maintenant gardé chaque jour.</div>
    </section>
  </div>

  <details class="ma-method">
    <summary>Méthode et limites</summary>
    <ul>
      <li><b>Joueurs à 3000+</b> : les ${n0(agg.cohorts.A)} joueurs du classement ALL SPECS de guez.io (royaumes FR). Le site ne voit que les joueurs qu’il a découverts, ce n’est pas un recensement complet.</li>
      <li><b>Joueurs de la semaine 1</b> : ${n0(agg.cohorts.B)} joueurs tirés au hasard parmi les ${n0(agg.cohorts.aug27Total)} qui avaient un score le 27 août (relevé du classement de ce jour-là, tous niveaux). Marge d’erreur d’environ 3 points.</li>
      <li><b>Courbe</b> : un joueur compte pour une semaine si sa dernière clé (10 derniers runs Raider.io) date de cette semaine ou d’après. Les carrés orange sont mesurés directement : au moins une clé dans la semaine (champ hebdomadaire Raider.io).</li>
      <li><b>Clés de la semaine</b> : Raider.io donne au plus les 10 plus hautes clés d’un joueur par semaine. ${n0(wk.capped.thisWeek)} joueurs atteignent cette limite cette semaine, le nombre réel de clés est donc plus élevé. Les clés sont comptées une fois même si plusieurs joueurs FR étaient dans le groupe.</li>
      <li><b>Spés</b> : la spé retenue est celle du classement (meilleur score du joueur). Le 27 août, la comparaison prend le même nombre de joueurs, par meilleur score.</li>
      <li>Pas d’historique semaine par semaine avant aujourd’hui : seuls 5 relevés du classement existaient (20, 21 et 27 août, 13 et 20 octobre). Un relevé quotidien et une collecte Raider.io hebdomadaire démarrent maintenant.</li>
      <li>Collecte : ${n0((agg.cohorts.A || 0) + (agg.cohorts.B || 0))} profils Raider.io, ${n0(agg.cohorts.missing)} introuvables (renommés ou transférés). Calcul le ${localTimeTag(agg.generatedAt)}.</li>
    </ul>
  </details>`;
}

function renderPage({ user, csrf, csrfToken, cspNonce, body }) {
  return `<!doctype html>
<html lang="fr" class="dark" style="color-scheme:dark">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="robots" content="noindex, nofollow">
  <meta name="referrer" content="no-referrer">
  <meta name="theme-color" content="#0e0e10">
  ${FAVICON_LINK}
  <title>Activité FR en Mythique+ (aperçu) guez.io</title>
  <style>${AUTH_LINK_CSS}${SITE_LOGO_CSS}${SITE_FOOTER_CSS}${user ? ACTIVITY_NOTIFICATIONS_CSS : ''}${CSS}</style>
  ${renderSitePageHead(user)}
  ${renderClientAuthScript(user, csrfToken, cspNonce)}
  <link rel="stylesheet" href="/assets/tailwind.css?v=20261007accent">
</head>
<body class="text-white">
  <div class="${SITE_PAGE_SHELL} pt-6 pb-12">
    ${renderSiteHeader(user, 'mplus-activity-preview', { csrfInput: csrf })}
    <main class="ma" id="main">${body}</main>
  </div>
  ${renderSiteFooterWrapped(user)}
  ${LOCAL_DATETIME_SCRIPT}
</body></html>`;
}

function registerMplusActivityPreviewRoutes(app, { db, getSessionUser }) {
  function send(req, res) {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    const csrfToken = issueCsrfToken(req, res);
    let user = null;
    try { const su = getSessionUser(req); user = su && su.id ? db.getUserById(su.id) || null : null; } catch { user = null; }
    const agg = loadAggregate();
    if (!agg) return res.status(503).type('text').send('Aperçu indisponible : agrégats absents.');
    try {
      const body = renderBody(agg);
      res.type('html').send(renderPage({ user, csrf: csrfField(csrfToken), csrfToken, cspNonce: res.locals.cspNonce, body }));
    } catch (err) {
      console.error('[mplus-activity-preview]', err && err.message);
      res.status(500).type('text').send('Aperçu indisponible.');
    }
  }
  const notFound = (res) => { res.setHeader('X-Robots-Tag', 'noindex, nofollow'); return res.status(404).send('Not found'); };
  app.get(['/stats/activite-mplus', '/stats/activite-mplus/'], (req, res) => {
    let su = null;
    try { su = getSessionUser(req); } catch { su = null; }
    if (!su || !isAdminUser(su)) return notFound(res);
    return send(req, res);
  });
  app.get('/stats/activite-mplus/:token', (req, res) => {
    if (!tokenMatches(String(req.params.token || ''))) return notFound(res);
    return send(req, res);
  });
}

module.exports = { registerMplusActivityPreviewRoutes, renderBody, loadAggregate };
