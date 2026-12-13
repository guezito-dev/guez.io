/**
 * Widget payload: ranks + timed keys (WCL cache only) + gear.
 * Does not call the Warcraft Logs API.
 */

const path = require('path');
const { SEASON, enrichBestTimedRuns, DEFAULT_PROFILE_FIELDS, extractTwitchProfile } = require('./player-profile');
const { buildRankData } = require('./discord-rank-command');
const { summarizeGear } = require('./player-gear');
const { dungeonAbbr, dungeonTitle, dungeonIconUrl } = require('./dungeon-display');
const { reloadWclUrlCache } = require('./wcl-run-url');
const { prepareLogPanelTimedRunsFromCache } = require('./wcl-log-panel');
const { applyEncounterRankDpsForRunGroups } = require('./wcl-encounter-rankings');
const { fetchRioScoreTiers, rioScoreColor } = require('./rio-score');
const { isVipPlayer } = require('./site-access');
const { resolveFallbackTwitchHandle } = require('./twitch-handles');
const { playerAvatarPublicPath } = require('./player-avatar-cache');
const { summarizeRaidProgression, panelRaidProgress } = require('./raid-progression');

const SITE_ORIGIN = process.env.GUEZ_PUBLIC_ORIGIN || 'https://guez.io';

const TWITCH_CACHE_PATH = path.join(__dirname, '../data/twitch-profiles-cache.json');

const WIDGET_PROFILE_FIELDS = `${DEFAULT_PROFILE_FIELDS},mythic_plus_ranks`;

function formatPct(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return `${Math.round(n)}%`;
}

function serializeKeyRun(run) {
  const parse = Number(run?.wcl_metric_rank_percent);
  const deaths = run?.wcl_deaths;
  const defPct = run?.wcl_def_pct;
  return {
    abbr: dungeonAbbr(run),
    title: dungeonTitle(run),
    icon: dungeonIconUrl(run),
    level: Number(run?.mythic_level) || 0,
    remaining: run?.time_remaining_display || '…',
    dps: run?.wcl_metric_label || null,
    dpsColor: run?.wcl_metric_color || null,
    parse: Number.isFinite(parse) ? Math.round(parse) : null,
    parseColor: run?.wcl_metric_color || null,
    deaths: Number.isFinite(Number(deaths)) ? Number(deaths) : null,
    defPct: formatPct(defPct) || (typeof defPct === 'string' && defPct.trim() ? defPct : null),
    wclUrl: typeof run?.wcl_url === 'string' ? run.wcl_url : null
  };
}

function serializeGear(profile) {
  const gear = summarizeGear(profile?.gear, { seasonId: SEASON });
  return {
    itemLevel: gear.itemLevel,
    sets: (gear.sets || []).map((s) => ({
      label: s.fallback,
      bonus: s.bonus,
      isCurrent: Boolean(s.isCurrent)
    })),
    slots: (gear.slots || []).map((s) => ({
      slot: s.slotFallback,
      name: s.name,
      itemLevel: s.itemLevel,
      icon: s.icon,
      qualityColor: s.qualityColor,
      wowheadUrl: s.wowheadUrl,
      wowheadData: s.wowheadData
    }))
  };
}

async function attachCachedKeys(data, profile) {
  const timedRuns = enrichBestTimedRuns(profile?.mythic_plus_best_runs);
  const specName = data.specName || profile?.active_spec_name || '';
  const wclPlayer = {
    name: data.name,
    realmSlug: data.realmSlug,
    realm: data.realm,
    className: profile?.class || ''
  };
  try {
    reloadWclUrlCache();
    prepareLogPanelTimedRunsFromCache(wclPlayer, timedRuns, specName);
    prepareLogPanelTimedRunsFromCache(
      { ...wclPlayer, realmSlug: data.realm },
      timedRuns,
      specName
    );
    await applyEncounterRankDpsForRunGroups(wclPlayer, timedRuns, [], specName, {
      rankingsCacheOnly: true,
      skipFightKeyPercent: true,
      applyMetricsWithoutUrl: true,
      preferDps: true
    });
  } catch (err) {
    console.warn('[widget] WCL cache hydrate skipped:', err.message);
  }
  return timedRuns.map(serializeKeyRun);
}

async function buildWidgetPayload(playerQuery) {
  const data = await buildRankData(playerQuery, {
    fields: WIDGET_PROFILE_FIELDS,
    includeProfile: true
  });
  if (!data.ok) return data;
  const profile = data.profile || null;
  delete data.profile;
  data.gear = serializeGear(profile);
  data.itemLevel = data.gear.itemLevel;
  data.raidProgress = panelRaidProgress(summarizeRaidProgression(profile));
  data.keys = await attachCachedKeys(data, profile);
  const twitchHandle = extractTwitchProfile(profile)
    || extractTwitchProfile(profile?.characterCustomizations)
    || profile?.twitch_profile
    || resolveFallbackTwitchHandle(data.name, data.realm, TWITCH_CACHE_PATH)
    || resolveFallbackTwitchHandle(data.name, data.realmSlug, TWITCH_CACHE_PATH)
    || null;
  data.isVip = isVipPlayer({
    name: data.name,
    realm: data.realm,
    realmSlug: data.realmSlug,
    twitchHandle
  });
  data.avatarUrl = `${SITE_ORIGIN}${playerAvatarPublicPath(data.name, data.realmSlug)}`;
  try {
    const tiers = await fetchRioScoreTiers();
    data.scoreColor = rioScoreColor(data.score, tiers);
  } catch {
    data.scoreColor = rioScoreColor(data.score, null);
  }
  return data;
}

module.exports = {
  buildWidgetPayload
};
