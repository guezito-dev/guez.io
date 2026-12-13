/**
 * Curated third-party WoW tools. Shown on /links (guezio-only for now).
 * Keep names/descriptions in i18n (`links.{id}.name` / `links.{id}.desc`).
 */
const TAG_LABELS = {
  news: 'News',
  mplus: 'M+',
  raid: 'Raid',
  sims: 'Sims',
  guides: 'Guides',
  addons: 'Addons',
  logs: 'Logs',
  dps: 'DPS',
  heal: 'Heal',
  tank: 'Tank'
};

const TAG_ORDER = Object.keys(TAG_LABELS);

const USEFUL_LINKS = [
  {
    id: 'rio-world',
    name: 'Raider.io',
    url: 'https://raider.io/mythic-plus-rankings/season-mn-2/all/world/leaderboards',
    host: 'raider.io',
    icon: '/assets/useful-links/raider.io.png',
    category: 'rankings',
    tags: ['mplus'],
    desc: 'World Mythic+ leaderboards for Midnight Season 2, all specs, all regions.'
  },
  {
    id: 'wowhead-news',
    name: 'Wowhead',
    url: 'https://www.wowhead.com/news',
    host: 'wowhead.com',
    icon: '/assets/useful-links/wowhead.com.png',
    category: 'news',
    tags: ['news'],
    desc: 'A well known WoW news site for patches, hotfixes, class changes and datamining. Not an official Blizzard site.'
  },
  {
    id: 'wcl-mplus',
    name: 'Warcraft Logs',
    url: 'https://www.warcraftlogs.com/zone/rankings/55',
    host: 'warcraftlogs.com',
    icon: '/assets/useful-links/warcraftlogs.com.png',
    category: 'rankings',
    tags: ['mplus', 'logs'],
    desc: 'Damage and healing rankings for Mythic+ Season 2.'
  },
  {
    id: 'wcl-raid',
    name: 'Warcraft Logs',
    url: 'https://www.warcraftlogs.com/zone/rankings/53',
    host: 'warcraftlogs.com',
    icon: '/assets/useful-links/warcraftlogs.com.png',
    category: 'rankings',
    tags: ['raid', 'logs'],
    desc: 'Rankings for The Venomous Abyss raid.'
  },
  {
    id: 'murlok',
    name: 'Murlok',
    url: 'https://murlok.io/',
    host: 'murlok.io',
    icon: '/assets/useful-links/murlok.io.png',
    category: 'sims',
    tags: ['mplus'],
    desc: 'Live talent, stat and gear breakdowns pulled from current logs.'
  },
  {
    id: 'wago',
    name: 'Wago',
    url: 'https://wago.io/',
    host: 'wago.io',
    icon: '/assets/useful-links/wago.io.png',
    category: 'addons',
    tags: ['addons'],
    desc: 'EllesmereUI profiles, plus many other profiles for other addons.'
  },
  {
    id: 'bloodmallet',
    name: 'Bloodmallet',
    url: 'https://bloodmallet.com/',
    host: 'bloodmallet.com',
    icon: '/assets/useful-links/bloodmallet.com.png',
    category: 'sims',
    tags: ['sims', 'dps', 'tank'],
    desc: 'Trinket sims for DPS and tank specs.'
  },
  {
    id: 'qe-live',
    name: 'QE Live',
    url: 'https://questionablyepic.com/live/',
    host: 'questionablyepic.com',
    icon: '/assets/useful-links/questionablyepic.com.png',
    category: 'sims',
    tags: ['sims', 'heal'],
    desc: 'Trinket sims for healers only.'
  },
  {
    id: 'maxroll',
    name: 'Maxroll',
    url: 'https://maxroll.gg/wow/class-guides?metas=mythic-plus',
    host: 'maxroll.gg',
    icon: '/assets/useful-links/maxroll.gg.png',
    category: 'guides',
    tags: ['guides', 'mplus'],
    desc: 'Mythic+ class guides and current meta builds.'
  },
  {
    id: 'keystone-guru',
    name: 'Keystone.guru',
    url: 'https://keystone.guru/routes/expansion/midnight/season/2',
    host: 'keystone.guru',
    icon: '/assets/useful-links/keystone.guru.png',
    category: 'guides',
    tags: ['mplus', 'guides'],
    desc: 'Mythic+ dungeon routes for Midnight Season 2.'
  },
  {
    id: 'icy-veins',
    name: 'Icy Veins',
    url: 'https://www.icy-veins.com/wow/',
    host: 'icy-veins.com',
    icon: '/assets/useful-links/icy-veins.com.png',
    category: 'guides',
    tags: ['guides'],
    desc: 'Class, dungeon and raid guides with rotation and talent pages.'
  },
  {
    id: 'mythictrap',
    name: 'MythicTrap',
    url: 'https://www.mythictrap.com/fr/venomous-abyss/nymrissa-wavecaller/heroic/dps',
    host: 'mythictrap.com',
    icon: '/assets/useful-links/mythictrap.com.png',
    category: 'guides',
    tags: ['raid', 'guides'],
    desc: 'Raid boss strategy guides.'
  },
  {
    id: 'raidbots',
    name: 'Raidbots',
    url: 'https://www.raidbots.com/simbot',
    host: 'raidbots.com',
    icon: '/assets/useful-links/raidbots.com.png',
    category: 'sims',
    tags: ['sims'],
    desc: 'Sim your character: Top Gear, Stat Weights and Droptimizer.'
  },
  {
    id: 'not-even-close',
    name: 'Not Even Close',
    url: 'https://not-even-close.com/',
    host: 'not-even-close.com',
    icon: '/assets/useful-links/not-even-close.com.png',
    category: 'logs',
    tags: ['mplus'],
    desc: 'See which dungeon abilities can kill you, based on your in-game stats and key level.'
  },
  {
    id: 'method-ability-tracker',
    name: 'Method',
    url: 'https://www.method.gg/guides/dungeons/altar-of-fangs/ability-tracker',
    host: 'method.gg',
    icon: '/assets/useful-links/method.gg.png',
    category: 'guides',
    tags: ['mplus'],
    desc: 'Mythic+ dungeon ability tracker with timers and priorities (Altar of Fangs and more).'
  },
  {
    id: 'archon',
    name: 'Archon',
    url: 'https://www.archon.gg/wow/tier-list/dps-rankings/mythic-plus/high-keys/all-dungeons/this-week',
    host: 'archon.gg',
    icon: '/assets/useful-links/archon.gg.png',
    category: 'rankings',
    tags: ['mplus'],
    desc: 'This-week M+ DPS tier list for high keys, all dungeons.'
  },
  {
    id: 'mythicstats-dps',
    name: 'Mythicstats',
    url: 'https://mythicstats.com/dps',
    host: 'mythicstats.com',
    icon: '/assets/useful-links/mythicstats.com.png',
    category: 'rankings',
    tags: ['mplus', 'dps'],
    desc: 'Mythic+ DPS rankings by spec, from Warcraft Logs parses.'
  },
  {
    id: 'wowanalyzer',
    name: 'WoWAnalyzer',
    url: 'https://wowanalyzer.com/',
    host: 'wowanalyzer.com',
    icon: '/assets/useful-links/wowanalyzer.com.png',
    category: 'logs',
    tags: ['logs'],
    desc: 'Automated log review: cooldown usage, resources and mistakes.'
  }
];

function usedTags() {
  const seen = new Set();
  for (const link of USEFUL_LINKS) {
    for (const tag of link.tags || []) seen.add(tag);
  }
  return TAG_ORDER.filter((tag) => seen.has(tag));
}

module.exports = { USEFUL_LINKS, TAG_LABELS, TAG_ORDER, usedTags };
