/**
 * Editorial category tags for Wowhead news.
 * RSS only exposes Live/PTR — we derive topic tags from title/slug
 * (and optionally summary/body when the rule uses the article arg).
 */

/** @typedef {{ id: string, en: string, fr: string, test: (title: string, slug: string, article?: object) => boolean }} TagRule */

/**
 * Force-tag article IDs for short editorial campaigns (e.g. BlizzCon wave
 * pieces that never say “BlizzCon” in title/summary/body).
 * Keys are Wowhead news ids; values are tag ids from TAG_RULES.
 * @type {Record<string, string[]>}
 */
const MANUAL_ARTICLE_TAGS = {
  // BlizzCon 2026 What’s Next (12–13 Sep) — announced same day, no BlizzCon string
  '382849': ['blizzcon'], // Transmog restrictions 12.2.5
  '382848': ['blizzcon'], // Remix: Wrath of the Lich King
  '382844': ['blizzcon'], // Final raid: The Worldcore
  '382831': ['blizzcon'] // Season 3 Mythic+ dungeon rotation
};

/** @type {TagRule[]} priority order (first matches win, max shown later) */
const TAG_RULES = [
  {
    id: 'blizzcon',
    en: 'BlizzCon',
    fr: 'BlizzCon',
    test: (t, s, article) => {
      if (/blizzcon/i.test(t) || /blizzcon/i.test(s)) return true;
      const sum = `${article?.summaryEn || ''} ${article?.summaryFr || ''}`;
      if (/blizzcon/i.test(sum)) return true;
      const body = `${article?.bodyHtmlEn || ''} ${article?.bodyHtmlFr || ''}`;
      // Body: year-stamped / event phrasing only — skip asides like “until BlizzCon?”
      if (
        /blizzcon[\s_-]*20\d{2}/i.test(body)
        || /during\s+(?:the\s+)?blizzcon/i.test(body)
        || /(?:announced|revealed|debuted|shown|unveiled)\s+at\s+blizzcon/i.test(body)
        || /(?:annonc[ée]|d[eé]voil[ée]|pr[eé]sent[ée])\s+[àa]\s+la\s+blizzcon/i.test(body)
        || /opening\s+ceremony\s+liveblog/i.test(body)
      ) {
        return true;
      }
      // Panel coverage often links “Midnight: What's Next Liveblog” without saying BlizzCon
      const panel = `${t}\n${s}\n${sum}\n${body}`;
      return /what.?s\s+next\s+liveblog/i.test(panel) || /midnight:\s*what.?s\s+next/i.test(panel);
    }
  },
  {
    id: 'hotfixes',
    en: 'Hotfixes',
    fr: 'Hotfixes',
    test: (t, s) => /hotfix/i.test(t) || /hotfix/i.test(s)
  },
  {
    id: 'class-tuning',
    en: 'Class tuning',
    fr: 'Équilibrage de classe',
    test: (t, s) =>
      /class\s+tun|\btuning\b.{0,40}\bclass|class\s+(buffs?|nerfs?)|équilibrage(?:\s+de)?\s+(?:classe|class)|ajustements?\s+de\s+classes?/i.test(t)
      || /class-tun|class-buff|class-nerf/i.test(s)
  },
  {
    id: 'sims',
    en: 'SIMS',
    fr: 'SIMS',
    test: (t, s) =>
      /\bsims?\b|simulation(?:s|craft)?|\braidbots\b|\bbloodmallet\b|\bwowsims?\b|\bsimc\b/i.test(t)
      || /\bsims?\b|simulation|raidbots|bloodmallet|wowsims?|\bsimc\b/i.test(s)
  },
  {
    id: 'interview',
    en: 'Interview',
    fr: 'Interview',
    test: (t, s) => /interview/i.test(t) || /interview/i.test(s)
  },
  {
    id: 'datamining',
    en: 'Datamining',
    fr: 'Datamining',
    test: (t, s) => /datamin/i.test(t) || /datamin/i.test(s)
  },
  {
    id: 'developer-notes',
    en: 'Dev notes',
    fr: 'Notes dev',
    test: (t, s) =>
      /developer.?notes?|notes?\s+des?\s+d[eé]veloppeurs?|blue\s*post|notes?\s+de\s+d[eé]veloppement/i.test(t)
      || /developer.?notes?|blue-?post|dev-notes?/i.test(s)
  },
  {
    id: 'weekly',
    en: 'Weekly',
    fr: 'Hebdo',
    test: (t, s) =>
      /weekly\s+reset|turbulent\s+timeways|timewalking|voies\s+tumultueuses|marcheurs?\s+du\s+temps/i.test(t)
      || /weekly|timeways|timewalking/i.test(s)
  },
  {
    id: 'mythic-plus',
    en: 'Mythic+',
    fr: 'Mythique +',
    test: (t, s) =>
      /mythic\s*\+|mythique\s*\+|m\+|great\s+vault|grand\s+coffre/i.test(t)
      || /mythic-plus|mythic\+|great-vault/i.test(s)
  },
  {
    id: 'raid',
    en: 'Raid',
    fr: 'Raid',
    test: (t, s) =>
      /\braid\b|mythic\s+raid|lair|antre|world\s+first|story\s+mode|venomous\s+abyss|sporefall/i.test(t)
      || /\braid\b|lair|world-first|story-mode/i.test(s)
  },
  {
    id: 'delves',
    en: 'Delves',
    fr: 'Delves',
    test: (t, s) => /\bdelve/i.test(t) || /\bnemesis\b/i.test(t) || /delve|nemesis/i.test(s)
  },
  {
    id: 'housing',
    en: 'Housing',
    fr: 'Logement',
    test: (t, s) =>
      /housing|logement|blueprint|layout|d[eé]cor/i.test(t)
      || /housing|blueprint|layout/i.test(s)
  },
  {
    id: 'music',
    en: 'Music',
    fr: 'Musique',
    test: (t, s) =>
      /soundtrack|music|bande[- ]?son|musique/i.test(t)
      || /soundtrack|music/i.test(s)
  },
  {
    id: 'class-review',
    en: 'Class review',
    fr: 'Analyse de spé',
    test: (t, s) => {
      // Avoid matching "preview" (contains "review")
      const titleOk = /(?:^|[^a-z])review(?:[^a-z]|$)|analyse\s+de\s+la\s+(spé|spécialisation|spec)|class\s+guide|guide\s+de\s+(spé|classe)|spec\s+review|class\s+review/i.test(t)
        && !/\bpreview\b/i.test(t);
      const slugOk = /(?:^|-)review(?:-|$)|class-guide|spec-review/i.test(s)
        && !/preview/i.test(s);
      // Spec-focused reviews often name a class + "review" or FR "analyse"
      const frSpec = /analyse\s+de\s+la\s+(spé|spécialisation)|grands?\s+changements?\s+pour\s+le\s+/i.test(t);
      return (titleOk || slugOk || frSpec) && !/\bpreview\b/i.test(t);
    }
  },
  {
    id: 'pvp',
    en: 'PvP',
    fr: 'JcJ',
    test: (t, s) => /\bpvp\b|jcj|\barena\b|rated\s+bg/i.test(t) || /\bpvp\b|arena/i.test(s)
  },
  {
    id: 'blizzard',
    en: 'Blizzard',
    fr: 'Blizzard',
    test: (t, s) =>
      /blizzard\s+confirm|ion\s+hazzikostas|game\s+informer|gm\s+tool|outils?\s+gm/i.test(t)
      || /blizzard|hazzikostas|game-informer/i.test(s)
  },
  {
    id: 'patch',
    en: 'Patch',
    fr: 'Patch',
    test: (t, s) =>
      /patch\s*\d|release\s+candidate|ptr\s+build|build\s+chiffr|hotfixes?\s+for|launches?\s+on/i.test(t)
      || /patch-|release-candidate|ptr-build/i.test(s)
  },
  {
    id: 'event',
    en: 'Event',
    fr: 'Événement',
    test: (t, s) =>
      /\bevent\b|[ée]v[ée]nement|crossover|community\s+fresh/i.test(t)
      || /event|crossover/i.test(s)
  },
  {
    id: 'updated',
    en: 'Updated',
    fr: 'Mis à jour',
    test: (t) => /^\[?\s*(updated|mis\s+[àa]\s+jour)\s*\]?/i.test(t.trim())
  }
];

const MAX_TAGS = 3;

/**
 * @param {object} article
 * @returns {{ id: string, en: string, fr: string }[]}
 */
function tagMetaById(id) {
  const rule = TAG_RULES.find((r) => r.id === id);
  if (rule) return { id: rule.id, en: rule.en, fr: rule.fr };
  return { id, en: id, fr: id };
}

function applyManualArticleTags(article, found, seen, max) {
  const ids = MANUAL_ARTICLE_TAGS[String(article?.id || '')] || [];
  for (const tagId of ids) {
    if (seen.has(tagId)) continue;
    seen.add(tagId);
    found.push(tagMetaById(tagId));
    if (max != null && found.length >= max) break;
  }
}

function deriveNewsTags(article) {
  if (!article) return [];
  const title = `${article.titleEn || ''} ${article.titleFr || ''}`;
  const slug = String(article.slug || '');
  const found = [];
  const seen = new Set();

  applyManualArticleTags(article, found, seen, MAX_TAGS);

  for (const rule of TAG_RULES) {
    if (found.length >= MAX_TAGS) break;
    if (seen.has(rule.id)) continue;
    try {
      if (rule.test(title, slug, article)) {
        seen.add(rule.id);
        found.push({ id: rule.id, en: rule.en, fr: rule.fr });
      }
    } catch {
      /* ignore bad rule */
    }
  }

  // Extra RSS categories beyond Live/PTR (future-proof if Wowhead adds more)
  const extras = (article.categories || [])
    .map((c) => String(c || '').trim())
    .filter((c) => c && !/^(live|ptr|classic|seasonal)$/i.test(c));
  for (const c of extras) {
    if (found.length >= MAX_TAGS) break;
    const id = `rss-${c.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
    if (seen.has(id)) continue;
    seen.add(id);
    found.push({ id, en: c, fr: c });
  }

  return found;
}

/** All matching tags (no display cap) — used for filters. */
function deriveAllNewsTags(article) {
  if (!article) return [];
  const title = `${article.titleEn || ''} ${article.titleFr || ''}`;
  const slug = String(article.slug || '');
  const found = [];
  const seen = new Set();

  applyManualArticleTags(article, found, seen, null);

  for (const rule of TAG_RULES) {
    if (seen.has(rule.id)) continue;
    try {
      if (rule.test(title, slug, article)) {
        seen.add(rule.id);
        found.push({ id: rule.id, en: rule.en, fr: rule.fr });
      }
    } catch {
      /* ignore */
    }
  }

  const extras = (article.categories || [])
    .map((c) => String(c || '').trim())
    .filter((c) => c && !/^(live|ptr|classic|seasonal)$/i.test(c));
  for (const c of extras) {
    const id = `rss-${c.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
    if (seen.has(id)) continue;
    seen.add(id);
    found.push({ id, en: c, fr: c });
  }

  return found;
}

function articleMatchesTag(article, tagId) {
  const id = String(tagId || '').trim();
  if (!id) return true;
  return deriveAllNewsTags(article).some((t) => t.id === id);
}

/**
 * Rare tags stay on articles and on ?tag= (orphan chip).
 * They are omitted from the one-line filter bar.
 */
const FILTER_BAR_OMIT = new Set([
  'music',
  'event',
  'updated',
  'housing',
  'pvp',
  'delves',
  'developer-notes',
  'class-tuning',
  'sims',
  'datamining',
  'class-review'
]);

/**
 * Facets for filter bar: tags present in the given article list, with counts.
 * Order follows TAG_RULES priority, then any rss-* extras by count.
 * @param {object[]} articles
 * @returns {{ id: string, en: string, fr: string, count: number }[]}
 */
function collectNewsTagFacets(articles) {
  const counts = new Map();
  const meta = new Map();
  for (const a of articles || []) {
    for (const t of deriveAllNewsTags(a)) {
      counts.set(t.id, (counts.get(t.id) || 0) + 1);
      if (!meta.has(t.id)) meta.set(t.id, { id: t.id, en: t.en, fr: t.fr });
    }
  }
  const ordered = [];
  for (const rule of TAG_RULES) {
    const n = counts.get(rule.id) || 0;
    counts.delete(rule.id);
    if (n > 0 && !FILTER_BAR_OMIT.has(rule.id)) {
      ordered.push({ id: rule.id, en: rule.en, fr: rule.fr, count: n });
    }
  }
  // leftover rss-* only. Known rules already left the map, including omitted ones.
  const rest = [...counts.entries()]
    .filter(([id]) => !FILTER_BAR_OMIT.has(id))
    .map(([id, count]) => ({ ...(meta.get(id) || { id, en: id, fr: id }), count }))
    .sort((a, b) => b.count - a.count || a.id.localeCompare(b.id));
  return [...ordered, ...rest];
}

function isKnownNewsTagId(tagId) {
  const id = String(tagId || '').trim();
  if (!id) return false;
  if (TAG_RULES.some((r) => r.id === id)) return true;
  return /^rss-[a-z0-9-]+$/i.test(id);
}

module.exports = {
  TAG_RULES,
  MANUAL_ARTICLE_TAGS,
  MAX_TAGS,
  deriveNewsTags,
  deriveAllNewsTags,
  articleMatchesTag,
  collectNewsTagFacets,
  isKnownNewsTagId
};
