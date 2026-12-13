'use strict';

/**
 * Server-side render of the final leaderboard toolbar (2026-10-08, "old UI flash" fix).
 *
 * leaderboard/index.html ships the legacy flat spec-icon selector + a separate
 * search / cutoffs block. The final UI used to be assembled in the browser:
 *   1. applyInjectedSeasonBoards()  (inline script at the end of the 400 KB page)
 *      rebuilt #board-selector into TANK / HEAL / RDPS / MDPS chips + spec panels;
 *   2. applyOpenRole() opened the current role panel;
 *   3. guez-rail.js layoutLeaderboardToolbar() (DOMContentLoaded) moved the
 *      search, filters, VIP slot into the toolbar and #eu-cutoffs-bar into the header.
 * Until those ran, the browser painted the legacy layout (the reported flash).
 *
 * Here we emit exactly the DOM those three steps produce, so the first paint is
 * already final. The client code keeps working: applyInjectedSeasonBoards skips its
 * innerHTML rebuild when data-ssr-toolbar="1", layoutLeaderboardToolbar returns early
 * on data-guez-toolbar="1", mountHeaderCutoffs sees the bar already in the header.
 * Any extraction failure returns the template unchanged (legacy client path).
 */

const BEGIN = '<!-- LB_TOOLBAR_BEGIN -->';
const END = '<!-- LB_TOOLBAR_END -->';

const ROLE_META = {
  tank: { label: 'TANK', i18n: 'lb.roleGroup.tank' },
  heal: { label: 'HEAL', i18n: 'lb.roleGroup.heal' },
  dps: { label: 'DPS', i18n: 'lb.roleGroup.dps' },
  rdps: { label: 'RDPS', i18n: 'lb.roleGroup.rdps' },
  mdps: { label: 'MDPS', i18n: 'lb.roleGroup.mdps' }
};

function escAttr(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function canRenderRoles(boardsPayload) {
  return Boolean(
    boardsPayload &&
    boardsPayload.seasonId === 'season-mn-2' &&
    Array.isArray(boardsPayload.specs) &&
    boardsPayload.specs.length
  );
}

function specsForRole(specs, role) {
  if (role === 'rdps') return specs.filter((s) => s.group === 'dps' && s.dpsRange === 'ranged');
  if (role === 'mdps') return specs.filter((s) => s.group === 'dps' && s.dpsRange !== 'ranged');
  return specs.filter((s) => (s.group || 'dps') === role);
}

/** Same markup as applyInjectedSeasonBoards() in leaderboard/index.html. */
function specButton(spec) {
  const title = escAttr(spec.specTooltip || spec.title);
  return `<button type="button" id="board-${escAttr(spec.id)}" class="board-btn p-2 flex items-center justify-center" title="${title}" aria-label="${title}" data-i18n-title="board.${escAttr(spec.id)}.title"><img src="${escAttr(spec.icon)}" class="w-6 h-6" alt=""></button>`;
}

function pick(segment, re) {
  const m = segment.match(re);
  return m ? m[0] : null;
}

/** Mirror of applyOpenRole() + switchBoard() button state, run before the toolbar is painted. */
function roleInitScript() {
  return `(function(){try{
var s=document.getElementById('board-selector');if(!s||s.getAttribute('data-ssr-toolbar')!=='1')return;
var B=window.__GUEZ_BOARDS__||{},specs=B.specs||[],R=window.__GUEZ_LEADERBOARD_REGION__||{},S=window.__GUEZ_SEASON__||{};
var region=R.id||'fr',season=S.id||'season-mn-1',id=null;
try{id=localStorage.getItem('guez-board-'+region+'-'+season)||localStorage.getItem('guez-board-'+region)||localStorage.getItem('guez-board');}catch(e){}
var roles={'role-tank':'tank','role-heal':'heal','role-dps':'dps','role-rdps':'rdps','role-mdps':'mdps'};
function spec(x){for(var i=0;i<specs.length;i++)if(specs[i].id===x)return specs[i];return null;}
var chipFor=function(r){return s.querySelector('[data-board-role="'+r+'"]');};
if(!(id==='all-specs'||spec(id)||(roles[id]&&chipFor(roles[id]))))id=B.defaultBoardId||(specs[0]&&specs[0].id)||'';
var role='',sp=spec(id);
if(roles[id])role=roles[id];else if(sp){role=sp.group==='tank'?'tank':sp.group==='heal'?'heal':sp.group==='dps'?(sp.dpsRange==='ranged'?'rdps':'mdps'):(sp.group||'');}
var boardRole=roles[id]||'';
if(role)s.setAttribute('data-open-role',role);
s.querySelectorAll('[data-board-role]').forEach(function(c){var r=c.getAttribute('data-board-role'),on=r===role;c.classList.toggle('is-on',on);c.classList.toggle('is-board-active',!!boardRole&&r===boardRole);c.setAttribute('aria-pressed',on?'true':'false');});
s.querySelectorAll('[data-board-role-specs]').forEach(function(p){p.classList.toggle('is-visible',p.getAttribute('data-board-role-specs')===role);});
s.querySelectorAll('button[id^="board-"]').forEach(function(b){b.classList.toggle('board-btn-active',b.id==='board-'+id);});
}catch(e){}})();`;
}

/**
 * @param {string} html  leaderboard template (header already injected)
 * @param {{ boardsPayload: object, nonce: string, cutoffsInnerHtml?: string|null, log?: Function }} opts
 * @returns {string}
 */
function renderLeaderboardToolbarSsr(html, { boardsPayload, nonce, cutoffsInnerHtml = null, log = console.warn } = {}) {
  if (!canRenderRoles(boardsPayload)) return html;
  const start = html.indexOf(BEGIN);
  const end = html.indexOf(END);
  if (start < 0 || end < start) {
    log('[lb-toolbar-ssr] markers missing, legacy client layout');
    return html;
  }
  const segment = html.slice(start + BEGIN.length, end);
  const parts = {
    allSpec: pick(segment, /<span class="board-all-spec-wrap">[\s\S]*?<\/button>\s*<\/span>/),
    vip: pick(segment, /<div id="twitch-vip-slot"[\s\S]*?<div id="twitch-vip-cards"[^>]*><\/div>\s*<\/div>/),
    cutoffs: pick(segment, /<div id="eu-cutoffs-bar"[\s\S]*?<\/div>/),
    search: pick(segment, /<div class="relative">\s*<input id="search-input"[\s\S]*?<\/div>/),
    filters: pick(segment, /<div id="lb-guez-filters"[\s\S]*?<\/div>/),
    results: pick(segment, /<div id="search-results"[^>]*><\/div>/),
    lookup: pick(segment, /<div id="player-lookup-panel"[^>]*><\/div>/)
  };
  const missing = Object.keys(parts).filter((k) => !parts[k]);
  if (missing.length) {
    log(`[lb-toolbar-ssr] template pieces missing (${missing.join(', ')}), legacy client layout`);
    return html;
  }
  const headerSlotRe = /(<div id="guez-header-cutoffs"[^>]*>)(<\/div>)/;
  if (!headerSlotRe.test(html.slice(0, start))) {
    log('[lb-toolbar-ssr] #guez-header-cutoffs slot missing, legacy client layout');
    return html;
  }

  const specs = boardsPayload.specs;
  const roleOrder = (boardsPayload.layout || 'roles') === 'tank-heal-dps'
    ? ['tank', 'heal', 'rdps', 'mdps']
    : ['tank', 'heal', 'dps'];
  const chips = roleOrder.map((role) => {
    if (!specsForRole(specs, role).length) return '';
    const meta = ROLE_META[role];
    return `<button type="button" class="board-role-chip" data-board-role="${role}" aria-pressed="false" data-i18n="${meta.i18n}">${meta.label}</button>`;
  }).join('');
  const panels = roleOrder.map((role) => {
    const list = specsForRole(specs, role);
    if (!list.length) return '';
    const meta = ROLE_META[role];
    return `<div class="board-role-specs" data-board-role-specs="${role}" role="group" data-i18n-aria-label="${meta.i18n}" aria-label="${meta.label}">${list.map(specButton).join('')}</div>`;
  }).join('');
  // layoutLeaderboardToolbar appends #search-results + #player-lookup-panel inside the search box.
  const search = parts.search.replace(/<\/div>$/, `${parts.results}${parts.lookup}</div>`);

  let cutoffsBar = parts.cutoffs;
  if (cutoffsInnerHtml) {
    cutoffsBar = cutoffsBar.replace(/(<div id="eu-cutoffs-bar"[^>]*>)[\s\S]*?(<\/div>)$/, `$1${cutoffsInnerHtml}$2`);
  }

  const toolbar = `
    ${parts.vip}
    <div id="board-selector" class="flex flex-wrap items-center gap-1 mb-0 board-selector--roles" data-ssr-toolbar="1">
      <div class="board-selector-bar guez-lb-toolbar" data-guez-toolbar="1"><div class="board-role-chips">${chips}${parts.allSpec}</div>${panels}${search}${parts.filters}</div>
      <div id="lb-refresh-status" hidden data-i18n-skip="1" style="font-size:13px;line-height:1.5;color:#a1a1aa;min-width:0;max-width:100%;width:100%;white-space:normal;overflow-wrap:anywhere"></div>
    </div>
    <script nonce="${escAttr(nonce)}">${roleInitScript()}</script>
    <div class="lb-search-block guez-lb-search-moved flex flex-col gap-4 mb-6 md:flex-row md:items-start md:justify-end"><div class="w-full md:ml-auto md:w-72 shrink-0"></div></div>
    `;

  const before = html.slice(0, start).replace(headerSlotRe, `$1${cutoffsBar}$2`);
  return `${before}${BEGIN}${toolbar}${html.slice(end)}`;
}

/** Same HTML as renderEuCutoffsBar() in leaderboard/index.html. */
function renderEuCutoffsInnerHtml({ top01, top1, tiers, seasonSlug, lang }) {
  const fr = String(lang || '').startsWith('fr');
  const color = (score) => {
    const s = Number(score) || 0;
    if (!Array.isArray(tiers) || tiers.length < 2) return '#d4d4d8';
    for (const tier of tiers) {
      if (s >= tier.score) return tier.rgbHex;
    }
    return tiers[tiers.length - 1]?.rgbHex || '#d4d4d8';
  };
  const url = `https://raider.io/mythic-plus/cutoffs/${encodeURIComponent(seasonSlug || 'season-mn-2')}/eu`;
  const title = fr ? 'Voir les cut-offs sur Raider.io' : 'View cutoffs on Raider.io';
  const link = (label, score) =>
    `<a class="guez-cutoff-link inline-flex items-center gap-1 whitespace-nowrap" href="${url}" target="_blank" rel="noopener noreferrer" title="${title}"><span class="text-zinc-500 uppercase tracking-normal text-[13px]">${label}</span><span class="font-mono font-semibold tabular-nums" style="color:${escAttr(color(score))}">${Number(score).toFixed(1)}</span></a>`;
  const parts = [];
  if (top01 != null) parts.push(link(fr ? '0,1 % EU' : '0.1% EU', top01));
  if (top1 != null) parts.push(link(fr ? '1 % EU' : '1% EU', top1));
  if (!parts.length) return null;
  return parts.join('<span class="text-zinc-700" aria-hidden="true">•</span>');
}


// Pagination de la collecte exhaustive, sans modifier le gabarit historique hors des cibles du gate.
let rankingsTemplateCache = null;
function renderRankingsPagination(html) {
  if (rankingsTemplateCache?.source === html) return rankingsTemplateCache.result;
  const source = html;
  const patch = (before, after) => {
    if (!html.includes(before) || html.indexOf(before) !== html.lastIndexOf(before)) {
      throw new Error('Gabarit leaderboard incompatible avec la pagination FR');
    }
    html = html.replace(before, after);
  };
  // Dates-only public projection; detached from the ALL loading path.
  patch('    function renderLbFiltersUi() {', `    let specRefreshSequence = 0, specRefreshController = null;
    function renderSpecRefreshNotice() {
      const notice = document.getElementById('lb-refresh-status');
      if (!notice) return;
      const sequence = ++specRefreshSequence;
      if (specRefreshController) specRefreshController.abort();
      specRefreshController = null;
      notice.replaceChildren();
      const board = String(currentBoard), config = Object.hasOwn(BOARDS, board) ? BOARDS[board] : null;
      notice.hidden = LB_REGION.id !== 'fr' || !GUEZ_SEASON.isActive || !config || config.mergeAll;
      if (notice.hidden) return; // ALL/roles never start or await a metadata request.
      const fr = document.documentElement.lang.startsWith('fr');
      const label = document.createElement('span');
      label.setAttribute('role', 'status');
      label.textContent = fr ? 'Dates de collecte : chargement…' : 'Collection dates: loading…';
      notice.appendChild(label);
      const controller = new AbortController();
      specRefreshController = controller;
      const timer = setTimeout(() => controller.abort(), 5000);
      const stillSelected = () => sequence === specRefreshSequence && board === String(currentBoard);
      window.fetch('/leaderboard-refresh-status.json', { cache: 'no-store', signal: controller.signal })
        .then(response => { if (!response.ok) throw Error('HTTP ' + response.status); return response.json(); })
        .then(data => {
          if (!stillSelected()) return;
          const item = data?.version === 1 && data.scope === 'known-profiles' &&
            Object.hasOwn(data.boards || {}, board) ? data.boards[board] : null;
          if (!item || !['known', 'refreshed', 'remaining', 'unavailable'].every(k =>
            Number.isSafeInteger(item[k]) && item[k] >= 0 && item[k] <= 1000000) ||
            item.refreshed + item.remaining + item.unavailable !== item.known ||
            !['lastBatchErrors', 'lastBatchScoreDrift'].every(k => Number.isSafeInteger(item[k]) && item[k] >= 0)) {
            throw Error('invalid board counters');
          }
          const value = item.lastCompleteDataRefreshAt;
          let completed = null;
          if (value !== null) {
            if (typeof value !== 'string' || !/^\\d{4}-\\d\\d-\\d\\dT.*(?:Z|[+-]\\d\\d:\\d\\d)$/.test(value) ||
                !Number.isFinite(Date.parse(value)) || Date.parse(value) > Date.now() + 300000) {
              throw Error('invalid completion date');
            }
            // Same browser locale/timezone preferences; include the zone explicitly.
            completed = new Intl.DateTimeFormat(fr ? 'fr-FR' : 'en-GB', {
              year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', timeZoneName: 'short'
            }).format(new Date(value));
          }
          const partial = item.remaining > 0 || item.unavailable > 0 || item.lastBatchErrors > 0 || item.lastBatchScoreDrift > 0;
          const parts = [];
          if (!item.known) parts.push(fr ? 'Aucun profil connu' : 'No known profiles');
          else if (partial) parts.push(fr ? 'Collecte partielle' : 'Partial collection');
          parts.push(completed
            ? (fr ? 'Dernier tour de données complet : ' : 'Last complete data sweep: ') + completed
            : (fr ? 'Aucun tour de données complet connu' : 'No complete data sweep recorded'));
          if (item.unavailable) parts.push(item.unavailable + (fr ? ' indisponible(s)' : ' unavailable'));
          label.textContent = parts.join(' · ');
          const info = document.createElement('details'), summary = document.createElement('summary');
          info.style.display = 'inline';
          const icon = document.createElement('i');
          icon.className = 'fa-solid fa-circle-info'; icon.setAttribute('aria-hidden', 'true');
          summary.appendChild(icon);
          summary.setAttribute('aria-label', fr ? 'Comprendre les dates de collecte' : 'About collection dates');
          summary.style.cssText = 'cursor:pointer;font-size:15px;min-width:24px;min-height:24px;display:inline-block;text-align:center';
          const explanation = document.createElement('span');
          explanation.textContent = fr
            ? 'Un tour porte sur les profils connus et peut cumuler plusieurs passages. Sa date ne garantit pas la fraîcheur actuelle de chaque profil ni un délai de 24 h. Publication de fichier et collecte de runs ne prouvent pas une nouvelle collecte complète des profils.'
            : 'A sweep covers known profiles and may span several passes. Its date does not guarantee current freshness of every profile or a 24-hour deadline. File publication and runs collection do not prove a new complete profile refresh.';
          info.appendChild(summary); info.appendChild(explanation); notice.appendChild(info);
        })
        .catch(error => {
          if (!stillSelected()) return; // Expected cancellation after changing boards.
          label.textContent = fr ? 'Dates de collecte indisponibles' : 'Collection dates unavailable';
          console.warn('[lb-refresh-status]', board, error.name === 'AbortError' ? 'timeout' : error.message);
        })
        .finally(() => { clearTimeout(timer); if (stillSelected()) specRefreshController = null; });
    }
    function renderLbFiltersUi() {`);
  patch('      currentBoard = boardId;', '      currentBoard = boardId;\n      renderSpecRefreshNotice();');
  patch('    function refreshLeaderboardI18n() {', '    function refreshLeaderboardI18n() {\n      renderSpecRefreshNotice();');
  patch('    let allPlayers = [];', `    let allPlayers = [];
    let rankingsTotal = 0;
    let rankingsSort = '';
    let rankingsSearchRows = [];
    let rankingsLegacySearchRows = [];
    let rankingsLocalSearchRows = [];
    let rankingsScoreCutoff = null;
    let rankingsSearchSequence = 0;
    function usesRankingsPagination() {
      return currentBoard === ALL_SPECS_BOARD_ID && LB_REGION.id === 'fr' && GUEZ_SEASON.isActive;
    }
    async function fetchRankingsSlice(offset, query = '', limit = ALL_SPECS_PAGE_SIZE) {
      const sort = gainSortDir ? 'gain' : 'score';
      const board = currentBoard;
      const loadId = currentLoadId;
      const payload = await window.guezFetchRankingsSlice({ offset, limit, query, sort });
      const rows = enrichAllSpecsRows(payload.players);
      if (!query && board === currentBoard && loadId === currentLoadId && sort === (gainSortDir ? 'gain' : 'score')) {
        rankingsTotal = payload.total; rankingsSort = sort;
        if (Array.isArray(payload.searchPlayers)) rankingsLegacySearchRows = enrichAllSpecsRows(payload.searchPlayers);
        rankingsScoreCutoff = payload.scoreCutoff;
        const local = new Map(rankingsLegacySearchRows.map(p => [playerKey(p.name, p.realm), p]));
        if (offset) allPlayers.forEach(p => local.set(playerKey(p.name, p.realm), p));
        rows.forEach(p => local.set(playerKey(p.name, p.realm), p));
        rankingsLocalSearchRows = [...local.values()].sort((a,b) => a.rank-b.rank);
      }
      return rows;
    }`);
  patch('    async function fetchMergedAllSpecsLeaderboard() {', `    async function fetchMergedAllSpecsLeaderboard() {
      if (usesRankingsPagination()) return fetchRankingsSlice(0);`);
  patch('      const total = allPlayers.length;', '      const total = usesRankingsPagination() ? rankingsTotal : allPlayers.length;');
  patch('    function loadMoreAllSpecs() {', `    async function loadMoreAllSpecs() {
      if (usesRankingsPagination() && allSpecsVisibleCount >= allPlayers.length && allPlayers.length < rankingsTotal) {
        const board = currentBoard;
        const loadId = currentLoadId;
        const sort = gainSortDir;
        const btn = document.getElementById('all-specs-load-more');
        if (btn?.disabled) return;
        if (btn) btn.disabled = true;
        try {
          const rows = await fetchRankingsSlice(allPlayers.length);
          if (board !== currentBoard || loadId !== currentLoadId || sort !== gainSortDir) return;
          allPlayers = allPlayers.concat(rows);
        } catch (err) {
          console.warn('[classement FR pagination]', err.message);
          updateAllSpecsLoadMore();
          return;
        }
      }`);
  patch('    function applyGainSortView() {', `    async function applyGainSortView() {
      if (usesRankingsPagination() && rankingsSort !== (gainSortDir ? 'gain' : 'score')) {
        const sort = gainSortDir;
        const loadId = currentLoadId;
        try {
          const rows = await fetchRankingsSlice(0);
          if (!usesRankingsPagination() || loadId !== currentLoadId || sort !== gainSortDir) return;
          allPlayers = rows;
          allSpecsVisibleCount = ALL_SPECS_PAGE_SIZE;
        } catch (err) { console.warn('[classement FR tri]', err.message); return; }
      }`);
  patch('      input.addEventListener("input", () => {', '      input.addEventListener("input", async () => {\n        const sequence = ++rankingsSearchSequence;');
  patch(`        const filtered = allPlayers.filter(p => 
          p.name.toLowerCase().includes(query) || p.realm.toLowerCase().includes(query)
        ).slice(0, 6);`, `        let filtered;
        if (usesRankingsPagination()) {
          const board = currentBoard;
          filtered = rankingsLocalSearchRows.filter(p => p.name.toLowerCase().includes(query) || p.realm.toLowerCase().includes(query)).slice(0,6);
          rankingsSearchRows = filtered;
          // Les joueurs connus s'affichent immédiatement ; les nouveaux complètent hors du chemin critique.
          const supplement = () => {
            if (sequence !== rankingsSearchSequence || board !== currentBoard || query !== input.value.toLowerCase().trim()) return;
            fetchRankingsSlice(0, query, 6).then(rows => {
              if (sequence !== rankingsSearchSequence || board !== currentBoard || query !== input.value.toLowerCase().trim()) return;
              rankingsSearchRows = rows;
              renderRankingsSearchResults(rows);
            }).catch(err => console.warn('[classement FR recherche]', err.message));
          };
          // Laisser peindre le résultat local avant de construire sa requête complémentaire.
          if (filtered.length) requestAnimationFrame(() => setTimeout(supplement, 0));
          else supplement();
        } else {
          filtered = allPlayers.filter(p => p.name.toLowerCase().includes(query) || p.realm.toLowerCase().includes(query)).slice(0,6);
        }`);
  patch('      const total = sorted.length;', '      const total = usesRankingsPagination() ? rankingsTotal : sorted.length;');
  patch('      const cutoffEntry = sorted[effectiveTopSize - 1];', '      const cutoffEntry = usesRankingsPagination() ? { score: rankingsScoreCutoff } : sorted[effectiveTopSize - 1];');
  const searchStart = html.indexOf('    function setupSearchListeners() {');
  const searchEnd = html.indexOf('    function escapeHtml(', searchStart);
  if (searchStart < 0 || searchEnd < 0) throw new Error('Recherche leaderboard introuvable');
  html = html.slice(0, searchStart) + html.slice(searchStart, searchEnd)
    .replaceAll('const player = allPlayers.find(', 'const player = rankingsSearchRows.concat(allPlayers).find(') + html.slice(searchEnd);
  const paintStart = html.indexOf('        if (filtered.length === 0) {', searchStart);
  const paintLast = '        resultsDiv.classList.remove("hidden");';
  const paintEnd = html.indexOf(paintLast, paintStart) + paintLast.length;
  if (paintStart < searchStart || paintEnd < paintStart || paintEnd > searchEnd) throw new Error('Rendu recherche introuvable');
  const paintBody = html.slice(paintStart, paintEnd);
  patch(paintBody, '        renderRankingsSearchResults(filtered);');
  patch('      input.addEventListener("input", async () => {', '      function renderRankingsSearchResults(filtered) {\n' + paintBody + '\n      }\n      input.addEventListener("input", async () => {');
  const end = html.indexOf('    function escapeHtml(', searchStart);
  html = html.slice(0, searchStart) + html.slice(searchStart, end)
    .replaceAll('if (player) showPlayerLookup(player);', 'if (player) { ++rankingsSearchSequence; showPlayerLookup(player); }')
    .replace('if (!input.contains(e.target) && !resultsDiv.contains(e.target) && !(panel && panel.contains(e.target))) {', 'if (!input.contains(e.target) && !resultsDiv.contains(e.target) && !(panel && panel.contains(e.target))) {\n          ++rankingsSearchSequence;') + html.slice(end);
  rankingsTemplateCache = { source, result: html };
  return html;
}

module.exports = { renderRankingsPagination, renderLeaderboardToolbarSsr, renderEuCutoffsInnerHtml, canRenderRoles };
