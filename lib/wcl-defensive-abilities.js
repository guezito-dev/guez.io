const { resolveActiveSpecId, formatSpec, CLASS_NAMES, SPEC_META } = require('./spec-meta');

const WOW_ICON = (file) => `https://wow.zamimg.com/images/wow/icons/large/${file}.jpg`;

function escRx(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function ability(name, icon, durationMs, aliases = []) {
  const patterns = [name, ...aliases].map((label) => new RegExp(`^${escRx(label)}$`, 'i'));
  return { name, patterns, durationMs, icon: WOW_ICON(icon) };
}

const DH_BLUR = ability('Blur', 'ability_demonhunter_blur', 10000);
const DH_DARKNESS = ability('Darkness', 'ability_demonhunter_darkness', 8000);

const DK_COMMON = [
  ability('Anti-Magic Shell', 'spell_shadow_antimagicshell', 5000),
  ability('Icebound Fortitude', 'spell_deathknight_iceboundfortitude', 8000),
  ability('Anti-Magic Zone', 'spell_deathknight_antimagiczone', 10000),
  ability('Lichborne', 'spell_shadow_raisedead', 15000)
];

const DRUID_BARKSKIN = ability('Barkskin', 'spell_nature_stoneclawtotem', 12000);

const HUNTER_DEFS = [
  ability('Aspect of the Turtle', 'ability_hunter_pet_turtle', 8000),
  ability('Survival of the Fittest', 'spell_nature_spiritarmor', 6000)
];

const MAGE_CORE = [
  ability('Ice Cold', 'spell_fire_bluefire', 10000, ['Ice Block']),
  ability('Alter Time', 'spell_mage_altertime', 10000)
];

const MAGE_MIRROR_IMAGE = ability(
  'Mirror Image',
  'spell_magic_lesserinvisibilty',
  15000,
  ['Mirror Images', 'Images miroir']
);
const MAGE_PRISMATIC_BARRIER = ability('Prismatic Barrier', 'spell_magearmor', 6000);
const MAGE_BLAZING_BARRIER = ability('Blazing Barrier', 'ability_mage_moltenarmor', 6000);
const MAGE_ICE_BARRIER = ability('Ice Barrier', 'spell_ice_lament', 6000);

const MONK_FORTIFYING = ability('Fortifying Brew', 'ability_monk_fortifyingale_new', 15000);
const MONK_DIFFUSE = ability('Diffuse Magic', 'spell_monk_diffusemagic', 6000);

const PALADIN_DIVINE_SHIELD = ability('Divine Shield', 'spell_holy_divineshield', 8000);
const PALADIN_DIVINE_PROTECTION = ability('Divine Protection', 'spell_holy_divineprotection', 8000);
const PALADIN_PERSONAL = [PALADIN_DIVINE_SHIELD, PALADIN_DIVINE_PROTECTION];

const PRIEST_FADE = ability('Fade', 'spell_magic_lesserinvisibilty', 10000);

const ROGUE_DEFS = [
  ability('Cloak of Shadows', 'spell_shadow_nethercloak', 5000),
  ability('Evasion', 'spell_shadow_shadowward', 10000),
  ability('Feint', 'ability_rogue_feint', 6000)
];

const SHAMAN_ASTRAL = ability('Astral Shift', 'ability_shaman_astralshift', 8000);

const WARLOCK_DEFS = [
  ability('Unending Resolve', 'spell_shadow_demonictactics', 8000),
  ability('Dark Pact', 'spell_shadow_deathpact', 20000)
];

const WARRIOR_SHARED = [
  ability('Rallying Cry', 'ability_warrior_rallyingcry', 10000),
  ability('Spell Reflection', 'ability_warrior_shieldreflection', 5000)
];

const WARRIOR_ARMS = [
  ability('Die by the Sword', 'ability_warrior_challange', 8000),
  // Defensive Stance (WCL 386208) : posture, compteur de casts sans uptime (durée 0).
  ability('Defensive Stance', 'ability_warrior_defensivestance', 0),
  ...WARRIOR_SHARED
];

const WARRIOR_FURY = [
  ability('Enraged Regeneration', 'ability_warrior_focusedrage', 8000),
  // Defensive Stance (WCL 386208) : posture, compteur de casts sans uptime (durée 0).
  ability('Defensive Stance', 'ability_warrior_defensivestance', 0),
  ...WARRIOR_SHARED
];

const EVOKER_RENEWING_BLAZE = ability('Renewing Blaze', 'ability_evoker_masterylifebinder_red', 9000);
const EVOKER_OBSIDIAN_SCALES = ability('Obsidian Scales', 'inv_artifact_dragonscales', 12000);
const EVOKER_ZEPHYR = ability('Zephyr', 'ability_evoker_hoverblack', 8000);

const DEFENSIVE_ABILITIES_BY_CLASS_SPEC = {
  'Death Knight|Blood': [
    ...DK_COMMON,
    ability('Vampiric Blood', 'spell_shadow_lifedrain', 15000)
  ],
  'Death Knight|Frost': [...DK_COMMON],
  'Death Knight|Unholy': [...DK_COMMON],

  'Demon Hunter|Havoc': [DH_BLUR],
  'Demon Hunter|Devourer': [DH_BLUR, DH_DARKNESS],
  'Demon Hunter|Vengeance': [
    DH_BLUR,
    ability('Fel Devastation', 'ability_demonhunter_feldevastation', 2000),
    ability('Demon Spikes', 'ability_demonhunter_demonspikes', 8000),
    ability('Metamorphosis', 'ability_demonhunter_metamorphasistank', 15000)
  ],

  'Druid|Balance': [DRUID_BARKSKIN],
  'Druid|Feral': [
    DRUID_BARKSKIN,
    ability('Survival Instincts', 'ability_druid_tigersroar', 12000)
  ],
  'Druid|Guardian': [
    DRUID_BARKSKIN,
    ability('Survival Instincts', 'ability_druid_tigersroar', 12000),
    ability('Frenzied Regeneration', 'ability_bullrush', 8000),
    ability('Ironfur', 'ability_druid_ironfur', 7000)
  ],
  'Druid|Restoration': [
    DRUID_BARKSKIN,
    ability('Ironbark', 'spell_druid_ironbark', 12000)
  ],

  'Evoker|Augmentation': [EVOKER_OBSIDIAN_SCALES, EVOKER_ZEPHYR],
  'Evoker|Devastation': [EVOKER_OBSIDIAN_SCALES, EVOKER_ZEPHYR],
  'Evoker|Preservation': [
    EVOKER_ZEPHYR,
    ability('Rewind', 'ability_evoker_rewind', 4000),
    ability('Time Dilation', 'ability_evoker_timedilation', 6000)
  ],

  'Hunter|Beast Mastery': [...HUNTER_DEFS],
  'Hunter|Marksmanship': [...HUNTER_DEFS],
  'Hunter|Survival': [...HUNTER_DEFS],

  'Mage|Arcane': [...MAGE_CORE, MAGE_PRISMATIC_BARRIER, MAGE_MIRROR_IMAGE],
  'Mage|Fire': [...MAGE_CORE, MAGE_BLAZING_BARRIER],
  'Mage|Frost': [...MAGE_CORE, MAGE_ICE_BARRIER],

  'Monk|Brewmaster': [
    MONK_FORTIFYING,
    ability('Celestial Infusion', 'ability_monk_tigereyebrandy', 16000, ['Celestial Brew'])
  ],
  'Monk|Mistweaver': [
    MONK_FORTIFYING,
    ability('Life Cocoon', 'ability_monk_chicocoon', 12000)
  ],
  'Monk|Windwalker': [
    MONK_FORTIFYING,
    MONK_DIFFUSE,
    ability('Touch of Karma', 'ability_monk_touchofkarma', 10000)
  ],

  'Paladin|Holy': [
    ...PALADIN_PERSONAL,
    ability('Aura Mastery', 'spell_holy_auramastery', 8000),
    ability('Blessing of Sacrifice', 'spell_holy_sealofsacrifice', 12000),
    ability('Blessing of Protection', 'spell_holy_sealofprotection', 10000)
  ],
  'Paladin|Protection': [
    PALADIN_DIVINE_SHIELD,
    ability('Ardent Defender', 'spell_holy_ardentdefender', 8000),
    ability('Guardian of Ancient Kings', 'spell_holy_heroism', 12000),
    ability('Sentinel', 'spell_holy_holynova', 12000)
  ],
  'Paladin|Retribution': [...PALADIN_PERSONAL],

  'Priest|Discipline': [
    ability('Pain Suppression', 'spell_holy_painsupression', 10000),
    PRIEST_FADE
  ],
  'Priest|Holy': [
    PRIEST_FADE,
    ability('Guardian Spirit', 'spell_holy_guardianspirit', 10000),
    ability('Apotheosis', 'ability_priest_ascension', 20000)
  ],
  'Priest|Shadow': [
    PRIEST_FADE,
    ability('Dispersion', 'spell_shadow_dispersion', 6000),
    ability('Vampiric Embrace', 'spell_shadow_unsummonbuilding', 15000)
  ],

  'Rogue|Assassination': [...ROGUE_DEFS],
  'Rogue|Outlaw': [...ROGUE_DEFS],
  'Rogue|Subtlety': [...ROGUE_DEFS],

  'Shaman|Elemental': [SHAMAN_ASTRAL],
  'Shaman|Enhancement': [SHAMAN_ASTRAL],
  'Shaman|Restoration': [
    SHAMAN_ASTRAL,
    ability('Spirit Link Totem', 'spell_shaman_spiritlink', 6000)
  ],

  'Warlock|Affliction': [...WARLOCK_DEFS],
  'Warlock|Demonology': [...WARLOCK_DEFS],
  'Warlock|Destruction': [...WARLOCK_DEFS],

  'Warrior|Arms': [...WARRIOR_ARMS],
  'Warrior|Fury': [...WARRIOR_FURY],
  'Warrior|Protection': [
    ...WARRIOR_SHARED,
    ability('Shield Wall', 'ability_warrior_shieldwall', 12000),
    ability('Last Stand', 'spell_holy_ashestoashes', 15000),
    ability('Ignore Pain', 'ability_warrior_renewedvigor', 12000)
  ]
};

const CLASS_NAME_ALIASES = {
  warrior: 'Warrior',
  paladin: 'Paladin',
  hunter: 'Hunter',
  rogue: 'Rogue',
  priest: 'Priest',
  deathknight: 'Death Knight',
  'death knight': 'Death Knight',
  shaman: 'Shaman',
  mage: 'Mage',
  warlock: 'Warlock',
  monk: 'Monk',
  druid: 'Druid',
  demonhunter: 'Demon Hunter',
  'demon hunter': 'Demon Hunter',
  evoker: 'Evoker'
};

const UNIQUE_SPEC_TO_CLASS = (() => {
  const counts = new Map();
  for (const meta of Object.values(SPEC_META)) {
    const key = String(meta.name || '').trim().toLowerCase();
    if (!key) continue;
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  const out = {};
  for (const meta of Object.values(SPEC_META)) {
    const spec = String(meta.name || '').trim();
    const key = spec.toLowerCase();
    if (!spec || counts.get(key) !== 1) continue;
    const className = CLASS_NAMES[meta.classId];
    if (className) out[key] = className;
  }
  return out;
})();

function normalizeClassName(className = '') {
  const raw = String(className || '').trim();
  if (!raw) return '';
  const alias = CLASS_NAME_ALIASES[raw.toLowerCase()];
  if (alias) return alias;
  for (const classId of Object.keys(CLASS_NAMES)) {
    const canonical = CLASS_NAMES[classId];
    if (canonical.toLowerCase() === raw.toLowerCase()) return canonical;
  }
  return raw;
}

function normalizeSpecName(specName = '') {
  return String(specName || '').trim();
}

function normalizeDefensiveClassSpec(specName = '', className = '') {
  let spec = normalizeSpecName(specName);
  let cls = normalizeClassName(className);
  if (!cls && spec) {
    cls = UNIQUE_SPEC_TO_CLASS[spec.toLowerCase()] || '';
  }
  return { className: cls, specName: spec };
}

function resolveDefensiveClassSpecFromProfile(profile) {
  const specId = resolveActiveSpecId(profile);
  if (specId) {
    const meta = formatSpec(specId);
    return normalizeDefensiveClassSpec(meta.specName, meta.className);
  }
  return normalizeDefensiveClassSpec(
    profile?.active_spec_name || profile?.spec || '',
    profile?.class || ''
  );
}

function defensiveConfigKey(className, specName) {
  const { className: cls, specName: spec } = normalizeDefensiveClassSpec(specName, className);
  if (cls && spec) return `${cls}|${spec}`;
  return '';
}

function defensiveConfigForSpec(specName, className = '') {
  const { className: cls, specName: spec } = normalizeDefensiveClassSpec(specName, className);
  const key = cls && spec ? `${cls}|${spec}` : '';
  if (key && DEFENSIVE_ABILITIES_BY_CLASS_SPEC[key]) {
    return DEFENSIVE_ABILITIES_BY_CLASS_SPEC[key];
  }
  if (cls && spec) {
    const clsLower = cls.toLowerCase();
    const specLower = spec.toLowerCase();
    for (const [entryKey, defs] of Object.entries(DEFENSIVE_ABILITIES_BY_CLASS_SPEC)) {
      const sep = entryKey.indexOf('|');
      if (sep < 0) continue;
      const entryClass = entryKey.slice(0, sep).trim().toLowerCase();
      const entrySpec = entryKey.slice(sep + 1).trim().toLowerCase();
      if (entryClass === clsLower && entrySpec === specLower) return defs;
    }
  }
  return [];
}

function allowedDefensiveNames(specName, className = '') {
  return new Set(defensiveConfigForSpec(specName, className).map((def) => def.name));
}

function filterDefCastsForSpec(defCasts, specName, className = '') {
  const allowed = allowedDefensiveNames(specName, className);
  if (!allowed.size) return [];
  return (defCasts || []).filter((cast) => cast?.name && allowed.has(cast.name));
}

function allDefensiveAbilities() {
  const seen = new Map();
  for (const defs of Object.values(DEFENSIVE_ABILITIES_BY_CLASS_SPEC)) {
    for (const def of defs) {
      if (!seen.has(def.name)) seen.set(def.name, def);
    }
  }
  return [...seen.values()];
}

function defTooltipSlotData(defCasts, specName, className = '') {
  const defs = defensiveConfigForSpec(specName, className);
  if (!defs.length) return null;
  const filteredCasts = filterDefCastsForSpec(defCasts, specName, className);
  const countByName = new Map();
  const iconByName = new Map();
  for (const cast of filteredCasts) {
    if (!cast?.name) continue;
    countByName.set(cast.name, Number(cast.count) || 0);
    if (cast.icon) iconByName.set(cast.name, cast.icon);
  }
  return defs.map((def) => ({
    name: def.name,
    icon: def.icon || iconByName.get(def.name) || null,
    count: countByName.get(def.name) ?? 0
  }));
}

function defTooltipSlotsForSpec(specName, className = '') {
  return (defensiveConfigForSpec(specName, className) || []).map((def) => ({
    name: def.name,
    icon: def.icon || null
  }));
}

/** Bump when per-spec defensive lists change — invalidates fight-insights cache keys. */
const DEFENSIVE_CONFIG_VERSION = 15;

/** Specs whose list changed at this version: do not reuse older insight cache (new abilities would stay at 0). */
const SPEC_DEFENSIVE_MIN_CACHE_VERSION = {
  'Paladin|Holy': 15,
  'Mage|Arcane': 13,
  'Warrior|Arms': 14,
  'Warrior|Fury': 14
};

function minInsightsCacheVersion(specName, className = '') {
  const key = defensiveConfigKey(className, specName);
  const specMin = key ? SPEC_DEFENSIVE_MIN_CACHE_VERSION[key] : 0;
  const floor = Math.max(1, DEFENSIVE_CONFIG_VERSION - 5);
  return specMin ? Math.max(floor, specMin) : floor;
}

module.exports = {
  DEFENSIVE_CONFIG_VERSION,
  DEFENSIVE_ABILITIES_BY_CLASS_SPEC,
  minInsightsCacheVersion,
  defensiveConfigKey,
  defensiveConfigForSpec,
  normalizeDefensiveClassSpec,
  resolveDefensiveClassSpecFromProfile,
  allowedDefensiveNames,
  filterDefCastsForSpec,
  allDefensiveAbilities,
  defTooltipSlotData,
  defTooltipSlotsForSpec
};