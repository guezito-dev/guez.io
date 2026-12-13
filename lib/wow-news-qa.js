/**
 * News quality gate — run after enrich + after FR translate.
 * Goal: never publish a “done” article that still has the layout / table / type bugs
 * we keep rediscovering manually.
 *
 * Usage:
 *   const { auditNewsArticle, polishArticleForQa } = require('./wow-news-qa');
 *   const fixed = polishArticleForQa(article);
 *   const report = auditNewsArticle(fixed);
 *   if (!report.ok) { /* block or log *\/ }
 */

function plain(html) {
  return String(html || '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractTables(html) {
  return [...String(html || '').matchAll(/<table\b[^>]*class="[^"]*news-table[^"]*"[^>]*>([\s\S]*?)<\/table>/gi)].map(
    (m) => m[0]
  );
}

function tableMatrix(tableHtml) {
  const rows = [];
  for (const tr of String(tableHtml).matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells = [...tr[1].matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/gi)].map((c) => plain(c[1]));
    if (cells.length) rows.push(cells);
  }
  return rows;
}

function hasLegacyItemChip(html) {
  // list cards use news-item without data-item-id — only flag inline item chips
  return /<a\b[^>]*\bclass="[^"]*\bnews-item\b[^"]*"[^>]*\b(?:data-item-id|href="[^"]*wowhead\.com\/item=)/i.test(
    html
  );
}

function hasUnresolvedItemBb(html) {
  // Bare [item=123] or with attrs: [item=281429 tooltip]
  return /\[item=\d+[^\]]*\]/i.test(html);
}

function hasUnresolvedQuestBb(html) {
  // Bare [quest=96410] or with attrs — must become news-entity--quest chips
  return /\[quest=\d+[^\]]*\]/i.test(html);
}

function hasUnresolvedMountBb(html) {
  // [mount=3138] / [mount=3138 card site=ptr2] — must become news-entity--mount chips
  return /\[mount=\d+[^\]]*\]/i.test(html);
}

function hasUnresolvedBattlePetBb(html) {
  // [battle-pet=274233 card] — must become a news-pet-card row
  return /\[battle-pet=\d+[^\]]*\]/i.test(html);
}

function hasUnresolvedAnchorBb(html) {
  // [anchor="slug"] — Wowhead deep-link landmark → <a id>, never raw BB
  return /\[anchor[=\s\]]/i.test(html);
}

function hasUnresolvedStorylineBb(html) {
  // [storyline=6385] → news-entity--storyline link
  return /\[storyline=\d+[^\]]*\]/i.test(html);
}

/** Wrong FR gender for transmog (feminine: la transmog, de la transmog). */
function hasFrTransmogGender(html) {
  const t = String(html || '').replace(/<[^>]+>/g, ' ');
  return /\b(?:du|au|le|un|ce)\s+transmog\b/i.test(t);
}

/** Genre term "Rogue lite" mistranslated as class "Voleur-lite". */
function hasFrVoleurLite(html) {
  const t = String(html || '').replace(/<[^>]+>/g, ' ');
  return /\bVoleur[- ]lites?\b/i.test(t);
}

/**
 * Fully empty news-table (e.g. [item=… tooltip] stripped → <td></td><td></td>).
 * Not normal — source BB always intended content (items, screenshots, labels).
 */
function hasCompletelyEmptyTable(html) {
  for (const table of extractTables(html)) {
    const matrix = tableMatrix(table);
    if (!matrix.length) return true;
    const anyContent = matrix.some((row) =>
      row.some((cell) => String(cell || '').trim() && !/^(—|-|–)$/.test(String(cell).trim()))
    );
    if (!anyContent) return true;
  }
  return false;
}

function hasEnTableHeaders(html) {
  const headers = [...String(html).matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/gi)].map((m) => plain(m[1]));
  const bad = [
    /^Item Name$/i,
    /^Item Type$/i,
    /^Cost$/i,
    /^Recommended\s*Item\s*Level$/i,
    /^Item\s*Level\s*of\s*Drops$/i,
    /^Difficulty$/i
  ];
  return headers.some((h) => bad.some((re) => re.test(h)));
}

function hasEnItemTypeCells(html) {
  // Pure EN type labels still in FR body tables
  const enTypes =
    /^(Mount|Waist|Chest|Legs|Feet|Head|Shoulder|Shoulders|Hands|Wrist|Shield|Dagger|Gun|Staff|Stave|One-Hand Axe|Two-Hand Axe|One-Hand Mace|Two-Hand Mace)$/i;
  for (const table of extractTables(html)) {
    const matrix = tableMatrix(table);
    if (matrix.length < 2) continue;
    const headers = matrix[0].map((h) => h.toLowerCase());
    const typeIdx = headers.findIndex((h) => /type|slot|emplacement/.test(h));
    if (typeIdx < 0) continue;
    for (const row of matrix.slice(1)) {
      const cell = row[typeIdx] || '';
      if (enTypes.test(cell)) return true;
    }
  }
  return false;
}

/**
 * Cost column filled with "—" while Tender/costs exist elsewhere in the table
 * (classic trading-post shift bug).
 */
function hasBrokenCostColumn(html) {
  for (const table of extractTables(html)) {
    const matrix = tableMatrix(table);
    if (matrix.length < 2) continue;
    const headers = matrix[0].map((h) => h.toLowerCase());
    const costIdx = headers.findIndex((h) => /co[uû]t|cost|price|prix/.test(h));
    if (costIdx < 0) continue;
    const body = matrix.slice(1);
    const dashCount = body.filter((r) => /^(—|-|–|)$/.test(r[costIdx] || '')).length;
    const hasTender = body.some((r) => r.some((c) => /Trader|Tender|Gold|\d+\s*$/i.test(c)));
    const costsInOtherCols = body.some((r, i) =>
      r.some((c, j) => j !== costIdx && /\d+\s*Trader|\d+\s*Tender/i.test(c))
    );
    if (hasTender && dashCount >= Math.ceil(body.length * 0.5) && costsInOtherCols) {
      return true;
    }
    if (dashCount === body.length && body.length >= 2 && hasTender) return true;
  }
  return false;
}

/**
 * Columns that look like ilvl / mistcrest but are mostly empty while sibling cols have data.
 */
function hasEmptyRewardColumns(html) {
  for (const table of extractTables(html)) {
    const matrix = tableMatrix(table);
    if (matrix.length < 3) continue;
    const headers = matrix[0];
    const body = matrix.slice(1);
    const colCount = Math.max(...matrix.map((r) => r.length));
    if (colCount < 3) continue;

    for (let c = 0; c < colCount; c += 1) {
      const h = String(headers[c] || '').toLowerCase();
      const isRewardCol =
        /ilvl|item level|niveau d[’']objet|drop|mistcrest|crest|reco/.test(h)
        || (c >= 2 && /niveau|objet|mist|drop/.test(h));
      if (!isRewardCol && c < 2) continue;

      const values = body.map((r) => String(r[c] || '').trim());
      const empty = values.filter((v) => !v || /^(—|-|–)$/.test(v)).length;
      const nonEmptyOther = body.some((r) =>
        r.some((cell, j) => j !== c && String(cell || '').trim() && !/^(—|-|–)$/.test(cell))
      );
      // If header suggests reward data but ≥70% empty while table has other data → fail
      if (isRewardCol && values.length >= 2 && empty / values.length >= 0.7 && nonEmptyOther) {
        return { header: headers[c] || `col${c}`, empty, total: values.length };
      }
    }
  }
  return null;
}

/**
 * LLM glued a Warlock spec onto Demon Hunter
 * ("Chasseur de démons Démonologie" for EN "Demonology Warlock").
 */
function hasWarlockSpecOnDemonHunter(html) {
  const src = String(html || '');
  const plainText = src.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  if (/Chasseurs? de démons?\s+(Affliction|D[ée]monologie|Destruction|Demonology)\b/i.test(plainText)) {
    return true;
  }
  return /news-class--demon-hunter\b[^>]*>\s*Chasseurs? de d[ée]mons?\s*<\/span>\s*(?:<span\b[^>]*\bnews-class--(?:warlock|demon-hunter)\b[^>]*>\s*)?(Affliction|D[ée]monologie|Destruction|Demonology)\b/i.test(
    src
  );
}

function hasTreasureHunterMiscolor(html) {
  return /Treasure\s*<span\b[^>]*news-class--hunter/i.test(html)
    || /Treasure\s+Chasseur/i.test(html);
}

/**
 * Glue / determiner words that often sit before a legit class chip
 * ("these Guardian Druid updates", "some Hunters").
 */
const CLASS_CHIP_PREFIX_ALLOW = new Set(
  [
    'the', 'a', 'an', 'le', 'la', 'les', 'un', 'une', 'du', 'des', 'au', 'aux',
    'this', 'that', 'these', 'those', 'some', 'many', 'all', 'both', 'most',
    'your', 'their', 'our', 'its', 'his', 'her', 'my',
    'for', 'with', 'from', 'into', 'against', 'as', 'to', 'of', 'or', 'and',
    'et', 'ou',
    'ces', 'cet', 'cette', 'nos', 'vos', 'leurs', 'mon', 'ton', 'son',
    // "de" is the French "of" ("familiers de Chasseur"). "du"/"des" were already listed.
    'de',
    'pour', 'avec', 'dans', 'sur', 'vers', 'chez', 'comme', 'entre',
    // Spec immediately before class chip ("Précision Chasseur", "Survie Hunter")
    'précision', 'precision', 'marksmanship', 'survie', 'survival',
    'maîtrise', 'beast', 'mastery'
  ].map((w) => w.toLowerCase())
);

/**
 * NPC / creature names painted as Hunter class: "Sandswept Hunter", "Fel Hunter".
 * Real class refs: "the Hunter", bare "Hunter" headings, "Beast Mastery Hunter".
 * Require span content ≈ bare Hunter/Chasseur (not "Marksmanship Hunter" compound).
 */
/**
 * [dragonflight-talent-calc=class/spec/CODE tree=spec heading=false]
 * must stay an intact English slug. Glossary used to rewrite hunter/devourer/spec
 * inside the tag, then class color wrapped Chasseur and QA blocked the article.
 */
/** Raw `[symbol=wow-hero-talent-…]` left after convertHeroTalentSymbolBb. */
function hasLeftoverHeroTalentSymbol(html) {
  return /\[symbol=wow-hero-talent-[a-z0-9-]+\]/i.test(String(html || ''));
}

function hasCorruptedTalentCalcBb(html) {
  const re = /\[dragonflight-talent-calc=[^\]]*\]/gi;
  let m;
  while ((m = re.exec(String(html || '')))) {
    const tag = m[0];
    if (/[<>]/.test(tag)) return true;
    if (/tree=sp[ée]\b/i.test(tag)) return true;
    if (/[À-ÿ]/.test(tag)) return true;
    const inner = tag.slice('[dragonflight-talent-calc='.length, -1);
    const path = String(inner.split(/\s+/)[0] || '');
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*\/[a-z0-9]+(?:-[a-z0-9]+)*\/[A-Za-z0-9]+$/.test(path)) {
      return true;
    }
  }
  return false;
}

function hasNpcHunterMiscolor(html) {
  // Bare Hunter/Chasseur chip only — compound "Marksmanship Hunter" is legitimate.
  const src = String(html || '');
  const re =
    /\b([A-Za-zÀ-ÿ'’\-]{2,})\s*<span\b[^>]*\bnews-class--hunter\b[^>]*>\s*(Hunter|Chasseur)s?\s*<\/span>/gi;
  let m;
  while ((m = re.exec(src))) {
    const prefix = String(m[1] || '');
    const after = src.slice(m.index + m[0].length, m.index + m[0].length + 24);
    // Warlock pet "Felhunter" / "Chasseur corrompu"
    if (/^\s+corrompu\b/i.test(after)) return true;
    if (/^(fel|gangr[ée]?)$/i.test(prefix)) return true;
    if (CLASS_CHIP_PREFIX_ALLOW.has(prefix.toLowerCase())) continue;
    if (
      /^(Beast|Mastery|Marksmanship|Survival|Maîtrise|Précision|Survie|The|Le|La|Les|Un|Une|A|An)$/i.test(
        prefix
      )
    ) {
      continue;
    }
    return true;
  }
  return false;
}

/**
 * Boss/NPC "Corrompu Gardien" / "Corrupted Guardian" painted as bare Druid Guardian.
 * Does NOT flag legitimate "Guardian Druid" / "Druide Gardien" compound chips
 * (was false-positive: "these <span>Guardian Druid</span> updates").
 */
function hasNpcGuardianMiscolor(html) {
  // Bare Gardien/Guardian chip only — not "Guardian Druid" inside the same span.
  const re =
    /\b([A-Za-zÀ-ÿ'’\-]{2,})\s*<span\b[^>]*\bnews-class--druid\b[^>]*>\s*(Gardien|Guardian)s?\s*<\/span>/gi;
  let m;
  while ((m = re.exec(String(html || '')))) {
    const prefix = String(m[1] || '');
    if (CLASS_CHIP_PREFIX_ALLOW.has(prefix.toLowerCase())) continue;
    if (
      /^(Druide|Druid|Balance|Équilibre|Equilibre|Feral|Farouche|Restauration|Restoration|The|Le|La|Les|Un|Une|A|An)$/i.test(
        prefix
      )
    ) {
      continue;
    }
    return true;
  }
  return false;
}

/**
 * Half-linkified [model img=…] leftovers, not normal external links.
 * Legitimate: <a href="https://…" target="_blank" rel="…">https://…</a>
 * Broken:   </figure><p>" target="_blank" rel="…">http://…/view-in-model-viewer…</a>
 */
function hasBrokenModelViewerOrphan(html) {
  const src = String(html || '');
  if (/view-in-model-viewer/i.test(src)) return true;
  // Orphan attribute chunk right after a tag close (quote is not an href value closer)
  if (/>\s*"\s*target="_blank"\s+rel="noopener noreferrer">/i.test(src)) return true;
  return false;
}

/** Leftover EN "damage" mangled by MT (DaMage / daMage / daMages). */
function hasDaMageArtifact(html) {
  return /\bda\s*mages?\b/i.test(String(html || '').replace(/<[^>]+>/g, ' '));
}

/** FR article wrongly prefixed before EN dungeon name: "Le Kings' Rest". */
function hasLeBeforeDungeonName(html) {
  const plain = String(html || '').replace(/<[^>]+>/g, ' ');
  return /\bLe\s+Kings['’]?\s*Rest\b/i.test(plain)
    || /\bLes\s+Ruby Life Pools\b/i.test(plain)
    || /\bLe\s+Temple of Sethraliss\b/i.test(plain);
}

/** Glossary prefix-expansion stacked "The The The War Within". */
function hasStackedTheThe(html) {
  return /\bThe(?:\s+The)+\s+/i.test(String(html || '').replace(/<[^>]+>/g, ' '));
}

/** Official FR "Cimier" / "Étincelle" — keep EN Crests / Sparks on guez.io. */
function hasFrCrestSparkCalques(html) {
  const t = String(html || '').replace(/<[^>]+>/g, ' ');
  return /\bCimiers?\b/i.test(t) || /(?<![\p{L}\p{N}])[ÉE]tincelles?(?![\p{L}\p{N}])/iu.test(t);
}

/**
 * Greeting "Hi,/Salut," still sitting after a dungeon h2 and before "Dungeon Update"
 * (should live under the Dungeon Update section).
 */
function hasMisplacedDungeonUpdateGreeting(html) {
  const src = String(html || '');
  const g = src.search(/<p\b[^>]*>\s*(?:Hi|Salut)\s*,?\s*<\/p>/i);
  const h = src.search(
    /<h2\b[^>]*>\s*(?:Dungeon\s+Update|Donjon\s+Mise\s+[àa]\s+jour|Mise\s+[àa]\s+jour\s+(?:des\s+)?donjons?)\s*<\/h2>/i
  );
  if (g < 0 || h < 0) return false;
  if (g > h) return false; // already under / after the heading
  // Only flag when a dungeon heading appears before the greeting (Temple/Ruby edit block)
  const before = src.slice(0, g);
  return /news-h2--dungeon/i.test(before);
}

function countTag(html, re) {
  return [...String(html || '').matchAll(re)].length;
}

function hasDeadLearnMoreCta(html) {
  // "Click to Learn More" / FR equivalents as heading or bare text without a surrounding link
  const src = String(html || '');
  if (!/click\s+to\s+learn\s+more|cliquer\s+pour\s+en\s+savoir\s+plus|en\s+savoir\s+plus/i.test(src)) {
    return false;
  }
  // OK if the CTA text sits inside an <a>
  if (
    /<a\b[^>]*>[^<]*(?:click\s+to\s+learn\s+more|cliquer\s+pour\s+en\s+savoir\s+plus|en\s+savoir\s+plus)[^<]*<\/a>/i.test(
      src
    )
  ) {
    return false;
  }
  // Bare heading or paragraph with the CTA wording only
  if (
    /<(?:h[1-6]|p|strong|em)\b[^>]*>\s*(?:click\s+to\s+learn\s+more|cliquer\s+pour\s+en\s+savoir\s+plus)\s*<\/(?:h[1-6]|p|strong|em)>/i.test(
      src
    )
  ) {
    return true;
  }
  // Promoted subhead from RSS stub
  if (/id="[^"]*click-to-learn-more/i.test(src)) return true;
  return /click\s+to\s+learn\s+more/i.test(src) && !/<a\b/i.test(src);
}

function hasMissingYoutubeParity(enHtml, frHtml) {
  const enYt = countTag(enHtml, /youtube-nocookie\.com\/embed\/|youtube\.com\/embed\//gi);
  if (!enYt) return false;
  const frYt = countTag(frHtml, /youtube-nocookie\.com\/embed\/|youtube\.com\/embed\//gi);
  return frYt < enYt;
}

function countNewsVideos(html) {
  const src = String(html || '');
  // Wowhead-hosted + YouTube + Twitch embeds produced by the markup pipeline
  const hosted = countTag(src, /news-embed--video|<video\b[^>]*\bsrc=|nether\.wowhead\.com\/video-stream\//gi);
  const yt = countTag(src, /youtube-nocookie\.com\/embed\/|youtube\.com\/embed\//gi);
  const twitch = countTag(src, /news-embed--twitch|player\.twitch\.tv\/\?/gi);
  return hosted + yt + twitch;
}

function hasUnresolvedTwitchBb(html) {
  return /\[twitch[^\]]*\]/i.test(html) || /\[\/twitch\]/i.test(html);
}

function countRaiderIoEmbeds(html) {
  const src = String(html || '');
  return countTag(src, /news-embed--rio|<iframe\b[^>]*src=["']https?:\/\/(?:www\.)?raider\.io\//gi);
}

function hasMissingRioEmbedParity(enHtml, frHtml) {
  const enN = countRaiderIoEmbeds(enHtml);
  if (!enN) return false;
  return countRaiderIoEmbeds(frHtml) < enN;
}

function hasMissingVideoParity(enHtml, frHtml) {
  const enV = countNewsVideos(enHtml);
  if (!enV) return false;
  return countNewsVideos(frHtml) < enV;
}

function collectNewsCtaHrefs(html) {
  let collectCtaHrefs;
  try {
    ({ collectCtaHrefs } = require('./wow-news-markup'));
  } catch {
    collectCtaHrefs = null;
  }
  if (typeof collectCtaHrefs === 'function') {
    return collectCtaHrefs(html);
  }
  const hrefs = [];
  const re = /<a\b([^>]*)>/gi;
  let m;
  while ((m = re.exec(String(html || '')))) {
    const attrs = m[1] || '';
    if (!/\bnews-cta\b/.test(attrs)) continue;
    const hm = attrs.match(/\bhref="([^"]+)"/i);
    if (hm && hm[1]) hrefs.push(hm[1].replace(/&amp;/gi, '&').trim());
  }
  return hrefs;
}

function hasMissingCtaParity(enHtml, frHtml) {
  const enHrefs = collectNewsCtaHrefs(enHtml);
  if (!enHrefs.length) return false;
  const frSet = new Set(collectNewsCtaHrefs(frHtml));
  return enHrefs.some((h) => !frSet.has(h));
}

function hasUnresolvedCtaBb(html) {
  return /\[cta-button\b/i.test(html) || /\[\/cta-button\]/i.test(html);
}

function hasLongCtaLabel(html) {
  const re = /<a\b[^>]*\bnews-cta\b[^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(String(html || '')))) {
    const text = String(m[1] || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    if (text.length > 120) return true;
  }
  return false;
}

function hasLongInlineGuideLink(html) {
  const re = /<a\b[^>]*href="https?:\/\/(?:www\.)?wowhead\.com\/guide=\d+[^"]*"[^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(String(html || '')))) {
    if (/\bnews-cta\b/.test(m[0])) continue;
    const text = String(m[1] || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    if (text.length > 90) return true;
  }
  return false;
}

function hasMissingCurrencyAmountParity(enHtml, frHtml) {
  const count = (html) => [...String(html || '').matchAll(/data-currency-amount="\d+"/g)].length;
  const en = count(enHtml);
  if (!en) return false;
  return count(frHtml) < en;
}

function hasUnresolvedSpoilerBb(html) {
  return /\[spoiler\]|\[\/spoiler\]/i.test(html);
}

function hasUnresolvedMapBb(html) {
  return /\[map\b|\[\/map\]|\[pin\b/i.test(html);
}

function hasCaretCcArtifact(html) {
  return /\^CC\b/.test(html);
}

/**
 * 2026-10-30 news-tags : balises BB/Wowhead brutes ([major-heading], [reddit=], [money=], [/x]…)
 * et URLs nues. `stored` = HTML tel que stocké ; `rendered` = après le nettoyage d'affichage
 * (lib/wow-news-bbclean.js, même passe que displayBody). Ce qui reste dans `rendered` serait visible.
 */
function findRawBbInNews(html) {
  const src = String(html || '');
  try {
    const bb = require('./wow-news-bbclean');
    const rendered = bb.cleanBodyLate(bb.cleanBodyEarly(src));
    return {
      stored: bb.findRawBbTags(src),
      rendered: bb.findRawBbTags(rendered),
      bareUrls: bb.findBareUrls(rendered)
    };
  } catch (_) {
    return { stored: [], rendered: [], bareUrls: [] };
  }
}

function hasUnresolvedQuoteBb(html) {
  return /\[quote\b/i.test(html) || /\[\/quote\]/i.test(html);
}

function collectNewsQuotes(html) {
  let collectQuoteBlocks;
  try {
    ({ collectQuoteBlocks } = require('./wow-news-markup'));
  } catch {
    collectQuoteBlocks = null;
  }
  const blocks = typeof collectQuoteBlocks === 'function'
    ? collectQuoteBlocks(html)
    : [...String(html || '').matchAll(/<blockquote\b[^>]*>[\s\S]*?<\/blockquote>/gi)].map((m) => ({
      0: m[0],
      index: m.index
    }));
  return blocks.filter((b) => /news-quote/.test(b[0]) && !/news-bluetweet/.test(b[0]));
}

function hasClassThenDiscord(html) {
  return /<span\b[^>]*\bnews-class\b[^>]*>[^<]+<\/span>\s*s?\s+Discord\b/i.test(String(html || ''));
}

const UNCOLORED_SPEC_ALT =
  'Pr[ée]servation|Preservation|Augmentation|Armes|Arms|Fureur|Fury|Discipline|Protection|D[ée]vastation|Devastation|Havoc|Vengeance|D[ée]voreur|Devourer|Sang|Blood|Impie|Unholy|Givre|Frost|Feu|Fire|Arcanes?|Finesse|Subtlety|Outlaw|Assassinat|Pr[ée]cision|Survie|Gardien|Guardian|[ÉE]quilibre|Balance|Farouche|Feral|Restauration|Restoration|Ma[îi]tre\\s+brasseur|Brasseur|Tisse-brume|Marche-vent|Sacr[ée]|Holy|Ombre|Shadow|Affliction|D[ée]monologie|Destruction|Vindicte|[ÉE]l[ée]mentaire|Am[ée]lioration|Brewmaster|Mistweaver|Windwalker|Ma[îi]trise\\s+des\\s+b[êe]tes|Beast\\s+Mastery|Marksmanship|Survival';

/**
 * Spec left in plain text next to a class chip
 * ("Préservation <span>Évocateurs</span>", "<span>Moine</span> maître brasseur",
 *  "<span>… Dévastation</span> et Vengeance").
 */
function hasUncoloredSpecBeforeClass(html) {
  const src = String(html || '');
  if (
    new RegExp(
      `(?<![A-Za-zÀ-ÿ])(?:${UNCOLORED_SPEC_ALT})\\s*<span\\b[^>]*\\bnews-class--`,
      'iu'
    ).test(src)
  ) {
    return true;
  }
  let specFitsClassSlug;
  try {
    ({ specFitsClassSlug } = require('./wow-news-enhance'));
  } catch {
    specFitsClassSlug = null;
  }
  const reAfter = new RegExp(
    `<span\\b[^>]*\\bnews-class--([a-z0-9-]+)[^>]*>[^<]*<\\/span>\\s*(?:(?:et|ou|and|or)\\s+)?(${UNCOLORED_SPEC_ALT})s?\\b`,
    'giu'
  );
  let m;
  while ((m = reAfter.exec(src))) {
    const slug = m[1];
    const spec = m[2];
    if (typeof specFitsClassSlug === 'function') {
      if (specFitsClassSlug(spec, slug)) return true;
    } else {
      return true;
    }
  }
  // Class name left in plain text immediately before a spec chip
  // ("Chevaliers de la mort <span>Sang</span>", "Death Knights <span>Blood</span>")
  if (
    /(?<![A-Za-zÀ-ÿ])(?:Chevaliers? de la mort|Death Knights?)\s*<span\b[^>]*\bnews-class--/iu.test(src)
  ) {
    return true;
  }
  return false;
}

const FR_QUOTE_EN_LEFTOVERS = [
  /\bHave been playing\b/i,
  /\bNo issues at all\b/i,
  /\bor something else\b/i,
  /\bthis season\b/i,
  /\bAs an\b/,
  /\bgets disconnected\b/i,
  /\bIt['’]s confirmed by Blizzard\b/i,
  /\bAddons or CVars are not related\b/i,
  /\bPlease fix\.\s*Thank you\b/i
];

function hasLeftoverEnglishInFrQuotes(html) {
  for (const q of collectNewsQuotes(html)) {
    if (/news-quote--blizzard/.test(q[0])) continue;
    const text = plain(q[0]);
    if (FR_QUOTE_EN_LEFTOVERS.some((re) => re.test(text))) return true;
  }
  return false;
}

function countNestedPlayerQuotes(html) {
  return collectNewsQuotes(html).filter((b) => {
    const inner = String(b[0] || '').replace(/^<blockquote\b[^>]*>/i, '');
    return /<blockquote\b[^>]*news-quote/.test(inner);
  }).length;
}

function hasMissingNestedQuoteParity(enHtml, frHtml) {
  const enN = countNestedPlayerQuotes(enHtml);
  if (!enN) return false;
  return countNestedPlayerQuotes(frHtml) < enN;
}

function hasUnresolvedBluetweetBb(html) {
  return /\[bluetweet\b/i.test(html);
}

function countBluetweetEmbeds(html) {
  return countTag(html, /news-bluetweet|\[bluetweet\b/gi);
}

function hasMissingBluetweetParity(enHtml, frHtml) {
  const enN = countBluetweetEmbeds(enHtml);
  if (!enN) return false;
  return countBluetweetEmbeds(frHtml) < enN;
}

function countBlizzardQuoteBoxes(html) {
  let countBlizzardQuotes;
  try {
    ({ countBlizzardQuotes } = require('./wow-news-markup'));
  } catch {
    countBlizzardQuotes = null;
  }
  if (typeof countBlizzardQuotes === 'function') return countBlizzardQuotes(html);
  return [...String(html || '').matchAll(/news-quote--blizzard/g)].length;
}

function hasMissingBlizzardQuoteParity(enHtml, frHtml) {
  const enN = countBlizzardQuoteBoxes(enHtml);
  if (!enN) return false;
  return countBlizzardQuoteBoxes(frHtml) < enN;
}

function hasUnresolvedVideoBb(html) {
  return /\[video[^\]]*\]/i.test(html) || /news-video-unresolved/i.test(html);
}

/**
 * Spell chips with icon but empty/missing display name (PTR FR `[Name]` stripped as BB).
 * Counts empty data-spell-name or empty .news-spell__name when a chip is present.
 */
function hasEmptySpellNames(html) {
  const chips = [...String(html || '').matchAll(/<a\b[^>]*\bclass="[^"]*\bnews-spell\b[^"]*"[^>]*>[\s\S]*?<\/a>/gi)];
  for (const m of chips) {
    const chip = m[0];
    const nameAttr = (chip.match(/\bdata-spell-name="([^"]*)"/i) || [])[1];
    const spanName = (chip.match(/class="news-spell__name"[^>]*>([^<]*)/i) || [])[1];
    const visible = String(spanName != null ? spanName : nameAttr || '')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&#\d+;/g, ' ')
      .trim();
    // Placeholder #id is better than empty, but still a soft signal — empty is the hard fail
    if (!visible) return true;
  }
  return false;
}

function hasMissingTableParity(enHtml, frHtml) {
  const enT = extractTables(enHtml).length || countTag(enHtml, /<table\b/gi);
  if (!enT) return false;
  const frT = extractTables(frHtml).length || countTag(frHtml, /<table\b/gi);
  return frT < enT;
}

function isEnrichedEnough(article) {
  if (!article) return false;
  // Strict: only full Wowhead page fetch counts. RSS stubs can look long after
  // promoteStructure but still miss tables / YouTube / real CTAs.
  return article.markupSource === 'wowhead-page';
}

function hasBrokenItemChipLayoutClass(html) {
  // news-item without news-list parent context is hard to detect in fragment —
  // flag data-item-id still using news-item
  return hasLegacyItemChip(html);
}

function tableRowParityIssue(enHtml, frHtml) {
  const enTables = extractTables(enHtml);
  const frTables = extractTables(frHtml);
  if (!enTables.length) return null;
  if (enTables.length !== frTables.length) {
    return `table count EN=${enTables.length} FR=${frTables.length}`;
  }
  for (let i = 0; i < enTables.length; i += 1) {
    const enM = tableMatrix(enTables[i]);
    const frM = tableMatrix(frTables[i]);
    if (Math.abs(enM.length - frM.length) > 1) {
      return `table#${i + 1} rows EN=${enM.length} FR=${frM.length}`;
    }
    if (enM[0] && frM[0] && enM[0].length !== frM[0].length) {
      return `table#${i + 1} cols EN=${enM[0].length} FR=${frM[0].length}`;
    }
  }
  return null;
}

/**
 * @returns {{ ok: boolean, errors: string[], warnings: string[] }}
 */
function auditNewsHtml(html, { lang = 'fr', enHtml = null } = {}) {
  const errors = [];
  const warnings = [];
  const src = String(html || '');

  if (!src.trim()) {
    errors.push('empty_body');
    return { ok: false, errors, warnings };
  }

  if (hasUnresolvedItemBb(src)) errors.push('unresolved_[item=] tags');
  if (hasUnresolvedQuestBb(src)) errors.push('unresolved_[quest=] tags');
  if (hasUnresolvedMountBb(src)) errors.push('unresolved_[mount=] tags');
  if (hasUnresolvedBattlePetBb(src)) errors.push('unresolved_[battle-pet=] tags');
  if (hasUnresolvedAnchorBb(src)) errors.push('unresolved_[anchor] tags');
  if (hasUnresolvedStorylineBb(src)) errors.push('unresolved_[storyline=] tags');
  if (hasUnresolvedVideoBb(src)) errors.push('unresolved_[video=] tags');
  if (hasUnresolvedTwitchBb(src)) errors.push('unresolved_[twitch=] tags');
  if (hasUnresolvedCtaBb(src)) errors.push('unresolved_[cta-button] tags');
  if (hasUnresolvedQuoteBb(src)) errors.push('unresolved_[quote] tags');
  if (hasUnresolvedBluetweetBb(src)) errors.push('unresolved_[bluetweet] tags');
  if (hasUnresolvedSpoilerBb(src)) errors.push('unresolved_[spoiler] tags');
  if (hasUnresolvedMapBb(src)) errors.push('unresolved_[map] tags');
  {
    const raw = findRawBbInNews(src);
    const sample = (arr) => [...new Set(arr)].slice(0, 5).join(' ');
    if (raw.rendered.length) errors.push(`raw_bb_tags_rendered: ${sample(raw.rendered)}`);
    else if (raw.stored.length) warnings.push(`raw_bb_tags_stored (traités à l'affichage): ${sample(raw.stored)}`);
    if (raw.bareUrls.length) warnings.push(`bare_urls: ${sample(raw.bareUrls)}`);
  }
  if (hasCaretCcArtifact(src)) errors.push('caret_CC_artifact');
  if (hasEmptySpellNames(src)) errors.push('empty_spell_names (icon-only chips)');
  if (hasCompletelyEmptyTable(src)) errors.push('empty_table (no cell content)');
  if (hasBrokenItemChipLayoutClass(src)) errors.push('legacy news-item chips (layout break)');
  if (hasBrokenCostColumn(src)) errors.push('cost_column_shifted (— instead of Tender)');
  if (hasTreasureHunterMiscolor(src)) errors.push('Treasure Hunter class-colored');
  if (lang === 'fr' && hasWarlockSpecOnDemonHunter(src)) {
    errors.push('warlock_spec_on_demon_hunter (Démoniste Démonologie, not Chasseur de démons)');
  }
  if (hasNpcHunterMiscolor(src)) errors.push('NPC_Hunter_class-colored (e.g. Sandswept Hunter)');
  if (hasCorruptedTalentCalcBb(src)) {
    errors.push('talent_calc_tag_corrupted (Wowhead talent-calc slug must stay intact)');
  }
  if (hasLeftoverHeroTalentSymbol(src)) {
    errors.push('leftover_hero_talent_symbol (Wowhead [symbol=wow-hero-talent-…] must become an icon)');
  }
  if (hasNpcGuardianMiscolor(src)) errors.push('NPC_Guardian_class-colored (e.g. Corrompu Gardien)');
  if (hasUncoloredSpecBeforeClass(src)) {
    errors.push('uncolored_spec_beside_class (e.g. Préservation Évocateurs / maître brasseur / et Vengeance)');
  }
  if (lang === 'fr' && hasDaMageArtifact(src)) errors.push('DaMage_artifact (untranslated damage)');
  if (lang === 'fr' && hasLeBeforeDungeonName(src)) errors.push('Le_before_EN_dungeon_name');
  if (lang === 'fr' && hasStackedTheThe(src)) errors.push('stacked_The_The (The War Within)');
  if (lang === 'fr' && hasFrCrestSparkCalques(src)) {
    errors.push('fr_crest_spark_calque (keep Crests / Sparks, not Cimier / Étincelle)');
  }
  if (lang === 'fr' && hasFrTransmogGender(src)) {
    errors.push('fr_transmog_gender (la transmog, not du/le transmog)');
  }
  if (lang === 'fr' && hasFrVoleurLite(src)) {
    errors.push('fr_voleur_lite (keep Rogue lite, not Voleur-lite)');
  }
  if (hasMisplacedDungeonUpdateGreeting(src)) errors.push('misplaced_dungeon_update_greeting');
  if (hasDeadLearnMoreCta(src)) errors.push('dead_learn_more_CTA (not a link)');
  if (hasLongCtaLabel(src)) errors.push('cta_label_too_long');
  if (hasLongInlineGuideLink(src)) errors.push('inline_guide_link_too_long');

  const emptyReward = hasEmptyRewardColumns(src);
  if (emptyReward) {
    errors.push(`empty_reward_column "${emptyReward.header}" (${emptyReward.empty}/${emptyReward.total})`);
  }

  if (lang === 'fr') {
    if (hasEnTableHeaders(src)) errors.push('EN_table_headers_in_FR');
    if (hasEnItemTypeCells(src)) errors.push('EN_item_types_in_FR_table');
    if (hasClassThenDiscord(src)) errors.push('class_then_Discord (want Discord then class)');
    if (hasLeftoverEnglishInFrQuotes(src)) errors.push('EN_leftover_in_FR_quotes');
  }

  if (enHtml && lang === 'fr') {
    const parity = tableRowParityIssue(enHtml, src);
    // Missing FR tables that exist in EN is a hard fail (was soft → published broken)
    if (parity && /table count EN=\d+ FR=0/.test(parity)) {
      errors.push(`table_parity: ${parity}`);
    } else if (parity) {
      warnings.push(`table_parity: ${parity}`);
    }
    if (hasMissingTableParity(enHtml, src)) {
      errors.push('missing_tables_vs_EN');
    }
    if (hasMissingYoutubeParity(enHtml, src)) {
      errors.push('missing_youtube_vs_EN');
    }
    if (hasMissingVideoParity(enHtml, src)) {
      errors.push('missing_video_vs_EN');
    }
    if (hasMissingRioEmbedParity(enHtml, src)) {
      errors.push('missing_rio_embed_vs_EN');
    }
    if (hasMissingCtaParity(enHtml, src)) {
      errors.push('missing_cta_vs_EN');
    }
    if (hasMissingCurrencyAmountParity(enHtml, src)) {
      errors.push('missing_currency_amount_vs_EN');
    }
    if (hasMissingBlizzardQuoteParity(enHtml, src)) {
      errors.push('missing_blizzard_quote_vs_EN');
    }
    if (hasMissingNestedQuoteParity(enHtml, src)) {
      errors.push('missing_nested_quotes_vs_EN');
    }
    if (hasMissingBluetweetParity(enHtml, src)) {
      errors.push('missing_bluetweet_vs_EN');
    }
    {
      const enTips = (String(enHtml).match(/class="news-decor-tip /g) || []).length;
      const frTips = (src.match(/class="news-decor-tip /g) || []).length;
      if (enTips > 0 && enTips !== frTips) errors.push('missing_decor_tooltip_vs_EN');
    }
  }

  // Soft: leftover BB table tags
  if (/\[table|\[tr\]|\[td/i.test(src)) errors.push('leftover_bb_table_tags');

  // Layout chrome from Wowhead (tabs/toggler/decor/grid/box/box-highlight/model/large) — never show raw
  // Prefer box-highlight before box so closing [/box-highlight] is detected (box\] alone misses it).
  if (
    /\[(?:tabs?|toggler|grid|box-highlight|box|decor|model|large|cta-button|sup|sub|map|pin|spoiler)\b/i.test(src)
    || /\[\/(?:tabs?|toggler|grid|box-highlight|box|model|large|cta-button|sup|sub|map|pin|spoiler)\]/i.test(src)
  ) {
    errors.push('leftover_bb_layout_tags');
  }
  if (/\[decor=\d+/i.test(src)) errors.push('unresolved_[decor=] tags');
  if (/\[icondb=/i.test(src)) errors.push('unresolved_[icondb=] tags');
  {
    const figRe = /<figure\b[^>]*\bnews-figure\b[^>]*>[\s\S]*?<\/figure>/gi;
    let fm;
    while ((fm = figRe.exec(src))) {
      if (/wh-logo-81\.png|house-decor-budget-icon|housing-dashboard-estatexp-icon/i.test(fm[0])) {
        errors.push('exploded_decor_tooltip');
        break;
      }
    }
  }
  if (/\[toggler\b/i.test(src) || /\[\/toggler\]/i.test(src)) {
    errors.push('unresolved_[toggler] tags');
  }

  // Unclosed <details> / news-tab__body → article footer (Wowhead logo, back link)
  // gets swallowed into a collapsed boss-abilities panel.
  {
    const open = (src.match(/<details\b/gi) || []).length;
    const close = (src.match(/<\/details>/gi) || []).length;
    if (open !== close) errors.push('unbalanced_details');
  }

  // Half-linkified [model img=…] → orphan attrs / model-viewer button art
  if (hasBrokenModelViewerOrphan(src)) {
    errors.push('broken_model_viewer_orphan');
  }

  return { ok: errors.length === 0, errors, warnings };
}

/**
 * Audit full article (EN structure + FR publish readiness).
 */
function auditNewsArticle(article) {
  const errors = [];
  const warnings = [];
  const en = article?.bodyHtmlEn || '';
  const fr = article?.bodyHtmlFr || '';

  // Never publish RSS stubs as "done" (tables / YouTube / real CTAs missing)
  if (!isEnrichedEnough(article)) {
    errors.push('not_enriched (markupSource != wowhead-page)');
  }

  if (en) {
    const enRep = auditNewsHtml(en, { lang: 'en' });
    // EN can keep English headers; only structural errors
    const enStructural = enRep.errors.filter(
      (e) =>
        !e.includes('EN_table')
        && !e.includes('EN_item_types')
    );
    for (const e of enStructural) errors.push(`en:${e}`);
    warnings.push(...enRep.warnings.map((w) => `en:${w}`));
  }

  if (fr) {
    const frRep = auditNewsHtml(fr, { lang: 'fr', enHtml: en });
    for (const e of frRep.errors) errors.push(`fr:${e}`);
    warnings.push(...frRep.warnings.map((w) => `fr:${w}`));
    // 2026-10-19: LLM meta answers ("Aucune source anglaise fournie…") + model block parity
    try {
      const mc = require('./wow-news-model-cards');
      const leaks = mc.findLlmMetaLeaks(fr);
      if (leaks.length) errors.push(`fr:llm_meta_answer (${leaks.length}× « ${String(leaks[0]).slice(0, 60)} »)`);
      const exp = mc.findLlmExpansions(en, fr);
      if (exp.length) errors.push(`fr:llm_expansion (${exp.length}× « ${String(exp[0].en).slice(0, 40)} » → ${exp[0].fr.length} car.)`);
      if (mc.hasModelBlocks(en) || mc.hasModelBlocks(fr)) {
        for (const e of mc.auditModelBlocks(en, fr)) errors.push(e.startsWith('en:') || e.startsWith('fr:') ? e : `fr:${e}`);
      }
    } catch { /* module missing: skip */ }
  } else {
    // Publish requires FR body — do not mark done/pass when FR was wiped by re-enrich
    errors.push('fr:missing_body');
  }

  if (hasStackedTheThe(article?.titleFr || '') || hasStackedTheThe(article?.summaryFr || '')) {
    errors.push('fr:stacked_The_The (The War Within)');
  }
  if (hasFrCrestSparkCalques(article?.titleFr || '') || hasFrCrestSparkCalques(article?.summaryFr || '')) {
    errors.push('fr:fr_crest_spark_calque (keep Crests / Sparks, not Cimier / Étincelle)');
  }
  if (hasFrTransmogGender(article?.titleFr || '') || hasFrTransmogGender(article?.summaryFr || '')) {
    errors.push('fr:fr_transmog_gender (la transmog, not du/le transmog)');
  }
  if (hasFrVoleurLite(article?.titleFr || '') || hasFrVoleurLite(article?.summaryFr || '')) {
    errors.push('fr:fr_voleur_lite (keep Rogue lite, not Voleur-lite)');
  }
  // 2026-10-29 news-summary (383651): Markdown / chapô gonflé par le LLM
  // mêmes motifs inline que le garde-fou de wow-news-translate (**, __gras__ appairé, `code`)
  const mdRe = /\*\*|(^|[^\w_])__(?=[^\s_])[^\n]*?[^\s_]__(?![\w_])|`[^`\n]*`/;
  const txt = (h) => String(h || '').replace(/<[^<>]+>/g, ' ');
  for (const f of ['title', 'summary']) {
    if (mdRe.test(article?.[`${f}Fr`] || '') && !mdRe.test(article?.[`${f}En`] || '')) errors.push(`fr:markdown_in_${f}`);
  }
  if (fr && mdRe.test(txt(fr)) && !mdRe.test(txt(en))) warnings.push('fr:markdown_in_body');
  const sEn = String(article?.summaryEn || '').length;
  const sFr = String(article?.summaryFr || '').length;
  if (sEn && sFr > sEn * 2 + 40) warnings.push(`fr:summary_expansion (${sFr} car. vs EN ${sEn})`);

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    id: article?.id
  };
}

/**
 * Best-effort auto-polish before audit (deterministic only).
 */
/**
 * 2026-10-19 model cards: shield grids / vendor diff lists / chips from the
 * enhance+glossary+sync passes. Articles without these blocks → unchanged path.
 */
function polishArticleForQa(article) {
  if (!article) return article;
  let mc = null;
  try { mc = require('./wow-news-model-cards'); } catch { mc = null; }
  if (!mc || !(mc.hasModelBlocks(article.bodyHtmlEn) || mc.hasModelBlocks(article.bodyHtmlFr))) {
    return polishArticleForQaCore(article);
  }
  const pe = mc.protectModelBlocksIfAny(article.bodyHtmlEn || '', { chips: true, tag: 'MCQ' });
  const pf = mc.protectModelBlocksIfAny(article.bodyHtmlFr || '', { chips: true, tag: 'MCR' });
  const out = polishArticleForQaCore({
    ...article,
    bodyHtmlEn: article.bodyHtmlEn ? pe.html : article.bodyHtmlEn,
    bodyHtmlFr: article.bodyHtmlFr ? pf.html : article.bodyHtmlFr
  });
  return {
    ...out,
    bodyHtmlEn: out.bodyHtmlEn ? pe.restore(out.bodyHtmlEn) : out.bodyHtmlEn,
    bodyHtmlFr: out.bodyHtmlFr ? pf.restore(out.bodyHtmlFr) : out.bodyHtmlFr
  };
}

function polishArticleForQaCore(article) {
  if (!article) return article;
  let bodyHtmlEn = article.bodyHtmlEn || '';
  let bodyHtmlFr = article.bodyHtmlFr || '';

  // Lazy requires avoid circular deps with wow-news-translate
  let enhanceNewsHtml;
  let unwrapNestedDuplicateAnchors;
  let polishFrenchBodyHtml;
  let polishFrenchBodyText;
  let polishFrenchTitle;
  let polishFrenchTableChrome;
  let syncMissingCtaButtons;
  let syncItemTooltipHostsFromEn;
  let syncMountChipsFromEn;
  let syncBattlePetCardsFromEn;
  let syncDecorTooltipsFromEn;
  let syncStorylineChipsFromEn;
  let convertAnchorBb;
  let convertStorylineBb;
  let extractStorylinesFromPage;
  let syncBlizzardQuotesFromEn;
  let syncCurrencyAmountsFromEn;
  let ensureQuoteAttribution;
  let paragraphizeQuoteBodies;
  let balanceNewsDisclosureMarkup;
  try {
    ({ enhanceNewsHtml, unwrapNestedDuplicateAnchors } = require('./wow-news-enhance'));
  } catch { /* ignore */ }
  try {
    ({
      polishFrenchBodyHtml,
      polishFrenchBodyText,
      polishFrenchTitle,
      polishFrenchTableChrome
    } = require('./wow-news-translate'));
  } catch { /* ignore */ }
  try {
    ({
      syncMissingCtaButtons,
      syncItemTooltipHostsFromEn,
      syncMountChipsFromEn,
      syncBattlePetCardsFromEn,
      syncDecorTooltipsFromEn,
      syncStorylineChipsFromEn,
      convertAnchorBb,
      convertStorylineBb,
      syncBlizzardQuotesFromEn,
      syncCurrencyAmountsFromEn,
      ensureQuoteAttribution,
      paragraphizeQuoteBodies,
      balanceNewsDisclosureMarkup
    } = require('./wow-news-markup'));
  } catch { /* ignore */ }
  try {
    ({ extractStorylinesFromPage } = require('./wow-news-entities'));
  } catch { /* ignore */ }

  const migrateLegacyChips = (html) =>
    String(html || '')
      .replace(
        /<a\b([^>]*\bclass=")([^"]*\bnews-item\b)([^"]*")([^>]*\b(?:data-item-id|href="[^"]*item=)[^>]*)>/gi,
        (full, pre, cls, post, rest) => {
          if (!/data-item-id=|wowhead\.com\/item=/i.test(full)) return full;
          const next = cls
            .replace(/\bnews-item\b/g, 'news-wh-item')
            .replace(/\bq([0-5])\b/g, 'news-wh-item--q$1');
          return `<a${pre}${next}${post}${rest}>`;
        }
      )
      .replace(/\bnews-item__icon\b/g, 'news-wh-item__icon')
      .replace(/\bnews-item__name\b/g, 'news-wh-item__name');

  try {
    // Convert leftover Wowhead BB landmarks / storylines before enhance strip
    if (convertAnchorBb) {
      if (bodyHtmlEn) bodyHtmlEn = convertAnchorBb(bodyHtmlEn);
      if (bodyHtmlFr) bodyHtmlFr = convertAnchorBb(bodyHtmlFr);
    }
    if (
      convertStorylineBb
      && extractStorylinesFromPage
      && (/\[storyline=\d+/i.test(bodyHtmlEn) || /\[storyline=\d+/i.test(bodyHtmlFr))
    ) {
      // Prefer names already on EN chips; else rebuild from any leftover BB alone
      // (full Gatherer needs pageHtml — enrich path handles that).
      const fromChips = {};
      const chipRe =
        /<a\b[^>]*\bdata-storyline-id=["']?(\d+)["']?[^>]*>[\s\S]*?<span[^>]*class="[^"]*news-entity__name[^"]*"[^>]*>([^<]*)<\/span>/gi;
      let cm;
      while ((cm = chipRe.exec(bodyHtmlEn))) {
        fromChips[cm[1]] = { id: cm[1], name: cm[2] };
      }
      if (bodyHtmlEn && /\[storyline=\d+/i.test(bodyHtmlEn)) {
        bodyHtmlEn = convertStorylineBb(bodyHtmlEn, fromChips, { locale: 0 });
      }
      if (bodyHtmlFr && /\[storyline=\d+/i.test(bodyHtmlFr)) {
        if (syncStorylineChipsFromEn) {
          bodyHtmlFr = syncStorylineChipsFromEn(bodyHtmlEn, bodyHtmlFr);
        }
        if (/\[storyline=\d+/i.test(bodyHtmlFr)) {
          bodyHtmlFr = convertStorylineBb(bodyHtmlFr, fromChips, { locale: 2 });
        }
      }
    }
  } catch { /* keep */ }

  try {
    if (bodyHtmlEn && enhanceNewsHtml) bodyHtmlEn = enhanceNewsHtml(bodyHtmlEn);
    if (bodyHtmlEn && ensureQuoteAttribution) bodyHtmlEn = ensureQuoteAttribution(bodyHtmlEn, 'en');
    if (bodyHtmlEn && paragraphizeQuoteBodies) bodyHtmlEn = paragraphizeQuoteBodies(bodyHtmlEn);
  } catch { /* keep */ }

  try {
    if (bodyHtmlFr) {
      // Structure / nested anchors / model orphans (no re-LLM)
      if (enhanceNewsHtml) bodyHtmlFr = enhanceNewsHtml(bodyHtmlFr);
      if (polishFrenchBodyHtml) bodyHtmlFr = polishFrenchBodyHtml(bodyHtmlFr);
      if (polishFrenchTableChrome) bodyHtmlFr = polishFrenchTableChrome(bodyHtmlFr);
      if (syncMissingCtaButtons) bodyHtmlFr = syncMissingCtaButtons(bodyHtmlEn, bodyHtmlFr);
      if (syncCurrencyAmountsFromEn) bodyHtmlFr = syncCurrencyAmountsFromEn(bodyHtmlEn, bodyHtmlFr);
      if (syncBlizzardQuotesFromEn) bodyHtmlFr = syncBlizzardQuotesFromEn(bodyHtmlEn, bodyHtmlFr);
      if (syncItemTooltipHostsFromEn) bodyHtmlFr = syncItemTooltipHostsFromEn(bodyHtmlEn, bodyHtmlFr);
      if (syncMountChipsFromEn) bodyHtmlFr = syncMountChipsFromEn(bodyHtmlEn, bodyHtmlFr);
      if (syncBattlePetCardsFromEn) bodyHtmlFr = syncBattlePetCardsFromEn(bodyHtmlEn, bodyHtmlFr);
      if (syncDecorTooltipsFromEn) bodyHtmlFr = syncDecorTooltipsFromEn(bodyHtmlEn, bodyHtmlFr);
      if (syncStorylineChipsFromEn) bodyHtmlFr = syncStorylineChipsFromEn(bodyHtmlEn, bodyHtmlFr);
      if (ensureQuoteAttribution) bodyHtmlFr = ensureQuoteAttribution(bodyHtmlFr, 'fr');
      if (paragraphizeQuoteBodies) bodyHtmlFr = paragraphizeQuoteBodies(bodyHtmlFr);
      bodyHtmlFr = migrateLegacyChips(bodyHtmlFr);
    }
  } catch { /* keep */ }

  try {
    if (bodyHtmlEn) bodyHtmlEn = migrateLegacyChips(bodyHtmlEn);
  } catch { /* keep */ }

  // Always unwrap nested same-href anchors even if enhance failed mid-way
  try {
    if (unwrapNestedDuplicateAnchors) {
      if (bodyHtmlEn) bodyHtmlEn = unwrapNestedDuplicateAnchors(bodyHtmlEn);
      if (bodyHtmlFr) bodyHtmlFr = unwrapNestedDuplicateAnchors(bodyHtmlFr);
    }
  } catch { /* keep */ }

  // After all HTML rewrites: close dangling details/tab bodies so footer stays outside.
  try {
    if (balanceNewsDisclosureMarkup) {
      if (bodyHtmlEn) bodyHtmlEn = balanceNewsDisclosureMarkup(bodyHtmlEn);
      if (bodyHtmlFr) bodyHtmlFr = balanceNewsDisclosureMarkup(bodyHtmlFr);
    }
  } catch { /* keep */ }

  let titleFr = article.titleFr || '';
  let summaryFr = article.summaryFr || '';
  try {
    if (titleFr && polishFrenchTitle) titleFr = polishFrenchTitle(titleFr);
    if (summaryFr && polishFrenchBodyText) summaryFr = polishFrenchBodyText(summaryFr);
  } catch { /* keep */ }

  return {
    ...article,
    titleFr,
    summaryFr,
    bodyHtmlEn,
    bodyHtmlFr
  };
}

/**
 * Apply polish + audit. If hard errors remain, mark not publishable.
 * @returns {{ article, report }}
 */
function gateArticleForPublish(article) {
  const polished = polishArticleForQa(article);
  const report = auditNewsArticle(polished);
  if (!report.ok) {
    return {
      article: {
        ...polished,
        // Keep translation content but do not pretend it's clean
        translationStatus:
          polished.translationStatus === 'done' ? 'done' : polished.translationStatus,
        qaStatus: 'fail',
        qaErrors: report.errors,
        qaWarnings: report.warnings,
        qaCheckedAt: new Date().toISOString()
      },
      report
    };
  }
  return {
    article: {
      ...polished,
      // Publish-ready: FR exists and structural QA passed
      translationStatus: 'done',
      translationError: null,
      qaStatus: 'pass',
      qaErrors: [],
      qaWarnings: report.warnings,
      qaCheckedAt: new Date().toISOString()
    },
    report
  };
}

module.exports = {
  auditNewsHtml,
  findRawBbInNews,
  auditNewsArticle,
  polishArticleForQa,
  gateArticleForPublish,
  extractTables,
  tableMatrix,
  isEnrichedEnough,
  hasNpcHunterMiscolor,
  hasCorruptedTalentCalcBb,
  hasLeftoverHeroTalentSymbol,
  hasNpcGuardianMiscolor,
  hasBrokenModelViewerOrphan,
  hasDaMageArtifact,
  hasLeBeforeDungeonName,
  hasStackedTheThe,
  hasFrCrestSparkCalques,
  hasFrTransmogGender,
  hasFrVoleurLite,
  hasUnresolvedAnchorBb,
  hasUnresolvedBattlePetBb,
  hasUnresolvedStorylineBb,
  hasMisplacedDungeonUpdateGreeting,
  hasDeadLearnMoreCta,
  hasMissingYoutubeParity,
  hasMissingVideoParity,
  hasMissingCtaParity,
  hasMissingBlizzardQuoteParity,
  hasMissingBluetweetParity,
  hasMissingTableParity,
  hasClassThenDiscord,
  hasUncoloredSpecBeforeClass,
  hasWarlockSpecOnDemonHunter,
  hasLeftoverEnglishInFrQuotes,
  hasMissingNestedQuoteParity
};
