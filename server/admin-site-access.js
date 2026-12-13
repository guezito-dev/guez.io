/**
 * Admin UI: VIP / FDP lists + feature audience inventory.
 */

const { escapeHtml } = require('./nav');
const {
  AUDIENCE_LABELS,
  groupedCatalog,
  loadStore
} = require('../lib/site-access');

const ACCESS_ADMIN_CSS = `
  .admin-access-lead { color: #a1a1aa; font-size: 0.875rem; line-height: 1.55; max-width: 46rem; margin: 0 0 1.25rem; }
  .admin-access-grid { display: grid; gap: 1rem; }
  @media (min-width: 900px) {
    .admin-access-grid { grid-template-columns: 1fr 1fr; }
  }
  .admin-spot-row {
    display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
    gap: 0.5rem 0.75rem; padding: 0.65rem 0; border-bottom: 1px solid #27272a;
  }
  .admin-spot-row:last-of-type { border-bottom: 0; }
  .admin-spot-meta { min-width: 0; }
  .admin-spot-handle { font-weight: 650; color: #f4f4f5; }
  .admin-spot-handle a { color: #c4b5fd; text-decoration: none; }
  .admin-spot-handle a:hover { color: #ddd6fe; }
  .admin-spot-char { display: block; font-size: 0.75rem; color: #71717a; margin-top: 0.1rem; }
  .admin-spot-form { display: flex; flex-wrap: wrap; gap: 0.4rem; align-items: center; margin-top: 0.75rem; }
  .admin-spot-form input {
    background: #09090b; border: 1px solid #3f3f46; color: #e4e4e7;
    padding: 0.45rem 0.6rem; font-size: 0.8125rem; min-width: 0;
  }
  .admin-spot-form input:focus { outline: none; border-color: var(--guez-accent); }
  .admin-spot-form input[name="handle"] { flex: 1 1 8rem; }
  .admin-spot-form input[name="name"],
  .admin-spot-form input[name="realm"] { flex: 1 1 6rem; }
  .admin-access-table { width: 100%; font-size: 0.8125rem; }
  .admin-access-table th {
    font-size: 0.65rem; text-transform: uppercase; letter-spacing: 0.06em;
    color: #a1a1aa; font-weight: 650; text-align: left; padding: 0.45rem 0.5rem;
    border-bottom: 1px solid #27272a;
  }
  .admin-access-table td { padding: 0.55rem 0.5rem; border-bottom: 1px solid #18181b; vertical-align: top; }
  .admin-access-table tr:last-child td { border-bottom: 0; }
  .admin-access-path { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.7rem; color: #71717a; }
  .admin-access-note { display: block; color: #71717a; font-size: 0.75rem; margin-top: 0.2rem; }
  .admin-access-badge {
    display: inline-flex; align-items: center; font-size: 0.65rem; font-weight: 700;
    letter-spacing: 0.04em; padding: 0.12rem 0.4rem; border: 1px solid #3f3f46; color: #d4d4d8;
  }
  .admin-access-badge--public { border-color: rgba(52, 211, 153, 0.45); color: #6ee7b7; }
  .admin-access-badge--guest { border-color: rgba(251, 191, 36, 0.45); color: #fbbf24; }
  .admin-access-badge--logged_in { border-color: rgba(96, 165, 250, 0.45); color: #93c5fd; }
  .admin-access-badge--guezio { border-color: rgba(192, 132, 252, 0.5); color: #d8b4fe; }
  .admin-access-badge--admin { border-color: rgba(251, 191, 36, 0.7); color: #fcd34d; }
  .admin-access-select {
    background: #09090b; border: 1px solid #3f3f46; color: #e4e4e7;
    padding: 0.35rem 0.45rem; font-size: 0.75rem; max-width: 11rem;
  }
  .admin-access-select:focus { outline: none; border-color: var(--guez-accent); }
  .admin-access-lock { font-size: 0.7rem; color: #52525b; }
  .admin-access-filters { display: flex; flex-wrap: wrap; gap: 0.35rem; margin: 0 0 0.75rem; }
  .admin-access-filter {
    background: #09090b; border: 1px solid #3f3f46; color: #a1a1aa;
    font-size: 0.7rem; padding: 0.28rem 0.55rem; cursor: pointer;
  }
  .admin-access-filter[aria-pressed="true"] { border-color: var(--guez-accent); color: var(--guez-accent); }
  .admin-access-save { margin-top: 0.85rem; }
`;

function audienceBadge(audience) {
  const label = AUDIENCE_LABELS[audience] || audience;
  return `<span class="admin-access-badge admin-access-badge--${escapeHtml(audience)}">${escapeHtml(label)}</span>`;
}

function renderSpotlightList(kind, rows, csrf) {
  const empty = kind === 'vip'
    ? 'Aucun VIP. Les cartes au-dessus du marquee disparaîtront.'
    : 'Aucun FDP. L’encadré rouge ne s’affichera plus.';
  if (!rows.length) {
    return `<p class="text-sm text-zinc-500">${empty}</p>`;
  }
  return rows.map((row) => {
    const twitch = `https://twitch.tv/${encodeURIComponent(row.handle)}`;
    const char = row.name
      ? `${escapeHtml(row.name)}${row.realm ? ` · ${escapeHtml(row.realm)}` : ''}`
      : 'Badge leaderboard via le handle Twitch seulement';
    return `<div class="admin-spot-row">
      <div class="admin-spot-meta">
        <span class="admin-spot-handle"><a href="${escapeHtml(twitch)}" target="_blank" rel="noopener">${escapeHtml(row.handle)}</a></span>
        <span class="admin-spot-char">${char}</span>
      </div>
      <form method="post" action="/admin/access/${kind}/remove" data-confirm="Retirer ${escapeHtml(row.handle)} ?">
        ${csrf}
        <input type="hidden" name="handle" value="${escapeHtml(row.handle)}">
        <button type="submit" class="admin-wh-btn admin-wh-btn--danger">Retirer</button>
      </form>
    </div>`;
  }).join('');
}

function renderSpotlightForm(kind, csrf) {
  const action = `/admin/access/${kind}`;
  const handlePh = kind === 'vip' ? 'handle' : 'handle';
  return `<form method="post" action="${action}" class="admin-spot-form">
    ${csrf}
    <input type="text" name="handle" required maxlength="40" placeholder="Handle Twitch (${handlePh})" autocomplete="off" spellcheck="false">
    <input type="text" name="name" maxlength="24" placeholder="Perso (optionnel)" autocomplete="off" spellcheck="false">
    <input type="text" name="realm" maxlength="40" placeholder="Royaume (optionnel)" autocomplete="off" spellcheck="false">
    <button type="submit" class="admin-wh-btn">Ajouter</button>
  </form>
  <p class="text-[11px] text-zinc-600 mt-2 mb-0">Tu peux coller twitch.tv/pseudo. Nom + royaume = badge sur le classement même si le Twitch n’est pas lié au perso.</p>`;
}

function renderFeatureGroups(csrf) {
  const groups = groupedCatalog();
  const filters = [
    { id: 'all', label: 'Tout' },
    { id: 'public', label: 'Tout le monde' },
    { id: 'guest', label: 'Non connectés' },
    { id: 'logged_in', label: 'Connectés' },
    { id: 'guezio', label: 'guezio' },
    { id: 'admin', label: 'Admin' },
    { id: 'editable', label: 'Modifiables' }
  ].map((f, i) => `
    <button type="button" class="admin-access-filter" data-access-filter="${escapeHtml(f.id)}" aria-pressed="${i === 0 ? 'true' : 'false'}">${escapeHtml(f.label)}</button>
  `).join('');

  const blocks = groups.map((g) => {
    const rows = g.items.map((item) => {
      const editable = !item.locked && Array.isArray(item.allowed) && item.allowed.length > 1;
      const select = editable
        ? `<select class="admin-access-select" name="feature_${escapeHtml(item.id)}" data-access-select>
            ${item.allowed.map((a) => `<option value="${escapeHtml(a)}"${a === item.current ? ' selected' : ''}>${escapeHtml(AUDIENCE_LABELS[a] || a)}</option>`).join('')}
          </select>`
        : `<span class="admin-access-lock">Verrouillé ${audienceBadge(item.current)}</span>`;
      return `<tr data-access-row data-access-group="${escapeHtml(g.id)}" data-access-editable="${editable ? '1' : '0'}">
        <td>
          <div class="font-medium text-zinc-100">${escapeHtml(item.title)}</div>
          <div class="admin-access-path">${escapeHtml(item.path)}</div>
          ${item.note ? `<span class="admin-access-note">${escapeHtml(item.note)}</span>` : ''}
        </td>
        <td class="whitespace-nowrap">${audienceBadge(item.current)}</td>
        <td>${select}</td>
      </tr>`;
    }).join('');
    return `<section class="mb-5" data-access-group-block="${escapeHtml(g.id)}">
      <h3 class="text-sm font-semibold text-zinc-200 mb-2">${escapeHtml(g.title)}</h3>
      <div class="overflow-x-auto">
        <table class="admin-access-table">
          <thead>
            <tr>
              <th>Surface</th>
              <th>Actuel</th>
              <th>Piloter</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    </section>`;
  }).join('');

  return `<div data-access-inventory>
    <div class="admin-access-filters" role="group" aria-label="Filtrer les accès">${filters}</div>
    <form method="post" action="/admin/access/features">
      ${csrf}
      ${blocks}
      <div class="admin-access-save">
        <button type="submit" class="admin-wh-btn">Enregistrer les audiences</button>
      </div>
    </form>
  </div>`;
}

function renderAdminSiteAccessBody({ csrf }) {
  const store = loadStore();
  const updated = store.updatedAt
    ? `Dernière sauvegarde ${escapeHtml(store.updatedAt)}${store.updatedBy ? ` · ${escapeHtml(store.updatedBy)}` : ''}`
    : 'Fichier pas encore créé. Les listes VIP / FDP sont vides par défaut.';

  return `
    <h1 class="admin-cc__title">Accès du site</h1>
    <p class="admin-access-lead">
      Ajoute ou retire les VIP et les FDP. En dessous, tu vois ce qui est public, réservé aux invités, aux comptes, à guezio ou à l’admin.
      Les lignes avec un menu se changent ici. Les lignes verrouillées restent dans le code (login, watchlist, /admin…).
    </p>
    <p class="text-[11px] text-zinc-600 mb-4">${updated}</p>
    <div class="admin-access-grid mb-6">
      <section class="admin-section" data-open="1">
        <div class="admin-section__head">
          <span class="admin-section__title text-lg font-semibold text-zinc-100">VIP Twitch</span>
          <span class="admin-section__subtitle block text-sm text-zinc-500 mt-0.5">Cartes au-dessus du marquee · ${store.vips.length} handle${store.vips.length === 1 ? '' : 's'}</span>
        </div>
        <div class="admin-section__body">
          ${renderSpotlightList('vip', store.vips, csrf)}
          ${renderSpotlightForm('vip', csrf)}
        </div>
      </section>
      <section class="admin-section" data-open="1">
        <div class="admin-section__head">
          <span class="admin-section__title text-lg font-semibold text-zinc-100">FDP Twitch</span>
          <span class="admin-section__subtitle block text-sm text-zinc-500 mt-0.5">Encadré rouge · ${store.fdps.length} handle${store.fdps.length === 1 ? '' : 's'}</span>
        </div>
        <div class="admin-section__body">
          ${renderSpotlightList('fdp', store.fdps, csrf)}
          ${renderSpotlightForm('fdp', csrf)}
          <form method="post" action="/admin/access/reset-spotlights" class="mt-3" data-confirm="Remettre VIP et FDP aux listes par défaut (vides) ?">
            ${csrf}
            <button type="submit" class="admin-wh-btn">Remettre VIP / FDP par défaut</button>
          </form>
        </div>
      </section>
    </div>
    <h2 class="text-base font-semibold text-zinc-100 mb-1">Qui voit quoi</h2>
    <p class="text-sm text-zinc-500 mb-3">Change l’audience puis enregistre. Prend effet au prochain chargement de page, sans redéploiement.</p>
    ${renderFeatureGroups(csrf)}
  `;
}

const ACCESS_FILTER_SCRIPT = `(function () {
  var root = document.querySelector('[data-access-inventory]');
  if (!root) return;
  var buttons = root.querySelectorAll('[data-access-filter]');
  function apply(filter) {
    buttons.forEach(function (btn) {
      btn.setAttribute('aria-pressed', btn.getAttribute('data-access-filter') === filter ? 'true' : 'false');
    });
    root.querySelectorAll('[data-access-row]').forEach(function (row) {
      var group = row.getAttribute('data-access-group');
      var editable = row.getAttribute('data-access-editable') === '1';
      var show = filter === 'all'
        || (filter === 'editable' && editable)
        || group === filter;
      row.hidden = !show;
    });
    root.querySelectorAll('[data-access-group-block]').forEach(function (block) {
      var visible = block.querySelectorAll('[data-access-row]:not([hidden])').length;
      block.hidden = visible === 0;
    });
  }
  buttons.forEach(function (btn) {
    btn.addEventListener('click', function () {
      apply(btn.getAttribute('data-access-filter') || 'all');
    });
  });
})();`;

module.exports = {
  ACCESS_ADMIN_CSS,
  ACCESS_FILTER_SCRIPT,
  renderAdminSiteAccessBody
};
