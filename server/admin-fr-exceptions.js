/**
 * Admin UI: FR exceptions (EN/EU realms treated as FR on leaderboards).
 */

const { escapeHtml } = require('./nav');
const {
  loadFrRegionExceptionsStore,
  MAX_ENTRIES
} = require('../lib/fr-region-exceptions');
const REGIONS = require('../config/regions');
const { SEASON } = require('../config/seasons');
const boardsMod = require('../config/boards');

const FR_EXCEPTIONS_ADMIN_CSS = `
  .admin-frx-lead { color: #a1a1aa; font-size: 0.875rem; line-height: 1.55; max-width: 46rem; margin: 0 0 1.25rem; }
  .admin-frx-form { display: flex; flex-wrap: wrap; gap: 0.45rem; align-items: center; margin: 0 0 1.25rem; }
  .admin-frx-form input, .admin-frx-form select {
    background: #09090b; border: 1px solid #3f3f46; color: #e4e4e7;
    padding: 0.45rem 0.6rem; font-size: 0.8125rem; min-width: 0;
  }
  .admin-frx-form input:focus, .admin-frx-form select:focus { outline: none; border-color: var(--guez-accent); }
  .admin-frx-form input[name="name"], .admin-frx-form input[name="realm"] { flex: 1 1 7rem; }
  .admin-frx-form input[name="note"] { flex: 2 1 10rem; }
  .admin-frx-form select[name="board"] { flex: 1 1 10rem; max-width: 16rem; }
  .admin-frx-table { width: 100%; font-size: 0.8125rem; }
  .admin-frx-table th {
    font-size: 0.65rem; text-transform: uppercase; letter-spacing: 0.06em;
    color: #a1a1aa; font-weight: 650; text-align: left; padding: 0.45rem 0.5rem;
    border-bottom: 1px solid #27272a;
  }
  .admin-frx-table td { padding: 0.55rem 0.5rem; border-bottom: 1px solid #18181b; vertical-align: top; }
  .admin-frx-table tr:last-child td { border-bottom: 0; }
  .admin-frx-key { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.7rem; color: #71717a; }
  .admin-frx-badge {
    display: inline-flex; font-size: 0.65rem; font-weight: 700; letter-spacing: 0.04em;
    padding: 0.12rem 0.4rem; border: 1px solid #3f3f46; color: #d4d4d8;
  }
  .admin-frx-badge--static { border-color: rgba(161,161,170,0.5); color: #a1a1aa; }
  .admin-frx-badge--dynamic { border-color: rgba(52,211,153,0.45); color: #6ee7b7; }
  .admin-frx-hint { font-size: 0.75rem; color: #71717a; margin-top: 0.75rem; }
`;

function boardOptionsHtml() {
  const boards = typeof boardsMod.getBoardsForSeason === 'function'
    ? boardsMod.getBoardsForSeason(SEASON)
    : boardsMod;
  const list = Array.isArray(boards) ? boards : [];
  const opts = ['<option value="">Board (optionnel — seed updater)</option>'];
  for (const b of list) {
    if (!b?.id) continue;
    const label = b.label || b.name || b.id;
    opts.push(`<option value="${escapeHtml(b.id)}">${escapeHtml(label)}</option>`);
  }
  return opts.join('');
}

function renderStaticRows() {
  const keys = REGIONS.fr?.exceptions || [];
  if (!keys.length) return '';
  return keys.map((key) => `
    <tr>
      <td><span class="admin-frx-key">${escapeHtml(key)}</span></td>
      <td><span class="admin-frx-badge admin-frx-badge--static">config</span></td>
      <td class="text-zinc-500">—</td>
      <td class="text-zinc-600 text-xs">regions.js (code)</td>
      <td></td>
    </tr>`).join('');
}

function renderDynamicRows(entries, csrf) {
  if (!entries.length) {
    return `<tr><td colspan="5" class="text-zinc-500">Aucune exception admin pour l’instant.</td></tr>`;
  }
  return entries.map((e) => {
    const boards = (e.boards || []).join(', ') || '—';
    const meta = [e.note, e.addedBy ? `par ${e.addedBy}` : null].filter(Boolean).join(' · ') || '—';
    return `<tr>
      <td>
        <div class="font-medium text-zinc-200">${escapeHtml(e.name)} <span class="text-zinc-500">·</span> ${escapeHtml(e.realm)}</div>
        <div class="admin-frx-key">${escapeHtml(e.key)}</div>
      </td>
      <td><span class="admin-frx-badge admin-frx-badge--dynamic">admin</span></td>
      <td class="text-zinc-400">${escapeHtml(boards)}</td>
      <td class="text-zinc-500 text-xs">${escapeHtml(meta)}</td>
      <td>
        <form method="post" action="/admin/fr-exceptions/remove" data-confirm="Retirer ${escapeHtml(e.name)}-${escapeHtml(e.realm)} ?">
          ${csrf}
          <input type="hidden" name="key" value="${escapeHtml(e.key)}">
          <button type="submit" class="admin-wh-btn admin-wh-btn--danger">Retirer</button>
        </form>
      </td>
    </tr>`;
  }).join('');
}

function renderAdminFrExceptionsBody({ csrf }) {
  const store = loadFrRegionExceptionsStore();
  const staticCount = (REGIONS.fr?.exceptions || []).length;
  return `
    <p class="admin-frx-lead">
      Ajoute un perso sur un serveur <strong>non-FR</strong> (EN, DE…) pour qu’il soit traité comme FR
      sur les leaderboards et par l’updater. Les entrées <span class="admin-frx-badge admin-frx-badge--static">config</span>
      viennent du code ; celles <span class="admin-frx-badge admin-frx-badge--dynamic">admin</span> sont éditables ici
      (${store.entries.length}/${MAX_ENTRIES} admin · ${staticCount} config).
      Après ajout, le badge FR s’applique tout de suite ; le classement score nécessite le prochain
      <code class="text-zinc-400">update-leaderboard</code> (horaire).
    </p>
    <form method="post" action="/admin/fr-exceptions" class="admin-frx-form" autocomplete="off">
      ${csrf}
      <input type="text" name="name" placeholder="Nom (ex. Yursh)" required maxlength="48">
      <input type="text" name="realm" placeholder="Royaume (ex. sylvanas)" required maxlength="64">
      <select name="board">${boardOptionsHtml()}</select>
      <input type="text" name="note" placeholder="Note (optionnel)" maxlength="120">
      <button type="submit" class="admin-wh-btn">Ajouter</button>
    </form>
    <div class="overflow-x-auto">
      <table class="admin-frx-table">
        <thead>
          <tr>
            <th>Joueur</th>
            <th>Source</th>
            <th>Boards seed</th>
            <th>Meta</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          ${renderStaticRows()}
          ${renderDynamicRows(store.entries, csrf)}
        </tbody>
      </table>
    </div>
    <p class="admin-frx-hint">
      Astuce : choisis un board pour forcer le seed updater (recommandé si le joueur n’apparaît pas
      dans les runs top). Sinon l’exception seule suffit pour le marqueur FR / filtres live.
    </p>
  `;
}

module.exports = {
  FR_EXCEPTIONS_ADMIN_CSS,
  renderAdminFrExceptionsBody
};
