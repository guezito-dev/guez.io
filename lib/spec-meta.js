const WOW_SPEC_SCORE_KEY = {
  102: 'spec_0', 103: 'spec_1', 104: 'spec_2', 105: 'spec_3',
  71: 'spec_0', 72: 'spec_1', 73: 'spec_2',
  259: 'spec_0', 260: 'spec_1', 261: 'spec_2',
  262: 'spec_0', 263: 'spec_1', 264: 'spec_2',
  253: 'spec_0', 254: 'spec_1', 255: 'spec_2',
  65: 'spec_0', 66: 'spec_1', 70: 'spec_2',
  577: 'spec_0', 581: 'spec_1', 1480: 'spec_2',
  250: 'spec_0', 251: 'spec_1', 252: 'spec_2',
  62: 'spec_0', 63: 'spec_1', 64: 'spec_2',
  265: 'spec_0', 266: 'spec_1', 267: 'spec_2',
  256: 'spec_0', 257: 'spec_1', 258: 'spec_2',
  268: 'spec_0', 269: 'spec_1', 270: 'spec_2',
  1467: 'spec_0', 1468: 'spec_1', 1473: 'spec_2'
};

const CLASS_COLORS = {
  1: '#C69B6D', 2: '#F48CBA', 3: '#AAD372', 4: '#FFF468', 5: '#FFFFFF',
  6: '#C41E3A', 7: '#0070DD', 8: '#3FC7EB', 9: '#8788EE', 10: '#00FF98',
  11: '#FF7C0A', 12: '#A330C9', 13: '#33937F'
};

const CLASS_NAMES = {
  1: 'Warrior', 2: 'Paladin', 3: 'Hunter', 4: 'Rogue', 5: 'Priest',
  6: 'Death Knight', 7: 'Shaman', 8: 'Mage', 9: 'Warlock', 10: 'Monk',
  11: 'Druid', 12: 'Demon Hunter', 13: 'Evoker'
};

const SPEC_META = {
  250: { name: 'Blood', classId: 6, role: 'tank', icon: 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/death-knight-blood-class-icon.webp' },
  251: { name: 'Frost', classId: 6, role: 'dps', dpsRange: 'melee', icon: 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/death-knight-frost-class-icon.webp' },
  252: { name: 'Unholy', classId: 6, role: 'dps', dpsRange: 'melee', icon: 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/death-knight-unholy-class-icon.webp' },
  577: { name: 'Havoc', classId: 12, role: 'dps', dpsRange: 'melee', icon: 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/demon-hunter-havoc-class-icon.webp' },
  581: { name: 'Vengeance', classId: 12, role: 'tank', icon: 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/demon-hunter-vengeance-class-icon.webp' },
  1480: { name: 'Devourer', classId: 12, role: 'dps', dpsRange: 'ranged', icon: 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/demon-hunter-devourer-class-icon.webp' },
  102: { name: 'Balance', classId: 11, role: 'dps', dpsRange: 'ranged', icon: 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/druid-balance-class-icon.webp' },
  103: { name: 'Feral', classId: 11, role: 'dps', dpsRange: 'melee', icon: 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/druid-feral-class-icon.webp' },
  104: { name: 'Guardian', classId: 11, role: 'tank', icon: 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/druid-guardian-class-icon.webp' },
  105: { name: 'Restoration', classId: 11, role: 'healer', icon: 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/druid-restoration-class-icon.webp' },
  1467: { name: 'Devastation', classId: 13, role: 'dps', dpsRange: 'ranged', icon: 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/evoker-devastation-class-icon.webp' },
  1468: { name: 'Preservation', classId: 13, role: 'healer', icon: 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/evoker-preservation-class-icon.webp' },
  1473: { name: 'Augmentation', classId: 13, role: 'dps', dpsRange: 'ranged', icon: 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/evoker-augmentation-class-icon.webp' },
  253: { name: 'Beast Mastery', classId: 3, role: 'dps', dpsRange: 'ranged', icon: 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/hunter-beast-mastery-class-icon.webp' },
  254: { name: 'Marksmanship', classId: 3, role: 'dps', dpsRange: 'ranged', icon: 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/hunter-marksmanship-class-icon.webp' },
  255: { name: 'Survival', classId: 3, role: 'dps', dpsRange: 'melee', icon: 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/hunter-survival-class-icon.webp' },
  62: { name: 'Arcane', classId: 8, role: 'dps', dpsRange: 'ranged', icon: 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/mage-arcane-class-icon.webp' },
  63: { name: 'Fire', classId: 8, role: 'dps', dpsRange: 'ranged', icon: 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/mage-fire-class-icon.webp' },
  64: { name: 'Frost', classId: 8, role: 'dps', dpsRange: 'ranged', icon: 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/mage-frost-class-icon.webp' },
  268: { name: 'Brewmaster', classId: 10, role: 'tank', icon: 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/monk-brewmaster-class-icon.webp' },
  269: { name: 'Windwalker', classId: 10, role: 'dps', dpsRange: 'melee', icon: 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/monk-windwalker-class-icon.webp' },
  270: { name: 'Mistweaver', classId: 10, role: 'healer', icon: 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/monk-mistweaver-class-icon.webp' },
  65: { name: 'Holy', classId: 2, role: 'healer', icon: 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/paladin-holy-class-icon.webp' },
  66: { name: 'Protection', classId: 2, role: 'tank', icon: 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/paladin-protection-class-icon.webp' },
  70: { name: 'Retribution', classId: 2, role: 'dps', dpsRange: 'melee', icon: 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/paladin-retribution-class-icon.webp' },
  256: { name: 'Discipline', classId: 5, role: 'healer', icon: 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/priest-discipline-class-icon.webp' },
  257: { name: 'Holy', classId: 5, role: 'healer', icon: 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/priest-holy-class-icon.webp' },
  258: { name: 'Shadow', classId: 5, role: 'dps', dpsRange: 'ranged', icon: 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/priest-shadow-class-icon.webp' },
  259: { name: 'Assassination', classId: 4, role: 'dps', dpsRange: 'melee', icon: 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/rogue-assassination-class-icon.webp' },
  260: { name: 'Outlaw', classId: 4, role: 'dps', dpsRange: 'melee', icon: 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/rogue-outlaw-class-icon.webp' },
  261: { name: 'Subtlety', classId: 4, role: 'dps', dpsRange: 'melee', icon: 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/rogue-subtlety-class-icon.webp' },
  262: { name: 'Elemental', classId: 7, role: 'dps', dpsRange: 'ranged', icon: 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/shaman-elemental-class-icon.webp' },
  263: { name: 'Enhancement', classId: 7, role: 'dps', dpsRange: 'melee', icon: 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/shaman-enhancement-class-icon.webp' },
  264: { name: 'Restoration', classId: 7, role: 'healer', icon: 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/shaman-restoration-class-icon.webp' },
  265: { name: 'Affliction', classId: 9, role: 'dps', dpsRange: 'ranged', icon: 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/warlock-affliction-class-icon.webp' },
  266: { name: 'Demonology', classId: 9, role: 'dps', dpsRange: 'ranged', icon: 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/warlock-demonology-class-icon.webp' },
  267: { name: 'Destruction', classId: 9, role: 'dps', dpsRange: 'ranged', icon: 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/warlock-destruction-class-icon.webp' },
  71: { name: 'Arms', classId: 1, role: 'dps', dpsRange: 'melee', icon: 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/warrior-arms-class-icon.webp' },
  72: { name: 'Fury', classId: 1, role: 'dps', dpsRange: 'melee', icon: 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/warrior-fury-class-icon.webp' },
  73: { name: 'Protection', classId: 1, role: 'tank', icon: 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/warrior-protection-class-icon.webp' }
};

const ACTIVE_SPEC_BY_CLASS = {};
for (const [specId, meta] of Object.entries(SPEC_META)) {
  const className = CLASS_NAMES[meta.classId];
  if (!className) continue;
  if (!ACTIVE_SPEC_BY_CLASS[className]) ACTIVE_SPEC_BY_CLASS[className] = {};
  ACTIVE_SPEC_BY_CLASS[className][meta.name] = Number(specId);
}

function specScoreFromSeason(seasonData, specId) {
  const key = WOW_SPEC_SCORE_KEY[specId];
  if (!key || !seasonData?.scores) return 0;
  return Number(seasonData.scores[key]) || 0;
}

function classIdFromProfile(profile) {
  const direct = Number(profile?.class_id);
  if (Number.isFinite(direct) && direct > 0) return direct;
  const className = String(profile?.class || '').trim();
  if (!className) return null;
  for (const [id, name] of Object.entries(CLASS_NAMES)) {
    if (name === className) return Number(id);
  }
  return null;
}

function resolvePrimarySpecId(profile) {
  if (!profile) return null;
  const seasonData = profile?.mythic_plus_scores_by_season?.[0];
  const classId = classIdFromProfile(profile);

  if (seasonData && classId) {
    let bestSpecId = null;
    let bestScore = 0;
    for (const [specId, meta] of Object.entries(SPEC_META)) {
      if (meta.classId !== classId) continue;
      const score = specScoreFromSeason(seasonData, Number(specId));
      if (score > bestScore) {
        bestScore = score;
        bestSpecId = Number(specId);
      }
    }
    if (bestSpecId) return bestSpecId;
  }

  const ranks = profile?.mythic_plus_ranks || {};
  let best = null;
  for (const key of Object.keys(ranks)) {
    const match = key.match(/^spec_(\d+)$/);
    if (!match) continue;
    const specId = Number(match[1]);
    const score = specScoreFromSeason(seasonData, specId);
    if (score <= 0) continue;
    if (!best || score > best.score) best = { specId, score };
  }
  if (best) return best.specId;

  return resolveActiveSpecId(profile);
}

function resolveMainSpec(profile) {
  const specId = resolvePrimarySpecId(profile);
  if (specId && SPEC_META[specId]) return formatSpec(specId);

  const className = profile?.class;
  const activeName = profile?.active_spec_name;

  return {
    specId: 0,
    specName: activeName || 'Unknown',
    classId: classIdFromProfile(profile) || 0,
    className: className || 'Unknown',
    role: 'dps',
    icon: null,
    color: '#a1a1aa'
  };
}

function formatSpec(specId) {
  const meta = SPEC_META[specId] || {};
  const classId = meta.classId || 0;
  return {
    specId,
    specName: meta.name || `Spec ${specId}`,
    classId,
    className: CLASS_NAMES[classId] || 'Unknown',
    role: meta.role || 'dps',
    icon: meta.icon || null,
    color: CLASS_COLORS[classId] || '#a1a1aa'
  };
}

function resolveActiveSpecId(profile) {
  if (!profile) return null;
  const direct = Number(profile.active_spec_id);
  if (Number.isFinite(direct) && direct > 0 && SPEC_META[direct]) return direct;
  const className = profile?.class;
  const activeName = profile?.active_spec_name;
  if (className && activeName) {
    return ACTIVE_SPEC_BY_CLASS[className]?.[activeName] || null;
  }
  return null;
}

function resolveSpecIdByNames(className, specName) {
  const cls = String(className || '').trim();
  const spec = String(specName || '').trim();
  if (!cls || !spec) return null;
  const specId = ACTIVE_SPEC_BY_CLASS[cls]?.[spec];
  return Number.isFinite(specId) && specId > 0 ? specId : null;
}

const CLASS_DISPLAY_ORDER = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13];
const ROLE_DISPLAY_ORDER = { tank: 0, healer: 1, dps: 2 };

const SPEC_FILTER_ROLES = [
  { id: 'tank', label: 'TANK' },
  { id: 'healer', label: 'HEAL' },
  { id: 'mdps', label: 'MDPS' },
  { id: 'rdps', label: 'RDPS' }
];

/** Pinned spec order per LFG role filter (guez.io leaderboard focus). */
const SPEC_FILTER_ROLE_PIN_ORDER = {
  tank: [104],           // Druid Guardian
  healer: [269],         // Monk Mistweaver
  mdps: [252],           // DK Unholy
  rdps: [1480, 1473]     // DH Devourer, Evoker Augmentation
};

function specFilterPinRank(filterRole, specId) {
  const order = SPEC_FILTER_ROLE_PIN_ORDER[filterRole];
  if (!order?.length) return Number.MAX_SAFE_INTEGER;
  const idx = order.indexOf(specId);
  return idx === -1 ? order.length : idx;
}

function resolveSpecFilterRole(specId) {
  const meta = SPEC_META[specId];
  if (!meta) return null;
  if (meta.role === 'tank') return 'tank';
  if (meta.role === 'healer') return 'healer';
  if (meta.role === 'dps') return meta.dpsRange === 'melee' ? 'mdps' : 'rdps';
  return null;
}

const FILTER_ROLE_DISPLAY_ORDER = { tank: 0, healer: 1, mdps: 2, rdps: 3 };

function compareSpecsForFilter(a, b) {
  const filterRoleA = FILTER_ROLE_DISPLAY_ORDER[a.filterRole] ?? 9;
  const filterRoleB = FILTER_ROLE_DISPLAY_ORDER[b.filterRole] ?? 9;
  if (filterRoleA !== filterRoleB) return filterRoleA - filterRoleB;

  const pinA = specFilterPinRank(a.filterRole, a.specId);
  const pinB = specFilterPinRank(b.filterRole, b.specId);
  if (pinA !== pinB) return pinA - pinB;

  const classA = CLASS_DISPLAY_ORDER.indexOf(a.classId);
  const classB = CLASS_DISPLAY_ORDER.indexOf(b.classId);
  if (classA !== classB) return classA - classB;
  const roleA = ROLE_DISPLAY_ORDER[a.role] ?? 2;
  const roleB = ROLE_DISPLAY_ORDER[b.role] ?? 2;
  if (roleA !== roleB) return roleA - roleB;
  return a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });
}

function listSpecsForFilter() {
  return Object.entries(SPEC_META)
    .map(([specId, meta]) => ({
      specId: Number(specId),
      filterRole: resolveSpecFilterRole(Number(specId)),
      ...meta
    }))
    .sort(compareSpecsForFilter);
}

function listSpecsForFilterRole(filterRole) {
  return listSpecsForFilter().filter((spec) => spec.filterRole === filterRole);
}

module.exports = {
  WOW_SPEC_SCORE_KEY,
  CLASS_COLORS,
  CLASS_NAMES,
  SPEC_META,
  SPEC_FILTER_ROLES,
  specScoreFromSeason,
  classIdFromProfile,
  resolvePrimarySpecId,
  resolveMainSpec,
  formatSpec,
  resolveActiveSpecId,
  resolveSpecIdByNames,
  resolveSpecFilterRole,
  listSpecsForFilter,
  listSpecsForFilterRole
};