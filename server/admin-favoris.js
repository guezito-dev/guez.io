const { escapeHtml } = require('./nav');
const { playerPagePath } = require('../lib/player-profile');
const { localTimeTag } = require('../lib/datetime-markup');
const { collectFavoritesMonitor } = require('../lib/favorites-monitor');

function yesNo(ok, yes = 'oui', no = 'non') {
  return ok
    ? `<span class="text-emerald-400">${yes}</span>`
    : `<span class="text-zinc-600">${no}</span>`;
}

function createdAtKey(value) {
  return String(value || '').replace('T', ' ').trim();
}

function renderFavoritesMonitorBody(dataDir) {
  const data = collectFavoritesMonitor(dataDir);
  const t = data.totals;
  const cards = [
    { label: 'Comptes avec favoris', value: t.usersWithFavorites, hint: `sur ${t.usersTotal} comptes` },
    { label: 'Étoiles', value: t.stars, hint: `${t.uniquePlayers} persos distincts` },
    { label: 'Push Twitch live', value: t.usersWithTwitchLivePush, hint: 'favoris + subscription push' },
    { label: 'Cloche watchlist', value: t.usersWithWatchlistBell, hint: 'notify_watchlist parmi eux' }
  ];
  const kpi = `<div class="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
    ${cards.map((c) => `
      <div class="bg-zinc-900 border border-zinc-800 p-4">
        <p class="text-xs text-zinc-500 uppercase tracking-wide">${escapeHtml(c.label)}</p>
        <p class="text-2xl font-bold mt-1 tabular-nums">${c.value}</p>
        <p class="text-xs text-zinc-500 mt-1">${escapeHtml(c.hint)}</p>
      </div>`).join('')}
  </div>`;

  const notes = `<div class="mb-6 text-sm text-zinc-400 space-y-1.5">
    <p>${escapeHtml(data.notes.bell)}</p>
    <p>${escapeHtml(data.notes.push)}</p>
    <p class="text-zinc-500">${escapeHtml(data.notes.email)}</p>
  </div>`;

  if (!data.users.length) {
    return `${kpi}${notes}<p class="text-zinc-500 text-center py-10">Personne n’a encore d’étoile.</p>`;
  }

  // Collapse each account; newest favorite activity first.
  const users = [...data.users].sort((a, b) => {
    const aLatest = (a.favorites || []).reduce((best, f) => {
      const k = createdAtKey(f.createdAt);
      return k > best ? k : best;
    }, '');
    const bLatest = (b.favorites || []).reduce((best, f) => {
      const k = createdAtKey(f.createdAt);
      return k > best ? k : best;
    }, '');
    return bLatest.localeCompare(aLatest)
      || b.favorites.length - a.favorites.length
      || String(a.username).localeCompare(String(b.username), 'fr', { sensitivity: 'base' });
  });

  const blocks = users.map((u) => {
    const favSorted = [...(u.favorites || [])].sort((a, b) =>
      createdAtKey(b.createdAt).localeCompare(createdAtKey(a.createdAt))
      || String(a.name || '').localeCompare(String(b.name || ''), 'fr', { sensitivity: 'base' })
    );
    const favs = favSorted.map((f) => {
      const href = playerPagePath(f.name, f.realmSlug);
      const when = f.createdAt ? localTimeTag(f.createdAt) : '';
      return `<tr class="border-b border-zinc-800">
        <td class="py-1.5 px-3"><a class="text-emerald-400 hover:underline" href="${escapeHtml(href)}">${escapeHtml(f.name)}</a></td>
        <td class="py-1.5 px-3 text-zinc-400">${escapeHtml(f.realmSlug)}</td>
        <td class="py-1.5 px-3 text-zinc-400 font-mono text-xs">${escapeHtml(f.boardId)}</td>
        <td class="py-1.5 px-3 text-zinc-500 text-xs whitespace-nowrap">${when}</td>
      </tr>`;
    }).join('');
    const claims = (u.twitchClaims || []).slice(0, 4).map((c) => {
      const label = c.name || c.handle || 'live';
      return `<span class="text-xs text-zinc-500">${escapeHtml(label)}${c.notifiedAt ? ` · ${localTimeTag(c.notifiedAt)}` : ''}</span>`;
    }).join('<span class="text-zinc-700"> · </span>');
    const latestFav = u.favorites.reduce((best, f) =>
      (createdAtKey(f.createdAt) >= createdAtKey(best) ? f.createdAt : best), null);
    return `<details class="admin-collapse-block bg-zinc-900 border border-zinc-800 mb-3 overflow-hidden">
      <summary class="px-4 py-3 cursor-pointer select-none flex flex-wrap items-baseline justify-between gap-2 list-none">
        <div>
          <span class="admin-collapse-marker text-zinc-500 mr-1.5" aria-hidden="true">▸</span>
          <a href="/admin/users/${u.userId}" class="font-semibold text-emerald-400 hover:underline" onclick="event.stopPropagation()">${escapeHtml(u.username)}</a>
          <span class="text-zinc-500 text-sm ml-2">${u.favorites.length} favori${u.favorites.length > 1 ? 's' : ''}</span>
        </div>
        <div class="text-xs text-zinc-500">dernière visite ${u.lastVisit ? localTimeTag(u.lastVisit) : '…'}${latestFav ? ` · favori ${localTimeTag(latestFav)}` : ''}</div>
      </summary>
      <div class="px-4 py-2.5 text-sm flex flex-wrap gap-x-5 gap-y-1 text-zinc-400 border-t border-zinc-800">
        <span>Cloche clés watchlist : ${yesNo(u.bellWatchlistKeys)}</span>
        <span>Push Twitch favori : ${yesNo(u.twitchLivePush, `${u.pushSubs} abo`, 'non')}</span>
        <span>Cloche score favori : ${yesNo(false, 'oui', 'retirée')}</span>
        <span>News cloche : ${yesNo(u.notifyNews)}</span>
      </div>
      ${claims ? `<div class="px-4 pb-2 text-xs text-zinc-500">Derniers push live : ${claims}</div>` : ''}
      <table class="w-full text-sm border-t border-zinc-800">
        <thead class="text-zinc-500 text-xs uppercase border-y border-zinc-800">
          <tr>
            <th class="text-left py-2 px-3">Joueur</th>
            <th class="text-left py-2 px-3">Royaume</th>
            <th class="text-left py-2 px-3">Board</th>
            <th class="text-left py-2 px-3">Depuis</th>
          </tr>
        </thead>
        <tbody>${favs}</tbody>
      </table>
    </details>`;
  }).join('');

  return `${kpi}${notes}
    <style>
      .admin-collapse-block > summary { list-style: none; }
      .admin-collapse-block > summary::-webkit-details-marker { display: none; }
      .admin-collapse-block[open] > summary .admin-collapse-marker { display: inline-block; transform: rotate(90deg); }
    </style>
    <p class="text-sm text-zinc-500 mb-3">Chaque compte est replié — clique pour voir les favoris.</p>${blocks}`;
}

module.exports = { renderFavoritesMonitorBody };
