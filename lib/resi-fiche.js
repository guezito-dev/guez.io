'use strict';
/**
 * 2026-10-22 — Style RESI / Push « Fiche technique » (proposition v5 tuile 7), en prod depuis le 22/10/2026.
 * Fiche clé/valeur en chasse fixe avec points de conduite : activité / résilient / objectif.
 * Rendu par défaut des cartes /lfg (connecté + démo invité) et de la carte profil /player et /demo.
 * Ancien rendu : opts.resiStyle = 'legacy' (/lfg), pageOpts.resiStyle = 'legacy' (/player),
 * LFG_DEMO_RESI_FICHE = false (démo invité /lfg).
 * Libellés FR/EN : deux <span> et la langue de <html> (posée par assets/i18n.js).
 */
const { parseActivityTypeIds, activityTypeLabel, activityTypeLabelKey } = require('./availability');

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const bi = (fr, en) => `<span class="rf-fr">${fr}</span><span class="rf-en">${en}</span>`;

const RESI_FICHE_CSS = `
.resi-fiche { margin: 0; display: grid; gap: 4px; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace; font-size: 11.5px; line-height: 1.35; font-variant-numeric: tabular-nums; }
.resi-fiche__row { display: flex; align-items: baseline; gap: 6px; min-width: 0; }
.resi-fiche__row::after { content: ""; order: 1; flex: 1 1 auto; min-width: 12px; border-bottom: 1px dotted #2e2e34; transform: translateY(-3px); }
.resi-fiche dt { order: 0; color: #71717a; white-space: nowrap; }
.resi-fiche dd { order: 2; margin: 0; color: #a1a1aa; text-align: right; white-space: nowrap; transition: color .12s; }
.resi-fiche dd.is-act { color: #fafafa; font-weight: 600; text-transform: lowercase; white-space: normal; }
.resi-fiche dd.is-resi { color: #34d399; font-weight: 700; }
.resi-fiche dd.is-none { color: #52525b; }
.resi-fiche dd abbr { text-decoration: none; cursor: default; }
.resi-fiche dd .rf-sep { color: #3f3f46; padding: 0 1px; }
.resi-fiche__row:hover dd, .resi-fiche dd abbr:hover { color: #ff8000; }
html:lang(fr) .resi-fiche .rf-en, html:not(:lang(fr)) .resi-fiche .rf-fr { display: none; }
.avail-player-card__fiche { grid-column: 1 / -1; margin-top: 0.75rem; padding-top: 0.65rem; border-top: 1px solid #1a1a1e; min-width: 0; }
.player-hero-score-desktop > .player-resi-fiche { grid-column: 1 / -1; width: 100%; margin-top: 0.85rem; }
.player-resi-fiche .resi-fiche { font-size: 12px; gap: 5px; }
`;

function activityText(activityType) {
  const ids = parseActivityTypeIds(activityType);
  return ids.map((id) => {
    const key = activityTypeLabelKey(id);
    const label = activityTypeLabel(id) || id;
    return `<span${key ? ` data-i18n="${esc(key)}"` : ''}>${esc(label)}</span>`;
  }).join('<span class="rf-sep">, </span>');
}

/**
 * @param {{ resilienceLevel?: number, missing?: Array<{abbr:string,dungeonName:string,targetLevel:number}>, activityType?: string|null, showActivity?: boolean, showNext?: boolean }} o
 * showNext=false : pas de ligne objectif (démo invité /lfg sans liste de donjons manquants).
 */
function renderResiFiche({ resilienceLevel = 0, missing = [], activityType = null, showActivity = true, showNext = true } = {}) {
  const level = Number(resilienceLevel) || 0;
  const rows = [];
  const act = showActivity ? activityText(activityType) : '';
  if (act) rows.push(`<div class="resi-fiche__row"><dt>${bi('activité', 'activity')}</dt><dd class="is-act">${act}</dd></div>`);
  if (level > 0) {
    rows.push(`<div class="resi-fiche__row" title="${esc(`Resilient ${level}: every dungeon timed at +${level} or higher`)}"><dt>${bi('résilient', 'resilient')}</dt><dd class="is-resi">${level}</dd></div>`);
    const list = Array.isArray(missing) ? missing : [];
    const target = list[0]?.targetLevel || level + 1;
    const value = list.length
      ? `${target}<span class="rf-sep"> · </span>${list.map((d) => `<abbr title="${esc(`${d.dungeonName} +${d.targetLevel || target}`)}">${esc(d.abbr)}</abbr>`).join(' ')}`
      : `${target}`;
    if (showNext) rows.push(`<div class="resi-fiche__row"><dt>${bi('objectif', 'next')}</dt><dd>${value}</dd></div>`);
  } else {
    rows.push(`<div class="resi-fiche__row" title="Every season dungeon must be timed once to get a resilient level"><dt>${bi('résilient', 'resilient')}</dt><dd class="is-none">—</dd></div>`);
  }
  return `<dl class="resi-fiche">${rows.join('')}</dl>`;
}

module.exports = { RESI_FICHE_CSS, renderResiFiche };
