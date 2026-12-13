const { escapeHtml } = require('./nav');
const db = require('./db');
const { loadUserRecentKeysFile } = require('../lib/recent-keys');
const {
  groupRunsByKeystoneId,
  getDiscordWebhookUrl,
  resolveDiscordWatchlistUsername,
  resolveDiscordWatchlistGroupId,
  listWatchlistDestinations,
  buildDiscordEmbed
} = require('../lib/discord-watchlist-notify');
const { listQueueForAdmin, storedDeathsFor, stripPaths } = require('../lib/discord-bluteam-guez-queue');
const { formatTimeAgo } = require('../lib/player-profile');
const {
  loadDiscordWatchlistFilterStore,
  summarizeDiscordWatchlistFilters,
  runMatchesStaticFilters,
  groupedPlayers
} = require('../lib/discord-watchlist-filters');
const {
  listWatchlistDiscordWebhooks,
  MAX_WEBHOOKS
} = require('../lib/discord-watchlist-webhooks');
const { fetchDiscordBotGuilds, getDiscordBotInviteUrl } = require('../lib/discord-interactions');

const DISCORD_WATCHLIST_ADMIN_CSS = `
  .admin-wl-status {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(10.5rem, 1fr));
    gap: 0.5rem;
    margin-bottom: 1rem;
  }
  .admin-wl-form { display: flex; flex-direction: column; gap: 1rem; }
  .admin-wl-fieldset {
    border: 1px solid #27272a;
    background: #09090b;
    border-radius: 0.45rem;
    padding: 0.85rem 0.9rem 0.95rem;
  }
  .admin-wl-legend {
    font-size: 0.8rem;
    font-weight: 650;
    color: #e4e4e7;
    margin: 0 0 0.2rem;
  }
  .admin-wl-help {
    font-size: 0.75rem;
    color: #71717a;
    margin: 0 0 0.7rem;
    line-height: 1.4;
  }
  .admin-wl-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(9.5rem, 1fr));
    gap: 0.65rem 0.85rem;
  }
  .admin-wl-field label.admin-wl-label {
    display: block;
    font-size: 0.68rem;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: #71717a;
    margin-bottom: 0.25rem;
  }
  .admin-wl-field input[type="number"],
  .admin-wl-field input[type="text"],
  .admin-wl-field input[type="url"],
  .admin-wl-field select {
    width: 100%;
    background: #18181b;
    border: 1px solid #3f3f46;
    color: #e4e4e7;
    padding: 0.45rem 0.55rem;
    font-size: 0.8125rem;
    border-radius: 0.3rem;
  }
  .admin-wl-field input:focus,
  .admin-wl-field select:focus {
    outline: none;
    border-color: var(--guez-accent);
  }
  .admin-wl-radios { display: flex; flex-direction: column; gap: 0.45rem; }
  .admin-wl-radio {
    display: flex;
    gap: 0.5rem;
    align-items: flex-start;
    font-size: 0.8rem;
    color: #d4d4d8;
    cursor: pointer;
  }
  .admin-wl-radio input { margin-top: 0.2rem; accent-color: #34d399; }
  .admin-wl-toggle {
    display: flex;
    align-items: center;
    gap: 0.55rem;
    font-size: 0.9rem;
    color: #f4f4f5;
    cursor: pointer;
  }
  .admin-wl-toggle input { accent-color: #34d399; width: 1.05rem; height: 1.05rem; }
  .admin-wl-actions { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center; }
  .admin-wl-preview { width: 100%; font-size: 0.78rem; }
  .admin-wl-preview th { font-size: 0.68rem; text-transform: uppercase; letter-spacing: 0.04em; color: #71717a; }
  .admin-wl-ok { color: #6ee7b7; }
  .admin-wl-no { color: #f87171; }
  .admin-wl-muted { color: #71717a; }
  .admin-dc-guilds {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(16rem, 1fr));
    gap: 0.55rem;
  }
  .admin-dc-guild {
    display: flex;
    gap: 0.7rem;
    align-items: center;
    background: #09090b;
    border: 1px solid #27272a;
    padding: 0.65rem 0.75rem;
  }
  .admin-dc-guild img, .admin-dc-guild__ph {
    width: 40px; height: 40px;
    border-radius: 12px;
    object-fit: cover;
    background: #18181b;
    flex-shrink: 0;
  }
  .admin-dc-guild__ph {
    display: flex; align-items: center; justify-content: center;
    font-weight: 800; color: #a1a1aa; font-size: 0.85rem;
  }
  .admin-dc-guild__name { font-weight: 650; color: #f4f4f5; }
  .admin-dc-guild__meta { font-size: 0.72rem; color: #71717a; margin-top: 0.12rem; }
  .admin-dc-invite__btn {
    background: rgba(88, 101, 242, 0.18) !important;
    border-color: rgba(88, 101, 242, 0.55) !important;
    color: #c7d2fe !important;
  }
  .admin-dc-invite__btn:hover {
    border-color: #5865F2 !important;
    color: #e0e7ff !important;
  }
  .admin-dc-invite__url { max-width: 100%; }

  /* 2026-10-31 bt-guez-queue : file manuelle Blue TEAM (Guez-Vol'jin) */
  .btq { margin: 0 0 1.25rem; border: 1px solid #1a1a1e; background: #0e0e10; border-radius: 0; }
  .btq__head {
    display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between;
    gap: 0.35rem 1rem; padding: 0.8rem 0.95rem; border-bottom: 1px solid #1a1a1e;
  }
  .btq__title { font-size: 0.85rem; font-weight: 650; color: #f4f4f5; margin: 0; }
  .btq__title b { color: #ff8000; font-weight: 700; }
  .btq__counts { font-size: 0.72rem; color: #71717a; margin: 0; }
  .btq__help { font-size: 0.75rem; color: #71717a; margin: 0; padding: 0.6rem 0.95rem 0; line-height: 1.45; }
  .btq__empty { font-size: 0.8rem; color: #71717a; padding: 0.85rem 0.95rem; margin: 0; }
  .btq__err {
    margin: 0.75rem 0.95rem; padding: 0.6rem 0.75rem; border: 1px solid #7f1d1d; border-left: 3px solid #ef4444;
    background: #1a0b0b; color: #fca5a5; font-size: 0.78rem; border-radius: 0; line-height: 1.45;
  }
  .btq__err code { color: #fecaca; word-break: break-all; }
  .btq__list { list-style: none; margin: 0; padding: 0; }
  .btq-run {
    display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.05fr); gap: 0.9rem 1.2rem;
    padding: 0.95rem; border-top: 1px solid #1a1a1e;
  }
  .btq-run:first-child { border-top: 0; }
  .btq-run__key { display: flex; align-items: baseline; gap: 0.55rem; flex-wrap: wrap; margin: 0 0 0.35rem; }
  .btq-run__lvl { font-size: 1.15rem; font-weight: 750; color: #ff8000; font-variant-numeric: tabular-nums; }
  .btq-run__dungeon { font-size: 0.95rem; font-weight: 650; color: #f4f4f5; }
  .btq-run__meta { display: grid; grid-template-columns: auto 1fr; gap: 0.2rem 0.8rem; font-size: 0.78rem; margin: 0 0 0.6rem; }
  .btq-run__meta dt { color: #71717a; }
  .btq-run__meta dd { margin: 0; color: #d4d4d8; font-variant-numeric: tabular-nums; }
  .btq-run__links { display: flex; gap: 0.9rem; flex-wrap: wrap; font-size: 0.78rem; margin: 0 0 0.75rem; }
  .btq-run__links a { color: #ff8000; text-decoration: none; border-bottom: 1px solid rgba(255,128,0,.35); }
  .btq-run__links a:hover { border-bottom-color: #ff8000; }
  .btq-run__nowcl { color: #a1a1aa; }
  .btq-run__state { font-size: 0.75rem; margin: 0 0 0.65rem; line-height: 1.4; }
  .btq-run__state--err { color: #fca5a5; }
  .btq-run__state--warn { color: #fbbf24; }
  .btq-run__actions { display: flex; gap: 0.5rem; flex-wrap: wrap; }
  .btq-btn {
    font: inherit; font-size: 0.78rem; font-weight: 600; padding: 0.5rem 0.95rem; border-radius: 0;
    border: 1px solid #3f3f46; background: transparent; color: #e4e4e7; cursor: pointer; min-height: 2.25rem;
  }
  .btq-btn:hover { border-color: #71717a; color: #fff; }
  .btq-btn:focus-visible { outline: 2px solid #ff8000; outline-offset: 2px; }
  .btq-btn--primary { background: #ff8000; border-color: #ff8000; color: #0e0e10; }
  .btq-btn--primary:hover { background: #ff9426; border-color: #ff9426; color: #0e0e10; }
  .btq-btn[disabled] { opacity: .45; cursor: not-allowed; }
  .btq-embed {
    border-left: 4px solid #10b981; background: #2b2d31; padding: 0.6rem 0.75rem 0.65rem;
    font-size: 0.78rem; color: #dbdee1; line-height: 1.45; border-radius: 0; min-width: 0;
  }
  .btq-embed__body { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 0 0.75rem; align-items: start; }
  .btq-embed__thumb { width: 80px; height: 80px; object-fit: cover; border-radius: 0; display: block; background: #1e1f22; }
  .btq-embed__note { font-size: 0.68rem; color: #949ba4; margin: 0.35rem 0 0; }
  .btq-embed__cap { font-size: 0.65rem; text-transform: uppercase; letter-spacing: .06em; color: #71717a; margin: 0 0 0.35rem; }
  .btq-embed__title { font-weight: 700; color: #00a8fc; margin: 0 0 0.3rem; word-break: break-word; }
  .btq-embed__desc { margin: 0; white-space: pre-line; word-break: break-word; }
  .btq-embed__desc a { color: #00a8fc; text-decoration: none; }
  .btq-embed__desc strong { color: #f2f3f5; }
  .btq-embed__foot { font-size: 0.68rem; color: #949ba4; margin: 0.45rem 0 0; }
  @media (max-width: 720px) {
    .btq-run { grid-template-columns: minmax(0, 1fr); }
    .btq-run__actions .btq-btn { flex: 1 1 0; }
  }
  .btq-modal[hidden] { display: none; }
  .btq-modal {
    position: fixed; inset: 0; z-index: 1000; display: flex; align-items: center; justify-content: center;
    padding: 1rem; background: rgba(0, 0, 0, 0.72);
  }
  .btq-modal__box {
    width: 100%; max-width: 27rem; background: #0e0e10; border: 1px solid #1a1a1e; border-top: 2px solid #ff8000;
    border-radius: 0; padding: 1.1rem 1.15rem 1rem; font-family: Rubik, system-ui, sans-serif;
  }
  .btq-modal__title { font-size: 0.98rem; font-weight: 650; color: #f4f4f5; margin: 0 0 0.45rem; }
  .btq-modal__text { font-size: 0.82rem; color: #a1a1aa; margin: 0 0 1rem; line-height: 1.5; }
  .btq-modal__text strong { color: #f4f4f5; }
  .btq-modal__actions { display: flex; justify-content: flex-end; gap: 0.5rem; flex-wrap: wrap; }
  /* 2026-10-31 bt-guez-queue-fix : sent_unknown, renvoi forcé, état cron, couleur d'embed en classe */
  .btq-embed--emerald { border-left-color: #10b981; }
  .btq-run--unknown { border-left: 3px solid #fbbf24; }
  .btq-btn--danger { background: transparent; border-color: #ef4444; color: #fca5a5; }
  .btq-btn--danger:hover { background: #ef4444; border-color: #ef4444; color: #0e0e10; }
  .btq-modal--force .btq-modal__box { border-top-color: #ef4444; }
  .btq__meta { font-size: 0.72rem; color: #71717a; margin: 0; padding: 0.35rem 0.95rem 0; }
  .btq__cronerr { font-size: 0.75rem; color: #fca5a5; margin: 0.5rem 0.95rem 0; padding: 0.45rem 0.6rem; border: 1px solid #3f1d1d; background: #140b0b; border-radius: 0; }
`;

/**
 * Formulaires « Envoyer » / « Ignorer » / « Renvoyer quand même » : modales maison (pas de window.confirm).
 * bt-guez-queue-fix : modale distincte pour le renvoi forcé, focus piégé dans la modale,
 * boutons réactivés au retour arrière (bfcache, pageshow persisted).
 */
const BT_GUEZ_QUEUE_SCRIPT = `(function () {
  var modals = {
    normal: document.getElementById('btq-modal'),
    force: document.getElementById('btq-modal-force')
  };
  if (!modals.normal) return;
  var open = null;
  var pending = null;
  var lastFocus = null;
  function part(m, name) { return m ? m.querySelector('[data-btq-part="' + name + '"]') : null; }
  function focusables(m) {
    return Array.prototype.filter.call(m.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'),
      function (el) { return !el.disabled && el.offsetParent !== null; });
  }
  function close() {
    if (open) open.hidden = true;
    open = null;
    pending = null;
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }
  function show(m, form) {
    pending = form;
    lastFocus = document.activeElement;
    open = m;
    m.hidden = false;
    var ok = part(m, 'ok');
    ok.disabled = false;
    // renvoi forcé (peut-être déjà posté) : focus sur Annuler, Entrée réflexe ne reposte pas
    var first = m === modals.force ? part(m, 'cancel') : ok;
    (first || ok).focus();
  }
  document.querySelectorAll('form[data-btq-action]').forEach(function (form) {
    form.addEventListener('submit', function (e) {
      if (form.dataset.btqConfirmed === '1') return;
      e.preventDefault();
      var action = form.dataset.btqAction;
      if (action === 'force' && modals.force) {
        var label = part(modals.force, 'label');
        label.textContent = form.dataset.btqLabel || '';
        show(modals.force, form);
        return;
      }
      var m = modals.normal;
      var send = action === 'send';
      part(m, 'title').textContent = send ? 'Envoyer sur Blue TEAM ?' : 'Ignorer cette run ?';
      var textEl = part(m, 'text');
      textEl.textContent = '';
      var strong = document.createElement('strong');
      strong.textContent = form.dataset.btqLabel || '';
      textEl.appendChild(strong);
      textEl.appendChild(document.createTextNode(send
        ? ' partira sur le salon Blue TEAM, comme une notification normale (WCL et morts si disponibles).'
        : ' ne sera pas envoyée. Elle reste tracée dans le fichier (état « ignorée »).'));
      var ok = part(m, 'ok');
      ok.textContent = send ? 'Envoyer' : 'Ignorer';
      ok.className = send ? 'btq-btn btq-btn--primary' : 'btq-btn';
      show(m, form);
    });
  });
  Object.keys(modals).forEach(function (k) {
    var m = modals[k];
    if (!m) return;
    var ok = part(m, 'ok');
    ok.addEventListener('click', function () {
      if (!pending) return;
      var form = pending;
      form.dataset.btqConfirmed = '1';
      ok.disabled = true;
      form.querySelectorAll('button').forEach(function (b) { b.disabled = true; });
      form.submit();
    });
    part(m, 'cancel').addEventListener('click', close);
    m.addEventListener('click', function (e) { if (e.target === m) close(); });
  });
  document.addEventListener('keydown', function (e) {
    if (!open) return;
    if (e.key === 'Escape') { close(); return; }
    if (e.key !== 'Tab') return;
    var f = focusables(open);
    if (!f.length) { e.preventDefault(); return; }
    var first = f[0];
    var last = f[f.length - 1];
    if (!open.contains(document.activeElement)) { e.preventDefault(); first.focus(); return; }
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
  window.addEventListener('pageshow', function (e) {
    if (!e.persisted) return;
    document.querySelectorAll('form[data-btq-action]').forEach(function (form) {
      delete form.dataset.btqConfirmed;
      form.querySelectorAll('button').forEach(function (b) { if (!b.hasAttribute('data-btq-busy')) b.disabled = false; });
    });
    if (open) { open.hidden = true; open = null; pending = null; }
  });
})();`;

function numVal(value) {
  return value == null ? '' : String(value);
}

function field(id, label, inputHtml) {
  return `<div class="admin-wl-field">
    <label class="admin-wl-label" for="${escapeHtml(id)}">${escapeHtml(label)}</label>
    ${inputHtml}
  </div>`;
}

function numberInput(id, name, value, { min = 0, max = 40, placeholder = '' } = {}) {
  const ph = placeholder ? ` placeholder="${escapeHtml(placeholder)}"` : '';
  return `<input type="number" id="${escapeHtml(id)}" name="${escapeHtml(name)}" min="${min}" max="${max}" step="1" value="${escapeHtml(numVal(value))}"${ph}>`;
}

function wclRadios(prefix, mode) {
  const cur = mode || 'wait_optional';
  const checked = (v) => (cur === v ? ' checked' : '');
  return `<div class="admin-wl-radios">
    <label class="admin-wl-radio">
      <input type="radio" name="${prefix}wclMode" value="wait_optional"${checked('wait_optional')}>
      <span>Attendre un log, envoyer quand même s’il n’arrive pas</span>
    </label>
    <label class="admin-wl-radio">
      <input type="radio" name="${prefix}wclMode" value="wait_required"${checked('wait_required')}>
      <span>Attendre un log, n’envoyer que s’il y en a un</span>
    </label>
    <label class="admin-wl-radio">
      <input type="radio" name="${prefix}wclMode" value="immediate"${checked('immediate')}>
      <span>Envoyer tout de suite, avec ou sans log</span>
    </label>
  </div>`;
}

function previewRows(payload, settings, tracked) {
  const trackedKeys = new Set(
    (tracked || []).map((c) => `${String(c.name || '').toLowerCase()}-${String(c.realm_slug || '').toLowerCase().replace(/[^a-z0-9]/g, '')}`)
  );
  const inGroup = (payload?.runs || []).filter((item) => {
    const players = groupedPlayers(item);
    return players.some((p) => {
      const realm = String(p.realmSlug || p.realm || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      return trackedKeys.has(`${String(p.name || '').toLowerCase()}-${realm}`);
    });
  });
  const grouped = groupRunsByKeystoneId(inGroup).slice(0, 25);
  if (!grouped.length) {
    return '<p class="text-sm text-zinc-500">Pas de clés récentes pour ce groupe.</p>';
  }
  const rows = grouped.map((g) => {
    const run = g.run || {};
    const match = runMatchesStaticFilters(g, settings);
    const names = (g.players || []).map((p) => p.name).filter(Boolean).join(', ') || '…';
    const wcl = run.wcl_url
      ? '<span class="admin-wl-ok">WCL</span>'
      : '<span class="admin-wl-muted">sans log</span>';
    const verdict = match.ok
      ? '<span class="admin-wl-ok">oui</span>'
      : `<span class="admin-wl-no">${escapeHtml(match.label || 'non')}</span>`;
    return `<tr class="border-t border-zinc-800">
      <td class="py-1.5 pr-3 text-zinc-300">${escapeHtml(names)}</td>
      <td class="py-1.5 pr-3 font-medium">+${escapeHtml(String(run.mythic_level || '?'))}</td>
      <td class="py-1.5 pr-3 text-zinc-300">${escapeHtml(run.dungeon || run.dungeonName || run.short_name || '')}</td>
      <td class="py-1.5 pr-3">${wcl}</td>
      <td class="py-1.5">${verdict}</td>
    </tr>`;
  }).join('');
  return `<div class="overflow-x-auto">
    <table class="admin-wl-preview w-full text-left">
      <thead><tr>
        <th class="py-1.5 pr-3">Persos</th>
        <th class="py-1.5 pr-3">Clé</th>
        <th class="py-1.5 pr-3">Donjon</th>
        <th class="py-1.5 pr-3">Log</th>
        <th class="py-1.5">Passerait</th>
      </tr></thead>
      <tbody>${rows}</tbody>
    </table>
  </div>`;
}

async function renderDiscordBotGuildsSection() {
  const inviteUrl = getDiscordBotInviteUrl();
  const inviteBlock = `<div class="admin-dc-invite mb-4">
    <p class="text-sm text-zinc-400 mb-2">Lien d’invitation du bot (scope <code class="text-zinc-300">bot</code> + <code class="text-zinc-300">applications.commands</code>). Guide public : <a class="text-emerald-400 hover:underline" href="/discord" target="_blank" rel="noopener noreferrer">guez.io/discord</a></p>
    <div class="flex flex-wrap gap-2 items-center">
      <a class="admin-wh-btn admin-dc-invite__btn" href="${escapeHtml(inviteUrl)}" target="_blank" rel="noopener noreferrer">Inviter le bot</a>
      <code class="admin-dc-invite__url text-xs text-zinc-500 break-all">${escapeHtml(inviteUrl)}</code>
    </div>
  </div>`;
  const result = await fetchDiscordBotGuilds();
  if (!result.ok) {
    return `${inviteBlock}<p class="text-sm text-zinc-500">Impossible de lister les serveurs (${escapeHtml(result.error || 'erreur Discord')}).</p>`;
  }
  if (!result.guilds.length) {
    return `${inviteBlock}<p class="text-sm text-zinc-500">Le bot n’est encore sur aucun serveur.</p>`;
  }
  const cards = result.guilds.map((g) => {
    const icon = g.iconUrl
      ? `<img src="${escapeHtml(g.iconUrl)}" alt="" width="40" height="40">`
      : `<span class="admin-dc-guild__ph">${escapeHtml((g.name || '?').slice(0, 1).toUpperCase())}</span>`;
    const members = g.memberCount != null ? `${g.memberCount} membres` : 'membres n/c';
    return `<article class="admin-dc-guild">
      ${icon}
      <div>
        <div class="admin-dc-guild__name">${escapeHtml(g.name)}</div>
        <div class="admin-dc-guild__meta">${escapeHtml(g.id)} · ${escapeHtml(members)}${g.owner ? ' · owner' : ''}</div>
      </div>
    </article>`;
  }).join('');
  return `${inviteBlock}<p class="text-sm text-zinc-400 mb-3">Serveurs Discord où le bot guezio est installé (${result.guilds.length}). Cache 2 min.</p>
    <div class="admin-dc-guilds">${cards}</div>`;
}

function extraWebhookRow(csrf, hook, { editing = false } = {}) {
  const id = encodeURIComponent(hook.id);
  const wclPrefix = '';
  if (!editing) {
    return `
      <form method="post" action="/admin/discord/watchlist-webhooks/${id}" class="admin-wh-row admin-wh-row--locked">
        ${csrf}
        <input type="hidden" name="url" value="${escapeHtml(hook.url)}">
        <div class="admin-wh-view">
          <div class="admin-wh-view__label">${escapeHtml(hook.label || hook.username || 'Sans nom')}</div>
          <div class="admin-wh-view__url">${escapeHtml(hook.username || '…')} · ${escapeHtml(hook.url)}</div>
        </div>
        <div class="admin-wh-row__actions">
          <a class="admin-wh-btn" href="/admin/discord?wl=${id}">Modifier</a>
          <button type="submit" class="admin-wh-btn" formaction="/admin/discord/watchlist-webhooks/${id}/test" data-confirm="Envoyer la dernière clé du groupe sur ce webhook ?">Tester</button>
          <button type="submit" class="admin-wh-btn admin-wh-btn--danger" formaction="/admin/discord/watchlist-webhooks/${id}/delete" data-confirm="Supprimer ce webhook watchlist ?">Supprimer</button>
        </div>
      </form>`;
  }
  return `
    <form method="post" action="/admin/discord/watchlist-webhooks/${id}" class="admin-wl-fieldset">
      ${csrf}
      <p class="admin-wl-legend">Modifier ${escapeHtml(hook.label || hook.id)}</p>
      <div class="admin-wl-grid mb-3">
        ${field('wl-url-' + hook.id, 'Webhook', `<input type="url" name="url" required value="${escapeHtml(hook.url)}" autocomplete="off" spellcheck="false">`)}
        ${field('wl-label-' + hook.id, 'Nom', `<input type="text" name="label" maxlength="80" value="${escapeHtml(hook.label || '')}">`)}
        ${field('wl-user-' + hook.id, 'Compte guez.io', `<input type="text" name="username" maxlength="32" value="${escapeHtml(hook.username || '')}" required>`)}
        ${field('wl-group-' + hook.id, 'Groupe (id)', `<input type="number" name="groupId" min="1" value="${escapeHtml(numVal(hook.groupId))}" placeholder="auto">`)}
        ${field('wl-min-' + hook.id, 'Niveau mini', numberInput('wl-min-' + hook.id, 'minLevel', hook.minLevel, { min: 0, max: 40 }))}
        ${field('wl-max-' + hook.id, 'Niveau maxi', numberInput('wl-max-' + hook.id, 'maxLevel', hook.maxLevel, { min: 0, max: 40, placeholder: 'aucun' }))}
      </div>
      <p class="admin-wl-help">Warcraft Logs</p>
      ${wclRadios(wclPrefix, hook.wclMode)}
      <div class="admin-wl-grid mt-3">
        ${field('wl-defer-' + hook.id, 'Reporter max (min)', numberInput('wl-defer-' + hook.id, 'wclDeferMinutes', hook.wclDeferMinutes, { min: 5, max: 720 }))}
      </div>
      <label class="admin-wl-toggle mt-3">
        <input type="checkbox" name="includeDeaths" value="1"${hook.includeDeaths ? ' checked' : ''}>
        Afficher le nombre de morts dans l’embed
      </label>
      <label class="admin-wl-toggle mt-2">
        <input type="checkbox" name="enabled" value="1"${hook.enabled !== false ? ' checked' : ''}>
        Actif
      </label>
      <div class="admin-wl-actions mt-3">
        <button type="submit" class="admin-wh-btn">Enregistrer</button>
        <a class="admin-wh-btn" href="/admin/discord">Annuler</a>
      </div>
    </form>`;
}

function formatDubai(iso) {
  const d = new Date(iso || '');
  if (!Number.isFinite(d.getTime())) return '…';
  try {
    return new Intl.DateTimeFormat('fr-FR', {
      timeZone: 'Asia/Dubai',
      weekday: 'short',
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    }).format(d) + ' (Dubaï)';
  } catch {
    return d.toISOString();
  }
}

/** Markdown Discord minimal -> HTML (texte échappé d'abord ; liens http(s) seulement). */
function discordMarkdownToHtml(text) {
  let html = escapeHtml(String(text || ''));
  html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  return html;
}

/** Morts affichables d'une entrée de file : données stockées uniquement (aucun appel WCL au rendu). */
function btGuezDeathsInfo(entry, includeDeaths) {
  const run = entry.item?.run || {};
  const count = storedDeathsFor(entry, run);
  if (count != null) return { count, text: String(count) };
  if (!run.wcl_url) return { count: null, text: 'inconnu (pas de log WCL)' };
  if (!includeDeaths) return { count: null, text: 'non affichées (option « morts » désactivée)' };
  return { count: null, text: 'pas encore comptées (prochain passage cron ou à l’envoi)' };
}

function btGuezEmbedPreview(entry, includeDeaths) {
  try {
    const group = JSON.parse(JSON.stringify(entry.item || {}));
    group.run = group.run || {};
    const completed = group.run.completed_at || group.run.completedAt;
    if (completed) group.run.timeAgo = formatTimeAgo(completed);
    const deaths = btGuezDeathsInfo(entry, includeDeaths);
    if (includeDeaths && deaths.count != null && group.run.wcl_fight_deaths == null) {
      group.run.wcl_fight_deaths = deaths.count;
    }
    const embed = buildDiscordEmbed(group).embeds[0] || {};
    // bt-guez-queue-fix : couleur en classe (pas de style inline) ; autre couleur = bordure par défaut
    const colorClass = embed.color === 0x10b981 ? ' btq-embed--emerald' : '';
    const thumb = /^https:\/\//.test(embed.thumbnail?.url || '') ? embed.thumbnail.url : '';
    let note = '';
    if (includeDeaths && deaths.count == null) {
      note = group.run.wcl_url
        ? 'Morts pas encore comptées : recherchées à l’envoi.'
        : 'Pas de log WCL : recherché à l’envoi, sinon message sans morts.';
    }
    return `<div class="btq-embed${colorClass}" aria-label="Aperçu du message Discord">
      <p class="btq-embed__cap">Aperçu du message</p>
      <div class="btq-embed__body">
        <div>
          <p class="btq-embed__title">${escapeHtml(embed.title || '')}</p>
          <p class="btq-embed__desc">${discordMarkdownToHtml(embed.description || '')}</p>
        </div>
        ${thumb ? `<img class="btq-embed__thumb" src="${escapeHtml(thumb)}" alt="${escapeHtml(group.run.dungeon || group.run.short_name || 'Donjon')}" width="80" height="80" loading="lazy" referrerpolicy="no-referrer">` : ''}
      </div>
      <p class="btq-embed__foot">${escapeHtml(embed.footer?.text || '')}</p>
      ${note ? `<p class="btq-embed__note">${escapeHtml(note)}</p>` : ''}
    </div>`;
  } catch (err) {
    return `<div class="btq-embed"><p class="btq-embed__desc">Aperçu indisponible : ${escapeHtml(err.message)}</p></div>`;
  }
}

function btGuezRunRow(csrf, entry, includeDeaths = true) {
  const run = entry.item?.run || {};
  const id = String(entry.id);
  const level = run.mythic_level || '?';
  const dungeon = run.dungeon || run.dungeonName || run.short_name || 'Donjon ?';
  const label = `+${level} ${dungeon}`;
  const others = (entry.item?.players || [])
    .map((p) => p?.name)
    .filter((n) => n && n.toLowerCase() !== 'guez');
  const time = run.timeDisplay || '…';
  const remaining = run.time_remaining_display || '…';
  const completed = run.completed_at || run.completedAt;
  const rio = run.url && /^https:\/\//.test(run.url) ? run.url : '';
  const wcl = run.wcl_url && /^https:\/\//.test(run.wcl_url) ? run.wcl_url : '';
  const unknown = entry.state === 'sent_unknown';
  let state = '';
  if (unknown) {
    const at = entry.sentUnknownAt || entry.sendingAt || entry.updatedAt;
    state = `<p class="btq-run__state btq-run__state--warn" role="status">Envoi non confirmé${at ? ` (${escapeHtml(formatDubai(at))})` : ''} : le message a peut-être déjà été posté sur Blue TEAM. Vérifie le salon avant de renvoyer.</p>`;
    if (entry.lastError) {
      state += `<p class="btq-run__state btq-run__state--err">Dernier essai KO : ${escapeHtml(stripPaths(entry.lastError))}</p>`;
    }
  } else if (entry.state === 'sending') {
    state = '<p class="btq-run__state btq-run__state--warn">Envoi en cours…</p>';
  } else if (entry.lastError) {
    state = `<p class="btq-run__state btq-run__state--err">Dernier essai KO${entry.lastErrorAt ? ` (${escapeHtml(formatDubai(entry.lastErrorAt))})` : ''} : ${escapeHtml(stripPaths(entry.lastError))}</p>`;
  }
  const busy = entry.state === 'sending';
  const disabled = busy ? ' disabled data-btq-busy="1"' : '';
  const sendForm = unknown
    ? `<form method="post" action="/admin/discord/bt-guez/${escapeHtml(id)}/send" data-btq-action="force" data-btq-label="${escapeHtml(label)}">
          ${csrf}
          <input type="hidden" name="force" value="1">
          <button type="submit" class="btq-btn btq-btn--danger">Renvoyer quand même</button>
        </form>`
    : `<form method="post" action="/admin/discord/bt-guez/${escapeHtml(id)}/send" data-btq-action="send" data-btq-label="${escapeHtml(label)}">
          ${csrf}
          <button type="submit" class="btq-btn btq-btn--primary"${disabled}>Envoyer</button>
        </form>`;
  return `<li class="btq-run${unknown ? ' btq-run--unknown' : ''}" id="btq-${escapeHtml(id)}" data-btq-state="${escapeHtml(entry.state)}">
    <div>
      <p class="btq-run__key"><span class="btq-run__lvl">+${escapeHtml(String(level))}</span><span class="btq-run__dungeon">${escapeHtml(dungeon)}</span></p>
      <dl class="btq-run__meta">
        <dt>Temps</dt><dd>${escapeHtml(time)} · restant ${escapeHtml(remaining)}</dd>
        <dt>Terminée</dt><dd>${escapeHtml(formatDubai(completed))}${completed ? ` · il y a ${escapeHtml(formatTimeAgo(completed))}` : ''}</dd>
        <dt>Morts</dt><dd>${escapeHtml(btGuezDeathsInfo(entry, includeDeaths).text)}</dd>
        <dt>Groupe</dt><dd>Guez${others.length ? ` + ${escapeHtml(others.join(', '))}` : ' (seul de la watchlist)'}</dd>
        <dt>Run</dt><dd>#${escapeHtml(id)}</dd>
      </dl>
      <p class="btq-run__links">
        ${rio ? `<a href="${escapeHtml(rio)}" target="_blank" rel="noopener noreferrer">Raider.io</a>` : '<span class="btq-run__nowcl">Raider.io ?</span>'}
        ${wcl ? `<a href="${escapeHtml(wcl)}" target="_blank" rel="noopener noreferrer">Warcraft Logs</a>` : '<span class="btq-run__nowcl">Pas de log WCL (recherché à l’envoi)</span>'}
      </p>
      ${state}
      <div class="btq-run__actions">
        ${sendForm}
        <form method="post" action="/admin/discord/bt-guez/${escapeHtml(id)}/ignore" data-btq-action="ignore" data-btq-label="${escapeHtml(label)}">
          ${csrf}
          <button type="submit" class="btq-btn"${disabled}>Ignorer</button>
        </form>
      </div>
    </div>
    ${btGuezEmbedPreview(entry, includeDeaths)}
  </li>`;
}

function renderBtGuezQueueBlock(csrf, DATA_DIR) {
  const q = listQueueForAdmin(DATA_DIR);
  const legacy = listWatchlistDestinations().find((d) => d.id === 'legacy');
  const includeDeaths = legacy?.includeDeaths !== false;
  const c = q.counts || {};
  const counts = q.ok
    ? `${q.visible.length} en attente${c.sent_unknown ? ` (dont ${c.sent_unknown} non confirmée(s))` : ''} · ${c.sent || 0} envoyée(s) · ${c.ignored || 0} ignorée(s) · ${c.expired || 0} expirée(s)`
    : 'file illisible';
  const cron = q.ok && q.cron ? q.cron : null;
  const meta = q.ok
    ? `<p class="btq__meta">Fichier mis à jour : ${q.updatedAt ? escapeHtml(formatDubai(q.updatedAt)) : 'jamais'}${cron?.clearedAt && !cron?.lastError ? ` · dernier incident cron résolu ${escapeHtml(formatDubai(cron.clearedAt))}` : ''}</p>`
    : '';
  const cronErr = cron?.lastError
    ? `<p class="btq__cronerr" role="alert">Dernier passage cron KO${cron.lastErrorAt ? ` (${escapeHtml(formatDubai(cron.lastErrorAt))})` : ''} : ${escapeHtml(stripPaths(cron.lastError))}. Les runs Guez de ce passage ne sont ni envoyées ni en file.</p>`
    : '';
  let body;
  if (!q.ok) {
    body = `<p class="btq__err" role="alert">Fichier de file illisible : rien n’est envoyé ni ajouté pour Guez tant qu’il n’est pas réparé (les autres joueurs partent normalement).<br><code>${escapeHtml(q.path)}</code> · ${escapeHtml(q.error || '')}</p>`;
  } else if (!q.visible.length) {
    body = '<p class="btq__empty">Aucune run de Guez en attente.</p>';
  } else {
    body = `<ul class="btq__list">${q.visible.map((e) => btGuezRunRow(csrf, e, includeDeaths)).join('')}</ul>`;
  }
  return `<section class="btq" id="bt-guez" aria-labelledby="btq-title">
    <div class="btq__head">
      <p class="btq__title" id="btq-title">Runs de <b>Guez</b> en attente</p>
      <p class="btq__counts">${escapeHtml(counts)}</p>
    </div>
    <p class="btq__help">Les clés timed de Guez-Vol’jin ne partent plus automatiquement sur Blue TEAM. Plus de 7 jours : expirées (gardées dans le fichier, plus affichées).</p>
    ${meta}
    ${cronErr}
    ${body}
  </section>
  <div class="btq-modal" id="btq-modal" hidden role="dialog" aria-modal="true" aria-labelledby="btq-modal-title">
    <div class="btq-modal__box">
      <p class="btq-modal__title" id="btq-modal-title" data-btq-part="title">Confirmer</p>
      <p class="btq-modal__text" id="btq-modal-text" data-btq-part="text"></p>
      <div class="btq-modal__actions">
        <button type="button" class="btq-btn" id="btq-modal-cancel" data-btq-part="cancel">Annuler</button>
        <button type="button" class="btq-btn btq-btn--primary" id="btq-modal-ok" data-btq-part="ok">Confirmer</button>
      </div>
    </div>
  </div>
  <div class="btq-modal btq-modal--force" id="btq-modal-force" hidden role="alertdialog" aria-modal="true" aria-labelledby="btq-modal-force-title" aria-describedby="btq-modal-force-text">
    <div class="btq-modal__box">
      <p class="btq-modal__title" id="btq-modal-force-title">Renvoyer quand même ?</p>
      <p class="btq-modal__text" id="btq-modal-force-text"><strong data-btq-part="label"></strong> a peut-être déjà été postée sur Blue TEAM (envoi non confirmé). <strong>Vérifie le salon</strong> : si le message y est, choisis « Ignorer » sur la carte. Sinon, un nouveau message partira.</p>
      <div class="btq-modal__actions">
        <button type="button" class="btq-btn" data-btq-part="cancel">Annuler</button>
        <button type="button" class="btq-btn btq-btn--danger" data-btq-part="ok">Renvoyer quand même</button>
      </div>
    </div>
  </div>`;
}

function renderDiscordWatchlistAdminBody({ csrf, DATA_DIR, editWlId = '' }) {
  const store = loadDiscordWatchlistFilterStore();
  const s = store.settings;
  const webhookOk = Boolean(getDiscordWebhookUrl());
  const username = resolveDiscordWatchlistUsername(s);
  const user = db.getUserByUsername(username);
  const groups = user ? db.getWatchlistGroups(user.id) : [];
  const groupId = user ? resolveDiscordWatchlistGroupId(db, user.id, s) : null;
  const group = user && groupId ? db.getWatchlistGroup(user.id, groupId) : null;
  const tracked = user && groupId ? db.getTrackedCharacters(user.id, { groupId }) : [];
  const payload = user ? loadUserRecentKeysFile(DATA_DIR, user.id) : null;
  const summary = summarizeDiscordWatchlistFilters(s);
  const extra = listWatchlistDiscordWebhooks();
  const destCount = listWatchlistDestinations().length;

  const groupOptions = [
    `<option value="">Automatique (secret / premier groupe)</option>`,
    ...groups.map((g) => {
      const selected = Number(s.groupId) === Number(g.id) ? ' selected' : '';
      return `<option value="${g.id}"${selected}>${escapeHtml(g.name)} (${g.character_count})</option>`;
    })
  ].join('');

  const extraRows = extra.length
    ? extra.map((h) => extraWebhookRow(csrf, h, { editing: String(editWlId) === h.id })).join('')
    : '<p class="text-sm text-zinc-500 mb-2">Aucun webhook supplémentaire. Blue TEAM (secret) reste le dest. par défaut.</p>';

  return `
    <p class="text-sm text-zinc-400 mb-4">
      Envoi des dernières clés timed d’une watchlist guez.io vers un salon Discord.
      Filtres : niveau de clé et Warcraft Logs uniquement.
    </p>

    <div>
      <p class="admin-wl-legend">Ajouter un webhook watchlist</p>
      <p class="admin-wl-help">Clés timed pour un compte guez.io / salon. L’URL vient des Intégrations Discord du salon.</p>
      <form method="post" action="/admin/discord/watchlist-webhooks" class="admin-wl-fieldset mt-3">
        ${csrf}
        <div class="admin-wl-grid">
          ${field('add-url', 'Webhook', '<input type="url" name="url" required placeholder="https://discord.com/api/webhooks/…" autocomplete="off" spellcheck="false">')}
          ${field('add-label', 'Nom', '<input type="text" name="label" maxlength="80" placeholder="Salon / serveur">')}
          ${field('add-user', 'Compte guez.io', '<input type="text" name="username" maxlength="32" required placeholder="username">')}
          ${field('add-group', 'Groupe (id, optionnel)', '<input type="number" name="groupId" min="1" placeholder="auto">')}
          ${field('add-min', 'Niveau mini', numberInput('add-min', 'minLevel', 0, { min: 0, max: 40 }))}
          ${field('add-max', 'Niveau maxi', numberInput('add-max', 'maxLevel', '', { min: 0, max: 40, placeholder: 'aucun' }))}
        </div>
        <p class="admin-wl-help mt-3">Warcraft Logs</p>
        ${wclRadios('', 'wait_optional')}
        <input type="hidden" name="enabled" value="1">
        <input type="hidden" name="includeDeaths" value="1">
        <div class="admin-wl-actions mt-3">
          <button type="submit" class="admin-wh-btn"${extra.length >= MAX_WEBHOOKS ? ' disabled' : ''}>${extra.length >= MAX_WEBHOOKS ? 'Limite atteinte' : 'Ajouter le webhook'}</button>
        </div>
      </form>
      <div class="mt-4">
        <p class="admin-wl-legend">Webhooks watchlist actifs</p>
        <p class="admin-wl-help">${extra.length} webhook(s) extra · ${destCount} destination(s) au total (Blue TEAM inclus).</p>
        ${extraRows}
      </div>
    </div>

    <div class="mt-10 pt-6 border-t border-zinc-800">
      <p class="admin-wl-legend">Blue TEAM (secret)</p>
      <p class="admin-wl-help mb-4">Destination par défaut via api-secrets.env. En dernier volontairement — les ajouts publics passent par le formulaire ci-dessus.</p>
      <div class="admin-wl-status">
        <div class="admin-kpi ${webhookOk ? 'admin-kpi--ok' : 'admin-kpi--hot'}">
          <div class="admin-kpi__label">Blue TEAM</div>
          <div class="admin-kpi__value">${webhookOk ? 'OK' : 'Abs.'}</div>
          <div class="admin-kpi__hint">${webhookOk ? 'secret env' : 'DISCORD_WATCHLIST_WEBHOOK_URL manquant'}</div>
        </div>
        <div class="admin-kpi">
          <div class="admin-kpi__label">Destinations</div>
          <div class="admin-kpi__value">${destCount}</div>
          <div class="admin-kpi__hint">${extra.length} webhook(s) extra</div>
        </div>
        <div class="admin-kpi">
          <div class="admin-kpi__label">Compte Blue TEAM</div>
          <div class="admin-kpi__value" style="font-size:1.05rem">${escapeHtml(username || '…')}</div>
          <div class="admin-kpi__hint">${escapeHtml(group?.name || 'groupe ?')} · ${tracked.length} perso(s)</div>
        </div>
        <div class="admin-kpi ${s.enabled ? 'admin-kpi--ok' : 'admin-kpi--hot'}">
          <div class="admin-kpi__label">État Blue TEAM</div>
          <div class="admin-kpi__value">${s.enabled ? 'On' : 'Off'}</div>
          <div class="admin-kpi__hint">${escapeHtml(summary)}</div>
        </div>
      </div>

      ${renderBtGuezQueueBlock(csrf, DATA_DIR)}

      <form method="post" action="/admin/discord" class="admin-wl-form">
        ${csrf}
        <div class="admin-wl-fieldset">
          <p class="admin-wl-help">Compte + groupe watchlist dont les clés timed partent sur ce salon.</p>
          <label class="admin-wl-toggle">
            <input type="checkbox" name="enabled" value="1"${s.enabled ? ' checked' : ''}>
            Envoyer les clés Blue TEAM
          </label>
          <div class="admin-wl-grid mt-4">
            ${field('wl-username', 'Compte guez.io', `<input type="text" id="wl-username" name="username" maxlength="32" value="${escapeHtml(s.username || '')}" placeholder="${escapeHtml(username)}" autocomplete="off">`)}
            ${field('wl-group', 'Groupe watchlist', `<select id="wl-group" name="groupId">${groupOptions}</select>`)}
          </div>
        </div>

        <div class="admin-wl-fieldset">
          <p class="admin-wl-legend">Niveau de clé</p>
          <p class="admin-wl-help">La watchlist ne contient déjà que des clés timed. 0 ou vide = pas de minimum.</p>
          <div class="admin-wl-grid">
            ${field('wl-min-level', 'Niveau mini', numberInput('wl-min-level', 'minLevel', s.minLevel, { min: 0, max: 40, placeholder: '0' }))}
            ${field('wl-max-level', 'Niveau maxi', numberInput('wl-max-level', 'maxLevel', s.maxLevel, { min: 0, max: 40, placeholder: 'aucun' }))}
          </div>
        </div>

        <div class="admin-wl-fieldset">
          <p class="admin-wl-legend">Warcraft Logs</p>
          ${wclRadios('', s.wclMode)}
          <div class="admin-wl-grid mt-3">
            ${field('wl-defer', 'Reporter max (minutes)', numberInput('wl-defer', 'wclDeferMinutes', s.wclDeferMinutes, { min: 5, max: 720, placeholder: '90' }))}
          </div>
          <label class="admin-wl-toggle mt-3">
            <input type="checkbox" name="includeDeaths" value="1"${s.includeDeaths ? ' checked' : ''}>
            Afficher le nombre de morts dans l’embed
          </label>
        </div>

        <div class="admin-wl-actions">
          <button type="submit" class="admin-wh-btn">Enregistrer Blue TEAM</button>
        </div>
      </form>

      <div class="admin-wl-actions mt-3">
        <form method="post" action="/admin/discord/test">
          ${csrf}
          <button type="submit" class="admin-wh-btn" data-confirm="Envoyer sur Blue TEAM la dernière clé qui match ?">Tester Blue TEAM</button>
        </form>
        <form method="post" action="/admin/discord/reset">
          ${csrf}
          <button type="submit" class="admin-wh-btn admin-wh-btn--danger" data-confirm="Remettre les filtres Blue TEAM par défaut ?">Réinitialiser Blue TEAM</button>
        </form>
      </div>

      <div class="admin-wl-fieldset mt-6">
        <p class="admin-wl-legend">Aperçu Blue TEAM</p>
        <p class="admin-wl-help">25 dernières clés du cache. « Passerait » = niveau + WCL.</p>
        ${previewRows(payload, s, tracked)}
      </div>
    </div>
  `;
}

module.exports = {
  DISCORD_WATCHLIST_ADMIN_CSS,
  BT_GUEZ_QUEUE_SCRIPT,
  renderDiscordWatchlistAdminBody,
  renderDiscordBotGuildsSection
};
