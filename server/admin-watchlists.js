const { escapeHtml } = require('./nav');
const db = require('./db');
const { localTimeTag } = require('../lib/datetime-markup');
const { playerPagePath } = require('../lib/player-profile');

function playerKey(name, realmSlug) {
  return `${String(name || '').toLowerCase().trim()}|${String(realmSlug || '').toLowerCase().trim()}`;
}

/** SQLite `YYYY-MM-DD HH:MM:SS` sorts lexicographically; ISO with T also works. */
function createdAtKey(value) {
  return String(value || '').replace('T', ' ').trim();
}

function collectWatchlistMonitor() {
  const rows = db.listAllWatchlistEntries();
  const byUser = new Map();
  const byPlayer = new Map();
  for (const row of rows) {
    if (!byUser.has(row.userId)) {
      byUser.set(row.userId, {
        userId: row.userId,
        username: row.username,
        characters: [],
        latestCreatedAt: null
      });
    }
    const userBucket = byUser.get(row.userId);
    userBucket.characters.push(row);
    if (createdAtKey(row.createdAt) >= createdAtKey(userBucket.latestCreatedAt)) {
      userBucket.latestCreatedAt = row.createdAt;
    }

    const key = playerKey(row.name, row.realmSlug);
    if (!byPlayer.has(key)) {
      byPlayer.set(key, {
        name: row.name,
        realmSlug: row.realmSlug,
        followers: [],
        followerIds: new Set()
      });
    }
    const bucket = byPlayer.get(key);
    if (!bucket.followerIds.has(row.userId)) {
      bucket.followerIds.add(row.userId);
      bucket.followers.push(row);
    }
  }

  for (const user of byUser.values()) {
    user.characters.sort((a, b) => createdAtKey(b.createdAt).localeCompare(createdAtKey(a.createdAt)));
  }

  // Chronological: most recent watchlist add first.
  const users = [...byUser.values()].sort((a, b) =>
    createdAtKey(b.latestCreatedAt).localeCompare(createdAtKey(a.latestCreatedAt))
    || String(a.username).localeCompare(String(b.username), 'fr', { sensitivity: 'base' })
  );
  const players = [...byPlayer.values()].sort((a, b) => {
    const n = b.followers.length - a.followers.length;
    if (n) return n;
    return String(a.name).localeCompare(String(b.name), 'fr', { sensitivity: 'base' });
  });

  const chronologicalRows = [...rows].sort((a, b) =>
    createdAtKey(b.createdAt).localeCompare(createdAtKey(a.createdAt))
    || String(a.username).localeCompare(String(b.username), 'fr', { sensitivity: 'base' })
  );

  return {
    rows: chronologicalRows,
    users,
    players,
    totals: {
      entries: rows.length,
      users: users.length,
      uniquePlayers: players.length
    }
  };
}

function charLink(name, realmSlug) {
  const href = playerPagePath(name, realmSlug);
  return `<a class="text-emerald-400 hover:underline" href="${escapeHtml(href)}">${escapeHtml(name)}</a>
    <span class="text-zinc-500">-${escapeHtml(realmSlug)}</span>`;
}

function renderWatchlistUserBlock(u) {
  const rows = u.characters.map((c) => `
      <tr class="border-b border-zinc-800">
        <td class="py-1.5 px-3">${charLink(c.name, c.realmSlug)}</td>
        <td class="py-1.5 px-3 text-zinc-400">${escapeHtml(c.groupName || 'sans groupe')}</td>
        <td class="py-1.5 px-3 text-zinc-500 text-xs whitespace-nowrap">${c.createdAt ? localTimeTag(c.createdAt) : '…'}</td>
      </tr>`).join('');
  const latest = u.latestCreatedAt ? localTimeTag(u.latestCreatedAt) : '…';
  return `<details class="admin-collapse-block bg-zinc-900 border border-zinc-800 mb-3 overflow-hidden" data-wl-block>
      <summary class="px-4 py-3 cursor-pointer select-none flex flex-wrap items-baseline justify-between gap-2 list-none">
        <div>
          <span class="admin-collapse-marker text-zinc-500 mr-1.5" aria-hidden="true">▸</span>
          <a href="/admin/users/${u.userId}" class="font-semibold text-emerald-400 hover:underline" onclick="event.stopPropagation()">${escapeHtml(u.username)}</a>
          <span class="text-zinc-500 text-sm ml-2">${u.characters.length} perso${u.characters.length > 1 ? 's' : ''}</span>
        </div>
        <div class="text-xs text-zinc-500">dernier ajout ${latest}</div>
      </summary>
      <table class="w-full text-sm border-t border-zinc-800">
        <thead class="text-zinc-500 text-xs uppercase border-b border-zinc-800">
          <tr>
            <th class="text-left py-2 px-3">Perso ajouté</th>
            <th class="text-left py-2 px-3">Groupe</th>
            <th class="text-left py-2 px-3">Depuis</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </details>`;
}

function renderWatchlistMonitorBody() {
  const data = collectWatchlistMonitor();
  const t = data.totals;
  const kpi = `<div class="grid grid-cols-2 lg:grid-cols-3 gap-3 mb-6">
    <div class="bg-zinc-900 border border-zinc-800 p-4">
      <p class="text-xs text-zinc-500 uppercase tracking-wide">Comptes</p>
      <p class="text-2xl font-bold mt-1 tabular-nums">${t.users}</p>
      <p class="text-xs text-zinc-500 mt-1">avec au moins 1 perso</p>
    </div>
    <div class="bg-zinc-900 border border-zinc-800 p-4">
      <p class="text-xs text-zinc-500 uppercase tracking-wide">Lignes</p>
      <p class="text-2xl font-bold mt-1 tabular-nums">${t.entries}</p>
      <p class="text-xs text-zinc-500 mt-1">ajouts watchlist</p>
    </div>
    <div class="bg-zinc-900 border border-zinc-800 p-4">
      <p class="text-xs text-zinc-500 uppercase tracking-wide">Persos distincts</p>
      <p class="text-2xl font-bold mt-1 tabular-nums">${t.uniquePlayers}</p>
      <p class="text-xs text-zinc-500 mt-1">suivis par au moins 1 compte</p>
    </div>
  </div>`;

  if (!data.rows.length) {
    return `${kpi}<p class="text-zinc-500 text-center py-10">Personne n’a encore de watchlist.</p>`;
  }

  const userBlocks = data.users.map(renderWatchlistUserBlock).join('');

  const playerRows = data.players.map((p) => {
    const followers = p.followers.map((f) =>
      `<a class="text-emerald-400 hover:underline" href="/admin/users/${f.userId}">${escapeHtml(f.username)}</a>`
    ).join('<span class="text-zinc-600"> · </span>');
    return `<tr class="border-b border-zinc-800" data-wl-row>
      <td class="py-1.5 px-3">${charLink(p.name, p.realmSlug)}</td>
      <td class="py-1.5 px-3 tabular-nums text-zinc-300">${p.followers.length}</td>
      <td class="py-1.5 px-3 text-zinc-400">${followers}</td>
    </tr>`;
  }).join('');

  return `${kpi}
    <style>
      .admin-collapse-block > summary { list-style: none; }
      .admin-collapse-block > summary::-webkit-details-marker { display: none; }
      .admin-collapse-block[open] > summary .admin-collapse-marker { display: inline-block; transform: rotate(90deg); }
    </style>
    <label class="block mb-5">
      <span class="sr-only">Filtrer</span>
      <input type="search" id="admin-wl-filter" class="w-full max-w-md bg-zinc-900 border border-zinc-700 text-sm px-3 py-2 text-zinc-200" placeholder="Filtrer par compte ou perso…" autocomplete="off">
    </label>

    <h2 class="text-lg font-semibold mb-2">Qui a ajouté qui</h2>
    <p class="text-sm text-zinc-500 mb-3">Chaque compte (replié), trié par dernier ajout. Clique pour déplier les persos suivis.</p>
    <div id="admin-wl-by-user">${userBlocks}</div>

    <h2 class="text-lg font-semibold mt-8 mb-2">Qui est suivi</h2>
    <p class="text-sm text-zinc-500 mb-3">Chaque perso, et les comptes qui l’ont dans une watchlist.</p>
    <div class="overflow-x-auto bg-zinc-900 border border-zinc-800">
      <table class="w-full text-sm" id="admin-wl-by-player">
        <thead class="text-zinc-500 text-xs uppercase border-b border-zinc-800">
          <tr>
            <th class="text-left py-2 px-3">Perso</th>
            <th class="text-left py-2 px-3">#</th>
            <th class="text-left py-2 px-3">Ajouté par</th>
          </tr>
        </thead>
        <tbody>${playerRows}</tbody>
      </table>
    </div>`;
}

function renderWatchlistMonitorOverview(limit = 40) {
  const data = collectWatchlistMonitor();
  const t = data.totals;
  if (!t.entries) {
    return '<p class="text-sm text-zinc-500">Personne n’a encore de watchlist.</p>';
  }
  const slice = data.rows.slice(0, limit);
  const rows = slice.map((r) => `
    <tr class="border-b border-zinc-800">
      <td class="py-1.5 px-3"><a class="text-emerald-400 hover:underline" href="/admin/users/${r.userId}">${escapeHtml(r.username)}</a></td>
      <td class="py-1.5 px-3">${charLink(r.name, r.realmSlug)}</td>
      <td class="py-1.5 px-3 text-zinc-400">${escapeHtml(r.groupName || '—')}</td>
      <td class="py-1.5 px-3 text-zinc-500 text-xs whitespace-nowrap">${r.createdAt ? localTimeTag(r.createdAt) : '…'}</td>
    </tr>`).join('');
  return `<p class="text-sm text-zinc-400 mb-3">${t.users} compte${t.users > 1 ? 's' : ''} · ${t.entries} ligne${t.entries > 1 ? 's' : ''} · ${t.uniquePlayers} perso${t.uniquePlayers > 1 ? 's' : ''} distincts. Tri : plus récent d’abord.</p>
    <div class="overflow-x-auto">
      <table class="w-full text-sm">
        <thead class="text-zinc-500 text-xs uppercase border-b border-zinc-800">
          <tr>
            <th class="text-left py-2 px-3">Compte</th>
            <th class="text-left py-2 px-3">A ajouté</th>
            <th class="text-left py-2 px-3">Groupe</th>
            <th class="text-left py-2 px-3">Depuis</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
    ${t.entries > limit ? `<p class="text-sm text-zinc-500 mt-3">${t.entries - limit} autres. <a href="/admin/watchlists" class="text-emerald-400 hover:underline">Voir tout →</a></p>` : ''}`;
}

const WATCHLIST_MONITOR_FILTER_SCRIPT = `
(function () {
  var input = document.getElementById('admin-wl-filter');
  if (!input) return;
  function apply() {
    var q = String(input.value || '').trim().toLowerCase();
    document.querySelectorAll('[data-wl-block]').forEach(function (el) {
      var text = (el.textContent || '').toLowerCase();
      el.hidden = !!(q && text.indexOf(q) === -1);
    });
    document.querySelectorAll('[data-wl-row]').forEach(function (el) {
      var text = (el.textContent || '').toLowerCase();
      el.hidden = !!(q && text.indexOf(q) === -1);
    });
  }
  input.addEventListener('input', apply);
  input.addEventListener('search', apply);
})();
`;

module.exports = {
  collectWatchlistMonitor,
  renderWatchlistMonitorBody,
  renderWatchlistMonitorOverview,
  WATCHLIST_MONITOR_FILTER_SCRIPT
};
