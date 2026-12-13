const path = require('path');
const {
  fetchCharacterProfile,
  fetchCharacterRioDetails,
  extractTwitchInfo,
  enrichBestTimedRuns,
  enrichRecentRuns,
  pickDisplayedTimedRuns,
  sortTimedRunsByRemaining,
  extractSeasonScore,
  classIdFromProfile,
  playerPagePath
} = require('../lib/player-profile');
const { resolveFallbackTwitchStatus } = require('../lib/twitch-handles');
const { socialProfileUrl } = require('../lib/social-links');
const { findPlayerAcrossBoards } = require('../lib/leaderboard-lookup');
const { summarizeRaidProgression, raidProgressTooltip } = require('../lib/raid-progression');
const { seasonNumber } = require('../config/seasons');
const { isPlayerVerified, findVerifiedCharacterRecord } = require('../lib/verified-characters');
const {
  WEEKDAYS,
  WEEKDAY_BY_ID,
  parseAvailabilityBrowseSchedule,
  parseActivityTypeIds,
  activityTypeLabel,
  activityTypeLabelKey,
  DEFAULT_TIMEZONE
} = require('../lib/availability');
const { resolveApiRealmSlug, hasCyrillicLetters, isUnresolvedCyrillicRealm } = require('../lib/realm-slug');
const {
  fetchRioScoreTiers,
  fetchSeasonCutoffs,
  getTop01CutoffScore,
  getTop1CutoffScore,
  rioScoreColor: rioColor
} = require('../lib/rio-score');
const {
  escapeHtml,
  renderSiteHeader,
  renderGuezioNavRail,
  renderWclMaintenanceBanner,
  renderSiteFooter,
  AUTH_LINK_CSS,
  SITE_LOGO_CSS,
  SITE_FOOTER_CSS,
  ACTIVITY_NOTIFICATIONS_CSS,
  SITE_CONTENT_PAGE,
  renderActivityNotificationsAssets,
  renderPwaRefreshAssets,
  renderFooterScrollAssets,
  renderRubikSiteAssets,
  renderClientAuthScript,
  FAVICON_LINK
} = require('./nav');
const { buildWclUrlFromProfile } = require('../lib/wcl-url');
const { applyCachedWclUrls, cacheWclUrls, enrichRunsWithWclUrls, reloadWclUrlCache } = require('../lib/wcl-run-url');
const { enrichRunsWithWclMetrics, buildWclMetricsResponse, applyCachedWclMetrics } = require('../lib/wcl-fight-metrics');
const { applyBestDpsWclForRunGroups } = require('../lib/wcl-encounter-rankings');
const {
  buildWclLogPanelResponse,
  buildInsightsOnlyLogPanelResponse,
  baseRowFromRun,
  finalizeLogPanelRuns,
  hydrateLogPanelInsights,
  hydrateLogPanelRuns,
  prepareLogPanelTimedRuns,
  prepareLogPanelTimedRunsCacheFirst,
  prepareLogPanelTimedRunsFromCache
} = require('../lib/wcl-log-panel');
// 2026-10-09 (option A) : run WCL timée pas encore ingérée par Raider.io (cache rankings seulement).
const { applyWclPendingTimedRuns } = require('../lib/wcl-pending-runs');
const { applyBestDpsTimedRunSelection } = require('../lib/best-dps-timed-runs');
const {
  isGuezioPreviewUser,
  isPlayerLogPanelUser,
  isPlayerLogPanelMetricsUser
} = require('../lib/profile-beta');
const {
  isWclRateLimited,
  fetchWclRateLimitData,
  wclTierLabelFromLimit,
  isWclQuotaPausedForPublic,
  wclQuotaUsageRatio
} = require('../lib/wcl-rate-limit');
const { recordPlayerPanelLoad, computeLogPanelCacheCold } = require('../lib/wcl-api-usage');
const { runWithWclUsageUser } = require('../lib/wcl-api-usage');
const { resolveSpecIdByNames } = require('../lib/spec-meta');
const { loadPlayerDemoSnapshot } = require('../lib/player-demo-snapshot');
const {
  allowedDefensiveNames,
  defTooltipSlotData,
  defTooltipSlotsForSpec,
  normalizeDefensiveClassSpec,
  filterDefCastsForSpec
} = require('../lib/wcl-defensive-abilities');
const { resolveLogPanelClassSpec } = require('../lib/log-panel-spec');
const { renderRunLinkPair, renderRunExternalLinkStyles } = require('../lib/run-external-links');
const {
  renderPlayerExternalLinksRow,
  PLAYER_EXTERNAL_LINKS_CSS,
  PLAYER_BNET_COPY_CSS,
  renderBattlenetCopyScript
} = require('../lib/player-external-links');
const { getPublicBattletag } = require('../lib/public-battletags');
const { csrfField } = require('./security');
const { dungeonAbbr, dungeonIconUrl, dungeonTitle } = require('../lib/dungeon-display');
const { summarizeGear } = require('../lib/player-gear');
// 2026-11-11 (lot player-bnet-fallback) : + secours Blizzard de /player quand Raider.io ne répond pas.
const { fetchCharacterStats, fetchCharacterProfileFromBnet, getCachedBnetProfile, dropBnetProfile } = require('../lib/player-stats');
const PLAYER_BNET_HEDGE_MS = 4000; // Blizzard lancé en parallèle après 4 s d'attente Raider.io (aucune fiche en cache)
const PLAYER_BNET_COPY_GRACE_MS = 1500; // copie Blizzard récente servie si Raider.io n'a pas répondu en 1,5 s
const { localTimeTag, LOCAL_DATETIME_SCRIPT } = require('../lib/datetime-markup');
const { inlineScript } = require('../lib/csp');
const { computeResilienceLevel, computeMissingResilienceDungeons } = require('../lib/resilience');
const { hasWatchlistGroups } = require('./watchlist-limits');

const {
  PLAYER_LOADING_BASE_CSS,
  VARIANT_CSS,
  renderPlayerLoadingCard,
  renderPlayerLoadingEarlyProgressScript,
  registerPlayerLoadingDemos
} = require('./player-loading-demos');
const { registerTwitchViewDemos } = require('./twitch-view-demos');
const { registerVipStreamerDemos } = require('./vip-streamer-demos');
const { registerNewsPinnedDemos } = require('./news-pinned-demos');
const { registerTwitchPromoDemos } = require('./twitch-promo-demos');
const { registerLfgResiDemos } = require('./lfg-resi-demos');
const {
  queuePlayerAvatarCache,
  serveCachedAvatar,
  getCachedAvatarEntry,
  cachePlayerAvatarFromProfile
} = require('../lib/player-avatar-cache');

const CLASS_COLORS = {
  1: '#C69B6D', 2: '#F48CBA', 3: '#AAD372', 4: '#FFF468', 5: '#FFFFFF',
  6: '#C41E3A', 7: '#0070DD', 8: '#3FC7EB', 9: '#8788EE', 10: '#00FF98',
  11: '#FF7C0A', 12: '#A330C9', 13: '#33937F'
};

function getClassColor(classId) {
  return CLASS_COLORS[classId] || '#FFFFFF';
}

function renderPlayerWeekdayShortI18n(day) {
  return `<span data-i18n="avail.dayShort.${day.key}">${escapeHtml(day.short)}</span>`;
}

function renderPlayerWeekdayRangeI18n(startId, endId) {
  const dStart = WEEKDAY_BY_ID[startId];
  const dEnd = WEEKDAY_BY_ID[endId];
  if (!dStart) return '';
  if (startId === endId) return renderPlayerWeekdayShortI18n(dStart);
  return `${renderPlayerWeekdayShortI18n(dStart)}–${renderPlayerWeekdayShortI18n(dEnd)}`;
}

function renderPlayerDaySpanI18nHtml(days) {
  if (!days?.length) return '';
  if (days.length === 1) return renderPlayerWeekdayShortI18n(days[0]);

  const ids = days.map((d) => d.id);
  const ranges = [];
  let rangeStart = ids[0];
  let rangeEnd = ids[0];

  for (let i = 1; i < ids.length; i += 1) {
    if (ids[i] === rangeEnd + 1) {
      rangeEnd = ids[i];
    } else {
      ranges.push([rangeStart, rangeEnd]);
      rangeStart = rangeEnd = ids[i];
    }
  }
  ranges.push([rangeStart, rangeEnd]);

  return ranges.map(([start, end]) => renderPlayerWeekdayRangeI18n(start, end)).join(', ');
}

function renderPlayerLfgScheduleHtml(rows) {
  const schedule = parseAvailabilityBrowseSchedule(rows);
  if (!schedule.dayIds.length) return '';

  const activeDays = WEEKDAYS.filter((d) => schedule.dayIds.includes(d.id));
  const clockIcon = '<i class="fa-regular fa-clock player-lfg-icon" aria-hidden="true"></i>';

  if (schedule.timeGroups.length === 1) {
    const group = schedule.timeGroups[0];
    const dayHtml = activeDays.length === 7
      ? '<span class="player-lfg-days" data-i18n="avail.browse.everyDay">Every day</span>'
      : `<span class="player-lfg-days">${renderPlayerDaySpanI18nHtml(activeDays)}</span>`;
    return `<div class="player-lfg-schedule">
        ${clockIcon}
        ${dayHtml}
        <span class="player-lfg-sep">·</span>
        <span class="player-lfg-time">${escapeHtml(group.start_time)} – ${escapeHtml(group.end_time)}</span>
      </div>`;
  }

  const items = schedule.timeGroups.map((group) =>
    `<li class="player-lfg-schedule-item">
        ${clockIcon}
        <span class="player-lfg-days">${renderPlayerWeekdayRangeI18n(group.startId, group.endId)}</span>
        <span class="player-lfg-sep">·</span>
        <span class="player-lfg-time">${escapeHtml(group.start_time)} – ${escapeHtml(group.end_time)}</span>
      </li>`
  ).join('');

  return `<ul class="player-lfg-schedule-list">${items}</ul>`;
}

function renderPlayerLfgActivityBadges(activityType) {
  const ids = parseActivityTypeIds(activityType);
  if (!ids.length) return '';
  return ids.map((id) => {
    const labelKey = activityTypeLabelKey(id);
    const label = activityTypeLabel(id) || id;
    const i18nAttr = labelKey ? ` data-i18n="${labelKey}"` : '';
    return `<span class="avail-type-badge avail-type-badge--${escapeHtml(id)}"><span${i18nAttr}>${escapeHtml(label)}</span></span>`;
  }).join('');
}

function renderPlayerHeroResiLine(resilienceLevel) {
  const level = Number(resilienceLevel) || 0;
  if (level <= 0) return '';
  return `<div class="player-hero-resi mt-1">
      <span class="avail-resi-badge player-hero-resi-badge" data-i18n="avail.browse.resiBadge" data-i18n-vars='{"level":${level}}'>RESI ${level}</span>
    </div>`;
}

function defSpellsPanelSlotsClass(slotCount) {
  const n = Math.max(1, Number(slotCount) || 3);
  return ` player-log-def-spells--slots-${n}`;
}

function wrapLogDefSpellsHtml(spells, slotCount) {
  const n = Math.max(1, Number(slotCount) || 3);
  const slotsClass = defSpellsPanelSlotsClass(n);
  return `<span class="player-log-def-spells player-log-def-spells--fixed${slotsClass}" style="--def-slots:${n}">${spells}</span>`;
}

function renderLogDefLoadingReserve(specName = '', className = '') {
  const specSlots = defTooltipSlotsForSpec(specName, className);
  const count = specSlots?.length || 3;
  const slots = Array.from({ length: count }, () =>
    '<span class="player-log-def-spell"><span class="player-log-def-count">0</span><span class="player-log-def-icon player-log-def-icon--empty" aria-hidden="true"></span></span>'
  ).join('');
  return `<span class="player-log-slot__reserve" aria-hidden="true">${wrapLogDefSpellsHtml(slots, count)}</span>`;
}

function renderLogInsightLoadingSlot(runId, field, { specName = '', className = '' } = {}) {
  const defCellClass = field === 'def' ? ' player-log-def-cell' : '';
  const deathsCellClass = field === 'deaths' ? ' player-log-deaths-cell' : '';
  const dpsCellClass = field === 'dps' ? ' player-log-dps-metric' : '';
  let reserve = '';
  if (field === 'dps') {
    reserve = '<span class="player-log-slot__reserve player-log-slot__reserve--dps" aria-hidden="true">188K DPS</span>';
  } else if (field === 'deaths') {
    reserve = '<span class="player-log-slot__reserve" aria-hidden="true">0</span>';
  } else if (field === 'def') {
    reserve = renderLogDefLoadingReserve(specName, className);
  }
  return `<span class="player-log-slot player-log-slot--loading player-log-metric${defCellClass}${deathsCellClass}${dpsCellClass}" data-log-run-id="${escapeHtml(String(runId))}" data-log-field="${escapeHtml(field)}" aria-busy="true">
        ${reserve}<i class="fa-solid fa-circle-notch fa-spin" aria-hidden="true"></i>
      </span>`;
}

function renderLogDefSpellsHtml(defCasts, { specName = '', className = '' } = {}) {
  const slots = defTooltipSlotData(defCasts, specName, className);
  if (slots?.length) {
    return slots.map((slot) => {
      const icon = slot.icon
        ? `<img src="${escapeHtml(slot.icon)}" class="player-log-def-icon" alt="">`
        : '<span class="player-log-def-icon player-log-def-icon--empty" aria-hidden="true"></span>';
      const count = String(slot.count ?? 0);
      const zeroClass = slot.count ? '' : ' player-log-def-count--zero';
      return `<span class="player-log-def-spell" title="${escapeHtml(slot.name)}"><span class="player-log-def-count player-log-metric player-log-dps-metric tabular-nums${zeroClass}">${escapeHtml(count)}</span>${icon}</span>`;
    }).join('');
  }
  const filteredCasts = filterDefCastsForSpec(defCasts, specName, className);
  if (!filteredCasts.length) return '';
  return filteredCasts.map((cast) => {
    const icon = cast.icon
      ? `<img src="${escapeHtml(cast.icon)}" class="player-log-def-icon" alt="">`
      : '';
    return `<span class="player-log-def-spell" title="${escapeHtml(cast.name)}"><span class="player-log-def-count player-log-metric player-log-dps-metric tabular-nums">${cast.count}</span>${icon}</span>`;
  }).join('');
}

function renderLogDefDisplayHtml(defCasts, specName, className = '') {
  const casts = Array.isArray(defCasts) ? defCasts : [];
  const specSlots = defTooltipSlotsForSpec(specName, className);
  const spells = renderLogDefSpellsHtml(casts, { specName, className });
  if (!spells && !specSlots.length) return '';
  if (specSlots.length) {
    return wrapLogDefSpellsHtml(spells, specSlots.length);
  }
  return wrapLogDefSpellsHtml(spells, 3);
}

function renderLogDefTooltipInnerHtml(row, { specName = '', className = '' } = {}) {
  const inner = renderLogDefDisplayHtml(row?.defCasts || [], specName, className);
  if (inner) return inner;
  const allowed = allowedDefensiveNames(specName, className);
  if (row?.defSummary && allowed.size) {
    const filteredSummary = String(row.defSummary)
      .split('·')
      .map((part) => part.trim())
      .filter((part) => {
        const match = part.match(/^(\d+)×\s*(.+)$/);
        return match && allowed.has(match[2].trim());
      })
      .join(' · ');
    if (filteredSummary) {
      return `<span class="player-log-def-tooltip-text">${escapeHtml(filteredSummary)}</span>`;
    }
  }
  return '';
}

function renderLogColumnHeader(labelKey, tipKey, colClass = '') {
  const colCls = colClass ? ` ${colClass}` : '';
  return `<th class="text-center py-4 player-log-col-head${colCls}" data-i18n="${labelKey}" data-i18n-title="${tipKey}"></th>`;
}

function renderLogDefCell(runId, row, run, { specName = '', className = '' } = {}) {
  if (logInsightsStillPending(run, row)) {
    return renderLogInsightLoadingSlot(runId, 'def', { specName, className });
  }
  let inner = renderLogDefTooltipInnerHtml(row, { specName, className });
  if (!inner && logMetricResolved(run, row)) {
    inner = renderLogDefDisplayHtml([], specName, className);
  }
  if (!inner) {
    if (logMetricResolved(run, row)) {
      return `<span class="player-log-slot player-log-def-cell player-log-metric text-zinc-600" data-log-run-id="${escapeHtml(String(runId))}" data-log-field="def">n/a</span>`;
    }
    return renderLogInsightLoadingSlot(runId, 'def', { specName, className });
  }
  return `<span class="player-log-slot player-log-def-cell" data-log-run-id="${escapeHtml(String(runId))}" data-log-field="def">${inner}</span>`;
}

function renderPlayerDpsKeyTipScript(cspNonce = '') {
  return inlineScript(cspNonce, `(function () {
      var layer = null;
      var activeSlot = null;
      var scope = null;

      function ensureLayer() {
        if (layer) return layer;
        layer = document.createElement('div');
        layer.id = 'player-log-dps-key-floating-tooltip';
        layer.className = 'player-log-dps-key-floating-tooltip';
        layer.setAttribute('role', 'tooltip');
        document.body.appendChild(layer);
        return layer;
      }

      function hideLayer() {
        if (!layer) return;
        layer.classList.remove('is-visible', 'is-below');
        layer.innerHTML = '';
        activeSlot = null;
      }

      function tipLabel(metric) {
        var key = (metric === 'key') ? 'player.log.dps.keyPctLabel' : 'player.log.dps.parsePctLabel';
        if (window.guezI18n && typeof window.guezI18n.t === 'function') {
          var label = window.guezI18n.t(key);
          if (label && label !== key) return label;
        }
        return metric === 'key' ? 'Key %:' : 'Parse %:';
      }

      function buildTipHtml(pct, color, metric) {
        var valueStyle = color ? (' style="color:' + color + '"') : '';
        return '<span class="player-log-dps-key-tip">' +
          '<span class="player-log-dps-key-tip-label">' + tipLabel(metric) + ' </span>' +
          '<span class="player-log-dps-key-tip-value"' + valueStyle + '>' + pct + '</span>' +
          '</span>';
      }

      function showLayer(slot) {
        var pct = slot.getAttribute('data-dps-key-pct');
        if (!pct) return;
        var color = slot.getAttribute('data-dps-key-pct-color') || slot.style.color || '';
        var metric = slot.getAttribute('data-dps-pct-metric') || 'key';
        var tip = ensureLayer();
        var rect = slot.getBoundingClientRect();
        tip.innerHTML = buildTipHtml(pct, color, metric);
        tip.classList.remove('is-below', 'is-visible');
        tip.style.left = '-9999px';
        tip.style.top = '0';
        tip.classList.add('is-visible', 'is-below');
        var tipRect = tip.getBoundingClientRect();
        var placeBelow = (window.innerHeight - rect.bottom) >= (tipRect.height + 10)
          || (window.innerHeight - rect.bottom) >= rect.top;
        tip.style.left = (rect.left + rect.width / 2) + 'px';
        if (placeBelow) {
          tip.style.top = (rect.bottom + 8) + 'px';
          tip.classList.add('is-below');
        } else {
          tip.style.top = (rect.top - 8) + 'px';
          tip.classList.remove('is-below');
        }
      }

      function activateSlot(slot) {
        if (!slot || slot === activeSlot) return;
        activeSlot = slot;
        showLayer(slot);
      }

      function dpsKeySlot(target) {
        return target && target.closest ? target.closest('[data-dps-key-pct]') : null;
      }

      function bindScope(root) {
        if (!root || root === scope) return;
        scope = root;
        scope.addEventListener('mouseover', function (e) {
          var slot = dpsKeySlot(e.target);
          if (!slot || !scope.contains(slot)) return;
          activateSlot(slot);
        });
        scope.addEventListener('mouseout', function (e) {
          var slot = dpsKeySlot(e.target);
          if (!slot || activeSlot !== slot) return;
          var next = e.relatedTarget;
          if (next && slot.contains(next)) return;
          hideLayer();
        });
        scope.addEventListener('focusin', function (e) {
          var slot = dpsKeySlot(e.target);
          if (slot) activateSlot(slot);
        });
        scope.addEventListener('focusout', function (e) {
          var slot = dpsKeySlot(e.target);
          if (!slot || activeSlot !== slot) return;
          var next = e.relatedTarget;
          if (next && slot.contains(next)) return;
          hideLayer();
        });
      }

      function refreshDpsKeyPercentTips(root) {
        var nodes;
        if (root && root.getAttribute && root.getAttribute('data-dps-key-pct')) {
          nodes = [root];
        } else {
          var queryRoot = root && root.querySelectorAll ? root : document;
          nodes = queryRoot.querySelectorAll('[data-dps-key-pct]');
        }
        Array.prototype.forEach.call(nodes, function (slot) {
          slot.removeAttribute('title');
          if (activeSlot === slot) showLayer(slot);
        });
      }
      window.guezRefreshDpsKeyPercentTips = refreshDpsKeyPercentTips;

      function boot() {
        var page = document.getElementById('player-page') || document;
        bindScope(page);
        refreshDpsKeyPercentTips(page);
      }
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
      } else {
        boot();
      }
      window.addEventListener('guez:langchange', boot);
    })();`);
}

function logUrlStillPending(run, row) {
  return runWclUrlState(run, row) === undefined;
}

function logInsightsStillPending(run, row) {
  if (logUrlStillPending(run, row)) return true;
  if (!runHasWclLog(run, row)) return false;
  return !(run?.wcl_insights_resolved || run?.wcl_insights_ready || row?.insightsResolved);
}

function logMetricResolved(run, row) {
  if (logInsightsStillPending(run, row)) return false;
  return Boolean(
    run?.wcl_insights_resolved
    || run?.wcl_insights_ready
    || row?.insightsResolved
  );
}

function logDpsStillPending(run, row) {
  const urlState = runWclUrlState(run, row);
  if (urlState === undefined) return true;
  if (urlState === null) return false;
  if (row?.dps || run?.wcl_metric_label) return false;
  if (row?.dpsPending || !run?.wcl_metric_label) return true;
  return false;
}

function logDpsResolved(run, row) {
  const urlState = runWclUrlState(run, row);
  if (urlState === null) return true;
  if (urlState) return false;
  if (row?.dpsPending || run?.wcl_metric_label === undefined) return false;
  return row?.dps === null;
}

function renderLogDeathsCell(runId, row, run) {
  if (logInsightsStillPending(run, row)) {
    return renderLogInsightLoadingSlot(runId, 'deaths');
  }
  const deaths = row?.deaths;
  if (deaths == null) {
    if (logMetricResolved(run, row)) {
      return `<span class="player-log-slot player-log-metric text-zinc-600" data-log-run-id="${escapeHtml(String(runId))}" data-log-field="deaths">n/a</span>`;
    }
    return renderLogInsightLoadingSlot(runId, 'deaths');
  }
  const cls = deaths === 0 ? 'text-emerald-400' : 'text-red-400';
  return `<span class="player-log-slot player-log-metric ${cls}" data-log-run-id="${escapeHtml(String(runId))}" data-log-field="deaths">${deaths}</span>`;
}

function formatLogDpsKeyPercent(percent) {
  if (percent == null || percent === '') return null;
  const n = Number(percent);
  if (!Number.isFinite(n)) return null;
  const rounded = Math.round(n * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

function renderLogDpsKeyPercentTipAttrs(row) {
  const pct = formatLogDpsKeyPercent(row?.dpsKeyPercent);
  if (pct == null) return '';
  const colorAttr = row?.dpsColor ? ` data-dps-key-pct-color="${escapeHtml(row.dpsColor)}"` : '';
  const metric = row?.dpsKeyPercentMetric === 'dps' ? 'dps' : 'key';
  return ` data-dps-key-pct="${escapeHtml(pct)}" data-dps-pct-metric="${metric}"${colorAttr}`;
}

function runHasWclLog(run, row) {
  const url = runWclUrlState(run, row);
  return url !== undefined && url !== null;
}

function renderLogDpsCell(runId, row, run) {
  if (logDpsStillPending(run, row)) {
    return renderLogInsightLoadingSlot(runId, 'dps');
  }
  if (!row?.dps) {
    if (logDpsResolved(run, row)) {
      return `<span class="player-log-slot player-log-metric player-log-dps-metric text-zinc-600" data-log-run-id="${escapeHtml(String(runId))}" data-log-field="dps">n/a</span>`;
    }
    return renderLogInsightLoadingSlot(runId, 'dps');
  }
  const colorStyle = row.dpsColor ? ` style="color:${escapeHtml(row.dpsColor)}"` : '';
  const mutedClass = row.dpsColor ? '' : ' text-zinc-300';
  const tipAttrs = renderLogDpsKeyPercentTipAttrs(row);
  const tipClass = tipAttrs ? ' player-log-dps-cell--has-key-pct' : '';
  return `<span class="player-log-slot player-log-metric player-log-dps-metric${mutedClass}${tipClass}" data-log-run-id="${escapeHtml(String(runId))}" data-log-field="dps"${tipAttrs}${colorStyle}>${escapeHtml(row.dps)}</span>`;
}

function formatRunScorePoints(run) {
  const score = Number(run?.score);
  if (!Number.isFinite(score) || score <= 0) return null;
  return (Math.round(score * 10) / 10).toFixed(1);
}

function renderRunRemainingCell(run, { textClass = 'text-sm text-emerald-400/90' } = {}) {
  const display = run?.time_remaining_display || '…';
  const scorePts = formatRunScorePoints(run);
  const tipAttr = scorePts
    ? ` data-i18n-title="player.remaining.scoreTip" data-i18n-vars='${JSON.stringify({ score: scorePts })}' title="+${escapeHtml(scorePts)} pts"`
    : '';
  const tipClass = scorePts ? ' player-remaining-cell--has-score' : '';
  return `<span class="player-remaining-cell ${textClass}${tipClass}"${tipAttr}>${escapeHtml(display)}</span>`;
}

function renderLogRemainingCell(run) {
  return renderRunRemainingCell(run);
}

function runWclUrlState(run, row) {
  if (row?.wclUrl !== undefined) return row.wclUrl;
  return run?.wcl_url;
}

const PLAYER_LOG_WCL_ICON = 'https://assets.rpglogs.com/img/warcraft/favicon.png?v=4';

function rowShowsHiddenRankings(run, row) {
  const hidden = Boolean(row?.wclRankingsHidden || run?.wcl_rankings_hidden);
  if (!hidden) return false;
  return runWclUrlState(run, row) === null || Boolean(row?.wclLogMissing);
}

function renderLogHiddenRankingsMetricsLabel() {
  const labelFallback = 'The rankings for this character have been hidden by the owner.';
  return {
    tipAttr: ' data-i18n-title="player.log.hiddenRankingsTip"',
    html: `<span class="player-log-hidden-rankings-label"><img class="player-log-no-wcl-wcl-icon" src="${PLAYER_LOG_WCL_ICON}" width="14" height="14" alt=""><span class="player-log-hidden-rankings-text" data-i18n="player.log.hiddenRankings">${escapeHtml(labelFallback)}</span></span>`
  };
}

function renderLogHiddenRankingsMetricsCell(runId) {
  const { tipAttr, html } = renderLogHiddenRankingsMetricsLabel();
  return `<td colspan="3" class="py-4 px-3 text-center align-middle player-log-metric-cell player-log-hidden-rankings player-log-hidden-rankings--cell" data-log-run-id="${escapeHtml(String(runId))}" data-log-metrics="hidden-rankings"${tipAttr}>
      ${html}
    </td>`;
}

function renderLogHiddenRankingsMetricsMobile(runId) {
  const { tipAttr, html } = renderLogHiddenRankingsMetricsLabel();
  return `<div class="player-log-card-hidden-rankings mt-4 pt-3 border-t border-zinc-700 text-center player-log-hidden-rankings player-log-hidden-rankings--card" data-log-run-id="${escapeHtml(String(runId))}" data-log-metrics="hidden-rankings"${tipAttr}>
      ${html}
    </div>`;
}

function renderLogNoWclMetricsLabel(runId, mythicLevel) {
  const level = Number(mythicLevel);
  const vars = Number.isFinite(level) ? ` data-i18n-vars='{"level":${level}}'` : '';
  const labelFallback = Number.isFinite(level) ? `No log · +${level}` : 'No log';
  const tipAttr = Number.isFinite(level)
    ? ` data-i18n-title="player.log.noWclTip" data-i18n-vars='{"level":${level}}'`
    : '';
  return {
    tipAttr,
    vars,
    labelFallback,
    html: `<span class="player-log-no-wcl-label"><img class="player-log-no-wcl-wcl-icon" src="${PLAYER_LOG_WCL_ICON}" width="14" height="14" alt=""><span class="player-log-no-wcl-text" data-i18n="player.log.noWcl"${vars}>${escapeHtml(labelFallback)}</span></span>`
  };
}

function renderLogNoWclMetricsCell(runId, mythicLevel) {
  const { tipAttr, html } = renderLogNoWclMetricsLabel(runId, mythicLevel);
  return `<td colspan="3" class="py-4 px-3 text-center align-middle player-log-metric-cell player-log-no-wcl player-log-no-wcl--cell" data-log-run-id="${escapeHtml(String(runId))}" data-log-metrics="missing"${tipAttr}>
      ${html}
    </td>`;
}

function renderLogNoWclMetricsMobile(runId, mythicLevel) {
  const { tipAttr, html } = renderLogNoWclMetricsLabel(runId, mythicLevel);
  return `<div class="player-log-card-no-wcl mt-4 pt-3 border-t border-zinc-700 text-center player-log-no-wcl player-log-no-wcl--card" data-log-run-id="${escapeHtml(String(runId))}" data-log-metrics="missing"${tipAttr}>
      ${html}
    </div>`;
}

function renderLogGatedPlaceholderDps(run) {
  const seed = Number(run?.keystone_run_id) || Number(run?.mythic_level) || 1;
  const dps = 170 + (seed % 90);
  return `<span class="player-log-metric player-log-dps-metric player-log-gated-placeholder text-emerald-400/80">${dps}K DPS</span>`;
}

function renderLogGatedPlaceholderDeaths(run) {
  const deaths = (Number(run?.keystone_run_id) || 0) % 4;
  const cls = deaths === 0 ? 'text-emerald-400' : 'text-red-400';
  return `<span class="player-log-metric player-log-gated-placeholder ${cls}">${deaths}</span>`;
}

function renderLogGatedPlaceholderDef() {
  return `<span class="player-log-def-spells player-log-def-spells--fixed player-log-gated-placeholder" style="--def-slots:3" aria-hidden="true">
      <span class="player-log-def-spell"><span class="player-log-def-count">3</span><span class="player-log-gated-icon" aria-hidden="true"></span></span>
      <span class="player-log-def-spell"><span class="player-log-def-count">1</span><span class="player-log-gated-icon" aria-hidden="true"></span></span>
      <span class="player-log-def-spell"><span class="player-log-def-count">2</span><span class="player-log-gated-icon" aria-hidden="true"></span></span>
    </span>`;
}

function renderLogWipMetricPlaceholder() {
  return '<span class="player-log-metric player-log-metric--wip-placeholder text-zinc-700" aria-hidden="true">…</span>';
}

function renderLogWipMetricsCells() {
  const slot = renderLogWipMetricPlaceholder();
  return `
      <td class="py-4 text-center player-log-metric-cell player-log-metric-cell--dps player-log-metric-cell--wip">${slot}</td>
      <td class="py-4 text-center player-log-metric-cell player-log-metric-cell--deaths player-log-metric-cell--wip">${slot}</td>
      <td class="py-4 text-center player-log-metric-cell player-log-metric-cell--def player-log-metric-cell--wip">${slot}</td>`;
}

function renderLogWipMetricsMobileBlock() {
  const slot = renderLogWipMetricPlaceholder();
  return `
      <div class="player-log-card-metrics player-log-card-metrics--wip grid grid-cols-3 gap-2 mt-4 pt-3 border-t border-zinc-800">
        <div class="text-center min-w-0">
          <div class="text-[10px] text-zinc-500 uppercase tracking-wide" data-i18n="player.log.col.dps">DPS</div>
          <div class="mt-1 flex justify-center">${slot}</div>
        </div>
        <div class="text-center min-w-0">
          <div class="text-[10px] text-zinc-500 uppercase tracking-wide" data-i18n="player.log.col.deaths">Deaths</div>
          <div class="mt-1 flex justify-center">${slot}</div>
        </div>
        <div class="text-center min-w-0">
          <div class="text-[10px] text-zinc-500 uppercase tracking-wide" data-i18n="player.log.col.def">Def %</div>
          <div class="mt-1 flex justify-center">${slot}</div>
        </div>
      </div>`;
}

function renderLogMetricsWipOverlay({ compact = false } = {}) {
  const compactClass = compact ? ' player-log-wip-overlay--compact' : '';
  return `
    <div class="player-log-wip-overlay${compactClass}" role="status" aria-label="Work in progress">
      <span class="player-log-wip-overlay__label" data-i18n="player.log.wip">Work in progress</span>
    </div>`;
}

function renderLogGatedMetricsCells(run) {
  return `
      <td class="py-4 text-center player-log-metric-cell player-log-metric-cell--dps player-log-metric-cell--gated">${renderLogGatedPlaceholderDps(run)}</td>
      <td class="py-4 text-center player-log-metric-cell player-log-metric-cell--deaths player-log-metric-cell--gated">${renderLogGatedPlaceholderDeaths(run)}</td>
      <td class="py-4 text-center player-log-metric-cell player-log-metric-cell--def player-log-metric-cell--gated">${renderLogGatedPlaceholderDef()}</td>`;
}

function renderLogGatedMetricsMobileBlock(run) {
  return `
      <div class="player-log-card-metrics player-log-card-metrics--gated grid grid-cols-3 gap-2 mt-4 pt-3 border-t border-zinc-800">
        <div class="text-center min-w-0">
          <div class="text-[10px] text-zinc-500 uppercase tracking-wide" data-i18n="player.log.col.dps">DPS</div>
          <div class="mt-1 flex justify-center">${renderLogGatedPlaceholderDps(run)}</div>
        </div>
        <div class="text-center min-w-0">
          <div class="text-[10px] text-zinc-500 uppercase tracking-wide" data-i18n="player.log.col.deaths">Deaths</div>
          <div class="mt-1 flex justify-center">${renderLogGatedPlaceholderDeaths(run)}</div>
        </div>
        <div class="text-center min-w-0">
          <div class="text-[10px] text-zinc-500 uppercase tracking-wide" data-i18n="player.log.col.def">Def %</div>
          <div class="mt-1 flex justify-center">${renderLogGatedPlaceholderDef()}</div>
        </div>
      </div>`;
}

function renderLogPanelGateOverlay({ compact = false } = {}) {
  const compactClass = compact ? ' player-log-gate-overlay--compact' : '';
  return `
    <div class="player-log-gate-overlay${compactClass}" role="status">
      <div class="player-log-gate-overlay__panel">
        <p class="player-log-gate-overlay__title" data-i18n="player.log.gated.title">Members only</p>
        <p class="player-log-gate-overlay__body" data-i18n="player.log.gated.body">Raider.io timed keys and Warcraft Logs metrics (DPS, deaths, defensives) in one panel.</p>
        <div class="player-log-gate-overlay__actions">
          <a href="/register" class="player-log-gate-overlay__cta" data-i18n="player.log.gated.cta">Create a free account</a>
          <a href="/demo" class="player-log-gate-overlay__demo" data-i18n="player.log.gated.demo">Preview on /demo</a>
        </div>
        <p class="player-log-gate-overlay__login">
          <span data-i18n="player.log.gated.hasAccount">Already have an account?</span>
          <a href="/login" class="player-log-gate-overlay__login-link" data-i18n="player.log.gated.login">Log in</a>
        </p>
      </div>
    </div>`;
}

function renderLogPanelQuotaOverlay(quota, { compact = false } = {}) {
  const compactClass = compact ? ' player-log-gate-overlay--compact' : '';
  const resetMin = Math.max(1, Math.ceil((Number(quota?.pointsResetIn) || 0) / 60));
  const vars = ` data-i18n-vars='{"min":${resetMin}}'`;
  return `
    <div class="player-log-gate-overlay${compactClass}" role="status">
      <div class="player-log-gate-overlay__panel">
        <p class="player-log-gate-overlay__title" data-i18n="player.log.quota.title">Come back later</p>
        <p class="player-log-gate-overlay__body" data-i18n="player.log.quota.body"${vars}>Warcraft Logs API usage is full. Come back after the hourly reset (about ${resetMin} min).</p>
      </div>
    </div>`;
}

function renderLogMetricsMobileBlock(runId, run, row, { specName = '', className = '', metricsGated = false, metricsWip = false, metricsPaused = false } = {}) {
  if (metricsWip) return renderLogWipMetricsMobileBlock();
  if (metricsGated || metricsPaused) return renderLogGatedMetricsMobileBlock(run);
  if (rowShowsHiddenRankings(run, row)) {
    return renderLogHiddenRankingsMetricsMobile(runId);
  }
  if (runWclUrlState(run, row) === null || row?.wclLogMissing) {
    return renderLogNoWclMetricsMobile(runId, run.mythic_level);
  }
  return `
      <div class="player-log-card-metrics grid grid-cols-3 gap-2 mt-4 pt-3 border-t border-zinc-800" data-log-metrics-grid="${escapeHtml(String(runId))}">
        <div class="text-center min-w-0">
          <div class="text-[10px] text-zinc-500 uppercase tracking-wide" data-i18n="player.log.col.dps">DPS</div>
          <div class="mt-1 flex justify-center">${renderLogDpsCell(runId, row, run)}</div>
        </div>
        <div class="text-center min-w-0">
          <div class="text-[10px] text-zinc-500 uppercase tracking-wide" data-i18n="player.log.col.deaths">Deaths</div>
          <div class="mt-1 flex justify-center">${renderLogDeathsCell(runId, row, run)}</div>
        </div>
        <div class="text-center min-w-0">
          <div class="text-[10px] text-zinc-500 uppercase tracking-wide" data-i18n="player.log.col.def">Def %</div>
          <div class="mt-1 flex justify-center">${renderLogDefCell(runId, row, run, { specName, className })}</div>
        </div>
      </div>`;
}

function renderLogMetricsCells(runId, run, row, { specName = '', className = '', metricsGated = false, metricsWip = false, metricsPaused = false } = {}) {
  if (metricsWip) return renderLogWipMetricsCells();
  if (metricsGated || metricsPaused) return renderLogGatedMetricsCells(run);
  if (rowShowsHiddenRankings(run, row)) {
    return renderLogHiddenRankingsMetricsCell(runId);
  }
  if (runWclUrlState(run, row) === null || row?.wclLogMissing) {
    return renderLogNoWclMetricsCell(runId, run.mythic_level);
  }
  return `
      <td class="py-4 text-center player-log-metric-cell player-log-metric-cell--dps">${renderLogDpsCell(runId, row, run)}</td>
      <td class="py-4 text-center player-log-metric-cell player-log-metric-cell--deaths">${renderLogDeathsCell(runId, row, run)}</td>
      <td class="py-4 text-center player-log-metric-cell player-log-metric-cell--def">${renderLogDefCell(runId, row, run, { specName, className })}</td>`;
}

function logMetricSlotPending(run, row, field) {
  if (runWclUrlState(run, row) === null) return false;
  if (field === 'dps') return logDpsStillPending(run, row);
  return logInsightsStillPending(run, row);
}

function countLogPanelMetricProgress(logRuns, initialRows = {}) {
  let total = 0;
  let pending = 0;
  let fetchNeeded = false;
  for (const run of logRuns || []) {
    const row = initialRows[String(run.keystone_run_id)] || baseRowFromRun(run);
    if (rowShowsHiddenRankings(run, row)) continue;
    if (runWclUrlState(run, row) === null) continue;
    if (runWclUrlState(run, row) === undefined) fetchNeeded = true;
    for (const field of ['dps', 'deaths', 'def']) {
      total += 1;
      if (logMetricSlotPending(run, row, field)) pending += 1;
    }
    if (row.wclUrl === undefined) fetchNeeded = true;
    if (run.wcl_url && !row.insightsResolved) fetchNeeded = true;
    if (row.dpsPending || (run.wcl_url && run.wcl_metric_label === undefined)) fetchNeeded = true;
    if (run.wcl_url && (row.dpsParseStale || !row.dpsColor || row.dpsKeyPercent == null)) fetchNeeded = true;
  }
  if (pending > 0) fetchNeeded = true;
  if (timedRunsNeedLogPanelFetch(logRuns)) fetchNeeded = true;
  return { total, pending, fetchNeeded };
}

function formatWclQuotaPoints(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  const rounded = Math.round(n * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

function finalizeTimedRunsLogPanelPaused(runs) {
  for (const run of runs || []) {
    run.wcl_insights_ready = true;
    run.wcl_insights_resolved = true;
    run.wcl_metric_label = null;
    run.wcl_deaths = null;
    run.wcl_def_pct = null;
    run.wcl_def_summary = null;
    run.wcl_def_casts = [];
  }
}

function renderWclQuotaPausedBanner(quota) {
  if (!quota?.limitPerHour) return '';
  const resetMin = Math.max(1, Math.ceil((Number(quota.pointsResetIn) || 0) / 60));
  const pct = Math.round(wclQuotaUsageRatio(quota) * 1000) / 10;
  return `
    <div class="player-wcl-quota-paused mt-3 px-4 py-3 bg-amber-950/30 border border-amber-700/40 rounded-lg text-xs text-amber-200/90 leading-relaxed">
      <p class="m-0 font-medium text-amber-100/95">WCL metrics temporarily unavailable</p>
      <p class="m-0 mt-1 text-amber-200/80">DPS, Deaths and Def % will not load while API usage is above 80% (${pct}% used). Metrics resume after the hourly reset (~${resetMin} min). You can still open Warcraft Logs using the <strong class="font-semibold text-amber-100/90">WCL icon</strong> on each run.</p>
    </div>`;
}

function renderWclRateLimitPanel(quota, { fullWidth = false } = {}) {
  if (!quota?.limitPerHour) return '';
  const widthClass = fullWidth ? ' player-wcl-quota--full' : '';
  const spent = Number(quota.pointsSpentThisHour) || 0;
  const limit = Number(quota.limitPerHour) || 0;
  const remaining = Math.max(0, limit - spent);
  const pct = limit > 0 ? Math.min(100, (spent / limit) * 100) : 0;
  const resetMin = Math.max(1, Math.ceil((Number(quota.pointsResetIn) || 0) / 60));
  const tier = wclTierLabelFromLimit(limit);
  const barColor = pct >= 90 ? '#ef4444' : pct >= 70 ? '#f59e0b' : '#d97706';
  const spentLabel = formatWclQuotaPoints(spent);
  const limitLabel = formatWclQuotaPoints(limit);
  const remainingLabel = formatWclQuotaPoints(remaining);

  return `
    <div class="player-wcl-quota${widthClass} mt-3 px-4 py-3 bg-zinc-900 border border-zinc-800 rounded-lg text-xs">
      <div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 mb-2">
        <span class="uppercase tracking-wide text-zinc-500">WCL API usage</span>
        <span class="font-mono text-zinc-300">
          ${spentLabel} / ${limitLabel} pts this hour
          <span class="text-zinc-600 mx-1">·</span>
          <span class="text-zinc-500">${escapeHtml(tier)}</span>
        </span>
      </div>
      <div class="h-1.5 bg-zinc-800 rounded-full overflow-hidden" role="progressbar" aria-valuemin="0" aria-valuemax="${Math.round(limit)}" aria-valuenow="${Math.round(spent)}">
        <div class="h-full rounded-full transition-all" style="width:${pct.toFixed(1)}%;background:${barColor}"></div>
      </div>
      <div class="mt-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-zinc-500">
        <span>${remainingLabel} pts remaining</span>
        <span>Resets in ~${resetMin} min</span>
      </div>
    </div>`;
}

function renderWclHealthAuditPanel(realmSlug, displayName, cspNonce = '', csrfToken = '') {
  const apiPath = '/api/wcl-health/audit';
  return `
    <div class="player-wcl-health-audit player-wcl-quota--full px-4 py-3 bg-zinc-900 border border-zinc-800 rounded-lg text-xs" id="player-wcl-health-audit">
      <div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 mb-2">
        <div>
          <div class="uppercase tracking-wide text-zinc-500">WCL health audit</div>
          <p class="m-0 mt-1 text-zinc-500 leading-relaxed">Probe latence site + API WCL pour ce perso. Utile quand guez.io mouline mais WCL semble aussi lent en manuel.</p>
        </div>
        <button type="button" id="player-wcl-health-run" class="shrink-0 px-3 py-1.5 text-xs font-medium rounded border border-zinc-700 text-zinc-200 hover:border-accent hover:text-accent transition-colors">
          Lancer l'audit
        </button>
      </div>
      <div id="player-wcl-health-verdict" class="hidden player-wcl-health-verdict mb-2 px-3 py-2 rounded border text-sm leading-relaxed" role="status" aria-live="polite"></div>
      <p id="player-wcl-health-status" class="m-0 mb-2 text-zinc-500 tabular-nums min-h-[1rem]">Prêt.</p>
      <div id="player-wcl-health-table-wrap" class="hidden overflow-x-auto">
        <table class="w-full text-xs player-wcl-health-table">
          <thead>
            <tr class="text-zinc-500 border-b border-zinc-800">
              <th class="text-left py-1.5 pr-3 font-medium">Probe</th>
              <th class="text-right py-1.5 pr-3 font-medium">ms</th>
              <th class="text-left py-1.5 pr-3 font-medium">Statut</th>
              <th class="text-left py-1.5 font-medium">Détail</th>
            </tr>
          </thead>
          <tbody id="player-wcl-health-rows"></tbody>
        </table>
      </div>
    </div>
    ${inlineScript(cspNonce, `(function () {
      var apiPath = ${JSON.stringify(apiPath)};
      var playerName = ${JSON.stringify(displayName || '')};
      var realmSlug = ${JSON.stringify(realmSlug || '')};
      var csrf = ${JSON.stringify(csrfToken || '')};
      var running = false;

      var verdictEl = document.getElementById('player-wcl-health-verdict');
      var statusEl = document.getElementById('player-wcl-health-status');
      var tableWrap = document.getElementById('player-wcl-health-table-wrap');
      var rowsEl = document.getElementById('player-wcl-health-rows');
      var runBtn = document.getElementById('player-wcl-health-run');

      function bandLabel(band, ok) {
        if (!ok || band === 'fail') return 'échec';
        if (band === 'very_slow') return 'très lent';
        if (band === 'slow') return 'lent';
        if (band === 'ok') return 'ok';
        return 'rapide';
      }

      function bandClass(band, ok) {
        if (!ok || band === 'fail') return 'text-red-400';
        if (band === 'very_slow' || band === 'slow') return 'text-amber-300';
        return 'text-emerald-400';
      }

      function verdictStyle(level) {
        if (level === 'healthy') return 'player-wcl-health-verdict--healthy';
        if (level === 'rate_limited') return 'player-wcl-health-verdict--warn';
        if (level === 'degraded' || level === 'slow') return 'player-wcl-health-verdict--bad';
        return 'player-wcl-health-verdict--mixed';
      }

      function paintVerdict(verdict) {
        if (!verdictEl || !verdict) return;
        verdictEl.className = 'player-wcl-health-verdict mb-2 px-3 py-2 rounded border text-sm leading-relaxed ' + verdictStyle(verdict.level);
        verdictEl.innerHTML = '<strong class="font-medium">' + verdict.title + '</strong><br><span class="text-zinc-300">' + verdict.summary + '</span>';
        verdictEl.classList.remove('hidden');
      }

      function paintRows(probes) {
        if (!rowsEl || !tableWrap) return;
        rowsEl.innerHTML = (probes || []).map(function (probe) {
          return '<tr class="border-b border-zinc-800/80">'
            + '<td class="py-1.5 pr-3 text-zinc-300">' + probe.label + '</td>'
            + '<td class="py-1.5 pr-3 text-right font-mono text-zinc-400">' + probe.ms + '</td>'
            + '<td class="py-1.5 pr-3 ' + bandClass(probe.band, probe.ok) + '">' + bandLabel(probe.band, probe.ok) + '</td>'
            + '<td class="py-1.5 text-zinc-500">' + (probe.detail || '') + '</td>'
            + '</tr>';
        }).join('');
        tableWrap.classList.remove('hidden');
      }

      async function runAudit() {
        if (running || !runBtn) return;
        running = true;
        runBtn.disabled = true;
        var prevLabel = runBtn.textContent;
        runBtn.textContent = 'Audit…';
        if (statusEl) statusEl.textContent = 'Probes WCL en cours (15–30 s)…';
        if (verdictEl) verdictEl.classList.add('hidden');
        try {
          var res = await fetch(apiPath, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({ name: playerName, realmSlug: realmSlug, _csrf: csrf })
          });
          var data = await res.json();
          if (!res.ok) throw new Error(data.error || 'HTTP ' + res.status);
          paintVerdict(data.verdict);
          paintRows(data.probes);
          if (statusEl) {
            statusEl.textContent = 'Terminé en ' + data.durationMs + ' ms'
              + (data.reportCode ? ' · log ' + data.reportCode + '#' + data.fightId : '')
              + ' · ' + new Date(data.ranAt).toLocaleTimeString();
          }
        } catch (err) {
          if (statusEl) statusEl.textContent = 'Erreur: ' + (err && err.message ? err.message : String(err));
        } finally {
          running = false;
          runBtn.disabled = false;
          runBtn.textContent = prevLabel;
        }
      }

      if (runBtn) runBtn.addEventListener('click', runAudit);
    })();`)}`;
}

function resolveRunWclLinkUrl(run, row) {
  if (row?.wclUrl !== undefined) return row.wclUrl;
  return run?.wcl_url;
}

function renderPlayerTimedKeysTableRow(run, {
  rioProfileUrl,
  specName = '',
  className = '',
  metricsGated = false,
  metricsWip = false,
  metricsPaused = false
} = {}) {
  const abbr = dungeonAbbr(run);
  const title = dungeonTitle(run);
  const iconUrl = dungeonIconUrl(run);
  const runId = run.keystone_run_id;
  const row = baseRowFromRun(run);
  const rioRunUrl = run.url || rioProfileUrl;
  const noWclRow = rowShowsHiddenRankings(run, row)
    || runWclUrlState(run, row) === null
    || row?.wclLogMissing;
  const rowClass = noWclRow ? 'border-b border-zinc-800 player-log-row--no-wcl' : 'border-b border-zinc-800';
  const clearMs = Number(run.clear_time_ms);
  const parMs = Number(run.par_time_ms);
  const remainSort = Number.isFinite(clearMs) && Number.isFinite(parMs) && parMs > 0 ? String(parMs - clearMs) : '';
  return `
    <tr class="${rowClass}" data-log-row-id="${escapeHtml(String(runId))}" data-sort-level="${Number(run.mythic_level) || 0}" data-sort-remaining="${remainSort}">
      <td class="py-4 px-4 text-center align-middle">
        <div class="flex items-center justify-center gap-2.5 min-w-0">
          <img src="${iconUrl}" class="w-7 h-7 rounded shrink-0" alt="">
          <span class="font-medium truncate max-w-[4.5rem]" title="${escapeHtml(title)}">${escapeHtml(abbr)}</span>
          <span class="font-semibold text-emerald-400">+${run.mythic_level}</span>
        </div>
      </td>
      <td class="py-4 px-4 text-center text-emerald-400/90 whitespace-nowrap">${renderLogRemainingCell(run)}</td>
      ${renderLogMetricsCells(runId, run, row, { specName, className, metricsGated, metricsWip, metricsPaused })}
      <td class="py-4 pr-4 text-center" data-log-links-run-id="${escapeHtml(String(runId))}">${renderRunLinkPair(rioRunUrl, resolveRunWclLinkUrl(run, row), { runId })}</td>
    </tr>`;
}

function renderPlayerTimedKeysMobileCard(run, {
  rioProfileUrl,
  specName = '',
  className = '',
  metricsGated = false,
  metricsWip = false,
  metricsPaused = false
} = {}) {
  const abbr = dungeonAbbr(run);
  const title = dungeonTitle(run);
  const iconUrl = dungeonIconUrl(run);
  const runId = run.keystone_run_id;
  const row = baseRowFromRun(run);
  const rioRunUrl = run.url || rioProfileUrl;
  return `
      <div class="bg-zinc-900 border border-zinc-800 p-5 player-log-card" data-log-row-id="${escapeHtml(String(runId))}">
        <div class="flex justify-between items-start gap-3 mb-3">
          <div class="flex items-center gap-2.5 min-w-0">
            <img src="${iconUrl}" class="w-7 h-7 rounded shrink-0" alt="">
            <div class="min-w-0">
              <span class="font-medium" title="${escapeHtml(title)}">${escapeHtml(abbr)}</span>
              <span class="font-semibold text-emerald-400 text-xl ml-1">+${run.mythic_level}</span>
            </div>
          </div>
          <div class="text-right shrink-0">
            <div class="text-[10px] text-zinc-500 uppercase tracking-wide" data-i18n="player.col.remaining">Remaining</div>
            <div class="text-sm text-emerald-400/90 mt-1">${renderLogRemainingCell(run)}</div>
          </div>
        </div>
        ${renderLogMetricsMobileBlock(runId, run, row, { specName, className, metricsGated, metricsWip, metricsPaused })}
        <div class="mt-4 pt-3 border-t border-zinc-700 flex justify-end" data-log-links-run-id="${escapeHtml(String(runId))}">
          ${renderRunLinkPair(rioRunUrl, resolveRunWclLinkUrl(run, row), { runId })}
        </div>
      </div>`;
}

/** 2026-10-07 : tri client des colonnes Dungeon / Remaining / DPS (desc puis asc). */
function renderPlayerLogSortScript(cspNonce = '') {
  return inlineScript(cspNonce, `(function () {
      var table = document.currentScript && document.currentScript.parentNode.querySelector('table.player-log-table');
      if (!table || table.dataset.sortBound) return;
      table.dataset.sortBound = '1';
      var tbody = table.tBodies[0];
      Array.prototype.forEach.call(tbody.rows, function (tr, i) { tr.dataset.sortIdx = String(i); });
      function parseClock(t) {
        var m = String(t || '').trim().match(/^([+-])?\\s*(\\d+(?::\\d+)*)/);
        if (!m) return NaN;
        var secs = m[2].split(':').reduce(function (a, p) { return a * 60 + Number(p); }, 0);
        return (m[1] === '-' ? -1 : 1) * secs * 1000;
      }
      function dpsVal(tr) {
        var el = tr.querySelector('.player-log-dps-metric:not(.player-log-slot--loading)');
        if (!el) return NaN;
        var m = (el.textContent || '').replace(/,/g, '.').replace(/\\s/g, '').match(/(\\d+(?:\\.\\d+)?)([kKmM])?/);
        if (!m) return NaN;
        var v = parseFloat(m[1]);
        if (m[2] && /k/i.test(m[2])) v *= 1e3; else if (m[2]) v *= 1e6;
        return v;
      }
      function value(tr, key) {
        if (key === 'level') return Number(tr.dataset.sortLevel);
        if (key === 'remaining') {
          var r = tr.dataset.sortRemaining;
          if (r !== undefined && r !== '') return Number(r);
          var c = tr.querySelector('.player-remaining-cell');
          return parseClock(c && c.textContent);
        }
        return dpsVal(tr);
      }
      var heads = table.querySelectorAll('th[data-sort-key]');
      Array.prototype.forEach.call(heads, function (th) {
        var btn = th.querySelector('.player-sort-btn');
        if (!btn) return;
        btn.addEventListener('click', function () {
          var key = th.dataset.sortKey;
          var dir = th.getAttribute('aria-sort') === 'descending' ? 'ascending' : 'descending';
          Array.prototype.forEach.call(heads, function (h) {
            h.setAttribute('aria-sort', 'none');
            var ind = h.querySelector('.player-sort-ind'); if (ind) ind.textContent = '\u2195';
          });
          th.setAttribute('aria-sort', dir);
          var ind = th.querySelector('.player-sort-ind'); if (ind) ind.textContent = dir === 'descending' ? '\u25BC' : '\u25B2';
          var sign = dir === 'descending' ? -1 : 1;
          var rows = Array.prototype.slice.call(tbody.rows);
          rows.sort(function (a, b) {
            var va = value(a, key), vb = value(b, key);
            var na = !isFinite(va), nb = !isFinite(vb);
            if (na || nb) { if (na && nb) return a.dataset.sortIdx - b.dataset.sortIdx; return na ? 1 : -1; }
            if (va !== vb) return (va - vb) * sign;
            return a.dataset.sortIdx - b.dataset.sortIdx;
          });
          rows.forEach(function (tr) { tbody.appendChild(tr); });
        });
      });
    })();`);
}

function renderPlayerTimedKeysPanel(runs, {
  rioProfileUrl,
  specName = '',
  className = '',
  metricsGated = false,
  metricsWip = false,
  metricsPaused = false,
  wclQuota = null,
  cspNonce = ''
} = {}) {
  if (!runs.length) {
    return `<p class="text-zinc-400 text-sm py-6 text-center" data-i18n="player.log.empty">No timed keys to analyze.</p>`;
  }

  const showQuotaGate = Boolean(metricsPaused && !metricsGated && !metricsWip);
  const panelOpts = { rioProfileUrl, specName, className, metricsGated, metricsWip, metricsPaused: showQuotaGate };
  const tableRows = runs.map((run) => renderPlayerTimedKeysTableRow(run, panelOpts)).join('');
  const mobileCards = runs.map((run) => renderPlayerTimedKeysMobileCard(run, panelOpts)).join('');
  const gatedClass = (metricsGated || showQuotaGate) ? ' player-log-panel--gated' : '';
  const wipClass = metricsWip ? ' player-log-panel--wip' : '';
  const gatedMobileClass = (metricsGated || showQuotaGate) ? ' player-log-cards-mobile--gated' : '';
  const wipMobileClass = metricsWip ? ' player-log-cards-mobile--wip' : '';

  return `
    <div class="player-keys-panel player-log-panel${gatedClass}${wipClass} flex-1 hidden md:block bg-zinc-900 border border-zinc-800 overflow-hidden relative">
      <table class="w-full text-sm player-log-table">
        <colgroup>
          <col class="player-log-col-dungeon">
          <col class="player-log-col-remaining">
          <col class="player-log-col-dps">
          <col class="player-log-col-deaths">
          <col class="player-log-col-def">
          <col class="player-log-col-links">
        </colgroup>
        <thead class="border-b border-zinc-800">
          <tr>
            <th class="text-center py-4 px-4" data-sort-key="level" aria-sort="none"><button type="button" class="player-sort-btn"><span data-i18n="player.col.dungeon">Dungeon</span></button></th>
            <th class="text-center py-4 px-4" data-sort-key="remaining" aria-sort="none"><button type="button" class="player-sort-btn"><span data-i18n="player.col.remaining">Remaining</span></button></th>
            <th class="text-center py-4 player-log-col-head player-log-col-dps" data-i18n-title="player.log.col.dpsTip" data-sort-key="dps" aria-sort="none"><button type="button" class="player-sort-btn"><span data-i18n="player.log.col.dps">DPS</span></button></th>
            ${renderLogColumnHeader('player.log.col.deaths', 'player.log.col.deathsTip', 'player-log-col-deaths')}
            ${renderLogColumnHeader('player.log.col.def', 'player.log.col.defTip', 'player-log-col-def')}
            <th class="text-center py-4 pr-4" data-i18n="player.col.links">Links</th>
          </tr>
        </thead>
        <tbody>${tableRows}</tbody>
      </table>
      ${renderPlayerLogSortScript(cspNonce)}
      ${metricsGated ? renderLogPanelGateOverlay() : ''}
      ${showQuotaGate ? renderLogPanelQuotaOverlay(wclQuota) : ''}
      ${metricsWip ? renderLogMetricsWipOverlay() : ''}
    </div>
    <div class="md:hidden grid grid-cols-1 gap-4 player-log-cards-mobile${gatedMobileClass}${wipMobileClass} relative">
      ${mobileCards}
      ${metricsGated ? renderLogPanelGateOverlay({ compact: true }) : ''}
      ${showQuotaGate ? renderLogPanelQuotaOverlay(wclQuota, { compact: true }) : ''}
      ${metricsWip ? renderLogMetricsWipOverlay({ compact: true }) : ''}
    </div>`;
}

function timedRunsNeedLogPanelFetch(runs) {
  return (runs || []).some((run) => {
    if (run?.keystone_run_id == null) return false;
    if (run.wcl_url === undefined) return true;
    if (run.wcl_url === null) return false;
    if (run.wcl_metric_label === undefined) return true;
    if (!(run.wcl_insights_resolved || run.wcl_insights_ready)) return true;
    return false;
  });
}

function buildLogPanelInitialRows(runs) {
  const rows = {};
  for (const run of runs || []) {
    if (run?.keystone_run_id == null) continue;
    rows[String(run.keystone_run_id)] = baseRowFromRun(run);
  }
  return rows;
}

function renderPlayerLogPanelConfig(realmSlug, name, logRuns, extraRuns, playerSpecName, playerClassName, cspNonce = '', csrfToken = '', initialRows = {}, { metricsPaused = false, staticDemo = false, showWclTimer = false, playerSpecId = null } = {}) {
  if (!logRuns.length) return '';
  const apiPath = `/api/player/${encodeURIComponent(realmSlug)}/${encodeURIComponent(name)}/wcl-log-panel`;
  const wclRunsApiPath = `/api/player/${encodeURIComponent(realmSlug)}/${encodeURIComponent(name)}/wcl-runs`;
  const payload = {
    staticDemo,
    metricsPaused,
    showWclTimer: Boolean(showWclTimer),
    runs: logRuns,
    extraRuns,
    initialRows,
    apiPath,
    wclRunsApiPath,
    specName: playerSpecName || '',
    className: playerClassName || '',
    specId: Number(playerSpecId) > 0 ? Number(playerSpecId) : resolveSpecIdByNames(playerClassName, playerSpecName),
    defTooltipSlots: defTooltipSlotsForSpec(playerSpecName || '', playerClassName || ''),
    csrf: csrfToken || '',
    wclIcon: PLAYER_LOG_WCL_ICON
  };
  const json = JSON.stringify(payload).replace(/</g, '\\u003c');
  return inlineScript(cspNonce, `window.__GUEZ_LOG_PANEL__ = ${json};`);
}

function renderPlayerKeysRowSyncScript(cspNonce = '') {
  return inlineScript(cspNonce, `(function () {
      var DESKTOP_MQ = window.matchMedia('(min-width: 1024px)');
      var resizeTimer = null;
      var observer = null;

      function leftTable() {
        return document.querySelector('.player-keys-columns .player-log-panel .player-log-table');
      }

      function rightTable() {
        return document.querySelector('.player-keys-columns .player-recent-keys-panel .player-recent-keys-table');
      }

      function clearHeights(table) {
        if (!table) return;
        table.querySelectorAll('thead tr, tbody tr').forEach(function (tr) {
          tr.style.height = '';
          tr.style.minHeight = '';
        });
      }

      function pairRows(leftRow, rightRow) {
        if (leftRow) {
          leftRow.style.height = '';
          leftRow.style.minHeight = '';
        }
        if (rightRow) {
          rightRow.style.height = '';
          rightRow.style.minHeight = '';
        }
        if (!leftRow || !rightRow) return;
        var h = Math.max(leftRow.getBoundingClientRect().height, rightRow.getBoundingClientRect().height);
        if (!(h > 0)) return;
        var px = Math.ceil(h) + 'px';
        leftRow.style.height = px;
        leftRow.style.minHeight = px;
        rightRow.style.height = px;
        rightRow.style.minHeight = px;
      }

      function sync() {
        if (!DESKTOP_MQ.matches) {
          clearHeights(leftTable());
          clearHeights(rightTable());
          return;
        }
        var left = leftTable();
        var right = rightTable();
        if (!left || !right) return;
        clearHeights(left);
        clearHeights(right);
        pairRows(left.querySelector('thead tr'), right.querySelector('thead tr'));
        var leftRows = left.querySelectorAll('tbody tr');
        var rightRows = right.querySelectorAll('tbody tr');
        var count = Math.max(leftRows.length, rightRows.length);
        for (var i = 0; i < count; i += 1) {
          pairRows(leftRows[i], rightRows[i]);
        }
      }

      function scheduleSync() {
        window.requestAnimationFrame(function () {
          window.requestAnimationFrame(sync);
        });
      }

      function bindObserver() {
        if (observer) return;
        var left = leftTable();
        var right = rightTable();
        if (!left || !right || typeof ResizeObserver === 'undefined') return;
        observer = new ResizeObserver(scheduleSync);
        observer.observe(left);
        observer.observe(right);
      }

      window.guezSyncPlayerKeysRowHeights = scheduleSync;
      if (typeof DESKTOP_MQ.addEventListener === 'function') {
        DESKTOP_MQ.addEventListener('change', scheduleSync);
      } else if (typeof DESKTOP_MQ.addListener === 'function') {
        DESKTOP_MQ.addListener(scheduleSync);
      }
      window.addEventListener('resize', function () {
        window.clearTimeout(resizeTimer);
        resizeTimer = window.setTimeout(scheduleSync, 120);
      });
      window.addEventListener('guez:langchange', scheduleSync);
      function boot() {
        bindObserver();
        scheduleSync();
      }
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
      } else {
        boot();
      }
      window.addEventListener('load', scheduleSync);
    })();`);
}

function renderPlayerLogPanelBootScript(cspNonce = '') {
  return inlineScript(cspNonce, `(function () {
      var cfg = window.__GUEZ_LOG_PANEL__;
      if (!cfg || !cfg.runs || !cfg.runs.length) return;
      var staticDemo = Boolean(cfg.staticDemo);
      var metricsPaused = Boolean(cfg.metricsPaused);
      var showWclTimer = Boolean(cfg.showWclTimer);
      var runs = cfg.runs;
      var extraRuns = cfg.extraRuns || [];
      var initialRows = cfg.initialRows || {};
      var lastRows = Object.assign({}, initialRows);
      var apiPath = cfg.apiPath;
      var wclRunsApiPath = cfg.wclRunsApiPath || '';
      var specName = cfg.specName || '';
      var className = cfg.className || '';
      var specId = cfg.specId || null;
      var defTooltipSlots = cfg.defTooltipSlots || [];
      var csrf = cfg.csrf || '';
      var wclIcon = cfg.wclIcon || 'https://assets.rpglogs.com/img/warcraft/favicon.png?v=4';
      var fetchTimeoutMs = 32000;
      var hardStopMs = 60000;
      var hardStopGraceMs = 8000;
      var urlFetchTimeoutMs = 18000;
      var urlFetchMaxAttempts = 2;
      var urlResolutionDone = false;
      var fetchInFlight = false;
      var fetchDone = false;
      var fetchAttempt = 0;
      var maxFetchAttempts = 3;
      var activeController = null;
      var confirmedNoLogIds = {};
      Object.keys(initialRows).forEach(function (id) {
        var row = initialRows[id];
        if (row && (row.wclLogMissing || row.wclUrl === null || row.wclRankingsHidden)) confirmedNoLogIds[id] = true;
      });
      var timerEl = null;
      var timerStart = 0;
      var timerTick = null;

      function wclTimerLabel(key, sec) {
        if (window.guezI18n && typeof window.guezI18n.t === 'function') {
          var translated = window.guezI18n.t(key, { sec: sec });
          if (translated && translated !== key) return translated;
        }
        if (key === 'player.log.wclTimer.done') return 'WCL: done (' + sec + 's)';
        return 'WCL: loading… ' + sec + 's';
      }

      function paintWclTimer(done) {
        if (!showWclTimer) return;
        if (!timerEl) timerEl = document.getElementById('player-wcl-fetch-timer');
        if (!timerEl) return;
        var sec = Math.max(0, Math.floor((Date.now() - timerStart) / 1000));
        timerEl.classList.remove('hidden');
        timerEl.textContent = wclTimerLabel(done ? 'player.log.wclTimer.done' : 'player.log.wclTimer.loading', sec);
      }

      function startWclTimer() {
        if (!showWclTimer) return;
        if (timerTick) return;
        timerStart = Date.now();
        paintWclTimer(false);
        timerTick = window.setInterval(function () { paintWclTimer(false); }, 1000);
      }

      function stopWclTimer(done) {
        if (timerTick) window.clearInterval(timerTick);
        timerTick = null;
        if (!showWclTimer) return;
        paintWclTimer(Boolean(done));

        // Report the final accurate client time (until data is actually visible) for admin tracking
        if (done && typeof apiPath !== 'undefined' && apiPath && typeof timerStart !== 'undefined' && timerStart) {
          const finalElapsed = Date.now() - timerStart;
          fetch(apiPath, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({
              finalClientElapsedMs: finalElapsed,
              specName: (typeof specName !== 'undefined' ? specName : ''),
              className: (typeof className !== 'undefined' ? className : ''),
              specId: (typeof specId !== 'undefined' ? specId : null),
              _csrf: (typeof csrf !== 'undefined' ? csrf : '')
            })
          }).catch(function(){});
        }
      }

      function formatDpsKeyPercent(percent) {
        if (percent == null || percent === '') return null;
        var n = Number(percent);
        if (!Number.isFinite(n)) return null;
        var rounded = Math.round(n * 10) / 10;
        return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
      }

      function setDpsKeyPercentTip(slot, keyPercent, color, metric) {
        var pct = formatDpsKeyPercent(keyPercent);
        slot.classList.toggle('player-log-dps-cell--has-key-pct', Boolean(pct));
        if (!pct) {
          slot.removeAttribute('data-dps-key-pct');
          slot.removeAttribute('data-dps-key-pct-color');
          slot.removeAttribute('data-dps-pct-metric');
          slot.removeAttribute('title');
          return;
        }
        slot.setAttribute('data-dps-key-pct', pct);
        slot.setAttribute('data-dps-pct-metric', metric === 'dps' ? 'dps' : 'key');
        if (color) slot.setAttribute('data-dps-key-pct-color', color);
        else slot.removeAttribute('data-dps-key-pct-color');
        slot.removeAttribute('title');
        if (typeof window.guezRefreshDpsKeyPercentTips === 'function') {
          window.guezRefreshDpsKeyPercentTips(slot);
        }
      }

      function setDpsSlot(slot, label, color, keyPercent, keyPercentMetric) {
        slot.classList.remove('player-log-slot--loading');
        slot.removeAttribute('aria-busy');
        slot.classList.add('player-log-dps-metric');
        slot.classList.remove('text-zinc-600', 'text-zinc-300');
        slot.style.removeProperty('color');
        if (!label) {
          slot.textContent = 'n/a';
          slot.classList.add('text-zinc-600');
          setDpsKeyPercentTip(slot, null);
          return;
        }
        slot.textContent = label;
        if (color) slot.style.color = color;
        else slot.classList.add('text-zinc-300');
        setDpsKeyPercentTip(slot, keyPercent, color || '', keyPercentMetric);
      }

      function setDeathsSlot(slot, deaths) {
        slot.classList.remove('player-log-slot--loading');
        slot.removeAttribute('aria-busy');
        slot.classList.remove('text-zinc-600', 'text-emerald-400', 'text-red-400');
        if (deaths == null) {
          slot.textContent = 'n/a';
          slot.classList.add('text-zinc-600');
          return;
        }
        slot.textContent = String(deaths);
        slot.classList.add(deaths === 0 ? 'text-emerald-400' : 'text-red-400');
      }

      function renderDefSpells(defCasts) {
        var countByName = {};
        var iconByName = {};
        (defCasts || []).forEach(function (cast) {
          if (!cast || !cast.name) return;
          countByName[cast.name] = Number(cast.count) || 0;
          if (cast.icon) iconByName[cast.name] = cast.icon;
        });
        if (defTooltipSlots && defTooltipSlots.length) {
          return defTooltipSlots.map(function (slot) {
            var count = countByName[slot.name] || 0;
            var iconSrc = slot.icon || iconByName[slot.name];
            var icon = iconSrc
              ? '<img src="' + iconSrc + '" class="player-log-def-icon" alt="">'
              : '<span class="player-log-def-icon player-log-def-icon--empty" aria-hidden="true"></span>';
            var zeroClass = count ? '' : ' player-log-def-count--zero';
            return '<span class="player-log-def-spell" title="' + (slot.name || '').replace(/"/g, '&quot;') + '"><span class="player-log-def-count player-log-metric player-log-dps-metric tabular-nums' + zeroClass + '">' + String(count) + '</span>' + icon + '</span>';
          }).join('');
        }
        if (!defCasts || !defCasts.length) return '';
        var allowed = {};
        if (defTooltipSlots && defTooltipSlots.length) {
          defTooltipSlots.forEach(function (slot) { allowed[slot.name] = true; });
          defCasts = defCasts.filter(function (cast) { return cast && cast.name && allowed[cast.name]; });
        }
        if (!defCasts.length) return '';
        return defCasts.map(function (cast) {
          var icon = cast.icon ? '<img src="' + cast.icon + '" class="player-log-def-icon" alt="">' : '';
          return '<span class="player-log-def-spell" title="' + (cast.name || '').replace(/"/g, '&quot;') + '"><span class="player-log-def-count player-log-metric player-log-dps-metric tabular-nums">' + cast.count + '</span>' + icon + '</span>';
        }).join('');
      }

      function defSpellsPanelSlotsClass(slotCount) {
        var n = Math.max(1, Number(slotCount) || 3);
        return ' player-log-def-spells--slots-' + n;
      }

      function renderDefTipInner(row) {
        var spells = renderDefSpells(row && row.defCasts ? row.defCasts : []);
        if (spells) {
          var slotCount = defTooltipSlots && defTooltipSlots.length ? defTooltipSlots.length : 3;
          return '<span class="player-log-def-spells player-log-def-spells--fixed' + defSpellsPanelSlotsClass(slotCount) + '" style="--def-slots:' + slotCount + '">' + spells + '</span>';
        }
        if (row && row.defSummary && defTooltipSlots && defTooltipSlots.length) {
          var allowedNames = {};
          defTooltipSlots.forEach(function (slot) { allowedNames[slot.name] = true; });
          var parts = String(row.defSummary).split('·').map(function (p) { return p.trim(); }).filter(function (part) {
            var m = part.match(/^(\d+)×\s*(.+)$/);
            return m && allowedNames[m[2].trim()];
          });
          if (parts.length) {
            return '<span class="player-log-def-tooltip-text">' + parts.join(' · ') + '</span>';
          }
        }
        return '';
      }

      function setDefSlot(slot, row) {
        if (rowHasNoWclLog(row)) return;
        slot.classList.remove('player-log-slot--loading');
        slot.classList.add('player-log-def-cell');
        slot.removeAttribute('aria-busy');
        slot.removeAttribute('data-def-tip-html');
        slot.removeAttribute('title');
        var tipInner = renderDefTipInner(row || {});
        if (!tipInner && row && row.insightsResolved) {
          tipInner = renderDefTipInner({ defCasts: [] });
        }
        if (!tipInner) {
          slot.textContent = 'n/a';
          slot.classList.add('text-zinc-600', 'player-log-metric');
          return;
        }
        slot.classList.remove('text-zinc-600');
        slot.innerHTML = tipInner;
      }

      function wclRunLinkHref(url) {
        if (!url) return url;
        if (/type=damage-done/i.test(url)) return url;
        return url + '&type=damage-done';
      }

      function createWclAnchor(url) {
        var a = document.createElement('a');
        a.href = wclRunLinkHref(url);
        a.target = '_blank';
        a.rel = 'noopener';
        a.title = 'Warcraft Logs report';
        a.className = 'run-ext-link run-ext-link--wcl';
        a.setAttribute('aria-label', 'Warcraft Logs report');
        var img = document.createElement('img');
        img.src = wclIcon;
        img.alt = '';
        img.width = 20;
        img.height = 20;
        a.appendChild(img);
        return a;
      }

      function applyWclUrls(rows) {
        if (!rows) return;
        Object.keys(rows).forEach(function (id) {
          if (!Object.prototype.hasOwnProperty.call(rows[id], 'wclUrl')) return;
          var url = rows[id].wclUrl;
          var cell = document.querySelector('[data-log-links-run-id="' + id + '"]');
          if (!cell) return;
          var pair = cell.querySelector('.run-link-pair');
          var wclAnchor = cell.querySelector('a.run-ext-link--wcl');
          var loadingSlot = cell.querySelector('.run-wcl-slot[data-wcl-run-id="' + id + '"]');
          if (url === null) {
            if (runHasKnownWclUrl(id) && !confirmedNoLogIds[id]) return;
            if (wclAnchor) wclAnchor.remove();
            if (loadingSlot) loadingSlot.remove();
            var noLogRow = rows[id] || lastRows[id];
            if (noLogRow && !rowHasNoWclLog(noLogRow)) {
              noLogRow.wclUrl = null;
              noLogRow.wclLogMissing = true;
              noLogRow.insightsResolved = true;
              noLogRow.dpsPending = false;
            }
            if (rowHasNoWclLog(noLogRow || rows[id])) {
              paintMissingLogForRow(id, noLogRow || rows[id] || {});
            }
            return;
          }
          if (!url) return;
          if (wclAnchor) {
            wclAnchor.href = wclRunLinkHref(url);
            return;
          }
          var anchor = createWclAnchor(url);
          if (loadingSlot) {
            loadingSlot.replaceWith(anchor);
            return;
          }
          if (pair) pair.appendChild(anchor);
        });
      }

      function rowHasHiddenRankings(row) {
        if (!row) return false;
        return Boolean(row.wclRankingsHidden);
      }

      function rowHasNoWclLog(row) {
        if (!row) return false;
        return Boolean(row.wclLogMissing || row.wclUrl === null);
      }

      function rowShowsHiddenRankingsRow(row) {
        return rowHasHiddenRankings(row) && rowHasNoWclLog(row);
      }

      function paintMissingLogForRow(runId, row) {
        if (rowShowsHiddenRankingsRow(row)) {
          setHiddenRankingsMetrics(runId);
          return;
        }
        setNoWclMetrics(runId, row && row.keyLevel != null ? row.keyLevel : runKeyLevel(runId));
      }

      function runHasKnownWclUrl(runId) {
        var row = initialRows[runId] || lastRows[runId];
        if (row && typeof row.wclUrl === 'string' && row.wclUrl) return true;
        for (var i = 0; i < runs.length; i++) {
          if (String(runs[i].keystone_run_id) !== runId) continue;
          return typeof runs[i].wcl_url === 'string' && runs[i].wcl_url;
        }
        return false;
      }

      function rowUrlStillPending(row, runId) {
        if (confirmedNoLogIds[runId]) return false;
        if (runHasKnownWclUrl(runId)) return false;
        if (!row) return true;
        return row.wclUrl === undefined;
      }

      function resolveNoLogRunsAfterUrlPass() {
        if (!urlResolutionDone) return;
        runs.forEach(function (run) {
          var id = String(run.keystone_run_id);
          if (confirmedNoLogIds[id]) return;
          if (runHasKnownWclUrl(id)) return;
          var row = lastRows[id] || initialRows[id];
          if (rowHasNoWclLog(row)) {
            paintMissingLogForRow(id, row);
            return;
          }
          if (rowUrlStillPending(row, id)) {
            markNoLogRun(id, runKeyLevel(id));
          }
        });
      }

      function setHiddenRankingsMetrics(runId) {
        var labelHtml = '<span class="player-log-hidden-rankings-label"><img class="player-log-no-wcl-wcl-icon" src="' + wclIcon + '" width="14" height="14" alt=""><span class="player-log-hidden-rankings-text" data-i18n="player.log.hiddenRankings">The rankings for this character have been hidden by the owner.</span></span>';
        var tipAttr = ' data-i18n-title="player.log.hiddenRankingsTip"';
        paintMissingLogMetrics(runId, {
          metrics: 'hidden-rankings',
          cellClass: 'player-log-hidden-rankings player-log-hidden-rankings--cell',
          cardClass: 'player-log-card-hidden-rankings player-log-hidden-rankings player-log-hidden-rankings--card',
          labelHtml: labelHtml,
          tipAttr: tipAttr,
          i18nVars: null
        });
      }

      function noLogI18nVarsAttr(level) {
        if (!Number.isFinite(level)) return '';
        return " data-i18n-vars='{\\"level\\":" + level + "}'";
      }

      function setNoWclMetrics(runId, keyLevel) {
        var level = Number(keyLevel);
        var varsAttr = noLogI18nVarsAttr(level);
        var labelText = Number.isFinite(level) ? ('No log · +' + level) : 'No log';
        var tipAttr = Number.isFinite(level)
          ? (' data-i18n-title="player.log.noWclTip"' + noLogI18nVarsAttr(level))
          : '';
        var labelHtml = '<span class="player-log-no-wcl-label"><img class="player-log-no-wcl-wcl-icon" src="' + wclIcon + '" width="14" height="14" alt=""><span class="player-log-no-wcl-text" data-i18n="player.log.noWcl"' + varsAttr + '>' + labelText + '</span></span>';
        paintMissingLogMetrics(runId, {
          metrics: 'missing',
          cellClass: 'player-log-no-wcl player-log-no-wcl--cell',
          cardClass: 'player-log-card-no-wcl player-log-no-wcl player-log-no-wcl--card',
          labelHtml: labelHtml,
          tipAttr: tipAttr,
          i18nVars: Number.isFinite(level) ? ('{"level":' + level + '}') : null
        });
      }

      function paintMissingLogMetricsCard(runId, opts) {
        var card = document.querySelector('.player-log-card[data-log-row-id="' + runId + '"]');
        if (!card) return;
        var metricsGrid = card.querySelector('[data-log-metrics-grid="' + runId + '"]');
        var existing = card.querySelector('[data-log-metrics="' + opts.metrics + '"][data-log-run-id="' + runId + '"]');
        if (existing) return;
        if (!metricsGrid) {
          var gatedGrid = card.querySelector('.player-log-card-metrics');
          if (gatedGrid) gatedGrid.remove();
          var cardEl = document.createElement('div');
          cardEl.className = opts.cardClass + ' mt-4 pt-3 border-t border-zinc-700 text-center';
          cardEl.setAttribute('data-log-run-id', runId);
          cardEl.setAttribute('data-log-metrics', opts.metrics);
          if (opts.tipAttr.indexOf('data-i18n-title') >= 0) {
            cardEl.setAttribute('data-i18n-title', opts.metrics === 'missing' ? 'player.log.noWclTip' : 'player.log.hiddenRankingsTip');
            if (opts.i18nVars) cardEl.setAttribute('data-i18n-vars', opts.i18nVars);
          }
          cardEl.innerHTML = opts.labelHtml;
          var linksRow = card.querySelector('[data-log-links-run-id="' + runId + '"]');
          if (linksRow) linksRow.parentNode.insertBefore(cardEl, linksRow);
          else card.appendChild(cardEl);
          if (window.guezI18n && typeof window.guezI18n.apply === 'function') {
            window.guezI18n.apply(cardEl);
          }
          return;
        }
        var cardBlock = document.createElement('div');
        cardBlock.className = opts.cardClass + ' mt-4 pt-3 border-t border-zinc-700 text-center';
        cardBlock.setAttribute('data-log-run-id', runId);
        cardBlock.setAttribute('data-log-metrics', opts.metrics);
        if (opts.tipAttr.indexOf('data-i18n-title') >= 0) {
          cardBlock.setAttribute('data-i18n-title', opts.metrics === 'missing' ? 'player.log.noWclTip' : 'player.log.hiddenRankingsTip');
          if (opts.i18nVars) cardBlock.setAttribute('data-i18n-vars', opts.i18nVars);
        }
        cardBlock.innerHTML = opts.labelHtml;
        metricsGrid.replaceWith(cardBlock);
        if (window.guezI18n && typeof window.guezI18n.apply === 'function') {
          window.guezI18n.apply(cardBlock);
        }
      }

      function paintMissingLogMetricsTable(runId, opts) {
        var tr = document.querySelector('tr[data-log-row-id="' + runId + '"]');
        if (!tr) return;
        tr.classList.add('player-log-row--no-wcl');
        var existingTd = tr.querySelector('[data-log-metrics="' + opts.metrics + '"][data-log-run-id="' + runId + '"]');
        if (existingTd) return;
        var dpsSlot = tr.querySelector('[data-log-field="dps"]');
        var deathsTd = tr.querySelector('[data-log-field="deaths"]')?.closest('td');
        var defTd = tr.querySelector('[data-log-field="def"]')?.closest('td');
        var dpsTd = dpsSlot ? dpsSlot.closest('td') : tr.querySelector('.player-log-metric-cell');
        if (deathsTd) deathsTd.remove();
        if (defTd) defTd.remove();
        if (!dpsTd) return;
        dpsTd.colSpan = 3;
        dpsTd.className = 'py-4 px-3 text-center align-middle player-log-metric-cell ' + opts.cellClass;
        dpsTd.setAttribute('data-log-run-id', runId);
        dpsTd.setAttribute('data-log-metrics', opts.metrics);
        if (opts.tipAttr.indexOf('data-i18n-title') >= 0) {
          dpsTd.setAttribute('data-i18n-title', opts.metrics === 'missing' ? 'player.log.noWclTip' : 'player.log.hiddenRankingsTip');
          if (opts.i18nVars) dpsTd.setAttribute('data-i18n-vars', opts.i18nVars);
        }
        dpsTd.innerHTML = opts.labelHtml;
        if (window.guezI18n && typeof window.guezI18n.apply === 'function') {
          window.guezI18n.apply(dpsTd);
        }
      }

      function paintMissingLogMetrics(runId, opts) {
        if (!opts) return;
        paintMissingLogMetricsCard(runId, opts);
        paintMissingLogMetricsTable(runId, opts);
      }

      function notifyLoadProgress() {
        if (window.guezPlayerLoadProgress && typeof window.guezPlayerLoadProgress.refresh === 'function') {
          window.guezPlayerLoadProgress.refresh();
        }
        if (typeof window.guezSyncPlayerKeysRowHeights === 'function') {
          window.guezSyncPlayerKeysRowHeights();
        }
      }

      function markLoadFetchDone() {
        if (window.guezPlayerLoadProgress && typeof window.guezPlayerLoadProgress.markFetchDone === 'function') {
          window.guezPlayerLoadProgress.markFetchDone();
        }
      }

      function rowFieldReady(row, field) {
        if (!row) return false;
        if (rowShowsHiddenRankingsRow(row)) return true;
        if (rowHasNoWclLog(row)) return true;
        if (row.wclUrl === undefined) return false;
        if (field === 'dps') {
          if (row.dpsPending) return false;
          if (row.dps) return true;
          if (!row.wclUrl) return true;
          return row.dps === null;
        }
        return Boolean(row.insightsResolved);
      }

      function rowForRunId(runId) {
        return lastRows[runId] || initialRows[runId];
      }

      function reconcileNoWclRows() {
        runs.forEach(function (run) {
          var id = String(run.keystone_run_id);
          if (confirmedNoLogIds[id]) {
            if (!lastRows[id]) lastRows[id] = Object.assign({}, initialRows[id] || {});
            markNoLogRun(id, lastRows[id].keyLevel != null ? lastRows[id].keyLevel : runKeyLevel(id));
            return;
          }
          var row = rowForRunId(id);
          if (!rowHasNoWclLog(row)) return;
          if (!lastRows[id]) lastRows[id] = Object.assign({}, row);
          paintMissingLogForRow(id, row);
        });
      }

      function parseWclFightFromUrl(url) {
        if (!url) return null;
        var match = String(url).match(/reports\\/([^#/?]+)(?:[^#]*#fight=(\\d+))?/i);
        if (!match) return null;
        return { code: match[1], fightId: Number(match[2]) };
      }

      function syncRunsFromRows() {
        runs.forEach(function (run) {
          var id = String(run.keystone_run_id);
          var row = lastRows[id];
          if (!row || row.wclUrl === undefined) return;
          run.wcl_url = row.wclUrl;
          if (row.wclUrl) {
            var fight = parseWclFightFromUrl(row.wclUrl);
            if (fight && fight.code && Number.isFinite(fight.fightId)) {
              run.wcl_report_code = fight.code;
              run.wcl_fight_id = fight.fightId;
            }
          } else {
            run.wcl_report_code = null;
            run.wcl_fight_id = null;
          }
        });
      }

      function needsInsightFetch() {
        return Object.keys(lastRows).some(function (id) {
          var row = lastRows[id];
          if (!row || rowHasNoWclLog(row) || confirmedNoLogIds[id]) return false;
          if (row.wclUrl === undefined || row.dpsPending) return false;
          return !row.insightsResolved;
        });
      }

      function applyNoLogRow(runId, row) {
        if (!lastRows[runId]) lastRows[runId] = Object.assign({}, initialRows[runId] || {}, row || {});
        if (!confirmedNoLogIds[runId]) {
          confirmedNoLogIds[runId] = true;
          lastRows[runId].wclUrl = null;
          lastRows[runId].wclLogMissing = true;
          lastRows[runId].insightsResolved = true;
          lastRows[runId].dpsPending = false;
          lastRows[runId].dps = null;
          lastRows[runId].deaths = null;
          lastRows[runId].defPct = null;
          var keyLevel = row && row.keyLevel != null ? row.keyLevel : runKeyLevel(runId);
          if (keyLevel != null) lastRows[runId].keyLevel = keyLevel;
        }
        paintMissingLogForRow(runId, lastRows[runId]);
      }

      function applyRows(rows) {
        if (!rows) return;
        Object.keys(rows).forEach(function (id) {
          var prev = lastRows[id] || initialRows[id] || {};
          var next = rows[id] || {};
          if (!urlResolutionDone && next.wclUrl === null) {
            next = Object.assign({}, next);
            delete next.wclUrl;
            delete next.wclLogMissing;
          }
          if ((typeof prev.wclUrl === 'string' && prev.wclUrl) || runHasKnownWclUrl(id)) {
            if (next.wclUrl === null) {
              next = Object.assign({}, next);
              delete next.wclUrl;
              delete next.wclLogMissing;
            }
          }
          lastRows[id] = Object.assign({}, prev, next);
          if (typeof lastRows[id].wclUrl === 'string' && lastRows[id].wclUrl) {
            delete confirmedNoLogIds[id];
          }
          if (lastRows[id].dps || lastRows[id].dps === null) lastRows[id].dpsPending = false;
          if (rowHasNoWclLog(lastRows[id])) {
            applyNoLogRow(id, lastRows[id]);
          } else if (prev.insightsResolved && !next.insightsResolved) {
            if (next.deaths == null && prev.deaths != null) lastRows[id].deaths = prev.deaths;
            if (!next.defCasts || !next.defCasts.length) {
              if (prev.defCasts && prev.defCasts.length) lastRows[id].defCasts = prev.defCasts;
              if (prev.defSummary) lastRows[id].defSummary = prev.defSummary;
              if (prev.defPct != null) lastRows[id].defPct = prev.defPct;
            }
            lastRows[id].insightsResolved = true;
          }
        });
        reconcileNoWclRows();
        syncRunsFromRows();
        document.querySelectorAll('.player-log-slot[data-log-run-id]').forEach(function (slot) {
          var id = slot.dataset.logRunId;
          var field = slot.dataset.logField;
          var row = rowForRunId(id);
          if (!row || rowHasNoWclLog(row)) return;
          if (!rowFieldReady(row, field)) return;
          if (field === 'dps') setDpsSlot(slot, row.dps, row.dpsColor || '', row.dpsKeyPercent, row.dpsKeyPercentMetric);
          else if (field === 'deaths') setDeathsSlot(slot, row.deaths);
          else if (field === 'def') setDefSlot(slot, row);
        });
        applyWclUrls(lastRows);
        notifyLoadProgress();
      }

      function markUnresolved() {
        resolveNoLogRunsAfterUrlPass();
        document.querySelectorAll('.player-log-slot.player-log-slot--loading').forEach(function (slot) {
          var id = slot.dataset.logRunId;
          if (confirmedNoLogIds[id]) {
            paintMissingLogForRow(id, rowForRunId(id) || { keyLevel: runKeyLevel(id) });
            return;
          }
          var row = rowForRunId(id);
          if (rowHasNoWclLog(row)) {
            paintMissingLogForRow(id, row);
            return;
          }
          if (rowUrlStillPending(row, id)) {
            if (urlResolutionDone) markNoLogRun(id, runKeyLevel(id));
            return;
          }
          var field = slot.dataset.logField;
          if (row && row.wclUrl) {
            if (field === 'dps') {
              setDpsSlot(slot, row.dpsPending ? null : row.dps, row.dpsColor || '', row.dpsKeyPercent, row.dpsKeyPercentMetric);
            } else if (field === 'deaths') {
              setDeathsSlot(slot, row.insightsResolved ? row.deaths : null);
            } else if (field === 'def') {
              setDefSlot(slot, row);
            }
            return;
          }
          if (field === 'deaths') setDeathsSlot(slot, null);
          else if (field === 'def') {
            slot.classList.remove('player-log-slot--loading', 'player-log-def-cell');
            slot.removeAttribute('aria-busy');
            slot.removeAttribute('data-def-tip-html');
            slot.removeAttribute('title');
            slot.textContent = 'n/a';
            slot.classList.add('text-zinc-600', 'player-log-metric');
          } else setDpsSlot(slot, null, '');
        });
        reconcileNoWclRows();
        notifyLoadProgress();
      }

      function rowsNeedFetch(rows) {
        if (!rows) return false;
        return Object.keys(rows).some(function (id) {
          var row = rows[id];
          if (!row || rowHasNoWclLog(row)) return false;
          if (row.wclUrl === undefined) return true;
          if (row.dpsPending) return true;
          if (row.wclUrl && (row.dpsParseStale || !row.dpsColor || row.dpsKeyPercent == null)) return true;
          return !row.insightsResolved;
        });
      }

      function rowsNeedInsightsOnly(rows) {
        if (!rows || rowsNeedFetch(rows) === false) return false;
        return Object.keys(rows).every(function (id) {
          var row = rows[id];
          if (!row || rowHasNoWclLog(row)) return true;
          if (row.wclUrl === undefined || row.wclUrl === null) return false;
          if (row.dpsPending) return false;
          return !row.insightsResolved;
        });
      }

      function runKeyLevel(runId) {
        var row = lastRows[runId] || initialRows[runId];
        if (row && row.keyLevel != null) return row.keyLevel;
        for (var i = 0; i < runs.length; i++) {
          if (String(runs[i].keystone_run_id) === runId) return runs[i].mythic_level;
        }
        return null;
      }

      function markNoLogRun(runId, keyLevel) {
        confirmedNoLogIds[runId] = true;
        if (!lastRows[runId]) lastRows[runId] = {};
        lastRows[runId].wclUrl = null;
        lastRows[runId].wclLogMissing = true;
        lastRows[runId].insightsResolved = true;
        lastRows[runId].dpsPending = false;
        lastRows[runId].dps = null;
        lastRows[runId].deaths = null;
        lastRows[runId].defPct = null;
        if (keyLevel != null) lastRows[runId].keyLevel = keyLevel;
        paintMissingLogForRow(runId, lastRows[runId]);
        notifyLoadProgress();
      }

      function runsForMetricsFetch() {
        return runs.filter(function (run) {
          var id = String(run.keystone_run_id);
          if (confirmedNoLogIds[id]) return false;
          var row = lastRows[id] || initialRows[id];
          if (rowHasNoWclLog(row)) return false;
          return true;
        });
      }

      function runsPayloadForFetch(batchRuns) {
        return batchRuns.map(function (run) {
          var id = String(run.keystone_run_id);
          var row = lastRows[id] || initialRows[id] || {};
          var payload = Object.assign({}, run);
          if (row.wclUrl !== undefined) payload.wcl_url = row.wclUrl;
          if (payload.wcl_url) {
            var fight = parseWclFightFromUrl(payload.wcl_url);
            if (fight && fight.code && Number.isFinite(fight.fightId)) {
              payload.wcl_report_code = fight.code;
              payload.wcl_fight_id = fight.fightId;
            }
          }
          return payload;
        });
      }

      function runNeedsUrlResolution(run, row) {
        var id = String(run.keystone_run_id);
        if (confirmedNoLogIds[id]) return false;
        if (rowHasNoWclLog(row)) return false;
        if (row && row.wclUrl != null) return false;
        if (run.wcl_url != null) return false;
        return true;
      }

      function runsNeedUrlResolution() {
        return runs.some(function (run) {
          var id = String(run.keystone_run_id);
          var row = lastRows[id] || initialRows[id];
          return runNeedsUrlResolution(run, row);
        });
      }

      function logPanelFetchOpts() {
        return { metricsAll: true };
      }

      function handleFetchResult(ok) {
        var batch = runsForMetricsFetch();
        if ((ok === true || ok === 'pending') && rowsNeedFetch(lastRows) && fetchAttempt < maxFetchAttempts) {
          var retryOpts = logPanelFetchOpts();
          var delay = retryOpts.insightsOnly ? 400 : Math.min(1500 * fetchAttempt, 5000);
          window.setTimeout(function () {
            if (!batch.length) {
              finishLogPanelFetch();
              return;
            }
            fetchLogPanel(batch, retryOpts).then(handleFetchResult);
          }, delay);
          return;
        }
        if (!hasLoadingSlots()) {
          finishLogPanelFetch();
          return;
        }
        if (!ok && fetchAttempt < maxFetchAttempts) {
          window.setTimeout(function () {
            batch = runsForMetricsFetch();
            if (!batch.length) {
              finishLogPanelFetch();
              return;
            }
            fetchLogPanel(batch, logPanelFetchOpts()).then(handleFetchResult);
          }, Math.min(2500 * fetchAttempt, 8000));
          return;
        }
        finishLogPanelFetch();
      }

      function startMetricsFetch() {
        var batch = runsForMetricsFetch();
        if (!batch.length) {
          if (!hasLoadingSlots()) {
            fetchDone = true;
            stopWclTimer(true);
            markLoadFetchDone();
            kickWclRunsLoader();
            return;
          }
          finishLogPanelFetch();
          return;
        }
        if (!rowsNeedFetch(lastRows) && !hasLoadingSlots()) {
          fetchDone = true;
          stopWclTimer(true);
          markLoadFetchDone();
          kickWclRunsLoader();
          return;
        }
        fetchLogPanel(batch, { metricsAll: true }).then(handleFetchResult).catch(function () {
          if (fetchAttempt < maxFetchAttempts) {
            window.setTimeout(function () {
              var retryBatch = runsForMetricsFetch();
              if (!retryBatch.length) {
                finishLogPanelFetch();
                return;
              }
              fetchLogPanel(retryBatch, { metricsAll: true }).then(handleFetchResult);
            }, Math.min(2000 * fetchAttempt, 6000));
            return;
          }
          finishLogPanelFetch();
        });
      }

      function maybeKickMetricsAfterUrls() {
        if (fetchDone || fetchInFlight) return;
        if (!rowsNeedFetch(lastRows) && !hasLoadingSlots()) return;
        startMetricsFetch();
      }

      function fetchWclUrlsEarly(attempt) {
        attempt = attempt || 0;
        if (!wclRunsApiPath || !runsNeedUrlResolution()) return Promise.resolve(false);
        var pending = runs.filter(function (run) {
          var id = String(run.keystone_run_id);
          var row = lastRows[id] || initialRows[id];
          return runNeedsUrlResolution(run, row);
        });
        if (!pending.length) return Promise.resolve(false);
        var body = { runs: pending, specName: specName, className: className, urlsOnly: true };
        if (csrf) body._csrf = csrf;
        var urlController = typeof AbortController !== 'undefined' ? new AbortController() : null;
        var urlAbortTimer = urlController
          ? window.setTimeout(function () { urlController.abort(); }, urlFetchTimeoutMs)
          : null;
        return fetch(wclRunsApiPath, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify(body),
          signal: urlController ? urlController.signal : undefined
        })
          .then(function (res) {
            if (urlAbortTimer) window.clearTimeout(urlAbortTimer);
            return res.ok ? res.json() : null;
          })
          .then(function (data) {
            if (!data) return false;
            if (data.urls) {
              Object.keys(data.urls).forEach(function (id) {
                if (!Object.prototype.hasOwnProperty.call(data.urls, id)) return;
                if (!lastRows[id]) lastRows[id] = Object.assign({}, initialRows[id] || {});
                var resolvedUrl = data.urls[id];
                if (resolvedUrl === null) {
                  lastRows[id].wclUrl = null;
                  lastRows[id].wclLogMissing = true;
                  lastRows[id].insightsResolved = true;
                  lastRows[id].dpsPending = false;
                  return;
                }
                if (!resolvedUrl) return;
                lastRows[id].wclUrl = resolvedUrl;
                lastRows[id].wclLogMissing = false;
                lastRows[id].dpsPending = true;
                lastRows[id].insightsResolved = false;
              });
              syncRunsFromRows();
              applyWclUrls(lastRows);
              maybeKickMetricsAfterUrls();
            }
            if (data.pending && attempt < urlFetchMaxAttempts && runsNeedUrlResolution()) {
              return new Promise(function (resolve) {
                window.setTimeout(function () {
                  resolve(fetchWclUrlsEarly(attempt + 1));
                }, 700 * (attempt + 1));
              });
            }
            urlResolutionDone = true;
            return true;
          })
          .catch(function () {
            if (urlAbortTimer) window.clearTimeout(urlAbortTimer);
            if (attempt >= urlFetchMaxAttempts) urlResolutionDone = true;
            return false;
          });
      }

      function beginMetricsAfterUrls(urlsFetched) {
        if (urlsFetched) maybeKickMetricsAfterUrls();
      }

      function hasLoadingSlots() {
        return document.querySelectorAll('.player-log-slot--loading, .run-wcl-slot--loading').length > 0;
      }

      function shouldFetchLogPanel() {
        return hasLoadingSlots() || rowsNeedFetch(initialRows);
      }

      function rowsNeedColorFetch(rows) {
        if (!rows) return false;
        return Object.keys(rows).some(function (id) {
          var row = rows[id];
          return row && row.wclUrl && row.dps && !row.dpsColor;
        });
      }

      function fetchLogPanelColors(batchRuns) {
        if (!batchRuns.length || fetchInFlight) return Promise.resolve(false);
        syncRunsFromRows();
        var body = {
          runs: runsPayloadForFetch(batchRuns),
          extraRuns: extraRuns,
          specName: specName,
          className: className,
          colorsOnly: true,
          forceRefresh: false
        };
        if (csrf) body._csrf = csrf;
        return fetch(apiPath, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify(body)
        })
          .then(function (res) { return res.ok ? res.json() : null; })
          .then(function (data) {
            if (!data || !data.rows) return false;
            applyRows(data.rows);
            return true;
          })
          .catch(function () { return false; });
      }

      function fetchLogPanel(batchRuns, fetchOpts) {
        if (!batchRuns.length || fetchInFlight || fetchDone) return Promise.resolve(false);
        fetchInFlight = true;
        fetchAttempt += 1;
        var opts = fetchOpts || {};
        syncRunsFromRows();
        var body = {
          runs: runsPayloadForFetch(batchRuns),
          extraRuns: extraRuns,
          specName: specName,
          className: className,
          forceRefresh: false
        };
        if (opts.insightsOnly) body.insightsOnly = true;
        if (opts.dpsOnly) body.dpsOnly = true;
        if (opts.metricsAll) body.metricsAll = true;
        if (csrf) body._csrf = csrf;

        // Send client elapsed time so admin tracks the real user-visible time until full DPS/Deaths/Def data
        if (typeof timerStart !== 'undefined' && timerStart) {
          body.clientElapsedMs = Date.now() - timerStart;
        }
        if (activeController && typeof activeController.abort === 'function') {
          try { activeController.abort(); } catch (e) { /* ignore */ }
        }
        activeController = typeof AbortController !== 'undefined' ? new AbortController() : null;
        var abortTimer = activeController
          ? window.setTimeout(function () { activeController.abort(); }, fetchTimeoutMs)
          : null;
        return fetch(apiPath, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify(body),
          signal: activeController ? activeController.signal : undefined
        })
          .then(function (res) {
            if (abortTimer) window.clearTimeout(abortTimer);
            if (!res.ok) return null;
            return res.json();
          })
          .then(function (data) {
            if (!data || !data.rows) return false;
            applyRows(data.rows);
            if (rowsNeedColorFetch(data.rows)) {
              fetchLogPanelColors(batchRuns);
            }
            if (data.pending && rowsNeedFetch(lastRows) && fetchAttempt < maxFetchAttempts) {
              return 'pending';
            }
            return true;
          })
          .catch(function () {
            if (abortTimer) window.clearTimeout(abortTimer);
            return false;
          })
          .finally(function () {
            fetchInFlight = false;
            activeController = null;
          });
      }

      function kickWclRunsLoader() {
        if (typeof window.guezKickWclRunsLoader === 'function') {
          window.guezKickWclRunsLoader();
        }
      }

      function finishLogPanelFetch() {
        resolveNoLogRunsAfterUrlPass();
        reconcileNoWclRows();
        if (hasLoadingSlots()) markUnresolved();
        reconcileNoWclRows();
        fetchDone = true;
        stopWclTimer(true);
        markLoadFetchDone();
        kickWclRunsLoader();
      }

      function bootLogPanel() {
        if (metricsPaused) {
          fetchDone = true;
          stopWclTimer(false);
          markLoadFetchDone();
          return;
        }
        if (initialRows && Object.keys(initialRows).length) {
          Object.keys(initialRows).forEach(function (id) {
            lastRows[id] = initialRows[id];
          });
        }
        reconcileNoWclRows();
        if (Object.keys(initialRows).length) applyRows(initialRows);
        else notifyLoadProgress();
        if (staticDemo) {
          fetchDone = true;
          stopWclTimer(true);
          markLoadFetchDone();
          kickWclRunsLoader();
          return;
        }
        var needsFetch = rowsNeedFetch(initialRows) || hasLoadingSlots();
        if (!needsFetch) {
          fetchDone = true;
          stopWclTimer(true);
          markLoadFetchDone();
          kickWclRunsLoader();
          return;
        }
        if (hasLoadingSlots()) {
          startWclTimer();
          kickWclRunsLoader();
        }
        if (runsNeedUrlResolution()) {
          fetchWclUrlsEarly().then(function (urlsFetched) {
            if (!urlResolutionDone) urlResolutionDone = true;
            beginMetricsAfterUrls(urlsFetched);
            startMetricsFetch();
          });
        } else {
          urlResolutionDone = true;
          startMetricsFetch();
        }
      }

      if (!metricsPaused) {
        (function scheduleHardStop(attempt) {
          window.setTimeout(function () {
            if (!hasLoadingSlots() || fetchDone) {
              if (!fetchDone) {
                fetchDone = true;
                markLoadFetchDone();
                kickWclRunsLoader();
              }
              return;
            }
            if (fetchInFlight && attempt < 2) {
              scheduleHardStop(attempt + 1);
              return;
            }
            finishLogPanelFetch();
          }, attempt === 0 ? hardStopMs : hardStopGraceMs);
        })(0);
      }

      bootLogPanel();
    })();`);
}

function renderPlayerLfgSection({ rows, timezone, prefs, viewer, hideActivity = false }) {
  if (!rows?.length) return '';

  const scheduleHtml = renderPlayerLfgScheduleHtml(rows);
  if (!scheduleHtml) return '';

  const activityBadgesHtml = hideActivity ? '' : renderPlayerLfgActivityBadges(prefs?.activity_type);
  const badgesHtml = activityBadgesHtml;
  const note = String(prefs?.note || '').trim();
  const tz = timezone || DEFAULT_TIMEZONE;

  return `
    <div class="player-lfg-block mt-4 pt-4 border-t border-zinc-800">
      <div class="mb-2">
        <h3 class="text-xs text-zinc-500 uppercase tracking-wide m-0" data-i18n="player.lfg.title">LFG availability</h3>
      </div>
      <div class="player-lfg-schedule-wrap">${scheduleHtml}</div>
      ${badgesHtml ? `<div class="player-lfg-badges">${badgesHtml}</div>` : ''}
      ${note ? `<p class="player-lfg-note">"${escapeHtml(note)}"</p>` : ''}
      <p class="player-lfg-timezone text-xs text-zinc-600 mt-2 mb-0">
        <span data-i18n="player.lfg.timezone">Times in</span> <span class="text-zinc-500">${escapeHtml(tz)}</span>
      </p>
    </div>`;
}

function renderTwitchLink(twitchHandle, isLive = false) {
  if (!twitchHandle) return '';
  const url = socialProfileUrl('twitch', twitchHandle);
  if (!url) return '';
  const colorClass = isLive
    ? 'text-emerald-400 hover:text-accent'
    : 'text-zinc-400 hover:text-[#9146ff]';
  const title = isLive ? `@${twitchHandle} LIVE` : `@${twitchHandle}`;
  return `<a href="${url}" target="_blank" rel="noopener" title="${escapeHtml(title)}" class="inline-flex items-center gap-2 text-sm ${colorClass} transition-colors">
    <i class="fa-brands fa-twitch text-base"></i>Twitch
  </a>`;
}

function buildScoreGoal(score, targetScore) {
  const target = Number(targetScore);
  if (!target || Number.isNaN(target)) return null;
  const current = Number(score) || 0;
  if (current >= target) {
    return { reached: true, gap: 0, target, percent: 100 };
  }
  const gap = Math.round((target - current) * 10) / 10;
  const percent = Math.min(99, Math.max(2, Math.round((current / target) * 1000) / 10));
  return { reached: false, gap, target, percent };
}

function renderGoalCutoffValue(value, color) {
  const style = color ? ` style="color:${color}"` : '';
  return `<span class="player-goal-cutoff-val"${style}>${value.toFixed(1)}</span>`;
}

function renderGoalDetail({ goal, score, cutoffColor, playerScoreColor }) {
  if (goal.reached) {
    return `<span data-i18n="player.goal.cutoff">Cutoff</span> ${renderGoalCutoffValue(goal.target, cutoffColor)}`;
  }
  return `<span data-i18n="player.goal.you">You</span> ${renderGoalCutoffValue(score, playerScoreColor)} <span data-i18n="player.goal.arrow">→</span> ${renderGoalCutoffValue(goal.target, cutoffColor)}`;
}

function renderGoalBar({ labelKey, labelVars, labelFallback, sublabelKey, sublabelVars, sublabelFallback, goal, score, cutoffColor, playerScoreColor }) {
  if (!goal) return '';
  const labelVarsAttr = labelVars ? ` data-i18n-vars='${JSON.stringify(labelVars)}'` : '';
  const sublabelVarsAttr = sublabelVars ? ` data-i18n-vars='${JSON.stringify(sublabelVars)}'` : '';
  const statusHtml = goal.reached
    ? '<span class="text-emerald-400 text-sm font-medium" data-i18n="player.reached">Reached</span>'
    : `<span class="text-amber-300 font-mono text-sm font-semibold" data-i18n="player.goal.gapPts" data-i18n-vars='{"gap":"${goal.gap.toFixed(1)}"}'>+${goal.gap.toFixed(1)} pts</span>`;
  const barColor = goal.reached ? 'bg-emerald-500' : 'bg-amber-400/80';
  const detail = renderGoalDetail({ goal, score, cutoffColor, playerScoreColor });
  return `
    <div class="player-goal-row">
      <div class="flex items-baseline justify-between gap-2 mb-1.5">
        <div class="min-w-0">
          <div class="text-sm font-medium text-zinc-200" data-i18n="${escapeHtml(labelKey)}"${labelVarsAttr}>${escapeHtml(labelFallback)}</div>
          ${sublabelKey ? `<div class="text-xs text-zinc-500 truncate mt-0.5" data-i18n="${escapeHtml(sublabelKey)}"${sublabelVarsAttr}>${escapeHtml(sublabelFallback || '')}</div>` : ''}
        </div>
        ${statusHtml}
      </div>
      <div class="player-goal-track" aria-hidden="true">
        <div class="player-goal-fill ${barColor}" style="width:${goal.percent}%"></div>
      </div>
      <div class="player-goal-cutoff mt-2">${detail}</div>
    </div>`;
}

const PLAYER_V3_CSS = `
    /* player v3 (option 3 Nuit, 2026-10-07) */
/* Base commune v2 : angles droits, pas de dégradé ni halo. Couleurs WoW inchangées (inline). */
.player-v3 .player-hero, .player-v3 .player-keys-panel, .player-v3 .player-log-card { border-radius: 0 !important; box-shadow: none !important; background-image: none !important; }
.player-v3 .player-log-table { font-variant-numeric: tabular-nums; }
.player-v3 .player-log-table thead th { font-size: 0.66rem; font-weight: 600; letter-spacing: 0.12em; text-transform: uppercase; color: #71717a; padding-top: 0.7rem !important; padding-bottom: 0.7rem !important; }
.player-v3 .player-log-table tbody tr { border-color: #1f1f22 !important; }
.player-v3 .player-log-table tbody tr:hover { background: #121214; box-shadow: inset 2px 0 0 var(--guez-accent); }
.player-v3 .player-log-table tbody td { padding-top: 0.6rem !important; padding-bottom: 0.6rem !important; }
.player-v3 .player-log-table td img.w-7 { border-radius: 0 !important; }
.player-v3 .player-keys-columns h2 { font-size: 0.72rem !important; font-weight: 600 !important; letter-spacing: 0.14em; text-transform: uppercase; color: #a1a1aa; margin-bottom: 0.6rem !important; }
.player-v3 .player-external-links a:hover { transform: none !important; outline: 1px solid var(--guez-accent); outline-offset: 2px; }
.player-v3 .player-hero-ranks-wrap *, .player-v3 .player-raid-progress { text-align: left !important; justify-content: flex-start !important; }

/* Option 3 — deux colonnes : fiche à gauche, runs à droite */
.player-v3-cols { display: grid; grid-template-columns: 340px minmax(0, 1fr); gap: 1.5rem; align-items: start; }
.player-v3-cols > .player-v3-side { position: sticky; top: 1rem; }
.player-v3 .player-hero { padding: 1.25rem !important; border-color: #27272a !important; border-top: 2px solid var(--guez-accent) !important; background: #0f0f11 !important; margin: 0 !important; }
.player-v3 .player-hero-grid { display: flex !important; flex-direction: column !important; gap: 0 !important; }
.player-v3 .player-hero-name-row { display: block !important; }
.player-v3 .player-page-title { font-size: 1.6rem !important; }
.player-v3 .player-hero-subtitle { color: #a1a1aa !important; font-size: 0.82rem !important; }
.player-v3 .player-hero-score-mobile { display: none !important; }
.player-v3 .player-hero-score-desktop { display: block !important; text-align: left !important; padding: 1rem 0; margin-top: 1rem; border-top: 1px solid #1f1f22; border-bottom: 1px solid #1f1f22; }
.player-v3 .player-hero-score-desktop .text-xs { font-size: 0.62rem !important; letter-spacing: 0.14em; }
.player-v3 .player-hero-score-desktop .font-mono { font-size: 2.4rem !important; }
  .player-v3 .player-hero-ranks-wrap { margin: 0 !important; padding: 0.8rem 0 !important; border-bottom: 1px solid #1f1f22 !important; }
.player-v3 .player-hero-ranks-list > div { text-align: left !important; }
.player-v3 .player-hero-ilvl { margin-top: 0.6rem; }
.player-v3-side .player-v3-dl { display: grid; grid-template-columns: auto 1fr; gap: 0.45rem 1rem; padding: 0.8rem 0; border-bottom: 1px solid #1f1f22; font-size: 0.82rem; }
.player-v3-side .player-v3-dl dt { color: #71717a; } .player-v3-side .player-v3-dl dd { color: #e4e4e7; text-align: right; font-variant-numeric: tabular-nums; }
.player-v3 .player-v3-main .player-keys-columns { grid-template-columns: minmax(0, 1fr) !important; gap: 1.5rem !important; }
.player-v3 .player-hero-grid { align-items: stretch !important; }
.player-v3 .player-hero-name-block { width: 100%; flex-shrink: 1 !important; }
.player-v3 .player-hero-score-desktop { display: grid !important; grid-template-columns: minmax(0, 1fr) auto; align-items: center; column-gap: 1rem; }
.player-v3 .player-hero-score-desktop > .text-xs { grid-column: 1 / -1; }
.player-v3 .player-hero-score-desktop > .player-hero-resi { justify-self: end; margin-top: 0 !important; }
.player-v3 .player-gear-fold__toggle:focus-visible { outline: 1px solid var(--guez-accent); outline-offset: 2px; }
.player-v3 .player-gear-fold__toggle:is(:hover, :focus-visible) .player-gear-fold__label,
.player-v3 .player-gear-fold__toggle:focus-visible :is(.player-gear-fold__hint, .player-gear-fold__icon) { color: var(--guez-accent); }
@media (max-width: 1023px) { .player-v3-cols { grid-template-columns: minmax(0, 1fr); } .player-v3-cols > .player-v3-side { position: static; } }
.player-v3 .player-hero-score-desktop .player-hero-resi { display: inline-block; }
.player-v3 .player-gear-name { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; display: block; }
.player-v3 .player-gear-main { min-width: 0; }

/* === Nuit : même slab que le leaderboard (leaderboard/index.html l.41-50) === */
.player-v3 { --guez-lb-slab: #0e0e10; --guez-lb-line: #1a1a1e; }
.player-v3 .player-keys-panel,
.player-v3 .player-log-card,
.player-v3 .player-hero { background-color: var(--guez-lb-slab) !important; border-color: var(--guez-lb-line) !important; }
.player-v3 .player-hero { border-top-color: var(--guez-accent) !important; }
.player-v3 .player-log-table thead, .player-v3 .player-log-table thead th { background: transparent !important; border-color: var(--guez-lb-line) !important; color: #a1a1aa; }
.player-v3 .player-log-table tbody tr { background: transparent !important; border-color: var(--guez-lb-line) !important; }
.player-v3 .player-log-table th, .player-v3 .player-log-table td { border-right: 1px solid var(--guez-lb-line); }
.player-v3 .player-log-table th:last-child, .player-v3 .player-log-table td:last-child { border-right: none; }
.player-v3 .player-log-table tbody tr:hover { background: rgb(var(--guez-accent-rgb) / 0.05) !important; }
.player-v3 .player-log-card .border-zinc-800, .player-v3 .player-hero .border-zinc-800, .player-v3-side .player-v3-dl,
.player-v3 .player-hero-score-desktop, .player-v3 .player-hero-ranks-wrap { border-color: var(--guez-lb-line) !important; }
.player-v3 .player-hero-grid--has-ranks { grid-template-columns: none !important; }

/* 2026-10-07 : cut-offs lisibles, watchlist sur une ligne, tri du tableau */
.player-v3-side .player-v3-cuts { display: grid; gap: 0.7rem; padding: 0.8rem 0; border-bottom: 1px solid var(--guez-lb-line); }
.player-v3-cut__head { display: flex; justify-content: space-between; align-items: baseline; gap: 0.75rem; font-size: 0.82rem; }
.player-v3-cut__label { color: #a1a1aa; }
.player-v3-cut__status { color: #fafafa; font-weight: 600; font-variant-numeric: tabular-nums; text-align: right; }
.player-v3-cut__status.is-reached { color: #6ee7b7; }
.player-v3-cut__bar { height: 3px; background: #1f1f22; margin-top: 0.35rem; overflow: hidden; }
.player-v3-cut__bar > i { display: block; height: 100%; background: var(--guez-accent); }
.player-v3-cut.is-reached .player-v3-cut__bar > i { opacity: 0.55; }
.player-v3-cut__meta { margin-top: 0.25rem; font-size: 0.68rem; color: #52525b; font-variant-numeric: tabular-nums; display: flex; align-items: center; gap: 0.35rem; }
.player-v3-cut__dot { display: inline-block; width: 6px; height: 6px; background: #52525b; }
.player-v3 .player-hero-links .player-wl-add { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.4rem 0.3rem; margin-left: 0 !important; width: 100%; text-align: left !important; max-width: 100%; }
.player-v3 .player-hero-links .player-wl-added { margin: 0 0 0 auto !important; justify-content: flex-end; min-width: 0; max-width: 100%; }
.player-v3 .player-hero-links .player-wl-added-chip { max-width: 100%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; display: inline-block; }
.player-v3 .player-hero-links .player-wl-add-panel { left: 0 !important; right: auto !important; }
.player-v3 .player-hero-links .player-wl-add-summary { padding: 0.28rem 0.5rem; gap: 0.3rem; letter-spacing: 0; font-size: 0.72rem; }
.player-v3 .player-hero-links .player-wl-added-chip { padding: 0.12rem 0.4rem; letter-spacing: 0; font-size: 0.66rem; }
.player-v3 .player-sort-btn { all: unset; cursor: pointer; display: inline-flex; align-items: center; gap: 0.35rem; color: inherit; font: inherit; letter-spacing: inherit; text-transform: inherit; }
.player-v3 .player-sort-btn:hover, .player-v3 .player-sort-btn:focus-visible { color: var(--guez-accent); }
.player-v3 .player-sort-btn:focus-visible { outline: 1px solid var(--guez-accent); outline-offset: 2px; }
.player-v3 .player-sort-ind { font-size: 0.6rem; color: #52525b; width: 0.6rem; display: inline-block; }
.player-v3 th[aria-sort="ascending"] .player-sort-ind, .player-v3 th[aria-sort="descending"] .player-sort-ind { color: var(--guez-accent); }
.player-v3 th[aria-sort="ascending"] .player-sort-btn, .player-v3 th[aria-sort="descending"] .player-sort-btn { color: var(--guez-accent); }

/* 2026-10-09 : desktop (2 colonnes, >= 1024px) : le haut des capitales de « Timed keys » est aligné sur le bord haut
   (orange) de la carte de gauche. text-box rogne l'interligne au-dessus des capitales et sous la ligne de base ;
   repli (navigateurs sans text-box) : interligne 1 + marge négative. Même traitement pour « Recent timed keys ».
   Mobile (empilé) inchangé. */
@media (min-width: 1024px) {
  .player-v3 .player-v3-main .player-keys-columns > section > h2 { line-height: 1 !important; margin-top: -0.17em !important; }
  @supports (text-box: trim-both cap alphabetic) {
    .player-v3 .player-v3-main .player-keys-columns > section > h2 { text-box: trim-both cap alphabetic; margin-top: 0 !important; }
  }
}

`;

/** player v3 : écarts aux cut-offs dans la fiche (rendu serveur). */
function renderPlayerV3CutoffList(score, cutoffs, rioTiers) {
  const rows = [
    { key: 'lb.cutoff.top01', fallback: 'Top 0.1% EU', value: getTop01CutoffScore(cutoffs) },
    { key: 'lb.cutoff.top1', fallback: 'Top 1% EU', value: getTop1CutoffScore(cutoffs) }
  ].filter((r) => Number.isFinite(Number(r.value)) && Number(r.value) > 0);
  if (!rows.length || !Number.isFinite(score)) return '';
  return `<div class="player-v3-cuts">${rows.map((r) => {
    const v = Number(r.value);
    const d = score - v;
    const n = Math.round(Math.abs(d));
    const reached = d >= 0;
    const pct = reached ? 100 : Math.max(0, Math.min(100, ((score - (v - 1000)) / 1000) * 100));
    const vars = escapeHtml(JSON.stringify({ n }));
    const tvars = escapeHtml(JSON.stringify({ v: v.toFixed(1) }));
    const status = reached
      ? `<span class="player-v3-cut__status is-reached" data-i18n="player.cutoff.reached" data-i18n-vars='${vars}'>Reached · +${n} pts above</span>`
      : `<span class="player-v3-cut__status" data-i18n="player.cutoff.missing" data-i18n-vars='${vars}'>${n} pts to go</span>`;
    return `<div class="player-v3-cut${reached ? ' is-reached' : ''}">
      <div class="player-v3-cut__head"><span class="player-v3-cut__label" data-i18n="${r.key}">${r.fallback}</span>${status}</div>
      <div class="player-v3-cut__bar" aria-hidden="true"><i style="width:${pct.toFixed(1)}%"></i></div>
      <div class="player-v3-cut__meta"><span data-i18n="player.cutoff.threshold" data-i18n-vars='${tvars}'>cutoff ${v.toFixed(1)}</span></div>
    </div>`;
  }).join('')}</div>`;
}

function renderSeasonGoals(score, cutoffs, { playerScoreColor, rioTiers } = {}) {
  const goals = [];

  const top1 = buildScoreGoal(score, getTop1CutoffScore(cutoffs));
  if (top1) {
    goals.push({
      labelKey: 'lb.cutoff.top1',
      labelFallback: 'Top 1% EU',
      sublabelKey: 'player.goal.seasonCutoff',
      sublabelFallback: 'Mythic+ season cutoff',
      goal: top1,
      cutoffColor: rioColor(top1.target, rioTiers),
      playerScoreColor
    });
  }

  const top01 = buildScoreGoal(score, getTop01CutoffScore(cutoffs));
  if (top01) {
    goals.push({
      labelKey: 'lb.cutoff.top01',
      labelFallback: 'Top 0.1% EU',
      sublabelKey: 'player.goal.seasonCutoff',
      sublabelFallback: 'Mythic+ season cutoff',
      goal: top01,
      cutoffColor: rioColor(top01.target, rioTiers),
      playerScoreColor
    });
  }

  if (!goals.length) {
    return '';
  }

  return `
    <div class="player-season-goals-section">
      <div class="text-xs text-zinc-500 uppercase mb-3" data-i18n="player.seasonGoals">Season goals</div>
      <div class="space-y-4">
        ${goals.map((g) => renderGoalBar({ ...g, score })).join('')}
      </div>
    </div>`;
}

function firstQueryValue(value) {
  if (Array.isArray(value)) return value[0];
  return value;
}

function renderPlayerWatchlistFlash(query = {}) {
  if (!query || typeof query !== 'object') return '';
  if (query.added === '1' || query.first === 'keys' || query.pending === 'keys') {
    const groupName = String(firstQueryValue(query.groupName) || '').trim();
    if (groupName) {
      const vars = escapeHtml(JSON.stringify({ name: groupName }));
      return `<div class="player-wl-flash player-wl-flash--ok" role="status"><span data-i18n="player.watchlist.flash.addedTo" data-i18n-vars='${vars}'>Added to ${escapeHtml(groupName)}.</span></div>`;
    }
    return `<div class="player-wl-flash player-wl-flash--ok" role="status"><span data-i18n="player.watchlist.flash.added">Character added to the watchlist.</span></div>`;
  }
  if (query.errorKey) {
    let varsAttr = '';
    if (query.errorVars) {
      try {
        const vars = JSON.parse(String(query.errorVars));
        varsAttr = ` data-i18n-vars='${escapeHtml(JSON.stringify(vars))}'`;
      } catch { /* ignore */ }
    }
    return `<div class="player-wl-flash player-wl-flash--err" role="alert"><span data-i18n="${escapeHtml(String(query.errorKey))}"${varsAttr}>…</span></div>`;
  }
  if (query.error) {
    return `<div class="player-wl-flash player-wl-flash--err" role="alert">${escapeHtml(String(query.error))}</div>`;
  }
  return '';
}

function renderPlayerWatchlistAddControl({
  db,
  user,
  displayName,
  realmSlug,
  csrf,
  demoMode = false
} = {}) {
  if (demoMode || !db || !user || !hasWatchlistGroups(user)) return '';
  const groups = db.getWatchlistGroups(user.id);
  if (!groups.length) return '';
  const tracked = db.getAllTrackedCharacters(user.id);
  const nameLc = String(displayName || '').toLowerCase();
  const realmLc = String(realmSlug || '').toLowerCase();
  const inGroupIds = new Set(
    tracked
      .filter((row) => (
        String(row.name || '').toLowerCase() === nameLc
        && String(row.realm_slug || '').toLowerCase() === realmLc
      ))
      .map((row) => row.group_id)
  );
  const addedGroups = groups.filter((group) => inGroupIds.has(group.id));
  const allAdded = addedGroups.length === groups.length;
  const returnTo = playerPagePath(displayName, realmSlug);
  const addedChips = addedGroups.length
    ? `<div class="player-wl-added">${addedGroups.map((group) => {
      const vars = escapeHtml(JSON.stringify({ name: group.name }));
      return `<a href="/watchlist?group=${encodeURIComponent(group.id)}" class="player-wl-added-chip">
        <span data-i18n="player.watchlist.addedTo" data-i18n-vars='${vars}'>added to ${escapeHtml(group.name)}</span>
      </a>`;
    }).join('')}</div>`
    : '';
  const items = groups.map((group) => {
    if (inGroupIds.has(group.id)) {
      return `<div class="player-wl-add-item is-added">
        <i class="fa-solid fa-check" aria-hidden="true"></i>
        <span>${escapeHtml(group.name)}</span>
        <span class="player-wl-add-item-note" data-i18n="player.watchlist.inGroup">In this group</span>
      </div>`;
    }
    return `<form method="post" action="/watchlist/add" class="player-wl-add-form">
      ${csrf}
      <input type="hidden" name="name" value="${escapeHtml(displayName)}">
      <input type="hidden" name="realm" value="${escapeHtml(realmSlug)}">
      <input type="hidden" name="groupId" value="${escapeHtml(String(group.id))}">
      <input type="hidden" name="returnTo" value="${escapeHtml(returnTo)}">
      <button type="submit" class="player-wl-add-item">
        <i class="fa-solid fa-plus" aria-hidden="true"></i>
        <span>${escapeHtml(group.name)}</span>
      </button>
    </form>`;
  }).join('');
  const summaryInner = allAdded
    ? `<i class="fa-solid fa-check" aria-hidden="true"></i><span data-i18n="player.watchlist.onList">On watchlist</span>`
    : `<i class="fa-solid fa-plus" aria-hidden="true"></i><span data-i18n="player.watchlist.add">Add to watchlist</span>`;
  const summaryDone = allAdded ? ' player-wl-add-summary--done' : '';
  return `<div class="player-wl-add">
    <details class="player-wl-add-menu">
      <summary class="player-wl-add-summary${summaryDone}" data-i18n-aria-label="player.watchlist.add" aria-label="Add to watchlist">
        ${summaryInner}
        <i class="fa-solid fa-caret-down player-wl-add-caret" aria-hidden="true"></i>
      </summary>
      <div class="player-wl-add-panel">
        <p class="player-wl-add-hint" data-i18n="player.watchlist.pickGroup">Choose a group</p>
        ${items}
      </div>
    </details>
    ${addedChips}
  </div>`;
}

function renderPlayerWatchlistAddScript(cspNonce = '') {
  return inlineScript(cspNonce, `(function () {
      var root = document.querySelector('.player-wl-add');
      if (!root) return;
      document.addEventListener('click', function (event) {
        var menu = root.querySelector('details.player-wl-add-menu');
        if (!menu || !menu.open) return;
        if (!root.contains(event.target)) menu.removeAttribute('open');
      });
    })();`);
}

const PLAYER_WATCHLIST_ADD_CSS = `
    .player-wl-flash {
      margin-bottom: 1rem;
      padding: 0.65rem 0.8rem;
      border: 1px solid #3f3f46;
      font-size: 0.875rem;
    }
    .player-wl-flash--ok {
      background: rgba(6, 78, 59, 0.35);
      border-color: #047857;
      color: #6ee7b7;
    }
    .player-wl-flash--err {
      background: rgba(127, 29, 29, 0.3);
      border-color: #991b1b;
      color: #fca5a5;
    }
    .player-wl-add {
      margin-top: 0.55rem;
    }
    .player-wl-added {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.35rem 0.5rem;
      margin-top: 0.4rem;
    }
    .player-wl-added-chip {
      display: inline-flex;
      align-items: center;
      padding: 0.12rem 0.45rem;
      font-size: 0.6875rem;
      font-weight: 600;
      letter-spacing: 0.01em;
      color: #6ee7b7;
      background: rgba(6, 78, 59, 0.28);
      border: 1px solid rgba(16, 185, 129, 0.35);
      text-decoration: none;
    }
    .player-wl-added-chip:hover {
      color: var(--guez-accent);
      border-color: var(--guez-accent);
    }
    .player-wl-add-menu {
      position: relative;
      display: inline-block;
    }
    .player-wl-add-summary {
      list-style: none;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
      padding: 0.28rem 0.6rem;
      font-size: 0.75rem;
      font-weight: 600;
      letter-spacing: 0.01em;
      color: #6ee7b7;
      border: 1px solid rgba(16, 185, 129, 0.45);
      background: rgba(6, 78, 59, 0.35);
      user-select: none;
    }
    .player-wl-add-summary::-webkit-details-marker { display: none; }
    .player-wl-add-summary::marker { content: ''; }
    .player-wl-add-summary:hover {
      border-color: var(--guez-accent);
      color: var(--guez-accent);
    }
    .player-wl-add-summary--done {
      color: #a1a1aa;
      border-color: #3f3f46;
      background: rgba(24, 24, 27, 0.8);
    }
    .player-wl-add-summary--done:hover {
      color: #d4d4d8;
      border-color: #52525b;
    }
    .player-wl-add-caret {
      font-size: 0.65rem;
      opacity: 0.8;
    }
    .player-wl-add-menu[open] .player-wl-add-caret {
      transform: rotate(180deg);
    }
    .player-wl-add-panel {
      position: absolute;
      left: 0;
      top: calc(100% + 0.35rem);
      z-index: 30;
      min-width: 13.5rem;
      padding: 0.35rem;
      background: #18181b;
      border: 1px solid #3f3f46;
      box-shadow: 0 10px 24px rgba(0, 0, 0, 0.4);
    }
    .player-wl-add-hint {
      margin: 0.15rem 0.45rem 0.4rem;
      font-size: 0.6875rem;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: #71717a;
    }
    .player-wl-add-form { margin: 0; }
    .player-wl-add-item {
      display: flex;
      align-items: center;
      gap: 0.45rem;
      width: 100%;
      text-align: left;
      padding: 0.45rem 0.55rem;
      font-size: 0.8125rem;
      color: #e4e4e7;
      background: transparent;
      border: 0;
      cursor: pointer;
    }
    .player-wl-add-item:hover {
      background: rgb(var(--guez-accent-rgb) / 0.1);
      color: var(--guez-accent);
    }
    .player-wl-add-item.is-added {
      color: #71717a;
      cursor: default;
    }
    .player-wl-add-item.is-added:hover {
      background: transparent;
      color: #71717a;
    }
    .player-wl-add-item-note {
      margin-left: auto;
      font-size: 0.6875rem;
      color: #52525b;
    }
`;

function renderPlayerGearSetBadge(set) {
  if (!set) return '';
  const kind = set.bonus === 4 ? '4' : set.bonus === 2 ? '2' : 'partial';
  const currentClass = set.isCurrent ? ' player-gear-set--current' : '';
  const vars = escapeHtml(JSON.stringify(set.vars || {}));
  return `<span class="player-gear-set player-gear-set--${kind}${currentClass}" data-i18n="${escapeHtml(set.i18n)}" data-i18n-vars='${vars}'>${escapeHtml(set.fallback)}</span>`;
}

function renderPlayerGearIcon(item, { size = 20, decorative = false } = {}) {
  const alt = decorative ? '' : escapeHtml(item.name);
  const title = escapeHtml(item.name);
  return `<span class="player-gear-icon" style="border-color:${escapeHtml(item.qualityColor)}" title="${title}">
      <img src="${escapeHtml(item.icon)}" alt="${alt}" width="${size}" height="${size}" loading="lazy" decoding="async">
    </span>`;
}

function renderPlayerWowheadTooltipAssets(cspNonce = '') {
  return `${inlineScript(cspNonce, 'window.whTooltips={colorLinks:false,iconizeLinks:false,renameLinks:false,domain:"fr"};')}
  <script src="https://wow.zamimg.com/widgets/power.js" defer></script>`;
}

function renderPlayerGearIlvlLine(gearSummary) {
  if (!gearSummary) return '';
  if (!gearSummary.itemLevel && !gearSummary.sets.length) return '';
  const ilvl = gearSummary.itemLevel
    ? `<span class="player-hero-ilvl-value"><span class="player-hero-ilvl-num">${escapeHtml(gearSummary.itemLevel)}</span> <span data-i18n="player.gear.ilvl">ilvl</span></span>`
    : '';
  return `<div class="player-hero-ilvl">${ilvl}${gearSummary.sets.map((set) => renderPlayerGearSetBadge(set)).join('')}</div>`;
}

function renderPlayerGearWowheadAttrs(item) {
  if (!item?.wowheadUrl) return '';
  const data = item.wowheadData ? ` data-wowhead="${escapeHtml(item.wowheadData)}"` : '';
  return `href="${escapeHtml(item.wowheadUrl)}" target="_blank" rel="noopener noreferrer"${data}`;
}

function renderPlayerGearStats(stats) {
  if (!stats?.rows?.length) return '';
  const items = stats.rows.map((row) => {
    const flat = row.flatDisplay
      ? ` <span class="player-gear-stat__flat">(${escapeHtml(row.flatDisplay)})</span>`
      : '';
    return `<div class="player-gear-stat player-gear-stat--${escapeHtml(row.id)}">
      <span class="player-gear-stat__label" data-i18n="${escapeHtml(row.i18n)}">${escapeHtml(row.fallback)}</span>
      <span class="player-gear-stat__value">${escapeHtml(row.display)}${flat}</span>
    </div>`;
  }).join('');
  return `<div class="player-gear-stats">${items}</div>`;
}

function renderPlayerGearDropdown(gearSummary, playerStats = null) {
  if (!gearSummary?.slots?.length) return '';
  const strip = gearSummary.slots.map((item) => renderPlayerGearIcon(item, { size: 28, decorative: true })).join('');
  const rows = gearSummary.slots.map((item) => {
    const nameInner = escapeHtml(item.name);
    const wowheadAttrs = renderPlayerGearWowheadAttrs(item);
    const name = wowheadAttrs
      ? `<a class="player-gear-name" ${wowheadAttrs} style="color:${escapeHtml(item.qualityColor)}">${nameInner}</a>`
      : `<span class="player-gear-name" style="color:${escapeHtml(item.qualityColor)}">${nameInner}</span>`;
    const tierChip = item.tier
      ? `<span class="player-gear-tier">T${item.tier}</span>`
      : '';
    const upgrade = item.upgradeTrack
      ? `<span class="player-gear-upgrade player-gear-upgrade--${escapeHtml(item.upgradeTrack.id)}">${escapeHtml(item.upgradeTrack.display)}</span>`
      : '';
    const ilvl = item.itemLevel
      ? `<span class="player-gear-item-ilvl-num">${escapeHtml(item.itemLevel)}</span>`
      : '';
    const icon = wowheadAttrs
      ? `<a class="player-gear-icon-link" ${wowheadAttrs}>${renderPlayerGearIcon(item, { size: 32 })}</a>`
      : renderPlayerGearIcon(item, { size: 32 });
    return `<li class="player-gear-row">
        ${icon}
        <div class="player-gear-main">
          ${name}
          <div class="player-gear-meta">
            <span class="player-gear-slot" data-i18n="${escapeHtml(item.slotI18n)}">${escapeHtml(item.slotFallback)}</span>
            ${tierChip}
          </div>
        </div>
        <span class="player-gear-item-ilvl">${ilvl}${upgrade}</span>
      </li>`;
  }).join('');
  return `<div class="player-gear-fold is-collapsed" id="player-gear-fold">
      <button type="button" class="player-gear-fold__toggle" data-player-gear-toggle aria-expanded="false" aria-controls="player-gear-fold-body" data-i18n-aria-label="player.gear.toggleAria" aria-label="Show or hide equipment">
        <span class="player-gear-fold__label" data-i18n="player.gear.equipment">Equipment</span>
        <span class="player-gear-fold__action">
          <span class="player-gear-fold__hint" data-player-gear-hint data-i18n="player.heroExtras.expand">Show</span>
          <span class="player-gear-fold__icon" aria-hidden="true">▾</span>
        </span>
      </button>
      <div class="player-gear-fold__body" id="player-gear-fold-body">
        <div class="player-gear__icons" aria-hidden="true">${strip}</div>
        <ul class="player-gear__list">${rows}</ul>
        ${renderPlayerGearStats(playerStats)}
      </div>
    </div>`;
}

function renderPlayerHeroExtrasBlock({ lfgSectionHtml = '', seasonGoalsHtml = '' } = {}) {
  if (!lfgSectionHtml && !seasonGoalsHtml) return '';
  return `
    <div class="player-hero-extras is-collapsed" id="player-hero-extras">
      <button type="button" class="player-hero-extras__toggle" data-player-hero-extras-toggle aria-expanded="false" aria-controls="player-hero-extras-body" aria-label="Show or hide LFG availability">
        <span class="player-hero-extras__toggle-label" data-i18n="${seasonGoalsHtml ? 'player.heroExtras.toggle' : 'player.lfg.title'}">${seasonGoalsHtml ? 'Season goals &amp; LFG availability' : 'LFG availability'}</span>
        <span class="player-hero-extras__toggle-action">
          <span class="player-hero-extras__toggle-hint" data-player-hero-extras-hint data-i18n="player.heroExtras.expand">Show</span>
          <span class="player-hero-extras__toggle-icon" aria-hidden="true">▾</span>
        </span>
      </button>
      <div class="player-hero-extras__body" id="player-hero-extras-body">
        ${lfgSectionHtml}
        ${seasonGoalsHtml ? `<div class="player-hero-goals">${seasonGoalsHtml}</div>` : ''}
      </div>
    </div>`;
}

function renderPlayerCollapseToggleScript(cspNonce = '') {
  return inlineScript(cspNonce, `document.addEventListener('DOMContentLoaded', function () {
    function bindCollapse(sectionId, toggleSel, hintSel, storageKey) {
      var section = document.getElementById(sectionId);
      var toggle = document.querySelector(toggleSel);
      if (!section || !toggle) return;
      var hint = toggle.querySelector(hintSel);
      function hintLabel(collapsed) {
        var key = collapsed ? 'player.heroExtras.expand' : 'player.heroExtras.collapse';
        if (window.guezI18n && typeof window.guezI18n.t === 'function') {
          var label = window.guezI18n.t(key);
          if (label && label !== key) return label;
        }
        return collapsed ? 'Show' : 'Hide';
      }
      function updateHint(collapsed) {
        if (!hint) return;
        var key = collapsed ? 'player.heroExtras.expand' : 'player.heroExtras.collapse';
        hint.setAttribute('data-i18n', key);
        hint.textContent = hintLabel(collapsed);
      }
      function setCollapsed(collapsed) {
        section.classList.toggle('is-collapsed', collapsed);
        toggle.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
        updateHint(collapsed);
      }
      try {
        var stored = localStorage.getItem(storageKey);
        if (stored !== null) setCollapsed(stored === '1');
        else updateHint(true);
      } catch (e) {
        updateHint(section.classList.contains('is-collapsed'));
      }
      toggle.addEventListener('click', function () {
        var collapsed = !section.classList.contains('is-collapsed');
        setCollapsed(collapsed);
        try { localStorage.setItem(storageKey, collapsed ? '1' : '0'); } catch (e) {}
      });
      window.addEventListener('guez:langchange', function () {
        updateHint(section.classList.contains('is-collapsed'));
      });
    }
    bindCollapse('player-hero-extras', '[data-player-hero-extras-toggle]', '[data-player-hero-extras-hint]', 'guez.player.heroExtrasCollapsed');
    bindCollapse('player-gear-fold', '[data-player-gear-toggle]', '[data-player-gear-hint]', 'guez.player.gearFoldCollapsed');
  });`);
}

function renderHeaderRaidProgress(summary, { compact = false, lang = 'en', seasonId = null } = {}) {
  if (!summary?.totalBosses) return '';
  const valueSizeClass = compact ? 'text-lg' : 'text-2xl sm:text-2xl';
  const labelSizeClass = compact ? 'text-[9px]' : 'text-[10px] sm:text-xs';
  const n = seasonNumber(seasonId);
  const labelFallback = lang === 'fr' ? `MN Saison ${n}` : `MN Season ${n}`;
  const tooltip = raidProgressTooltip(summary);
  return `
    <div class="player-hero-ranks-list flex flex-col gap-2 w-full" title="${escapeHtml(tooltip)}">
      <div class="w-full text-center">
        <div class="${labelSizeClass} text-zinc-500 uppercase tracking-wide" data-i18n="player.raidSeason" data-i18n-vars="${escapeHtml(JSON.stringify({ n }))}">${escapeHtml(labelFallback)}</div>
        <div class="player-raid-progress ${valueSizeClass} font-bold leading-tight tabular-nums mt-0.5">
          <span class="player-raid-progress__heroic">${escapeHtml(summary.heroicLabel)}</span>
          <span class="player-raid-progress__mythic">${escapeHtml(summary.mythicLabel)}</span>
        </div>
      </div>
    </div>`;
}

function renderRunsDateCell(run, dateMode) {
  if (dateMode === 'completed') {
    return localTimeTag(run.completed_at);
  }
  return escapeHtml(run.timeAgo);
}

function renderWclMetricLoadingSlot(runId) {
  return `<span class="run-wcl-metric-slot run-wcl-metric-slot--loading font-mono" data-wcl-run-id="${escapeHtml(String(runId))}" aria-busy="true" title="Loading WCL log…">
        <i class="fa-solid fa-circle-notch fa-spin run-wcl-metric-spinner" aria-hidden="true"></i>
        <span class="run-wcl-metric-loading-text" data-i18n="player.wclLog.loading">Loading</span>
      </span>`;
}

function renderWclMetricValueSlot(runId, label, { color, className = 'text-zinc-600' } = {}) {
  const id = escapeHtml(String(runId));
  const text = escapeHtml(label);
  if (color) {
    return `<span class="run-wcl-metric-slot font-mono" data-wcl-run-id="${id}" style="color:${escapeHtml(color)}">${text}</span>`;
  }
  return `<span class="run-wcl-metric-slot font-mono ${className}" data-wcl-run-id="${id}">${text}</span>`;
}

function renderWclMetricCell(run, showWclMetrics) {
  if (!showWclMetrics || run.keystone_run_id == null) return '';
  let slotHtml;
  if (run.wcl_metric_label) {
    slotHtml = renderWclMetricValueSlot(run.keystone_run_id, run.wcl_metric_label, { color: run.wcl_metric_color });
  } else if (run.wcl_metric_label === null) {
    slotHtml = renderWclMetricValueSlot(run.keystone_run_id, 'n/a');
  } else {
    slotHtml = renderWclMetricLoadingSlot(run.keystone_run_id);
  }
  return `<td class="py-3 text-center text-sm text-zinc-300 whitespace-nowrap">${slotHtml}</td>`;
}

function renderRunsTable(runs, {
  rioProfileUrl,
  emptyMessageKey,
  dateMode = 'ago',
  showWclMetrics = false,
  hideTimeColumn = false,
  relaxed = false
} = {}) {
  if (!runs.length) {
    return `<p class="text-zinc-400 text-sm py-6 text-center" data-i18n="${escapeHtml(emptyMessageKey)}">No keys</p>`;
  }
  const dateHeaderKey = dateMode === 'completed' ? 'player.col.completed' : 'player.col.ago';
  const dateHeaderFallback = dateMode === 'completed' ? 'Completed' : 'Ago';
  const cellPad = relaxed ? 'py-4' : 'py-3';
  const cellPx = relaxed ? 'px-4' : 'px-4';
  const dataText = relaxed ? '' : 'text-sm';
  const iconClass = relaxed ? 'w-7 h-7' : 'w-6 h-6';
  const gapClass = relaxed ? 'gap-2.5' : 'gap-2';
  const rows = runs.map((r) => {
    const rioRunUrl = r.url || rioProfileUrl;
    const abbr = dungeonAbbr(r);
    const title = dungeonTitle(r);
    const iconUrl = dungeonIconUrl(r);
    const timeCell = hideTimeColumn
      ? ''
      : `<td class="${cellPad} text-center font-mono ${dataText} text-zinc-300">${escapeHtml(r.timeDisplay)}</td>`;
    return `
    <tr class="border-b border-zinc-800">
      <td class="${cellPad} ${cellPx} text-center align-middle">
        <div class="flex items-center justify-center ${gapClass}">
          <img src="${iconUrl}" class="${iconClass} rounded" alt="">
          <span class="font-medium" title="${escapeHtml(title)}">${escapeHtml(abbr)}</span>
          <span class="font-semibold text-emerald-400">+${r.mythic_level}</span>
        </div>
      </td>
      ${timeCell}
      <td class="${cellPad} ${cellPx} text-center ${dataText}">${renderRunRemainingCell(r, { textClass: `${dataText} text-emerald-400/90` })}</td>
      <td class="${cellPad} ${cellPx} text-center ${dataText} text-zinc-400 whitespace-nowrap">${renderRunsDateCell(r, dateMode)}</td>
      <td class="${cellPad} pr-4 text-center">
        ${renderRunLinkPair(rioRunUrl, r.wcl_url, { runId: r.keystone_run_id })}
      </td>
      ${renderWclMetricCell(r, showWclMetrics)}
    </tr>`;
  }).join('');

  const wclHeader = showWclMetrics
    ? `<th class="text-center ${cellPad}" data-i18n="player.col.wclLog">WCL log</th>`
    : '';
  const timeHeader = hideTimeColumn
    ? ''
    : `<th class="text-center ${cellPad}" data-i18n="player.col.time">Time</th>`;

  return `
    <table class="w-full text-sm player-log-table${relaxed ? ' player-recent-keys-table' : ''}">
      <thead class="border-b border-zinc-800">
        <tr>
          <th class="text-center ${cellPad} ${cellPx}" data-i18n="player.col.dungeon">Dungeon</th>
          ${timeHeader}
          <th class="text-center ${cellPad} ${cellPx}" data-i18n="player.col.remaining">Remaining</th>
          <th class="text-center ${cellPad} ${cellPx}" data-i18n="${dateHeaderKey}">${dateHeaderFallback}</th>
          <th class="text-center ${cellPad} pr-4" data-i18n="player.col.links">Links</th>
          ${wclHeader}
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>`;
}

const PLAYER_LOADING_CSS = `${PLAYER_LOADING_BASE_CSS}${VARIANT_CSS}`;
// 2026-10-24 : mage Piixpal (sprite wizard, MIT, local) dans l'en-tête de la carte de chargement /player.
const PLAYER_LOADING_MASCOT_CSS = `
  .player-loading-mascot { display: block; flex: 0 0 40px; width: 40px; height: 40px; align-self: center; }`;
const PLAYER_LOADING_MASCOT_SCRIPT = '<script src="/assets/anim/piixpal/c/wizard.min.js?v=0.4.0" async></script>';

// 2026-10-09 : démo = Xursh (Sylvanas). Garder en phase avec backend/scripts/update-player-demo-snapshot.js.
const PLAYER_WCL_DEMO = {
  name: 'Xursh',
  realmSlug: 'sylvanas'
};

function renderPlayerDemoBanner() {
  return `
    <div class="player-demo-banner mb-4 px-4 py-3 bg-emerald-950/40 border border-emerald-700/35 text-sm text-emerald-100/90 leading-relaxed">
      <p class="m-0 font-medium text-emerald-200">Warcraft Logs API preview</p>
      <p class="m-0 mt-1 text-emerald-100/80">Logged-in player view for <strong>${escapeHtml(PLAYER_WCL_DEMO.name)}</strong> (Sylvanas). Cached Warcraft Logs data only, no live API refresh.</p>
    </div>`;
}

function resolvePlayerHtmlLang(req) {
  const cookieLang = req?.cookies?.guez_lang || req?.signedCookies?.guez_lang;
  if (cookieLang === 'fr' || cookieLang === 'en') return cookieLang;
  const accept = String(req?.headers?.['accept-language'] || '').toLowerCase();
  if (accept.startsWith('fr') || accept.includes(',fr')) return 'fr';
  return 'en';
}

// 2026-10-27 : rail de navigation gauche rendu dès le 1er chunk (comme /news et /), hors de
// #player-page (masqué jusqu'à .is-ready) : visible pendant le chargement, sans fondu ni apparition
// tardive. Le script inline applique avant le 1er rendu l'état replié (guez_rail_collapsed) et les
// libellés FR (même détection de langue que i18n.js : localStorage, cookie, navigator), puis i18n.js
// réapplique les mêmes textes à la fin. Les clés FR doivent rester alignées sur assets/i18n.js.
const PLAYER_EARLY_RAIL_FR = {
  'nav.leaderboard': 'Classements',
  'nav.links': 'Liens',
  'nav.login': 'Connexion',
  'nav.signup': 'Inscription',
  'nav.logout': 'Déconnexion'
};
// Dans <head> : libellés du rail masqués tant que le script qui suit le rail n'a pas posé la langue
// (aucun libellé EN affiché à un visiteur FR), puis visibles malgré i18n.css, qui masque [data-i18n]
// jusqu'à .i18n-ready (DOMContentLoaded, donc fin du flux).
const PLAYER_EARLY_RAIL_CSS = 'html:not(.guez-rail-early):not(.i18n-ready) #guez-rail [data-i18n]{visibility:hidden}'
  + 'html.guez-rail-early:not(.i18n-ready) #guez-rail [data-i18n]{visibility:visible}';
// Dans <head> : état replié posé avant que le rail soit parsé (pas de 200 px puis 56 px).
const PLAYER_EARLY_RAIL_HEAD_SCRIPT = "try { if (localStorage.getItem('guez_rail_collapsed') === '1') document.documentElement.classList.add('guez-rail-collapsed'); } catch (e) { /* ignore */ }";

function renderPlayerEarlyRail(user, csrfInputHtml, cspNonce) {
  return `${renderGuezioNavRail(user, SITE_CONTENT_PAGE, csrfInputHtml)}
  ${inlineScript(cspNonce, `(function () {
    var root = document.documentElement;
    var lang = '';
    try {
      var stored = localStorage.getItem('guez_lang');
      if (stored === 'en' || stored === 'fr') lang = stored;
    } catch (e) { /* ignore */ }
    if (!lang) {
      var m = document.cookie.match(/(?:^|; )guez_lang=([^;]*)/);
      if (m && (m[1] === 'en' || m[1] === 'fr')) lang = m[1];
      else lang = (navigator.language || '').toLowerCase().indexOf('fr') === 0 ? 'fr' : 'en';
    }
    if (lang === 'fr') {
      var fr = ${JSON.stringify(PLAYER_EARLY_RAIL_FR)};
      var rail = document.getElementById('guez-rail');
      if (rail) {
        rail.querySelectorAll('[data-i18n]').forEach(function (el) { if (fr[el.dataset.i18n]) el.textContent = fr[el.dataset.i18n]; });
        rail.querySelectorAll('[data-i18n-title]').forEach(function (el) { if (fr[el.dataset.i18nTitle]) el.title = fr[el.dataset.i18nTitle]; });
      }
    }
    root.classList.add('guez-rail-early');
  })();`)}`;
}

function writePlayerLoadingStart(res, name, realmSlug, {
  showProgress = false,
  cspNonce = '',
  skipLoadingOverlay = false,
  htmlLang = 'en',
  user = null,
  csrfInputHtml = ''
} = {}) {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('X-Accel-Buffering', 'no');
  res.setHeader('Cache-Control', skipLoadingOverlay ? 'public, max-age=300' : 'no-store');
  const lang = htmlLang === 'fr' ? 'fr' : 'en';
  const htmlLoadingClass = skipLoadingOverlay ? '' : ' player-is-loading';
  const loadingOverlay = skipLoadingOverlay ? '' : `
  <div id="player-loading" class="player-loading-screen player-loading-screen--shimmer" role="status" aria-live="polite" aria-busy="true">
    <a href="/" class="player-loading-brand">guez.io</a>
    ${renderPlayerLoadingCard(name, realmSlug, { showProgress, mascot: true })}
  </div>
  ${PLAYER_LOADING_MASCOT_SCRIPT}
  ${showProgress ? renderPlayerLoadingEarlyProgressScript(cspNonce) : ''}`;
  const pageClass = skipLoadingOverlay ? 'player-page-content is-ready' : 'player-page-content';
  // translate="no" + google notranslate: stop Chrome/Edge from offering Italian (or any) page translation
  // on mixed EN/FR UI + game terms (DPS, dungeon names). Site EN/FR switcher is unaffected.
  res.write(`<!doctype html>
<html lang="${lang}" class="dark notranslate${htmlLoadingClass}" translate="no">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="google" content="notranslate">
  ${FAVICON_LINK}
  <title>${escapeHtml(name)} guez.io</title>
  ${renderRubikSiteAssets()}
  <style>${PLAYER_LOADING_CSS}${skipLoadingOverlay ? '' : PLAYER_LOADING_MASCOT_CSS}${PLAYER_EARLY_RAIL_CSS}</style>
  ${inlineScript(cspNonce, PLAYER_EARLY_RAIL_HEAD_SCRIPT)}
</head>
<body class="text-white notranslate" style="background:#0a0a0a;margin:0;" translate="no">
  ${renderPlayerEarlyRail(user, csrfInputHtml, cspNonce)}
  ${loadingOverlay}
  <div id="player-page" class="${pageClass}">`);
  if (typeof res.flush === 'function') res.flush();
}

function renderPlayerLoadProgressScript(cspNonce = '', {
  logPanelView = false,
  logPanelProgress = null
} = {}) {
  const progressMeta = logPanelProgress || { total: 0, pending: 0, fetchNeeded: false };
  return inlineScript(cspNonce, `(function () {
      var logPanelView = ${logPanelView ? 'true' : 'false'};
      var serverMeta = ${JSON.stringify(progressMeta)};
      var dismissed = false;
      var pct = 0;
      var fill = null;
      var label = null;
      var pctEl = null;
      var loading = null;
      var tickTimer = null;
      var pollTimer = null;
      var shellReady = false;
      var fetchDone = false;
      var shellReadyAt = 0;
      var targetPct = 0;
      var pendingLabelKey = null;
      var pendingLabelFallback = null;
      var pendingLabelVars = null;
      var finishQueued = false;

      function t(key, vars) {
        if (typeof i18nT === 'function') return i18nT(key, vars);
        return null;
      }

      function setLabel(key, fallback, vars) {
        if (!label) return;
        var text = t(key, vars) || fallback;
        label.textContent = text;
        label.setAttribute('data-i18n', key);
        if (vars) label.setAttribute('data-i18n-vars', JSON.stringify(vars));
        else label.removeAttribute('data-i18n-vars');
      }

      function paintProgress() {
        if (fill) fill.style.width = pct + '%';
        if (pctEl) pctEl.textContent = Math.round(pct) + '%';
        if (pendingLabelKey) {
          setLabel(pendingLabelKey, pendingLabelFallback, pendingLabelVars);
        }
      }

      function setVisual(next, labelKey, labelFallback, labelVars) {
        var value = Math.max(0, Math.min(100, Number(next) || 0));
        pct = shellReady ? Math.max(pct, value) : value;
        targetPct = pct;
        if (labelKey) {
          pendingLabelKey = labelKey;
          pendingLabelFallback = labelFallback;
          pendingLabelVars = labelVars;
        }
        paintProgress();
      }

      function setTarget(next, labelKey, labelFallback, labelVars) {
        var value = Math.max(0, Math.min(100, Number(next) || 0));
        targetPct = shellReady ? Math.max(targetPct, Math.max(pct, value)) : value;
        if (labelKey) {
          pendingLabelKey = labelKey;
          pendingLabelFallback = labelFallback;
          pendingLabelVars = labelVars;
        }
        creepProgress();
      }

      function creepProgress() {
        if (dismissed) return;
        if (pct < targetPct) {
          var gap = targetPct - pct;
          var step = Math.max(0.6, Math.min(2.2, gap * 0.22));
          pct = Math.min(targetPct, pct + step);
          paintProgress();
        } else if (pendingLabelKey) {
          paintProgress();
        }
        if (finishQueued && pct >= targetPct - 0.5) {
          finishQueued = false;
          finish();
        }
      }

      function countDomProgress() {
        var slots = document.querySelectorAll('.player-log-slot[data-log-run-id]');
        var total = slots.length;
        var pending = document.querySelectorAll('.player-log-slot--loading').length;
        return { total: total, pending: pending };
      }

      function currentProgress() {
        var dom = countDomProgress();
        var total = Math.max(serverMeta.total || 0, dom.total);
        var pending = dom.total > 0 ? dom.pending : (serverMeta.pending || 0);
        if (dom.total > 0) pending = dom.pending;
        var done = Math.max(0, total - pending);
        return { total: total, pending: pending, done: done };
      }

      function queueFinish() {
        if (finishQueued || dismissed) return;
        finishQueued = true;
        creepProgress();
      }

      function refresh() {
        if (dismissed) return;
        if (!shellReady) return;
        if (!logPanelView || !(serverMeta.total > 0 || serverMeta.fetchNeeded)) {
          queueFinish();
          return;
        }
        var stats = currentProgress();
        if (!stats.total) {
          setTarget(58, 'player.loading.profile', 'Loading profile…');
          return;
        }
        var ratio = stats.done / stats.total;
        var next = 56 + Math.round(ratio * 38);
        if (serverMeta.fetchNeeded && !fetchDone) {
          next = Math.min(next, 94);
        }
        setTarget(next, 'player.loading.wclProgress', 'Warcraft Logs… ' + stats.done + '/' + stats.total, {
          done: stats.done,
          total: stats.total
        });
        if (stats.pending === 0 && (fetchDone || !serverMeta.fetchNeeded)) {
          queueFinish();
        }
      }

      function revealPage() {
        var page = document.getElementById('player-page');
        if (page) page.classList.add('is-ready');
        if (window.guezI18n && typeof window.guezI18n.apply === 'function') {
          window.guezI18n.apply(page || document);
        }
        if (typeof window.guezRefreshDpsKeyPercentTips === 'function') {
          window.guezRefreshDpsKeyPercentTips(page || document);
        }
        if (typeof window.guezRefreshFooterScroll === 'function') {
          window.guezRefreshFooterScroll();
        }
        if (typeof window.guezSyncPlayerKeysRowHeights === 'function') {
          window.guezSyncPlayerKeysRowHeights();
        }
      }

      function dismiss() {
        if (dismissed) return;
        dismissed = true;
        if (tickTimer) window.clearInterval(tickTimer);
        if (pollTimer) window.clearInterval(pollTimer);
        revealPage();
        if (!loading) {
          document.documentElement.classList.remove('player-is-loading');
          return;
        }
        loading.setAttribute('aria-busy', 'false');
        loading.classList.add('player-loading-screen--out');
        window.setTimeout(function () {
          loading.remove();
          document.documentElement.classList.remove('player-is-loading');
        }, 280);
      }

      function finish() {
        if (dismissed) return;
        if (pct < targetPct - 0.5) {
          finishQueued = true;
          return;
        }
        var minDelay = 700;
        var elapsed = shellReadyAt ? (Date.now() - shellReadyAt) : minDelay;
        var wait = Math.max(0, minDelay - elapsed);
        window.setTimeout(function () {
          if (dismissed) return;
          setVisual(100, 'player.loading.done', 'Ready');
          window.setTimeout(dismiss, 180);
        }, wait);
      }

      function onShellReady() {
        if (dismissed || shellReady) return;
        shellReady = true;
        shellReadyAt = Date.now();
        if (tickTimer) window.clearInterval(tickTimer);
        var early = window.guezPlayerLoadProgressEarly;
        if (early && typeof early.stop === 'function') early.stop();
        if (early && typeof early.pct === 'number') {
          pct = early.pct;
          targetPct = early.pct;
        }
        setTarget(62, 'player.loading.profile', 'Loading profile…');
        queueFinish();
        if (!pollTimer) {
          pollTimer = window.setInterval(function () {
            creepProgress();
            refresh();
          }, 100);
        }
      }

      function markFetchDone() {
        fetchDone = true;
        refresh();
      }

      function init() {
        loading = document.getElementById('player-loading');
        fill = document.getElementById('player-loading-progress-fill');
        label = document.getElementById('player-loading-progress-label');
        pctEl = document.getElementById('player-loading-progress-pct');
        if (!fill) return;
        var early = window.guezPlayerLoadProgressEarly;
        if (early && typeof early.stop === 'function') early.stop();
        if (early && typeof early.pct === 'number') {
          pct = early.pct;
          targetPct = early.pct;
          paintProgress();
        } else {
          setVisual(6, 'player.loading.connecting', 'Connecting…');
        }
      }

      window.guezPlayerLoadProgress = {
        init: init,
        onShellReady: onShellReady,
        refresh: refresh,
        markFetchDone: markFetchDone,
        dismiss: dismiss
      };
      init();
    })();`);
}

// 2026-10-25 security-fixes: JSON safe inside <script> (no </script> breakout, no U+2028/2029 line terminators).
function jsonForInlineScript(value) {
  return JSON.stringify(String(value))
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

// 2026-11-11 (lot player-bnet-fallback) : bandeau du secours Blizzard (même style que le bandeau WCL du site, texte 15 px).
function renderPlayerBnetNotice(lang) {
  const fr = lang === 'fr';
  return `<style>
    .player-bnet-notice { display: flex; align-items: flex-start; gap: 10px; margin: 0 0 14px; padding: 10px 12px;
      background: #0e0e10; border: 1px solid #1a1a1e; border-left: 2px solid #ff8000; border-radius: 0;
      color: #a1a1aa; font-size: 15px; line-height: 1.45; }
    .player-bnet-notice__ico { flex: 0 0 auto; width: 16px; height: 16px; margin-top: 2px; color: #ff8000; }
    .player-bnet-notice__ico svg { display: block; width: 16px; height: 16px; }
    .player-bnet-notice__text { margin: 0; min-width: 0; }
    .player-bnet-notice__text strong { color: #f0f0f0; font-weight: 600; }
  </style>
  <div class="player-bnet-notice" role="status">
    <span class="player-bnet-notice__ico" aria-hidden="true"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square"><rect x="1.75" y="1.75" width="12.5" height="12.5"/><path d="M8 7v4.5"/><path d="M8 4.5v.5"/></svg></span>
    <p class="player-bnet-notice__text">${fr
    ? '<strong>Données Blizzard</strong> — Raider.io indisponible pour le moment. Runs récentes et rang Raider.io absents.'
    : '<strong>Blizzard data</strong> — Raider.io is unavailable right now. Recent runs and Raider.io rank are missing.'}</p>
  </div>`;
}

function writePlayerLoadingError(res, message, cspNonce = '') {
  res.write(`
  </div>
  ${inlineScript(cspNonce, `(function () {
      var loading = document.getElementById('player-loading');
      if (!loading) return;
      var msg = ${jsonForInlineScript(message)};
      loading.innerHTML = '<a href="/" class="player-loading-brand">guez.io</a><div class="player-loading-card"><p style="color:#f87171;margin-bottom:1rem;font-size:0.9375rem;font-weight:500;"></p><a href="/" style="color:#34d399;text-decoration:none;font-weight:500;">← Back to leaderboard</a></div>';
      var msgEl = loading.querySelector('.player-loading-card p');
      if (msgEl) msgEl.textContent = msg;
      loading.setAttribute('aria-busy', 'false');
      document.documentElement.classList.remove('player-is-loading');
    })();`)}
</body></html>`);
  res.end();
}

function writePlayerPageEnd(res, {
  user,
  csrfToken,
  pendingWclRuns,
  realmSlug,
  displayName,
  cspNonce = '',
  showWclMetrics = false,
  wclMetricRuns = [],
  extraWclRuns = [],
  playerSpecName = '',
  logPanelView = false,
  logPanelRuns = [],
  logPanelExtraRuns = [],
  logPanelProgress = null,
  logPanelBoot = false
}) {
  res.write(`
    ${renderSiteFooter(user)}
  </div>
  </div>
  ${pendingWclRuns?.length ? renderPlayerWclLoader(realmSlug, displayName, pendingWclRuns, cspNonce, { showWclMetrics, wclMetricRuns, extraWclRuns, playerSpecName, csrfToken, deferUntilLogPanel: logPanelBoot }) : ''}
  ${showWclMetrics && wclMetricRuns.length && !pendingWclRuns?.length
    ? renderPlayerWclMetricsLoader(realmSlug, displayName, wclMetricRuns, playerSpecName, cspNonce, csrfToken, extraWclRuns)
    : ''}
  ${logPanelView ? renderPlayerDpsKeyTipScript(cspNonce) : ''}

  ${renderPlayerCollapseToggleScript(cspNonce)}
  ${renderPlayerWatchlistAddScript(cspNonce)}
  ${renderPlayerLoadProgressScript(cspNonce, { logPanelView, logPanelProgress })}
  ${logPanelView ? renderPlayerKeysRowSyncScript(cspNonce) : ''}
  ${logPanelBoot ? renderPlayerLogPanelBootScript(cspNonce) : ''}
  ${inlineScript(cspNonce, `(function () {
      if (window.guezPlayerLoadProgress && typeof window.guezPlayerLoadProgress.onShellReady === 'function') {
        window.guezPlayerLoadProgress.onShellReady();
        if (typeof window.guezSyncPlayerKeysRowHeights === 'function') {
          window.guezSyncPlayerKeysRowHeights();
        }
        return;
      }
      var loading = document.getElementById('player-loading');
      var page = document.getElementById('player-page');
      function revealPage() {
        if (page) page.classList.add('is-ready');
        if (window.guezI18n && typeof window.guezI18n.apply === 'function') {
          window.guezI18n.apply(page || document);
        }
        if (typeof window.guezRefreshDpsKeyPercentTips === 'function') {
          window.guezRefreshDpsKeyPercentTips(page || document);
        }
        if (typeof window.guezRefreshFooterScroll === 'function') {
          window.guezRefreshFooterScroll();
        }
      }
      if (!loading) {
        document.documentElement.classList.remove('player-is-loading');
        revealPage();
        return;
      }
      loading.classList.add('player-loading-screen--out');
      window.setTimeout(function () {
        loading.remove();
        document.documentElement.classList.remove('player-is-loading');
        revealPage();
      }, 280);
    })();`)}

  ${renderBattlenetCopyScript(cspNonce)}
  ${LOCAL_DATETIME_SCRIPT}
  ${inlineScript(cspNonce, `(function () {
      function applyPlayerTimes() {
        var page = document.getElementById('player-page');
        if (page && window.GuezLocalDatetime && window.GuezLocalDatetime.apply) {
          window.GuezLocalDatetime.apply(page);
        }
      }
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', applyPlayerTimes);
      } else {
        applyPlayerTimes();
      }
      window.addEventListener('load', applyPlayerTimes);
      window.addEventListener('guez:langchange', function () {
        var page = document.getElementById('player-page');
        if (window.guezI18n && typeof window.guezI18n.apply === 'function') {
          window.guezI18n.apply(page || document);
        }
      });
    })();`)}
</body></html>`);
  res.end();
}

function renderRunsMobile(runs, {
  rioProfileUrl,
  emptyMessageKey,
  dateMode = 'ago',
  showWclMetrics = false,
  hideTimeColumn = false,
  relaxed = false
} = {}) {
  if (!runs.length) {
    return `<div class="bg-zinc-900 border border-zinc-800 p-6 text-center text-zinc-400 text-sm" data-i18n="${escapeHtml(emptyMessageKey)}">No keys</div>`;
  }

  const cardPad = relaxed ? 'p-6' : 'p-5';
  const valueText = relaxed ? 'text-base' : 'text-sm';
  const iconClass = relaxed ? 'w-8 h-8' : 'w-7 h-7';
  const keyLevelText = relaxed ? 'text-2xl' : 'text-xl';

  return runs.map((r) => {
    const rioRunUrl = r.url || rioProfileUrl;
    const abbr = dungeonAbbr(r);
    const title = dungeonTitle(r);
    const iconUrl = dungeonIconUrl(r);
    const timingRow = hideTimeColumn
      ? `<div class="text-right">
            <div class="text-xs text-zinc-500 uppercase tracking-wide" data-i18n="player.col.remaining">Remaining</div>
            <div class="mt-1">${renderRunRemainingCell(r, { textClass: `${valueText} text-emerald-400/90` })}</div>
          </div>`
      : `<div class="flex justify-between items-end gap-4">
          <div>
            <div class="text-xs text-zinc-500 uppercase tracking-wide" data-i18n="player.col.time">Time</div>
            <div class="font-mono ${valueText} text-zinc-300 mt-1">${escapeHtml(r.timeDisplay)}</div>
          </div>
          <div class="text-right">
            <div class="text-xs text-zinc-500 uppercase tracking-wide" data-i18n="player.col.remaining">Remaining</div>
            <div class="mt-1">${renderRunRemainingCell(r, { textClass: `${valueText} text-emerald-400/90` })}</div>
          </div>
        </div>`;
    return `
      <div class="bg-zinc-900 border border-zinc-800 ${cardPad}${relaxed ? ' player-recent-keys-card' : ''}">
        <div class="flex justify-between items-start gap-3 ${relaxed ? 'mb-4' : 'mb-3'}">
          <div class="flex items-center gap-2.5 min-w-0">
            <img src="${iconUrl}" class="${iconClass} rounded shrink-0" alt="">
            <div class="min-w-0">
              <span class="font-medium" title="${escapeHtml(title)}">${escapeHtml(abbr)}</span>
              <span class="font-semibold text-emerald-400 ${keyLevelText} ml-1">+${r.mythic_level}</span>
            </div>
          </div>
          <div class="text-sm text-zinc-500 shrink-0 text-right">${renderRunsDateCell(r, dateMode)}</div>
        </div>
        ${timingRow}
        <div class="${relaxed ? 'mt-5 pt-4' : 'mt-4 pt-3'} border-t border-zinc-700 flex items-center justify-between gap-3">
          ${showWclMetrics && r.keystone_run_id != null
    ? `<div class="${valueText}">${r.wcl_metric_label
      ? renderWclMetricValueSlot(r.keystone_run_id, r.wcl_metric_label, { color: r.wcl_metric_color })
      : r.wcl_metric_label === null
        ? renderWclMetricValueSlot(r.keystone_run_id, 'n/a')
        : renderWclMetricLoadingSlot(r.keystone_run_id)}</div>`
    : '<div></div>'}
          <div class="flex justify-end">
            ${renderRunLinkPair(rioRunUrl, r.wcl_url, { runId: r.keystone_run_id })}
          </div>
        </div>
      </div>`;
  }).join('');
}

function wclRunPayload(run) {
  return {
    keystone_run_id: run.keystone_run_id,
    completed_at: run.completed_at,
    clear_time_ms: run.clear_time_ms,
    par_time_ms: run.par_time_ms,
    mythic_level: run.mythic_level,
    num_keystone_upgrades: run.num_keystone_upgrades,
    dungeon: run.dungeon,
    short_name: run.short_name,
    dungeonName: run.dungeonName,
    wcl_url: run.wcl_url,
    wcl_report_code: run.wcl_report_code,
    wcl_fight_id: run.wcl_fight_id
  };
}

function collectExtraTimedRuns(profile) {
  const seen = new Set();
  const pool = [];
  for (const run of [...(profile?.mythic_plus_best_runs || []), ...(profile?.mythic_plus_recent_runs || [])]) {
    if (run?.num_keystone_upgrades < 1 || run?.keystone_run_id == null) continue;
    const id = String(run.keystone_run_id);
    if (seen.has(id)) continue;
    seen.add(id);
    pool.push(run);
  }
  return pool;
}

function collectWclMetricRuns(runs) {
  const seen = new Set();
  const payload = [];
  for (const run of runs) {
    if (run.keystone_run_id == null) continue;
    const id = String(run.keystone_run_id);
    if (seen.has(id)) continue;
    seen.add(id);
    payload.push(wclRunPayload(run));
  }
  return payload;
}

function collectPendingWclRuns(...runLists) {
  const seen = new Set();
  const pending = [];
  for (const runs of runLists) {
    for (const run of runs) {
      if (run.wcl_url !== undefined || !run.keystone_run_id) continue;
      const id = String(run.keystone_run_id);
      if (seen.has(id)) continue;
      seen.add(id);
      pending.push(wclRunPayload(run));
    }
  }
  return pending;
}

function buildWclRunsApiResponse(runs) {
  const urls = {};
  let pending = false;
  for (const run of runs) {
    if (run.keystone_run_id == null) continue;
    const id = String(run.keystone_run_id);
    if (run.wcl_url === undefined) {
      pending = true;
      continue;
    }
    urls[id] = run.wcl_url;
  }
  return { urls, pending };
}

function renderPlayerWclMetricsLoader(realmSlug, name, metricRuns, playerSpecName, cspNonce = '', csrfToken = '', extraRuns = []) {
  if (!metricRuns.length) return '';
  const apiPath = `/api/player/${encodeURIComponent(realmSlug)}/${encodeURIComponent(name)}/wcl-metrics`;
  return inlineScript(cspNonce, `(function () {
      var runs = ${JSON.stringify(metricRuns)};
      var extraRuns = ${JSON.stringify(extraRuns)};
      var apiPath = ${JSON.stringify(apiPath)};
      var specName = ${JSON.stringify(playerSpecName || '')};
      var csrf = ${JSON.stringify(csrfToken || '')};
      var maxAttempts = 5;

      function setMetricSlot(slot, label, color) {
        slot.classList.remove('run-wcl-metric-slot--loading');
        slot.removeAttribute('aria-busy');
        slot.removeAttribute('title');
        slot.classList.remove('text-zinc-500', 'text-zinc-600', 'text-emerald-300/90');
        if (!label) {
          slot.textContent = 'n/a';
          slot.style.removeProperty('color');
          slot.classList.add('text-zinc-600');
          return;
        }
        slot.textContent = label;
        if (color) {
          slot.style.color = color;
        } else {
          slot.style.removeProperty('color');
          slot.classList.add('text-emerald-300/90');
        }
      }

      function applyMetrics(metrics, colors) {
        if (!metrics) return;
        document.querySelectorAll('.run-wcl-metric-slot[data-wcl-run-id]').forEach(function (slot) {
          var id = slot.dataset.wclRunId;
          if (!Object.prototype.hasOwnProperty.call(metrics, id)) return;
          setMetricSlot(slot, metrics[id], colors && colors[id]);
        });
      }

      function markUnresolvedSlots() {
        document.querySelectorAll('.run-wcl-metric-slot[data-wcl-run-id]').forEach(function (slot) {
          if (slot.classList.contains('run-wcl-metric-slot--loading')) setMetricSlot(slot, null);
        });
      }

      function scheduleRetry(attempt) {
        if (attempt >= maxAttempts) {
          markUnresolvedSlots();
          return;
        }
        window.setTimeout(function () { fetchMetrics(attempt + 1); }, Math.min(3000 * attempt, 9000));
      }

      function fetchMetrics(attempt) {
        var body = { runs: runs, extraRuns: extraRuns, specName: specName };
        if (csrf) body._csrf = csrf;
        fetch(apiPath, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify(body)
        })
          .then(function (res) { return res.ok ? res.json() : null; })
          .then(function (data) {
            if (!data || !data.metrics) {
              scheduleRetry(attempt);
              return;
            }
            applyMetrics(data.metrics, data.colors);
            if (data.pending) scheduleRetry(attempt);
          })
          .catch(function () { scheduleRetry(attempt); });
      }

      function startWhenReady() {
        var page = document.getElementById('player-page');
        if (!page || page.classList.contains('is-ready')) {
          fetchMetrics(1);
          return;
        }
        window.setTimeout(startWhenReady, 40);
      }

      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', startWhenReady);
      } else {
        startWhenReady();
      }
    })();`);
}

function renderPlayerWclLoader(realmSlug, name, pendingRuns, cspNonce = '', {
  showWclMetrics = false,
  wclMetricRuns = [],
  extraWclRuns = [],
  playerSpecName = '',
  csrfToken = '',
  deferUntilLogPanel = false
} = {}) {
  if (!pendingRuns.length) return '';
  const apiPath = `/api/player/${encodeURIComponent(realmSlug)}/${encodeURIComponent(name)}/wcl-runs`;
  const metricsPath = `/api/player/${encodeURIComponent(realmSlug)}/${encodeURIComponent(name)}/wcl-metrics`;
  const wclIcon = 'https://assets.rpglogs.com/img/warcraft/favicon.png?v=4';
  return inlineScript(cspNonce, `(function () {
      var runs = ${JSON.stringify(pendingRuns)};
      if (!runs.length) return;
      var apiPath = ${JSON.stringify(apiPath)};
      var metricsPath = ${JSON.stringify(metricsPath)};
      var showMetrics = ${showWclMetrics ? 'true' : 'false'};
      var metricRuns = ${JSON.stringify(wclMetricRuns)};
      var extraRuns = ${JSON.stringify(extraWclRuns)};
      var specName = ${JSON.stringify(playerSpecName || '')};
      var csrf = ${JSON.stringify(csrfToken || '')};
      var wclIcon = ${JSON.stringify(wclIcon)};
      var deferUntilLogPanel = ${deferUntilLogPanel ? 'true' : 'false'};
      var wclRunsStarted = false;
      var maxAttempts = 6;
      var fetchTimeoutMs = 35000;

      function wclRunLinkHref(url) {
        if (!url) return url;
        if (/type=damage-done/i.test(url)) return url;
        return url + '&type=damage-done';
      }

      function applyWclUrls(urls) {
        if (!urls) return;
        document.querySelectorAll('.run-wcl-slot[data-wcl-run-id]').forEach(function (slot) {
          var id = slot.dataset.wclRunId;
          if (!Object.prototype.hasOwnProperty.call(urls, id)) return;
          var url = urls[id];
          if (url === null) { slot.remove(); return; }
          if (!url) return;
          var a = document.createElement('a');
          a.href = wclRunLinkHref(url);
          a.target = '_blank';
          a.rel = 'noopener';
          a.title = 'Warcraft Logs report';
          a.className = 'run-ext-link run-ext-link--wcl';
          a.setAttribute('aria-label', 'Warcraft Logs report');
          var img = document.createElement('img');
          img.src = wclIcon;
          img.alt = '';
          img.width = 20;
          img.height = 20;
          a.appendChild(img);
          slot.replaceWith(a);
        });
        if (showMetrics) {
          metricRuns.forEach(function (run) {
            var id = String(run.keystone_run_id);
            if (Object.prototype.hasOwnProperty.call(urls, id)) {
              run.wcl_url = urls[id];
            }
          });
          fetchWclMetrics(1);
        }
      }

      function setMetricSlot(slot, label, color) {
        slot.classList.remove('run-wcl-metric-slot--loading');
        slot.removeAttribute('aria-busy');
        slot.removeAttribute('title');
        slot.classList.remove('text-zinc-500', 'text-zinc-600', 'text-emerald-300/90');
        if (!label) {
          slot.textContent = 'n/a';
          slot.style.removeProperty('color');
          slot.classList.add('text-zinc-600');
          return;
        }
        slot.textContent = label;
        if (color) {
          slot.style.color = color;
        } else {
          slot.style.removeProperty('color');
          slot.classList.add('text-emerald-300/90');
        }
      }

      function applyMetrics(metrics, colors) {
        if (!metrics) return;
        document.querySelectorAll('.run-wcl-metric-slot[data-wcl-run-id]').forEach(function (slot) {
          var id = slot.dataset.wclRunId;
          if (!Object.prototype.hasOwnProperty.call(metrics, id)) return;
          setMetricSlot(slot, metrics[id], colors && colors[id]);
        });
      }

      function markUnresolvedWclSlots() {
        document.querySelectorAll('.run-wcl-slot.run-wcl-slot--loading[data-wcl-run-id]').forEach(function (slot) {
          slot.remove();
        });
      }

      function scheduleRetry(attempt) {
        if (attempt >= maxAttempts) {
          markUnresolvedWclSlots();
          return;
        }
        window.setTimeout(function () { fetchWclUrls(attempt + 1); }, Math.min(2500 * attempt, 8000));
      }

      function fetchWclMetrics(attempt) {
        if (!showMetrics || !metricRuns.length) return;
        var body = { runs: metricRuns, extraRuns: extraRuns, specName: specName };
        if (csrf) body._csrf = csrf;
        fetch(metricsPath, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify(body)
        })
          .then(function (res) { return res.ok ? res.json() : null; })
          .then(function (data) {
            if (!data || !data.metrics) return;
            applyMetrics(data.metrics, data.colors);
            if (data.pending && attempt < 4) {
              window.setTimeout(function () { fetchWclMetrics(attempt + 1); }, 3000);
            }
          })
          .catch(function () {});
      }

      function fetchWclUrls(attempt) {
        var body = { runs: runs, specName: specName };
        if (csrf) body._csrf = csrf;
        var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        var abortTimer = controller
          ? window.setTimeout(function () { controller.abort(); }, fetchTimeoutMs)
          : null;
        fetch(apiPath, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify(body),
          signal: controller ? controller.signal : undefined
        })
          .then(function (res) {
            if (abortTimer) window.clearTimeout(abortTimer);
            return res.ok ? res.json() : null;
          })
          .then(function (data) {
            if (!data || !data.urls) {
              scheduleRetry(attempt);
              return;
            }
            applyWclUrls(data.urls);
            if (data.pending) scheduleRetry(attempt);
            else {
              markUnresolvedWclSlots();
              if (showMetrics) fetchWclMetrics(1);
            }
          })
          .catch(function () {
            if (abortTimer) window.clearTimeout(abortTimer);
            scheduleRetry(attempt);
          });
      }

      function startWclRuns() {
        if (wclRunsStarted) return;
        wclRunsStarted = true;
        fetchWclUrls(1);
      }

      window.guezKickWclRunsLoader = function () {
        var page = document.getElementById('player-page');
        if (!page || !page.classList.contains('is-ready')) {
          window.setTimeout(window.guezKickWclRunsLoader, 40);
          return;
        }
        startWclRuns();
      };

      function startWhenReady() {
        var page = document.getElementById('player-page');
        if (!page || !page.classList.contains('is-ready')) {
          window.setTimeout(startWhenReady, 40);
          return;
        }
        if (deferUntilLogPanel) return;
        startWclRuns();
      }

      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', startWhenReady);
      } else {
        startWhenReady();
      }
    })();`);
}

function renderPlayerTwitchLoader(realmSlug, name, cspNonce = '') {
  const apiPath = `/api/player/${encodeURIComponent(realmSlug)}/${encodeURIComponent(name)}/extras`;
  return `<span id="player-twitch-slot" class="inline-flex"></span>
  ${inlineScript(cspNonce, `(function () {
      var slot = document.getElementById('player-twitch-slot');
      if (!slot) return;
      fetch(${JSON.stringify(apiPath)})
        .then(function (res) { return res.ok ? res.json() : null; })
        .then(function (data) {
          if (!data || !data.twitchHandle) return;
          var handle = data.twitchHandle;
          var live = !!data.twitchLive;
          var url = 'https://twitch.tv/' + encodeURIComponent(handle);
          var colorClass = live ? 'text-emerald-400 hover:text-accent' : 'text-zinc-400 hover:text-[#9146ff]';
          var title = live ? '@' + handle + ' LIVE' : '@' + handle;
          slot.outerHTML = '<a href="' + url + '" target="_blank" rel="noopener" title="' + title.replace(/"/g, '&quot;') + '" class="inline-flex items-center justify-center hover:scale-110 transition-transform ' + colorClass + '"><i class="fa-brands fa-twitch text-xl"></i></a>';
        })
        .catch(function () {});
    })();`)}`;
}

function registerPlayerRoutes(app, {
  ROOT,
  DATA_DIR,
  requireAuth,
  requireAuthOptional,
  db,
  issueCsrfToken,
  getSessionUser
}) {
  registerPlayerLoadingDemos(app, { requireAuth, db });
  registerTwitchViewDemos(app, { requireAuth, db });
  registerVipStreamerDemos(app, { requireAuth, db });
  registerNewsPinnedDemos(app);
  registerTwitchPromoDemos(app);
  registerLfgResiDemos(app);

  app.get('/player-avatar/:realmSlug/:name', async (req, res) => {
    let name;
    let realmSlug;
    try {
      name = decodeURIComponent(req.params.name || '').trim();
      realmSlug = resolveApiRealmSlug(decodeURIComponent(req.params.realmSlug || ''));
    } catch {
      return res.status(400).end();
    }
    if (!name || !realmSlug) return res.status(404).end();
    res.setHeader('Access-Control-Allow-Origin', '*');
    if (!getCachedAvatarEntry(name, realmSlug, DATA_DIR)?.filePath) {
      try {
        const profile = await fetchCharacterProfile(name, realmSlug);
        await cachePlayerAvatarFromProfile(name, realmSlug, profile, DATA_DIR);
      } catch { /* serve 404 below */ }
    }
    serveCachedAvatar(name, realmSlug, res, DATA_DIR);
  });

  async function isWclQuotaPausedForViewer(viewer) {
    if (isGuezioPreviewUser(viewer)) return false;
    const quota = await fetchWclRateLimitData({
      usageSource: 'player:quota-gate',
      refreshToken: false
    }).catch(() => null);
    return isWclQuotaPausedForPublic(quota);
  }

  async function isLogPanelMetricsBlockedForUser(viewer) {
    if (!isPlayerLogPanelMetricsUser(viewer)) return true;
    return isWclQuotaPausedForViewer(viewer);
  }

  app.post('/api/player/:realmSlug/:name/wcl-metrics', async (req, res) => {
    const sessionUser = getSessionUser(req);
    const viewer = sessionUser ? db.getUserById(sessionUser.id) : null;
    if (!isPlayerLogPanelUser(viewer)) {
      if (!sessionUser) return res.status(401).json({ error: 'Unauthorized' });
      return res.status(404).json({ error: 'Not found' });
    }
    if (await isLogPanelMetricsBlockedForUser(viewer)) {
      return res.json({ metrics: {}, colors: {}, pending: false, metricsPaused: true });
    }

    let name;
    let realmSlug;
    try {
      name = decodeURIComponent(req.params.name || '').trim();
      realmSlug = resolveApiRealmSlug(decodeURIComponent(req.params.realmSlug || ''));
    } catch {
      return res.status(400).json({ error: 'Invalid player URL.' });
    }
    if (!name || !realmSlug) return res.status(404).json({ error: 'Player not found.' });

    const runs = Array.isArray(req.body?.runs) ? req.body.runs : [];
    if (!runs.length) return res.json({ metrics: {}, pending: false });

    const specName = String(req.body?.specName || '').trim();
    const wclOpts = {
      persistCache: true,
      skipNegativeCache: true,
      cacheMisses: true,
      wclTimeoutMs: 12000,
      specName
    };

    try {
      await runWithWclUsageUser(viewer, async () => {
        const player = { name, realmSlug };
        const unresolved = runs.filter((run) => run.wcl_url === undefined);
        if (unresolved.length) {
          await enrichRunsWithWclUrls(player, unresolved, wclOpts);
        }
        const extraRuns = Array.isArray(req.body?.extraRuns) ? req.body.extraRuns : [];
        if (extraRuns.length) {
          await enrichRunsWithWclUrls(player, extraRuns, wclOpts);
        }
        await applyBestDpsWclForRunGroups(player, runs, extraRuns, specName);
        const grouped = buildWclMetricsResponse(runs);
        if (grouped.pending) {
          const payload = await enrichRunsWithWclMetrics(player, runs, specName);
          res.json(payload);
          return;
        }
        res.json(grouped);
      });
    } catch {
      res.status(502).json({ error: 'Could not resolve Warcraft Logs metrics.' });
    }
  });

  app.post('/api/player/:realmSlug/:name/wcl-log-panel', async (req, res) => {
    const startedAt = Date.now();
    const sessionUser = getSessionUser(req);
    const viewer = sessionUser ? db.getUserById(sessionUser.id) : null;
    if (!isPlayerLogPanelUser(viewer)) {
      if (!sessionUser) return res.status(401).json({ error: 'Unauthorized' });
      return res.status(404).json({ error: 'Not found' });
    }

    let name;
    let realmSlug;
    try {
      name = decodeURIComponent(req.params.name || '').trim();
      realmSlug = resolveApiRealmSlug(decodeURIComponent(req.params.realmSlug || ''));
    } catch {
      return res.status(400).json({ error: 'Invalid player URL.' });
    }
    if (!name || !realmSlug) return res.status(404).json({ error: 'Player not found.' });

    // Handle final client completion report (for accurate full visible time tracking)
    // Sent when client has full DPS/Deaths/Def visible
    if (req.body && req.body.finalClientElapsedMs) {
      try {
        const finalMs = Number(req.body.finalClientElapsedMs);
        const specName = String(req.body?.specName || '').trim();
        const className = String(req.body?.className || '').trim();
        const specId = Number(req.body?.specId) > 0
          ? Number(req.body.specId)
          : resolveSpecIdByNames(className, specName);
        recordPlayerPanelLoad({
          userId: viewer?.id,
          username: viewer?.username,
          viewedName: name,
          viewedRealm: realmSlug,
          durationMs: finalMs,
          type: 'full-client-final',
          clientElapsedMs: finalMs,
          viewedSpecName: specName,
          viewedClassName: className,
          viewedSpecId: specId
        });
      } catch (e) {}
      return res.json({ recorded: true });
    }

    const runs = Array.isArray(req.body?.runs) ? req.body.runs : [];
    if (!runs.length) return res.json({ rows: {}, pending: false });

    const resolvedDefSpec = normalizeDefensiveClassSpec(
      String(req.body?.specName || '').trim(),
      String(req.body?.className || '').trim()
    );
    const specName = resolvedDefSpec.specName;
    const className = resolvedDefSpec.className;
    const extraRuns = Array.isArray(req.body?.extraRuns) ? req.body.extraRuns : [];
    const forceRefresh = Boolean(req.body?.forceRefresh) && !isWclRateLimited();
    const colorsOnly = Boolean(req.body?.colorsOnly);
    const metricsAll = Boolean(req.body?.metricsAll);
    const dpsOnly = Boolean(req.body?.dpsOnly) || metricsAll;
    const insightsOnly = Boolean(req.body?.insightsOnly);

    function logWclPanelDone(extra = '', cold = null) {
      const ms = Date.now() - startedAt;
      console.log(`[wcl-log-panel] ${realmSlug}/${name} runs=${runs.length} ${ms}ms${extra ? ` ${extra}` : ''}`);

      try {
        const type = extra || 'full';
        const clientMs = req.body?.clientElapsedMs != null ? Number(req.body.clientElapsedMs) : null;
        const viewedSpecId = resolveSpecIdByNames(className, specName);
        recordPlayerPanelLoad({
          userId: viewer?.id,
          username: viewer?.username,
          viewedName: name,
          viewedRealm: realmSlug,
          durationMs: ms,
          cold: cold !== null ? Boolean(cold) : computeLogPanelCacheCold(runs, { forceRefresh }),
          type,
          clientElapsedMs: clientMs,
          viewedSpecName: specName,
          viewedClassName: className,
          viewedSpecId
        });
      } catch {}
    }

    if (await isLogPanelMetricsBlockedForUser(viewer)) {
      finalizeTimedRunsLogPanelPaused(runs);
      const rows = {};
      for (const run of runs) {
        if (run?.keystone_run_id == null) continue;
        rows[String(run.keystone_run_id)] = baseRowFromRun(run);
      }
      logWclPanelDone('metricsPaused', false);
      return res.json({ rows, pending: false, metricsPaused: true });
    }

    try {
      await runWithWclUsageUser(viewer, async () => {
        const player = { name, realmSlug, className };
        const list = JSON.parse(JSON.stringify(runs));
        const extra = JSON.parse(JSON.stringify(extraRuns));

        const computedCold = computeLogPanelCacheCold(list, { forceRefresh });
        if (dpsOnly) {
          const skipUrlEnrich = metricsAll || list.every((run) => run.wcl_url !== undefined);
          const payload = await buildWclLogPanelResponse(player, list, extra, specName, {
            dpsOnly: true,
            withInsights: metricsAll,
            skipUrlEnrich,
            forceRefresh,
            specName,
            skipRankingsFallback: false,
            maxWaitMs: 28000,
            rankingsConcurrency: 3,
            rankingsTimeoutMs: 12000,
            metricTimeoutMs: 9000,
            metricConcurrency: 3,
            insightsConcurrency: 4,
            insightsTimeoutMs: 10000,
            insightsMaxPasses: 2,
            wclTimeoutMs: 12000
          });
          payload.rows = {};
          for (const run of list) {
            if (run?.keystone_run_id == null) continue;
            payload.rows[String(run.keystone_run_id)] = baseRowFromRun(run);
          }
          if (payload.pending == null) {
            payload.pending = timedRunsNeedLogPanelFetch(list);
          }
          logWclPanelDone(metricsAll ? 'metricsAll' : 'dpsOnly', computedCold);
          return res.json(payload);
        }
        if (colorsOnly) {
          const payload = await buildWclLogPanelResponse(player, list, extra, specName, {
            colorsOnly: true,
            forceRefresh,
            specName,
            rankingsConcurrency: 1,
            rankingsTimeoutMs: 12000
          });
          payload.rows = {};
          for (const run of list) {
            if (run?.keystone_run_id == null) continue;
            payload.rows[String(run.keystone_run_id)] = baseRowFromRun(run);
          }
          payload.pending = false;
          logWclPanelDone('colorsOnly', computedCold);
          return res.json(payload);
        }
        if (insightsOnly) {
          const payload = await buildInsightsOnlyLogPanelResponse(player, list, specName, {
            maxWaitMs: 24000,
            insightsConcurrency: 2,
            insightsTimeoutMs: 12000,
            insightsMaxPasses: 2
          });
          payload.rows = {};
          for (const run of list) {
            if (run?.keystone_run_id == null) continue;
            payload.rows[String(run.keystone_run_id)] = baseRowFromRun(run);
          }
          if (payload.pending == null) {
            payload.pending = timedRunsNeedLogPanelFetch(list);
          }
          logWclPanelDone('insightsOnly', computedCold);
          return res.json(payload);
        }
        await prepareLogPanelTimedRunsCacheFirst(player, list, extra, specName, {
          forceRefresh,
          maxSsrWaitMs: 0,
          insightsOnly,
          insightsConcurrency: 8,
          insightsMaxPasses: 4,
          wclTimeoutMs: 20000,
          insightsTimeoutMs: 18000,
          metricTimeoutMs: 15000,
          rankingsTimeoutMs: 22000
        });
        const rows = {};
        for (const run of list) {
          if (run?.keystone_run_id == null) continue;
          rows[String(run.keystone_run_id)] = baseRowFromRun(run);
        }
        // For full panel (DPS + Deaths + Def), compute if it was mostly cold cache
        logWclPanelDone('', computedCold);
        res.json({ rows, pending: false });
      });
    } catch {
      finalizeLogPanelRuns(runs, { name, realmSlug, className }, specName);
      const rows = {};
      for (const run of runs) {
        if (run?.keystone_run_id == null) continue;
        rows[String(run.keystone_run_id)] = baseRowFromRun(run);
      }
      logWclPanelDone('error', true);
      res.json({ rows, pending: false });
    }
  });

  app.post('/api/player/:realmSlug/:name/wcl-runs', async (req, res) => {
    let name;
    let realmSlug;
    try {
      name = decodeURIComponent(req.params.name || '').trim();
      realmSlug = resolveApiRealmSlug(decodeURIComponent(req.params.realmSlug || ''));
    } catch {
      return res.status(400).json({ error: 'Invalid player URL.' });
    }
    if (!name || !realmSlug) return res.status(404).json({ error: 'Player not found.' });

    const runs = Array.isArray(req.body?.runs) ? req.body.runs : [];
    if (!runs.length) return res.json({ urls: {}, pending: false });

    const sessionUser = getSessionUser(req);
    const viewer = sessionUser ? db.getUserById(sessionUser.id) : null;

    const resolvedDefSpec = normalizeDefensiveClassSpec(
      String(req.body?.specName || '').trim(),
      String(req.body?.className || '').trim()
    );
    const specName = resolvedDefSpec.specName;
    const className = resolvedDefSpec.className;
    const urlsOnly = Boolean(req.body?.urlsOnly);
    const wclOpts = {
      persistCache: true,
      skipNegativeCache: false,
      cacheMisses: true,
      // urlsOnly skips metrics but still needs encounter-rankings fallback when
      // recentReports matching fails (common on cold cache, e.g. Mcn MT/POS/NPX).
      skipRankingsFallback: false,
      wclTimeoutMs: urlsOnly ? 20000 : 12000,
      specName,
      className
    };

    try {
      const player = { name, realmSlug, className };
      if (await isWclQuotaPausedForViewer(viewer)) {
        reloadWclUrlCache();
        applyCachedWclUrls(player, runs, { skipNegativeCache: false });
        return res.json(buildWclRunsApiResponse(runs));
      }
      await runWithWclUsageUser(viewer, async () => {
        reloadWclUrlCache();
        await enrichRunsWithWclUrls(player, runs, wclOpts);
        if (runs.some((run) => run.wcl_url === undefined)) {
          await new Promise((resolve) => setTimeout(resolve, urlsOnly ? 150 : 400));
          await enrichRunsWithWclUrls(player, runs, wclOpts);
        }
        res.json(buildWclRunsApiResponse(runs));
      });
    } catch {
      res.status(502).json({ error: 'Could not resolve Warcraft Logs links.' });
    }
  });

  app.get('/api/player/:realmSlug/:name/extras', async (req, res) => {
    let name;
    let realmSlug;
    try {
      name = decodeURIComponent(req.params.name || '').trim();
      realmSlug = resolveApiRealmSlug(decodeURIComponent(req.params.realmSlug || ''));
    } catch {
      return res.status(400).json({ error: 'Invalid player URL.' });
    }
    if (!name || !realmSlug) return res.status(404).json({ error: 'Player not found.' });

    try {
      const rioDetails = await fetchCharacterRioDetails(name, realmSlug);
      const rioTwitch = extractTwitchInfo(rioDetails);
      let handle = rioTwitch.handle;
      let live = rioTwitch.live;
      // Fallback: manual guez.io overrides + discovered cache (players without RIO socials,
      // or all-specs-other who were never written into leaderboard top lists).
      if (!handle) {
        const cachePath = path.join(DATA_DIR, 'twitch-profiles-cache.json');
        const fallback = resolveFallbackTwitchStatus(name, realmSlug, cachePath);
        handle = fallback.handle;
        live = Boolean(fallback.live);
      }
      res.json({ twitchHandle: handle, twitchLive: live });
    } catch {
      res.status(502).json({ error: 'Could not load player extras.' });
    }
  });

  async function servePlayerPage(req, res, pageOpts = {}) {
    const demoMode = Boolean(pageOpts.demoMode);
    // 2026-10-22 : fiche technique RESI / activité par défaut (/player et /demo) ; pageOpts.resiStyle = 'legacy' = ancienne ligne « RESI 20 ».
    const resiFiche = pageOpts.resiStyle !== 'legacy';
    let name;
    let realmSlug;
    if (demoMode) {
      name = PLAYER_WCL_DEMO.name;
      realmSlug = PLAYER_WCL_DEMO.realmSlug;
    } else {
      try {
        name = decodeURIComponent(req.params.name || '').trim();
        realmSlug = resolveApiRealmSlug(decodeURIComponent(req.params.realmSlug || ''));
      } catch {
        return res.status(400).send('Invalid player URL.');
      }
    }

    if (!name || !realmSlug) return res.status(404).send('Player not found.');

    const csrfToken = issueCsrfToken(req, res);
    const cspNonce = res.locals.cspNonce;
    const sessionUser = demoMode ? null : getSessionUser(req);
    const user = sessionUser ? db.getUserById(sessionUser.id) : null;
    const logPanelGated = !demoMode && !isPlayerLogPanelUser(user);
    const logPanelFull = demoMode || isPlayerLogPanelUser(user);
    const logPanelView = true;
    writePlayerLoadingStart(res, name, realmSlug, {
      showProgress: !demoMode && logPanelFull,
      cspNonce,
      skipLoadingOverlay: demoMode,
      htmlLang: resolvePlayerHtmlLang(req),
      user,
      csrfInputHtml: csrfField(csrfToken)
    });

    let profile;
    let profileSource = 'rio'; // 'bnet' = secours Blizzard (lot player-bnet-fallback)
    let rioTiers;
    let cutoffs;
    let boardMatches;
    let specName;
    let className;
    let timedRuns;
    let recentRuns;
    let extraTimedRuns;
    let demoSnapshot = null;
    let demoLogPanelInitialRows = null;

    if (demoMode) {
      demoSnapshot = loadPlayerDemoSnapshot();
      if (!demoSnapshot) {
        writePlayerLoadingError(res, 'Demo page is temporarily unavailable.', cspNonce);
        return;
      }
      profile = demoSnapshot.profile;
      rioTiers = demoSnapshot.rioTiers;
      cutoffs = demoSnapshot.cutoffs;
      boardMatches = demoSnapshot.boardMatches || [];
      specName = demoSnapshot.specName || profile.active_spec_name || profile.spec || 'Unknown';
      className = demoSnapshot.className || profile.class || 'Unknown';
      timedRuns = demoSnapshot.timedRuns || [];
      recentRuns = demoSnapshot.recentRuns || [];
      extraTimedRuns = [];
      demoLogPanelInitialRows = demoSnapshot.logPanelInitialRows || {};
    } else {
      // 11/11 (lot player-rio-timeout) : 1re visite attend Raider.io 12 s (au lieu de 7) ; lenteur/panne ≠ « not found ».
      // 11/11 (lot player-bnet-fallback) : sans fiche Raider.io en cache, Blizzard part en parallèle après 4 s d'attente et ne sert
      // que si Raider.io lève RIO_UNAVAILABLE (Raider.io qui répond garde la main). Copie Blizzard récente (< 10 min) : servie si
      // Raider.io n'a pas répondu en 1,5 s ; Raider.io continue en arrière-plan et remplit son cache pour la visite suivante.
      const rioSettled = fetchCharacterProfile(name, realmSlug, { staleWhileRevalidate: true, timeoutMs: 12000, rioUnavailableError: true }) // 30/10 : SWR (lot player-swr)
        .then((p) => ({ p }), (err) => ({ err }));
      const bnetCopy = getCachedBnetProfile(name, realmSlug);
      let bnetPending = null;
      const startBnet = () => {
        bnetPending = bnetPending || fetchCharacterProfileFromBnet(name, realmSlug);
        return bnetPending;
      };
      const bnetHedge = bnetCopy ? null : setTimeout(startBnet, PLAYER_BNET_HEDGE_MS);
      const rio = await (bnetCopy
        ? Promise.race([rioSettled, new Promise((resolve) => setTimeout(() => resolve(null), PLAYER_BNET_COPY_GRACE_MS))])
        : rioSettled);
      clearTimeout(bnetHedge);
      const who = `${JSON.stringify(name)}|${realmSlug}`;
      if (rio === null) {
        profile = bnetCopy;
        profileSource = 'bnet';
        console.warn(`[player] ${who} : Raider.io sans réponse en ${PLAYER_BNET_COPY_GRACE_MS} ms — copie Blizzard en cache affichée`);
      } else if (rio.err && rio.err.code === 'RIO_UNAVAILABLE') {
        const bnet = await startBnet();
        if (bnet.profile) {
          profile = bnet.profile;
          profileSource = 'bnet';
          console.warn(`[player] ${who} : ${rio.err.message} — secours Blizzard affiché`);
        } else if (bnet.notFound && !hasCyrillicLetters(realmSlug) && !isUnresolvedCyrillicRealm(realmSlug)) {
          console.warn(`[player] ${who} : ${rio.err.message} — Blizzard 404, perso introuvable`);
          profile = null;
        } else {
          console.warn(`[player] ${who} : ${rio.err.message} ; secours Blizzard en échec (${bnet.error || '404 sur royaume non résolu'}) — message « Raider.io lent » affiché`);
          writePlayerLoadingError(res, resolvePlayerHtmlLang(req) === 'fr'
            ? 'Raider.io met du temps à répondre. Réessaie dans un instant.'
            : 'Raider.io is slow to respond right now. Please try again in a moment.', cspNonce);
          return;
        }
      } else if (rio.err) {
        writePlayerLoadingError(res, 'Could not load this profile. Please try again.', cspNonce);
        return;
      } else {
        profile = rio.p;
        if (profile) dropBnetProfile(name, realmSlug);
      }

      if (!profile) {
        writePlayerLoadingError(res, `Character "${name}" not found on ${realmSlug}.`, cspNonce);
        return;
      }

      specName = profile.active_spec_name || profile.spec || 'Unknown';
      className = profile.class || 'Unknown';
      recentRuns = enrichRecentRuns(profile.mythic_plus_recent_runs);
      const bestTimedRuns = enrichBestTimedRuns(profile.mythic_plus_best_runs);
      timedRuns = sortTimedRunsByRemaining(pickDisplayedTimedRuns(
        bestTimedRuns,
        recentRuns
      ));
      const wclPlayer = { name: profile.name || name, realmSlug, className };
      reloadWclUrlCache();
      applyCachedWclUrls(wclPlayer, timedRuns, { skipNegativeCache: false });
      applyCachedWclUrls(wclPlayer, recentRuns, { skipNegativeCache: true });
      extraTimedRuns = collectExtraTimedRuns(profile);

      try {
        [rioTiers, cutoffs, boardMatches] = await Promise.all([
          fetchRioScoreTiers(),
          fetchSeasonCutoffs('eu'),
          Promise.resolve(findPlayerAcrossBoards(ROOT, name, realmSlug))
        ]);
      } catch (err) {
        writePlayerLoadingError(res, 'Could not load this profile. Please try again.', cspNonce);
        return;
      }

      const logPanelClassSpec = resolveLogPanelClassSpec(profile, boardMatches);
      specName = logPanelClassSpec.specName || specName;
      className = logPanelClassSpec.className || className;

      // 2026-10-09 (option A, PLAYER_LOG_PANEL_REQUIREMENTS.md règle 1b) : une run timée vue sur
      // WCL mais pas encore sur Raider.io remplace la ligne du donjon si elle est plus haute, ou
      // même niveau et plus récente. Lecture du cache rankings uniquement (0 requête WCL).
      try {
        timedRuns = sortTimedRunsByRemaining(await applyWclPendingTimedRuns(
          { name: profile.name || name, realmSlug, className },
          timedRuns,
          [...(profile.mythic_plus_best_runs || []), ...(profile.mythic_plus_recent_runs || [])],
          specName
        ));
      } catch {
        /* garder la sélection Raider.io */
      }

      // 2026-10-25 : à niveau timé égal, la run Rio au DPS WCL le plus élevé (cache rankings
      // uniquement, 0 requête WCL). Toute la ligne vient de cette run (pas de mélange).
      try {
        const { runs: bestDpsRuns, swapped } = await applyBestDpsTimedRunSelection(
          wclPlayer,
          timedRuns,
          [...bestTimedRuns, ...recentRuns],
          specName,
          // 2026-10-29 : fight de la ligne absent du cache → 1 lecture rankings (mêmes garde-fous que le panneau logs).
          { canFetchLive: async () => logPanelFull && !demoMode && !(await isLogPanelMetricsBlockedForUser(user)) }
        );
        if (swapped.length) {
          applyCachedWclUrls(wclPlayer, swapped, { skipNegativeCache: false });
          timedRuns = sortTimedRunsByRemaining(bestDpsRuns);
        }
      } catch {
        /* garder la sélection précédente */
      }
    }

    const displayName = profile.name || name;
    const displayRealm = profile.realm || realmSlug;
    const playerStatsPromise = fetchCharacterStats(displayName, realmSlug).catch(() => null);
    const guezioPlayerView = demoMode || isGuezioPreviewUser(user);
    const metricsPreviewView = demoMode || isPlayerLogPanelMetricsUser(user);
    const metricsWip = logPanelFull && !demoMode && !metricsPreviewView;

    // Secours Blizzard : pas d'écriture du cache d'avatars (data/) depuis une fiche de secours.
    if (profileSource !== 'bnet') queuePlayerAvatarCache(name, realmSlug, profile, DATA_DIR);

    const raidProgress = summarizeRaidProgression(profile);
    const classColor = getClassColor(classIdFromProfile(profile));
    const score = extractSeasonScore(profile);
    const scoreColor = rioColor(score, rioTiers);
    const resilienceLevel = computeResilienceLevel(profile.mythic_plus_best_runs);
    const heroResiHtml = resiFiche ? '' : renderPlayerHeroResiLine(resilienceLevel);
    let resiFichePrefs = null;
    const showWclMetrics = false;
    const hideTimeColumn = logPanelView;
    const pendingWclRuns = collectPendingWclRuns(timedRuns, recentRuns);
    const rioUrl = profile.profile_url
      || `https://raider.io/characters/eu/${realmSlug}/${encodeURIComponent(displayName)}`;
    const wcl = buildWclUrlFromProfile(
      displayName,
      realmSlug,
      profile,
      null,
      req.guezSeason?.id
    );
    const publicBattleTag = getPublicBattletag(displayName, realmSlug);

    const wclMetricRuns = showWclMetrics ? collectWclMetricRuns(timedRuns) : [];
    const extraWclRuns = showWclMetrics ? collectWclMetricRuns(extraTimedRuns) : [];
    let wclRateLimit = null;
    let wclMetricsPaused = false;
    if (logPanelFull && !demoMode) {
      const wclPlayer = { name: displayName, realmSlug, className };
      wclRateLimit = await fetchWclRateLimitData({ usageSource: 'player:ssr', refreshToken: false }).catch(() => null);
      wclMetricsPaused = !isGuezioPreviewUser(user) && isWclQuotaPausedForPublic(wclRateLimit);
      if (!wclMetricsPaused) {
        hydrateLogPanelRuns(wclPlayer, timedRuns, specName, {});
        hydrateLogPanelRuns(wclPlayer, extraTimedRuns, specName, {});
        timedRuns = prepareLogPanelTimedRunsFromCache(wclPlayer, timedRuns, specName);
        hydrateLogPanelInsights(wclPlayer, extraTimedRuns, specName, {});
      }
    }
    const logPanelRuns = logPanelView ? collectWclMetricRuns(timedRuns) : [];
    const logPanelExtraRuns = logPanelView ? collectWclMetricRuns(extraTimedRuns) : [];
    const logPanelInitialRows = logPanelView
      ? (demoLogPanelInitialRows || buildLogPanelInitialRows(timedRuns))
      : {};
    const logPanelProgress = logPanelFull
      ? (demoMode
        ? { total: Object.keys(logPanelInitialRows).length * 3, pending: 0, fetchNeeded: false }
        : (metricsWip || wclMetricsPaused)
          ? { total: 0, pending: 0, fetchNeeded: false }
          : countLogPanelMetricProgress(timedRuns, logPanelInitialRows))
      : { total: 0, pending: 0, fetchNeeded: false };

    const csrf = csrfField(csrfToken);
    // 2026-10-07 : objectifs de saison retirés de la fiche (doublon avec renderPlayerV3CutoffList).
    const seasonGoalsHtml = '';

    let lfgSectionHtml = '';
    if (demoMode && demoSnapshot?.lfg) {
      lfgSectionHtml = renderPlayerLfgSection({
        rows: demoSnapshot.lfg.rows,
        timezone: demoSnapshot.lfg.timezone,
        prefs: demoSnapshot.lfg.prefs,
        viewer: user
      });
    } else {
      const verifiedChar = findVerifiedCharacterRecord(displayName, realmSlug);
      if (verifiedChar) {
        const availRows = db.getAvailabilityByVerifiedCharacterId(verifiedChar.id);
        if (availRows.length) {
          const availTimezone = db.getAvailabilityTimezoneForCharacter(verifiedChar.id) || DEFAULT_TIMEZONE;
          const availPrefs = db.getAvailabilityPrefsByVerifiedCharacterId(verifiedChar.id);
          if (resiFiche) resiFichePrefs = availPrefs || {};
          lfgSectionHtml = renderPlayerLfgSection({
            rows: availRows,
            timezone: availTimezone,
            prefs: availPrefs,
            viewer: user,
            hideActivity: resiFiche
          });
        }
      }
    }

    const gearSummary = summarizeGear(profile.gear, { seasonId: req.guezSeason?.id });
    const playerStats = await playerStatsPromise;
    const gearIlvlHtml = renderPlayerGearIlvlLine(gearSummary);
    const gearDropdownHtml = renderPlayerGearDropdown(gearSummary, playerStats);
    const heroExtrasHtml = renderPlayerHeroExtrasBlock({ lfgSectionHtml, seasonGoalsHtml });
    let resiFicheHtml = '';
    if (resiFiche) {
      const { RESI_FICHE_CSS, renderResiFiche } = require('../lib/resi-fiche');
      const missing = resilienceLevel > 0
        ? computeMissingResilienceDungeons(profile.mythic_plus_best_runs, resilienceLevel + 1)
        : [];
      resiFicheHtml = `<style>${RESI_FICHE_CSS}</style><div class="player-resi-fiche">${renderResiFiche({
        resilienceLevel,
        missing,
        activityType: resiFichePrefs ? resiFichePrefs.activity_type : null,
        showActivity: Boolean(resiFichePrefs)
      })}</div>`;
    }
    const watchlistAddHtml = renderPlayerWatchlistAddControl({
      db,
      user,
      displayName,
      realmSlug,
      csrf,
      demoMode
    });
    const watchlistFlashHtml = demoMode ? '' : renderPlayerWatchlistFlash(req.query || {});

    res.write(`${demoMode ? '<meta name="robots" content="noindex, nofollow">' : ''}<link rel="stylesheet" href="/assets/fonts/fonts.css?v=20261024b">
  <link rel="stylesheet" href="/assets/tailwind.css?v=20261007accent">
  <style>html,.font-sans{font-family:Inter,system-ui,sans-serif}</style>
  <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.6.0/css/all.min.css">
  <style>
    body { background: #0a0a0a; font-family: 'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; }
    .player-raid-progress {
      display: flex;
      align-items: baseline;
      justify-content: center;
      gap: 0.55rem;
      font-variant-numeric: tabular-nums;
    }
    .player-raid-progress__heroic { color: #0070dd; }
    .player-raid-progress__mythic { color: #ff8000; }
    .player-goal-track {
      height: 8px;
      background: #27272a;
      border-radius: 0;
      overflow: hidden;
    }
    .player-goal-fill {
      height: 100%;
      border-radius: 0;
      transition: width 0.35s ease;
    }
    .player-goal-row + .player-goal-row { margin-top: 0; }
    .player-goal-cutoff {
      font-size: 0.9375rem;
      line-height: 1.4;
      color: #a1a1aa;
      font-variant-numeric: tabular-nums;
    }
    .player-goal-cutoff-val {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 1.0625rem;
      font-weight: 600;
      letter-spacing: 0.01em;
    }
    .player-page-content {
      font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      font-size: 0.9375rem;
      letter-spacing: -0.01em;
      font-variant-numeric: tabular-nums;
      line-height: 1.45;
    }
    .player-page-content .player-keys-panel table,
    .player-page-content .player-log-table {
      font-size: 0.9375rem;
    }
    .player-page-content .text-sm {
      font-size: 0.9375rem;
    }
    .player-page-content .text-xs {
      font-size: 0.8125rem;
    }
    .player-page-content .font-mono {
      font-family: inherit;
      font-variant-numeric: tabular-nums;
    }
    .player-page-title {
      align-items: center;
    }
    .player-page-title .player-verified-badge {
      flex-shrink: 0;
      align-self: center;
      display: inline-flex;
      align-items: center;
      font-size: 0.6em;
      line-height: 1;
      cursor: help;
    }
    .player-remaining-cell--has-score {
      cursor: help;
    }
    .player-lfg-schedule-wrap { margin-top: 0.25rem; }
    .player-lfg-schedule,
    .player-lfg-schedule-item {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.35rem 0.5rem;
      font-size: 0.9375rem;
      color: #e4e4e7;
      line-height: 1.45;
    }
    .player-lfg-schedule-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 0.45rem;
    }
    .player-lfg-icon { color: #71717a; font-size: 0.875rem; }
    .player-lfg-days { color: #d4d4d8; font-weight: 500; }
    .player-lfg-sep { color: #52525b; }
    .player-lfg-time { font-variant-numeric: tabular-nums; color: #a1a1aa; }
    .player-lfg-badges {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.25rem;
      margin-top: 0.65rem;
    }
    .avail-type-badge {
      display: inline-flex;
      align-items: center;
      gap: 0.25rem;
      padding: 0.2rem 0.5rem;
      border-radius: 0;
      font-size: 0.6875rem;
      font-weight: 600;
      letter-spacing: 0.02em;
      text-transform: uppercase;
      background: #09090b;
      color: #a1a1aa;
      border: 1px solid #3f3f46;
    }
    .avail-resi-badge {
      display: inline-flex;
      align-items: center;
      padding: 0.2rem 0.5rem;
      border: 1px solid #3f3f46;
      background: #09090b;
      font-size: 0.6875rem;
      font-weight: 600;
      color: #a1a1aa;
      letter-spacing: 0.02em;
      text-transform: uppercase;
    }
    .player-hero-resi {
      display: flex;
      justify-content: flex-end;
      margin-top: 0.4rem;
    }
    .player-hero-resi-badge {
      font-size: 0.8125rem;
      padding: 0.3rem 0.65rem;
      color: #e4e4e7;
      border-color: #52525b;
      font-variant-numeric: tabular-nums;
      letter-spacing: 0.04em;
    }
    .player-lfg-note {
      margin: 0.65rem 0 0;
      font-size: 0.875rem;
      color: #a1a1aa;
      font-style: italic;
      line-height: 1.45;
    }
    .player-hero--compact {
      padding: 1rem 1.25rem;
      margin-bottom: 1rem;
    }
    .player-hero-grid {
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
    }
    @media (min-width: 640px) {
      .player-hero-grid {
        display: grid;
        align-items: start;
        gap: 0.75rem 1.25rem;
        grid-template-columns: minmax(0, 1fr) auto;
      }
      .player-hero-grid--has-ranks {
        grid-template-columns: auto minmax(0, 1fr) auto;
      }
    }
    .player-hero--compact .player-hero-name-block {
      display: flex;
      flex-direction: column;
      align-items: stretch;
      min-width: 0;
    }
    .player-hero--compact .player-hero-name-row {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 0.75rem;
      min-width: 0;
    }
    @media (min-width: 640px) {
      .player-hero--compact .player-hero-name-block {
        display: flex;
        flex-shrink: 0;
      }
      .player-hero--compact .player-hero-name-row {
        display: block;
      }
    }
    .player-hero-score-desktop {
      flex-shrink: 0;
      white-space: nowrap;
    }
    .player-hero--compact .player-page-title {
      font-size: 1.25rem;
    }
    @media (min-width: 640px) {
      .player-hero--compact .player-page-title { font-size: 1.375rem; }
    }
    .player-hero--compact .player-hero-subtitle {
      margin-top: 0.125rem;
      font-size: 0.75rem;
    }
    .player-hero-ilvl {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline; /* 2026-10-22 : 4P en texte simple, aligné sur la ligne de base de « 332 ilvl » */
      gap: 0.35rem 0.5rem;
      margin-top: 0.35rem;
    }
    .player-hero-ilvl-value {
      font-size: 1.05rem;
      font-weight: 600;
      color: #e4e4e7;
      font-variant-numeric: tabular-nums;
      letter-spacing: 0.01em;
    }
    .player-hero-ilvl-num {
      font-size: 1.35rem;
      color: #fafafa;
    }
    /* 2026-10-22 : 2P / 4P en texte simple (plus de cadre ni de fond), couleur inchangée. */
    .player-gear-set {
      display: inline-flex;
      align-items: center;
      font-size: 0.9375rem;
      font-weight: 700;
      letter-spacing: 0.03em;
      text-transform: uppercase;
      padding: 0;
      border: 0;
      background: none;
      color: #a1a1aa;
      line-height: 1.2;
    }
    .player-gear-set--2 {
      color: #c084fc;
    }
    .player-gear-set--4 {
      color: #fbbf24;
    }
    .player-gear-set--current.player-gear-set--partial {
      color: #a1a1aa;
    }
    .player-gear-fold {
      margin-top: 0.55rem;
      border-top: 1px solid #27272a;
    }
    .player-gear-fold__toggle {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 1rem;
      width: 100%;
      padding: 0.55rem 0;
      border: none;
      background: transparent;
      color: #d4d4d8;
      font-size: 0.75rem;
      font-weight: 600;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      cursor: pointer;
    }
    .player-gear-fold__toggle:hover {
      color: #f4f4f5;
    }
    .player-gear-fold__label {
      min-width: 0;
      text-align: left;
    }
    .player-gear-fold__action {
      display: inline-flex;
      align-items: center;
      gap: 0.4rem;
      flex-shrink: 0;
    }
    .player-gear-fold__hint {
      font-size: 0.6875rem;
      font-weight: 600;
      color: #34d399;
      letter-spacing: 0.03em;
      text-transform: uppercase;
    }
    .player-gear-fold__toggle:hover .player-gear-fold__hint {
      color: var(--guez-accent);
    }
    .player-gear-fold__icon {
      color: #34d399;
      font-size: 0.75rem;
      line-height: 1;
      transition: transform 0.2s ease, color 0.15s ease;
    }
    .player-gear-fold__toggle:hover .player-gear-fold__icon {
      color: var(--guez-accent);
    }
    .player-gear-fold.is-collapsed .player-gear-fold__icon {
      transform: rotate(180deg);
    }
    .player-gear-fold.is-collapsed .player-gear-fold__body {
      display: none;
    }
    .player-gear-fold__body {
      padding: 0.15rem 0 0.35rem;
    }
    .player-gear__icons {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 3px;
      min-width: 0;
      margin-bottom: 0.55rem;
    }
    .player-gear-icon-link {
      display: inline-flex;
      line-height: 0;
    }
    .player-gear-icon {
      display: inline-flex;
      width: 28px;
      height: 28px;
      border: 2px solid #71717a;
      background: #09090b;
      overflow: hidden;
      flex-shrink: 0;
      line-height: 0;
    }
    .player-gear-icon img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    .player-gear__list {
      list-style: none;
      margin: 0;
      padding: 0.35rem 0 0;
      border-top: 1px solid #27272a;
      display: flex;
      flex-direction: column;
      gap: 0.35rem;
    }
    .player-gear-row {
      display: grid;
      grid-template-columns: 32px minmax(0, 1fr) auto;
      align-items: center;
      gap: 0.45rem 0.65rem;
      min-width: 0;
      font-size: 0.9375rem;
      line-height: 1.3;
    }
    .player-gear-row .player-gear-icon,
    .player-gear-row .player-gear-icon-link .player-gear-icon {
      width: 32px;
      height: 32px;
    }
    .player-gear-main {
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 0.1rem;
    }
    .player-gear-meta {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.35rem 0.5rem;
      min-width: 0;
    }
    .player-gear-slot {
      color: #71717a;
      font-size: 0.75rem;
      font-weight: 600;
      letter-spacing: 0.03em;
      text-transform: uppercase;
      white-space: nowrap;
    }
    .player-gear-name {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-size: 0.9375rem;
      font-weight: 600;
      text-decoration: none;
    }
    a.player-gear-name:hover {
      text-decoration: underline;
    }
    .player-gear-tier {
      font-size: 0.6875rem;
      font-weight: 700;
      letter-spacing: 0.04em;
      color: #c084fc;
      white-space: nowrap;
    }
    .player-gear-item-ilvl {
      display: inline-flex;
      flex-direction: column;
      align-items: flex-end;
      justify-content: center;
      gap: 0.1rem;
      font-variant-numeric: tabular-nums;
      color: #e4e4e7;
      font-size: 0.9375rem;
      font-weight: 700;
      min-width: 4.25rem;
      text-align: right;
      line-height: 1.15;
    }
    .player-gear-item-ilvl-num {
      font-variant-numeric: tabular-nums;
    }
    .player-gear-upgrade {
      font-size: 0.6875rem;
      font-weight: 700;
      letter-spacing: 0.02em;
      white-space: nowrap;
    }
    .player-gear-upgrade--adventurer,
    .player-gear-upgrade--veteran {
      color: #a1a1aa;
    }
    .player-gear-upgrade--champion {
      color: #4ade80;
    }
    .player-gear-upgrade--crafted {
      color: #facc15;
    }
    .player-gear-upgrade--hero {
      color: #60a5fa;
    }
    .player-gear-upgrade--myth {
      color: #fb923c;
    }
    .player-gear-stats {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 0.45rem 0.75rem;
      margin-top: 0.65rem;
      padding-top: 0.55rem;
      border-top: 1px solid #27272a;
    }
    @media (min-width: 640px) {
      .player-gear-stats {
        grid-template-columns: repeat(5, minmax(0, 1fr));
      }
    }
    .player-gear-stat {
      display: flex;
      flex-direction: column;
      gap: 0.08rem;
      min-width: 0;
    }
    .player-gear-stat__label {
      font-size: 0.625rem;
      font-weight: 700;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      color: #71717a;
    }
    .player-gear-stat__value {
      font-size: 0.9375rem;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
      color: #e4e4e7;
      line-height: 1.25;
    }
    .player-gear-stat__flat {
      font-size: 0.875rem;
      font-weight: 700;
      color: inherit;
      opacity: 0.82;
    }
    .player-gear-stat--intellect .player-gear-stat__value { color: #67d5f5; }
    .player-gear-stat--strength .player-gear-stat__value { color: #f8b878; }
    .player-gear-stat--agility .player-gear-stat__value { color: #b6e36a; }
    .player-gear-stat--crit .player-gear-stat__value { color: #facc15; }
    .player-gear-stat--haste .player-gear-stat__value { color: #4ade80; }
    .player-gear-stat--mastery .player-gear-stat__value { color: #c084fc; }
    .player-gear-stat--versatility .player-gear-stat__value { color: #7dd3fc; }
    .player-hero--compact .player-hero-score-mobile .font-mono {
      font-size: 1.5rem;
    }
    .player-hero--compact .player-hero-score-desktop .font-mono {
      font-size: 1.625rem;
      line-height: 1.1;
    }
    .player-hero--compact .player-hero-score-desktop .text-xs {
      font-size: 0.625rem;
    }
    .player-hero-ranks-wrap {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 100%;
      min-width: 0;
      text-align: center;
    }
    @media (min-width: 640px) {
      .player-hero-ranks-wrap .player-hero-ranks-list {
        flex-direction: row;
        flex-wrap: wrap;
        justify-content: center;
        align-items: center;
        gap: 0.75rem 1.25rem;
      }
      .player-hero-ranks-wrap .player-hero-ranks-list > .w-full {
        width: auto;
        flex: 0 1 auto;
      }
    }
    .player-hero-ranks-wrap--empty {
      min-height: 2.75rem;
    }
    .player-hero-ranks-empty {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 100%;
      max-width: 100%;
      margin-inline: auto;
      text-align: center;
      line-height: 1.35;
      white-space: nowrap;
    }
    .player-hero--compact .player-hero-ranks-wrap {
      margin-top: 0;
      padding-top: 0;
      border-top: 0;
    }
    .player-timed-keys-heading {
      margin-bottom: 0.75rem;
    }
    .player-wcl-fetch-timer {
      margin: 0;
      line-height: 1.25;
    }
    .player-hero--compact .player-hero-links {
      margin-top: 0.75rem;
      display: flex;
      flex-wrap: wrap;
      align-items: flex-end;
      justify-content: space-between;
      gap: 0.55rem 0.85rem;
    }
    .player-hero--compact .player-hero-links .player-wl-add {
      margin-top: 0;
      margin-left: auto;
      text-align: right;
    }
    .player-hero--compact .player-hero-links .player-wl-added {
      justify-content: flex-end;
    }
    .player-hero--compact .player-hero-links .player-wl-add-panel {
      left: auto;
      right: 0;
    }
    .player-hero-extras {
      margin-top: 1rem;
      margin-left: -1.25rem;
      margin-right: -1.25rem;
      width: calc(100% + 2.5rem);
      border-top: 1px solid #3f3f46;
      background: rgba(24, 24, 27, 0.35);
    }
    .player-hero-extras__toggle {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 1rem;
      width: 100%;
      padding: 0.9rem 1.25rem;
      border: none;
      background: transparent;
      color: #d4d4d8;
      font-size: 0.75rem;
      font-weight: 600;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      cursor: pointer;
      transition: color 0.15s ease, background 0.15s ease;
    }
    .player-hero-extras__toggle:hover {
      color: #f4f4f5;
      background: rgba(39, 39, 42, 0.45);
    }
    .player-hero-extras__toggle-label {
      min-width: 0;
      text-align: left;
    }
    .player-hero-extras__toggle-action {
      display: inline-flex;
      align-items: center;
      gap: 0.4rem;
      flex-shrink: 0;
    }
    .player-hero-extras__toggle-hint {
      font-size: 0.6875rem;
      font-weight: 600;
      color: #34d399;
      letter-spacing: 0.03em;
      text-transform: uppercase;
    }
    .player-hero-extras__toggle:hover .player-hero-extras__toggle-hint {
      color: var(--guez-accent);
    }
    .player-hero-extras__toggle-icon {
      color: #34d399;
      font-size: 0.75rem;
      line-height: 1;
      transition: transform 0.2s ease, color 0.15s ease;
    }
    .player-hero-extras__toggle:hover .player-hero-extras__toggle-icon {
      color: var(--guez-accent);
    }
    .player-hero-extras.is-collapsed .player-hero-extras__toggle-icon {
      transform: rotate(180deg);
    }
    .player-hero-extras__body {
      padding: 0 1.25rem 1.15rem;
      border: none;
      background: transparent;
    }
    .player-hero-extras.is-collapsed .player-hero-extras__body {
      display: none;
    }
    .player-hero-extras .player-hero-goals > :empty {
      display: none;
    }
    .player-hero-extras .player-lfg-block {
      margin-top: 0;
      padding-top: 0;
      border-top: 0;
    }
    .player-hero-extras .player-hero-goals {
      margin-top: 1rem;
      padding-top: 1rem;
      border-top: 1px solid rgba(63, 63, 70, 0.55);
    }
    .player-hero-extras .player-hero-goals:only-child,
    .player-hero-extras .player-lfg-block + .player-hero-goals:empty {
      margin-top: 0;
      padding-top: 0;
      border-top: 0;
    }
    .player-hero--compact .player-lfg-block {
      margin-top: 0.625rem;
      padding-top: 0.625rem;
    }
    .player-hero--compact .player-lfg-schedule,
    .player-hero--compact .player-lfg-schedule-item {
      font-size: 0.8125rem;
    }
    .player-hero--compact .player-hero-goals > div {
      margin-top: 0.625rem;
      padding-top: 0.625rem;
    }
    .player-hero--compact .player-hero-goals .space-y-4 > * + * {
      margin-top: 0.625rem;
    }
    .player-hero--compact .player-hero-extras .player-lfg-block {
      margin-top: 0;
      padding-top: 0;
      border-top: 0;
    }
    .player-hero--compact .player-hero-extras .player-hero-goals > div,
    .player-hero-extras .player-season-goals-section {
      margin-top: 0;
      padding-top: 0;
      border-top: 0;
    }
    .player-hero--compact .player-goal-track {
      height: 6px;
    }
    .player-hero--compact .player-goal-cutoff {
      margin-top: 0.375rem;
      font-size: 0.8125rem;
    }
    .player-hero--compact .player-goal-cutoff-val {
      font-size: 0.9375rem;
    }
    .player-log-table th,
    .player-log-table td {
      vertical-align: middle;
    }
    .player-log-table thead th {
      font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      font-size: 0.8125rem;
      font-weight: 600;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: #71717a;
    }
    .player-log-metric {
      font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      font-size: 0.9375rem;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      letter-spacing: -0.02em;
      line-height: 1.25;
    }
    .player-log-dps-metric {
      font-weight: 700;
    }

    .player-log-metric-cell {
      font-size: 0.9375rem;
    }
    .player-log-metric-cell--def {
      padding-left: 0.25rem;
      padding-right: 0.25rem;
    }
    .player-log-panel .player-log-metric-cell--def {
      text-align: center;
      vertical-align: middle;
    }
    .player-log-panel .player-log-metric-cell--def .player-log-slot,
    .player-log-panel .player-log-metric-cell--def .player-log-def-cell {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 100%;
      vertical-align: middle;
    }
    .player-log-panel .player-log-table {
      table-layout: fixed;
      width: 100%;
    }
    .player-log-panel .player-log-col-dungeon { width: 22%; }
    .player-log-panel .player-log-col-remaining { width: 11%; }
    .player-log-panel .player-log-col-dps { width: 16%; }
    .player-log-panel .player-log-col-deaths { width: 9%; }
    .player-log-panel .player-log-col-def { width: 30%; }
    .player-log-panel .player-log-col-links { width: 12%; }
    .player-log-panel .player-log-metric-cell--dps {
      overflow: hidden;
      text-align: center;
    }
    .player-log-panel .player-log-metric-cell--dps:has(.player-log-slot--loading) {
      overflow: visible;
    }
    .player-log-panel .player-log-metric-cell--dps .player-log-slot--loading {
      display: inline-flex;
      justify-content: center;
      align-items: center;
      width: 100%;
      min-height: 2.35rem;
      overflow: visible;
      max-width: none;
    }
    .player-log-panel .player-log-metric-cell--deaths {
      text-align: center;
      padding-left: 0.35rem;
      padding-right: 0.35rem;
    }
    .player-log-panel .player-log-metric-cell--deaths .player-log-slot,
    .player-log-panel .player-log-metric-cell--deaths .player-log-metric {
      display: inline-flex;
      justify-content: center;
      align-items: center;
      width: 100%;
      min-height: 2.35rem;
      text-align: center;
    }
    .player-log-panel .player-log-metric-cell--deaths .player-log-slot--loading,
    .player-log-panel .player-log-slot--loading.player-log-deaths-cell {
      min-height: 2.35rem;
    }
    .player-log-panel .player-log-col-deaths.player-log-col-head {
      padding-left: 0.35rem;
      padding-right: 0.35rem;
    }
    .player-log-panel .player-log-dps-metric {
      display: inline-block;
      max-width: 100%;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      vertical-align: middle;
    }
    .player-log-panel .player-log-dps-metric.player-log-slot--loading {
      display: inline-flex;
      overflow: visible;
      text-overflow: clip;
      max-width: none;
      width: 100%;
      min-height: 2.35rem;
    }
    .player-log-panel .player-log-def-spells--fixed {
      margin-left: auto;
      margin-right: auto;
      justify-items: center;
      align-items: center;
    }
    .player-log-panel .player-log-def-spell {
      position: relative;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-height: 0;
      height: 1.25rem;
    }
    .player-log-panel .player-log-def-spells--slots-1,
    .player-log-panel .player-log-def-spells--slots-2,
    .player-log-panel .player-log-def-spells--slots-3 {
      display: grid;
      grid-template-columns: repeat(var(--def-slots, 3), 2.75rem);
      gap: 0.35rem;
      width: max-content;
      max-width: 100%;
    }
    .player-log-panel .player-log-def-spells--slots-4 {
      display: grid;
      grid-template-columns: repeat(4, 2.4rem);
      gap: 0.18rem;
      width: max-content;
      max-width: 100%;
    }
    .player-log-panel .player-log-def-spells--slots-1 .player-log-def-spell,
    .player-log-panel .player-log-def-spells--slots-2 .player-log-def-spell,
    .player-log-panel .player-log-def-spells--slots-3 .player-log-def-spell {
      width: 2.75rem;
      max-width: 2.75rem;
      min-width: 2.75rem;
    }
    .player-log-panel .player-log-def-spells--slots-4 .player-log-def-spell {
      width: 2.4rem;
      max-width: 2.4rem;
      min-width: 2.4rem;
    }
    .player-log-panel .player-log-def-spells--slots-5 {
      display: grid;
      grid-template-columns: repeat(5, minmax(0, 1fr));
      gap: 0.24rem;
      width: 100%;
      max-width: 100%;
    }
    .player-log-panel .player-log-def-spells--slots-6 {
      display: grid;
      grid-template-columns: repeat(6, minmax(0, 1fr));
      gap: 0.18rem;
      width: 100%;
      max-width: 100%;
    }
    .player-log-panel .player-log-def-spells--slots-5 .player-log-def-spell,
    .player-log-panel .player-log-def-spells--slots-6 .player-log-def-spell {
      width: auto;
      max-width: 100%;
      min-width: 0;
    }
    .player-log-panel .player-log-def-icon {
      width: 1.25rem;
      height: 1.25rem;
      border: 1px solid rgba(0, 0, 0, 0.72);
      box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.1);
    }
    .player-log-panel .player-log-def-spells--slots-5 .player-log-def-icon,
    .player-log-panel .player-log-def-spells--slots-6 .player-log-def-icon {
      width: 1.125rem;
      height: 1.125rem;
    }
    .player-log-panel .player-log-def-count {
      position: absolute;
      bottom: 100%;
      left: 50%;
      transform: translateX(-50%);
      margin-bottom: 0.08rem;
      z-index: 1;
      font-size: 0.9375rem;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
      letter-spacing: -0.02em;
      line-height: 1;
      min-height: 0;
      white-space: nowrap;
      -webkit-text-stroke: 0.45px #000;
      paint-order: stroke fill;
      text-shadow:
        0 0 2px #000,
        1px 0 0 #000,
        -1px 0 0 #000,
        0 1px 0 #000,
        0 -1px 0 #000;
    }
    .player-log-panel .player-log-def-spells--slots-5 .player-log-def-count,
    .player-log-panel .player-log-def-spells--slots-6 .player-log-def-count {
      font-size: 0.8125rem;
    }
    .player-log-panel .player-log-metric-cell--def {
      text-align: center;
      overflow: visible;
    }
    .player-log-dps-cell--has-key-pct {
      cursor: help;
    }
    .player-log-dps-key-floating-tooltip {
      position: fixed;
      left: 0;
      top: 0;
      transform: translate(-50%, calc(-100% - 0.35rem));
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 0.45rem 0.55rem;
      border: 1px solid #3f3f46;
      background: #18181b;
      color: #d4d4d8;
      font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      font-size: 0.9375rem;
      font-weight: 600;
      letter-spacing: -0.01em;
      font-variant-numeric: tabular-nums;
      line-height: 1.25;
      white-space: nowrap;
      border-radius: 2px;
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45);
      opacity: 0;
      visibility: hidden;
      pointer-events: none;
      transition: opacity 0.12s ease, visibility 0.12s ease;
      z-index: 10050;
    }
    .player-log-dps-key-floating-tooltip.is-below {
      transform: translate(-50%, 0);
    }
    .player-log-dps-key-floating-tooltip.is-visible {
      opacity: 1;
      visibility: visible;
    }
    .player-log-dps-key-tip-label {
      color: #d4d4d8;
    }
    .player-log-dps-key-tip-value {
      font-weight: 600;
      font-variant-numeric: tabular-nums;
    }
    .player-log-col-head {
      cursor: help;
    }
    .player-log-gated-placeholder {
      filter: blur(5px);
      opacity: 0.72;
      user-select: none;
      pointer-events: none;
    }
    .player-log-gated-icon {
      display: inline-block;
      width: 1.25rem;
      height: 1.25rem;
      border-radius: 2px;
      background: linear-gradient(135deg, #3f3f46 0%, #52525b 100%);
    }
    .player-log-panel--gated,
    .player-log-cards-mobile--gated {
      isolation: isolate;
    }
    .player-log-gate-overlay {
      position: absolute;
      z-index: 6;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 0.85rem;
      pointer-events: auto;
      text-align: center;
      max-width: 22rem;
    }
    .player-log-panel--gated > .player-log-gate-overlay {
      top: 2.35rem;
      left: 38%;
      right: 11%;
      bottom: 0;
    }
    .player-log-cards-mobile--gated > .player-log-gate-overlay {
      top: 28%;
      left: 0.5rem;
      right: 0.5rem;
      bottom: 1rem;
      max-width: none;
    }
    .player-log-gate-overlay--compact {
      max-width: 20rem;
    }
    .player-log-gate-overlay__panel {
      padding: 1rem 1.15rem;
      max-width: 100%;
      background: rgba(24, 24, 27, 0.96);
      border: 1px solid #3f3f46;
      box-shadow: 0 10px 28px rgba(0, 0, 0, 0.42);
    }
    .player-log-gate-overlay__title {
      margin: 0;
      font-size: 1.0625rem;
      font-weight: 700;
      line-height: 1.35;
      color: #f4f4f5;
    }
    .player-log-gate-overlay__body {
      margin: 0.55rem 0 0;
      font-size: 0.9375rem;
      line-height: 1.5;
      color: #d4d4d8;
    }
    .player-log-gate-overlay__actions {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 0.5rem;
      margin-top: 1rem;
    }
    .player-log-gate-overlay__cta,
    .player-log-gate-overlay__demo {
      display: inline-block;
      font-size: 0.9375rem;
      font-weight: 600;
      text-decoration: none;
    }
    .player-log-gate-overlay__cta {
      color: #34d399;
    }
    .player-log-gate-overlay__cta:hover {
      color: var(--guez-accent);
      text-decoration: underline;
    }
    .player-log-gate-overlay__demo {
      color: #a1a1aa;
      font-weight: 500;
    }
    .player-log-gate-overlay__demo:hover {
      color: #d4d4d8;
      text-decoration: underline;
    }
    .player-log-gate-overlay__login {
      margin: 0.65rem 0 0;
      font-size: 0.8125rem;
      color: #a1a1aa;
    }
    .player-log-gate-overlay__login-link {
      margin-left: 0.35rem;
      color: #34d399;
      text-decoration: none;
      font-weight: 500;
    }
    .player-log-gate-overlay__login-link:hover {
      color: var(--guez-accent);
      text-decoration: underline;
    }
    @media (max-width: 767px) {
      .player-log-panel--gated > .player-log-gate-overlay {
        display: none;
      }
    }
    @media (min-width: 768px) {
      .player-log-cards-mobile--gated > .player-log-gate-overlay {
        display: none;
      }
    }
    .player-log-panel--wip,
    .player-log-cards-mobile--wip {
      isolation: isolate;
    }
    .player-log-wip-overlay {
      position: absolute;
      z-index: 5;
      display: flex;
      align-items: center;
      justify-content: center;
      pointer-events: none;
      overflow: hidden;
    }
    .player-log-panel--wip > .player-log-wip-overlay {
      top: 2.35rem;
      left: 33%;
      right: 12%;
      bottom: 0;
    }
    .player-log-cards-mobile--wip > .player-log-wip-overlay {
      top: 22%;
      left: 0.5rem;
      right: 0.5rem;
      bottom: 1rem;
    }
    .player-log-wip-overlay__label {
      display: inline-block;
      font-size: 1.125rem;
      font-weight: 600;
      letter-spacing: 0.04em;
      color: rgba(161, 161, 170, 0.88);
      white-space: nowrap;
      transform: rotate(-32deg);
      transform-origin: center center;
      text-shadow: 0 1px 0 rgba(9, 9, 11, 0.65);
    }
    .player-log-metric--wip-placeholder {
      font-weight: 500;
      user-select: none;
    }
    @media (max-width: 767px) {
      .player-log-panel--wip > .player-log-wip-overlay {
        display: none;
      }
    }
    @media (min-width: 768px) {
      .player-log-cards-mobile--wip > .player-log-wip-overlay {
        display: none;
      }
    }
    .player-log-def-cell {
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }
    .player-log-def-spells {
      display: inline-flex;
      align-items: flex-start;
      gap: 0.35rem;
    }
    .player-log-def-spells--fixed {
      display: grid;
      grid-template-columns: repeat(var(--def-slots, 3), 2.75rem);
      gap: 0.2rem;
      justify-items: center;
      align-items: center;
    }
    .player-log-def-spell {
      position: relative;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 2.75rem;
      height: 1.25rem;
      min-height: 0;
    }
    .player-log-def-spell--unused {
      opacity: 0.32;
    }
    .player-log-def-count {
      position: absolute;
      bottom: 100%;
      left: 50%;
      transform: translateX(-50%);
      margin-bottom: 0.08rem;
      z-index: 1;
      font-size: 0.9375rem;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
      letter-spacing: -0.02em;
      line-height: 1;
      min-height: 0;
      white-space: nowrap;
      color: #f4f4f5;
      -webkit-text-stroke: 0.45px #000;
      paint-order: stroke fill;
      text-shadow:
        0 0 2px #000,
        1px 0 0 #000,
        -1px 0 0 #000,
        0 1px 0 #000,
        0 -1px 0 #000;
    }
    .player-log-def-count--zero {
      color: #71717a;
    }
    .player-log-def-spell--unused .player-log-def-count {
      color: #71717a;
    }
    .player-log-def-icon {
      width: 1.25rem;
      height: 1.25rem;
      border-radius: 2px;
      display: block;
      flex-shrink: 0;
      border: 1px solid rgba(0, 0, 0, 0.72);
      box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.1);
    }
    .player-log-def-icon--empty {
      background: #27272a;
      border: 1px dashed #3f3f46;
      box-shadow: none;
    }
    .player-log-table tbody td {
      vertical-align: middle;
    }
    .player-log-no-wcl {
      white-space: nowrap;
      line-height: 1.3;
    }
    .player-log-no-wcl--cell {
      background: rgba(39, 39, 42, 0.55);
      vertical-align: middle;
    }
    .player-log-no-wcl--card {
      background: rgba(39, 39, 42, 0.55);
      border-radius: 0.25rem;
      padding-top: 0.75rem;
      padding-bottom: 0.75rem;
    }
    @media (max-width: 767px) {
      .player-log-card .player-log-def-spells--fixed {
        grid-template-columns: repeat(var(--def-slots, 3), 1.75rem);
        gap: 0.14rem;
        align-items: start;
      }
      .player-log-card .player-log-def-spells--slots-4 {
        grid-template-columns: repeat(4, 1.55rem);
        gap: 0.1rem;
      }
      .player-log-card .player-log-def-spells--slots-4 .player-log-def-spell {
        width: 1.55rem;
      }
      .player-log-card .player-log-def-spell {
        flex-direction: column;
        width: 1.75rem;
        height: auto;
        min-height: 2.125rem;
        gap: 0.12rem;
      }
      .player-log-card .player-log-def-icon {
        order: 1;
        width: 1rem;
        height: 1rem;
      }
      .player-log-card .player-log-def-count {
        position: static;
        order: 2;
        transform: none;
        margin: 0;
        font-size: 0.6875rem;
        font-weight: 600;
        line-height: 1;
        -webkit-text-stroke: 0;
        paint-order: normal;
        text-shadow: none;
        color: #e4e4e7;
      }
      .player-log-card .player-log-def-count--zero {
        color: #71717a;
      }
      .player-log-card-no-wcl {
        white-space: normal;
      }
    }
    .player-log-no-wcl-label {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 0.45rem;
      min-height: 2.35rem;
      font-size: 0.8125rem;
      font-weight: 500;
      color: #d4d4d8;
      letter-spacing: 0.01em;
    }
    .player-log-no-wcl-wcl-icon {
      opacity: 0.35;
      filter: grayscale(1);
      flex-shrink: 0;
    }
    .player-log-hidden-rankings-label {
      display: inline-flex;
      align-items: flex-start;
      justify-content: center;
      gap: 0.45rem;
      max-width: 18rem;
      min-height: 2.35rem;
      font-size: 0.75rem;
      font-weight: 500;
      line-height: 1.35;
      color: #a1a1aa;
      text-align: left;
    }
    .player-log-hidden-rankings-text {
      display: inline-block;
      text-align: center;
    }
    .player-log-hidden-rankings--cell,
    .player-log-hidden-rankings--card {
      background: rgba(39, 39, 42, 0.4);
    }
    .player-keys-columns > section {
      display: flex;
      flex-direction: column;
    }
    .player-keys-columns .player-keys-panel {
      flex: 1 1 auto;
    }
    .player-keys-columns .player-log-panel {
      max-width: 100%;
      overflow-x: hidden;
    }
    .player-wcl-admin-bar {
      width: 100%;
    }
    .player-wcl-quota--full {
      width: 100%;
      max-width: 100%;
    }
    .player-wcl-health-verdict--healthy {
      border-color: rgba(16, 185, 129, 0.35);
      background: rgba(6, 78, 59, 0.25);
      color: #a7f3d0;
    }
    .player-wcl-health-verdict--warn {
      border-color: rgba(245, 158, 11, 0.4);
      background: rgba(120, 53, 15, 0.28);
      color: #fde68a;
    }
    .player-wcl-health-verdict--bad {
      border-color: rgba(239, 68, 68, 0.35);
      background: rgba(127, 29, 29, 0.28);
      color: #fecaca;
    }
    .player-wcl-health-verdict--mixed {
      border-color: rgba(161, 161, 170, 0.35);
      background: rgba(39, 39, 42, 0.55);
      color: #e4e4e7;
    }
    .player-wcl-health-table td,
    .player-wcl-health-table th {
      vertical-align: top;
    }
    .player-recent-keys-panel .player-recent-keys-table tbody td {
      font-size: 0.9375rem;
      line-height: 1.45;
    }
    .player-recent-keys-panel .player-recent-keys-table tbody tr:last-child,
    .player-log-panel .player-log-table tbody tr:last-child {
      border-bottom: none;
    }
    @media (min-width: 1024px) {
      .player-keys-columns .player-recent-keys-panel .player-recent-keys-table thead tr,
      .player-keys-columns .player-log-panel .player-log-table thead tr,
      .player-keys-columns .player-recent-keys-panel .player-recent-keys-table tbody tr,
      .player-keys-columns .player-log-panel .player-log-table tbody tr {
        box-sizing: border-box;
      }
      .player-keys-columns .player-recent-keys-panel .player-recent-keys-table thead th,
      .player-keys-columns .player-log-panel .player-log-table thead th,
      .player-keys-columns .player-recent-keys-panel .player-recent-keys-table tbody td,
      .player-keys-columns .player-log-panel .player-log-table tbody td {
        vertical-align: middle;
      }
    }
    .player-log-panel .player-log-table tbody td {
      font-size: 0.9375rem;
      line-height: 1.45;
    }
    .player-log-panel .player-log-table th:not(:first-child):not(:last-child),
    .player-log-panel .player-log-table td:not(:first-child):not(:last-child) {
      padding-left: 0.5rem;
      padding-right: 0.5rem;
    }
    .player-log-panel .player-log-table th:first-child,
    .player-log-panel .player-log-table td:first-child {
      padding-left: 0.75rem;
      padding-right: 0.35rem;
    }
    .player-log-panel .player-log-table th:last-child,
    .player-log-panel .player-log-table td:last-child {
      padding-left: 0.35rem;
      padding-right: 0.75rem;
    }
    .player-recent-keys-panel .player-recent-keys-table th:not(:first-child):not(:last-child),
    .player-recent-keys-panel .player-recent-keys-table td:not(:first-child):not(:last-child) {
      padding-left: 1rem;
      padding-right: 1rem;
    }
    .player-log-slot--loading {
      position: relative;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      color: #71717a;
      vertical-align: middle;
    }
    .player-log-slot__reserve {
      visibility: hidden;
      pointer-events: none;
      user-select: none;
    }
    .player-log-slot__reserve--dps {
      display: inline-block;
      min-width: 5.5rem;
    }
    .player-log-slot--loading > i {
      position: absolute;
      left: 50%;
      top: 50%;
      transform: translate(-50%, -50%);
      font-size: 0.75rem;
    }
    .player-log-slot--loading.player-log-def-cell {
      min-height: 2.35rem;
      align-items: center;
      justify-content: center;
    }
    .player-log-wcl-slot--loading .run-ext-link--pending {
      opacity: 0.35;
      animation: run-wcl-pulse 1.2s ease-in-out infinite;
    }
    ${PLAYER_EXTERNAL_LINKS_CSS}
    ${PLAYER_BNET_COPY_CSS}
    ${PLAYER_WATCHLIST_ADD_CSS}
    @media (min-width: 1024px) {
      .player-keys-panel:not(.player-log-panel):not(.player-recent-keys-panel) table { font-size: 0.8125rem; }
      .player-keys-panel:not(.player-log-panel):not(.player-recent-keys-panel) th,
      .player-keys-panel:not(.player-log-panel):not(.player-recent-keys-panel) td {
        padding-left: 0.625rem;
        padding-right: 0.625rem;
      }
      .player-keys-panel:not(.player-log-panel):not(.player-recent-keys-panel) th:first-child,
      .player-keys-panel:not(.player-log-panel):not(.player-recent-keys-panel) td:first-child {
        padding-left: 0.75rem;
      }
      .player-keys-panel:not(.player-log-panel):not(.player-recent-keys-panel) th:last-child,
      .player-keys-panel:not(.player-log-panel):not(.player-recent-keys-panel) td:last-child {
        padding-right: 0.75rem;
      }
    }
    ${PLAYER_V3_CSS}
    ${AUTH_LINK_CSS}
    ${SITE_LOGO_CSS}
    ${SITE_FOOTER_CSS}
    ${sessionUser ? ACTIVITY_NOTIFICATIONS_CSS : ''}
  </style>
  ${renderRunExternalLinkStyles()}
  ${sessionUser ? renderActivityNotificationsAssets() : renderPwaRefreshAssets()}
  ${renderFooterScrollAssets({ rubik: false })}
  ${renderPlayerWowheadTooltipAssets(cspNonce)}
  ${sessionUser ? renderClientAuthScript(user, csrfToken, cspNonce) : ''}
  <div class="max-w-7xl mx-auto px-4 sm:px-6 pt-6 pb-12">
    ${renderSiteHeader(user, SITE_CONTENT_PAGE, { csrfInput: csrf, omitRail: true })}

    <div class="mb-6">
      <a href="/" class="text-sm text-zinc-500 hover:text-accent"><i class="fa-solid fa-arrow-left mr-1"></i><span data-i18n="player.back">Back to leaderboard</span></a>
    </div>
    ${demoMode ? renderPlayerDemoBanner() : renderWclMaintenanceBanner()}
    ${profileSource === 'bnet' ? renderPlayerBnetNotice(resolvePlayerHtmlLang(req)) : ''}
    ${watchlistFlashHtml}

    <div class="player-v3">
    <div class="player-v3-cols">
    <aside class="player-v3-side">
    <div class="player-hero player-hero--compact bg-zinc-900 border border-zinc-800">
      <div class="player-hero-grid${raidProgress ? ' player-hero-grid--has-ranks' : ''}">
        <div class="player-hero-name-block">
          <div class="player-hero-name-row">
            <div class="min-w-0">
              <h1 class="player-page-title text-2xl sm:text-3xl font-bold leading-tight flex flex-wrap items-center gap-2">
                <span class="player-page-title-name" style="color:${classColor}">${escapeHtml(displayName)}</span>
                ${boardMatches.some((m) => isPlayerVerified(displayName, realmSlug, m.boardId))
    ? `<span class="player-verified-badge text-amber-300" role="img" data-i18n-title="lb.verified" data-i18n-aria-label="lb.verified" title="Verified via Battle.net" aria-label="Verified via Battle.net"><i class="fa-solid fa-circle-check" aria-hidden="true"></i></span>`
    : ''}
              </h1>
              <p class="player-hero-subtitle text-zinc-400 mt-1 text-sm sm:text-base">${escapeHtml(displayRealm)} • ${escapeHtml(className)} ${escapeHtml(specName)}</p>
              ${gearIlvlHtml}
            </div>
          </div>
          <div class="player-hero-score-desktop">
            <div class="text-xs text-zinc-500 uppercase" data-i18n="player.mythicScore">Mythic+ score</div>
            <div class="font-mono text-4xl font-bold" style="color:${scoreColor}">${score.toFixed(1)}</div>
            ${heroResiHtml}${resiFicheHtml}
          </div>
          ${raidProgress ? `
          <div class="player-hero-ranks-wrap">
            ${renderHeaderRaidProgress(raidProgress, {
              compact: true,
              lang: resolvePlayerHtmlLang(req),
              seasonId: req.guezSeason?.id
            })}
          </div>` : ''}
          ${gearDropdownHtml}
        </div>
      </div>
      ${renderPlayerV3CutoffList(score, cutoffs, rioTiers)}
      <div class="player-hero-links mt-4">
        ${renderPlayerExternalLinksRow({
    rioUrl,
    wclUrl: wcl,
    battleTag: publicBattleTag,
    extras: [renderPlayerTwitchLoader(realmSlug, displayName, cspNonce)]
  })}
        ${watchlistAddHtml}
      </div>
      ${heroExtrasHtml}
    </div>
    </aside>
    <div class="player-v3-main">
    <div class="player-keys-columns grid grid-cols-1 gap-6 lg:items-stretch">
      <section class="min-w-0">
        <h2 class="text-lg font-semibold mb-3 shrink-0" data-i18n="player.timedKeys">Timed keys</h2>
        ${renderPlayerTimedKeysPanel(timedRuns, {
          rioProfileUrl: rioUrl,
          specName,
          className,
          metricsGated: logPanelGated,
          metricsWip,
          metricsPaused: wclMetricsPaused,
          wclQuota: wclRateLimit,
          cspNonce
        })}
        ${logPanelFull ? renderPlayerLogPanelConfig(realmSlug, displayName, logPanelRuns, logPanelExtraRuns, specName, className, cspNonce, csrfToken, logPanelInitialRows, { metricsPaused: wclMetricsPaused, staticDemo: demoMode, showWclTimer: Boolean(!demoMode && isGuezioPreviewUser(user)), playerSpecId: resolveSpecIdByNames(className, specName) }) : ''}
      </section>

      ${profileSource === 'bnet' ? '' /* secours Blizzard : pas de runs récentes */ : `
      <section class="min-w-0">
        <h2 class="text-lg font-semibold mb-3 shrink-0" data-i18n="player.recentKeys">Recent timed keys</h2>
        <div class="player-keys-panel player-recent-keys-panel flex-1 hidden md:block bg-zinc-900 border border-zinc-800 overflow-x-auto">
          ${renderRunsTable(recentRuns, { rioProfileUrl: rioUrl, emptyMessageKey: 'player.empty.recentKeys', dateMode: 'completed', hideTimeColumn, relaxed: true })}
        </div>
        <div class="md:hidden grid grid-cols-1 gap-4">
          ${renderRunsMobile(recentRuns, { rioProfileUrl: rioUrl, emptyMessageKey: 'player.empty.recentKeys', dateMode: 'completed', hideTimeColumn, relaxed: true })}
        </div>
      </section>
      `}
    </div>
    </div>
    </div>
    </div>
    ${!logPanelGated && !demoMode && isGuezioPreviewUser(user) ? `
    <div class="player-wcl-admin-bar mt-6 space-y-2">
      ${renderWclRateLimitPanel(wclRateLimit, { fullWidth: true })}
      ${renderWclHealthAuditPanel(realmSlug, displayName, cspNonce, csrfToken)}
      ${logPanelFull && logPanelRuns.length ? '<p id="player-wcl-fetch-timer" class="player-wcl-fetch-timer text-xs text-zinc-500 tabular-nums hidden" aria-live="polite"></p>' : ''}
    </div>` : ''}`);
    writePlayerPageEnd(res, {
      user,
      csrfToken,
      pendingWclRuns,
      realmSlug,
      displayName,
      cspNonce,
      showWclMetrics,
      wclMetricRuns,
      extraWclRuns,
      playerSpecName: specName,
      logPanelView,
      logPanelRuns,
      logPanelExtraRuns,
      logPanelProgress,
      logPanelBoot: logPanelFull && logPanelRuns.length > 0
    });
  }

  // 2026-10-22 : servi par server/admin-previews.js (route admin preview RESI / Push), jamais exposé tel quel.
  app.locals.guezServePlayerPage = servePlayerPage;
  app.get('/demo', (req, res) => servePlayerPage(req, res, { demoMode: true }));
  app.get('/player/:realmSlug/:name', (req, res) => servePlayerPage(req, res));
}

module.exports = { registerPlayerRoutes, playerPagePath, PLAYER_WCL_DEMO };