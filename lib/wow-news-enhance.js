/**
 * Post-processing for Wowhead news HTML:
 * - repair mangled image links
 * - fix spacing around strong/em
 * - promote dungeon / section structure (h2/h3 + TOC ids)
 * - colorize class & spec names with official class colors
 */

const { CLASS_COLORS, CLASS_NAMES, SPEC_META } = require('./spec-meta');
const { slugifyHeading, stripTags } = require('./wow-news-markup');
const { replaceUpToLast, headUpToLast } = require('./wow-news-redos');
const {
  maskWowheadBbTags,
  restoreWowheadBbTags,
  withWowheadBbTagsProtected
} = require('./wow-news-glossary');

/** Official Blizzard class colors (hex), keyed by FR + EN names. */
const CLASS_COLOR_BY_SLUG = {
  warrior: CLASS_COLORS[1],
  paladin: CLASS_COLORS[2],
  hunter: CLASS_COLORS[3],
  rogue: CLASS_COLORS[4],
  priest: CLASS_COLORS[5],
  'death-knight': CLASS_COLORS[6],
  shaman: CLASS_COLORS[7],
  mage: CLASS_COLORS[8],
  warlock: CLASS_COLORS[9],
  monk: CLASS_COLORS[10],
  druid: CLASS_COLORS[11],
  'demon-hunter': CLASS_COLORS[12],
  evoker: CLASS_COLORS[13]
};

/** [displayName, slug] longest first — classes */
const CLASS_LABELS = [
  ['Chevalier de la mort', 'death-knight'],
  // DH first (incl. singular LLM mistake) so "Chasseur de démon" never paints as Hunter green
  ['Chasseurs de démons', 'demon-hunter'],
  ['Chasseur de démons', 'demon-hunter'],
  ['Chasseur de démon', 'demon-hunter'],
  ['Death Knight', 'death-knight'],
  ['Demon Hunters', 'demon-hunter'],
  ['Demon Hunter', 'demon-hunter'],
  ['Guerrier', 'warrior'],
  ['Warrior', 'warrior'],
  ['Paladin', 'paladin'],
  ['Chasseur', 'hunter'],
  ['Hunter', 'hunter'],
  ['Voleur', 'rogue'],
  ['Rogue', 'rogue'],
  ['Prêtre', 'priest'],
  ['Priest', 'priest'],
  ['Chaman', 'shaman'],
  ['Shaman', 'shaman'],
  ['Mage', 'mage'],
  ['Démonistes', 'warlock'],
  ['Démoniste', 'warlock'],
  ['Warlock', 'warlock'],
  ['Moine', 'monk'],
  ['Monk', 'monk'],
  ['Druide', 'druid'],
  ['Druid', 'druid'],
  ['Évocateur', 'evoker'],
  ['Evoker', 'evoker']
].sort((a, b) => b[0].length - a[0].length);

/** Spec labels → class slug (color = parent class). Longest first. */
const SPEC_LABELS = [
  // FR full
  ['Chevalier de la mort Sang', 'death-knight'],
  ['Chevalier de la mort Givre', 'death-knight'],
  ['Chevalier de la mort Impie', 'death-knight'],
  ['Chasseur de démons Dévastation', 'demon-hunter'],
  ['Chasseur de démons Vengeance', 'demon-hunter'],
  ['Chasseur de démons Dévoreur', 'demon-hunter'],
  ['Chasseur de démon Dévastation', 'demon-hunter'],
  ['Chasseur de démon Vengeance', 'demon-hunter'],
  ['Chasseur de démon Dévoreur', 'demon-hunter'],
  ['Chasseur de démons dévastation', 'demon-hunter'],
  ['Chasseur de démons vengeance', 'demon-hunter'],
  ['Chasseur de démons dévoreur', 'demon-hunter'],
  ['Chasseur maîtrise des bêtes', 'hunter'],
  ['Chasseur précision', 'hunter'],
  ['Chasseur survie', 'hunter'],
  ['Chaman restauration', 'shaman'],
  ['Chaman élémentaire', 'shaman'],
  ['Chaman amélioration', 'shaman'],
  ['Druide restauration', 'druid'],
  ['Druide équilibre', 'druid'],
  ['Druide farouche', 'druid'],
  ['Druide gardien', 'druid'],
  ['Moine maître brasseur', 'monk'],
  ['Moine maitre brasseur', 'monk'],
  ['Moine brasseur', 'monk'],
  ['Moine tisse-brume', 'monk'],
  ['Moine marche-vent', 'monk'],
  ['Paladin sacré', 'paladin'],
  ['Paladin protection', 'paladin'],
  ['Paladin vindicte', 'paladin'],
  ['Prêtre discipline', 'priest'],
  ['Prêtre sacré', 'priest'],
  ['Prêtre ombre', 'priest'],
  ['Guerrier armes', 'warrior'],
  ['Guerrier fureur', 'warrior'],
  ['Guerrier protection', 'warrior'],
  ['Évocateur augmentation', 'evoker'],
  ['Évocateur dévastation', 'evoker'],
  ['Évocateur préservation', 'evoker'],
  // EN full
  ['Blood Death Knight', 'death-knight'],
  ['Frost Death Knight', 'death-knight'],
  ['Unholy Death Knight', 'death-knight'],
  ['Havoc Demon Hunter', 'demon-hunter'],
  ['Vengeance Demon Hunter', 'demon-hunter'],
  ['Devourer Demon Hunter', 'demon-hunter'],
  ['Restoration Shaman', 'shaman'],
  ['Elemental Shaman', 'shaman'],
  ['Enhancement Shaman', 'shaman'],
  ['Restoration Druid', 'druid'],
  ['Balance Druid', 'druid'],
  ['Feral Druid', 'druid'],
  ['Guardian Druid', 'druid'],
  ['Brewmaster Monk', 'monk'],
  ['Mistweaver Monk', 'monk'],
  ['Windwalker Monk', 'monk'],
  ['Holy Paladin', 'paladin'],
  ['Protection Paladin', 'paladin'],
  ['Retribution Paladin', 'paladin'],
  ['Discipline Priest', 'priest'],
  ['Holy Priest', 'priest'],
  ['Shadow Priest', 'priest'],
  ['Arms Warrior', 'warrior'],
  ['Fury Warrior', 'warrior'],
  ['Protection Warrior', 'warrior'],
  ['Augmentation Evoker', 'evoker'],
  ['Devastation Evoker', 'evoker'],
  ['Preservation Evoker', 'evoker'],
  ['Beast Mastery Hunter', 'hunter'],
  ['Marksmanship Hunter', 'hunter'],
  ['Survival Hunter', 'hunter'],
  ['Arcane Mage', 'mage'],
  ['Fire Mage', 'mage'],
  ['Frost Mage', 'mage'],
  ['Affliction Warlock', 'warlock'],
  ['Demonology Warlock', 'warlock'],
  ['Destruction Warlock', 'warlock'],
  // Wowhead class-guide buttons abbreviate the class (Blood DK, BM Hunter, Aug Evoker).
  ['Blood DK', 'death-knight'],
  ['Frost DK', 'death-knight'],
  ['Unholy DK', 'death-knight'],
  ['Sang DK', 'death-knight'],
  ['Givre DK', 'death-knight'],
  ['Impie DK', 'death-knight'],
  ['Devourer DH', 'demon-hunter'],
  ['Havoc DH', 'demon-hunter'],
  ['Vengeance DH', 'demon-hunter'],
  ['Dévoreur DH', 'demon-hunter'],
  ['Dévastation DH', 'demon-hunter'],
  ['BM Hunter', 'hunter'],
  ['MM Hunter', 'hunter'],
  ['BM Chasseur', 'hunter'],
  ['MM Chasseur', 'hunter'],
  ['Aug Evoker', 'evoker'],
  ['Aug Évocateur', 'evoker'],
  ['Enhance Shaman', 'shaman'],
  ['Enhance Chaman', 'shaman'],
  ['Demo Warlock', 'warlock'],
  ['Demo Démoniste', 'warlock'],
  ['Destro Warlock', 'warlock'],
  ['Destro Démoniste', 'warlock'],
  ['Démoniste Affliction', 'warlock'],
  ['Démoniste Démonologie', 'warlock'],
  ['Démoniste Destruction', 'warlock'],
  ['Démonistes Affliction', 'warlock'],
  ['Démonistes Démonologie', 'warlock'],
  ['Démonistes Destruction', 'warlock'],
  ['Démoniste affliction', 'warlock'],
  ['Démoniste démonologie', 'warlock'],
  ['Démoniste destruction', 'warlock'],
  ['Assassination Rogue', 'rogue'],
  ['Outlaw Rogue', 'rogue'],
  ['Subtlety Rogue', 'rogue'],
  // Bare specs (class-tuning subheads: <strong>Fire</strong>, <strong>Arcanes</strong>…).
  // Ambiguous everyday words stay in AMBIGUOUS_BARE_SPECS + context gate.
  ['Maîtrise des bêtes', 'hunter'],
  ['Beast Mastery', 'hunter'],
  ['Marksmanship', 'hunter'],
  ['Précision', 'hunter'],
  ['Survie', 'hunter'],
  ['Survival', 'hunter'],
  ['Arcanes', 'mage'],
  ['Arcane', 'mage'],
  ['Fire', 'mage'],
  ['Feu', 'mage'],
  ['Frost', 'mage'], // override via lastClassSlug when under DK
  ['Givre', 'mage'],
  ['Affliction', 'warlock'],
  ['Demonology', 'warlock'],
  ['Démonologie', 'warlock'],
  ['Destruction', 'warlock'],
  ['Assassination', 'rogue'],
  ['Assassinat', 'rogue'],
  ['Outlaw', 'rogue'],
  // Legacy FR labels (renamed to Outlaw in fixClassNameMistakes before colorize)
  ['Hors-la-loi', 'rogue'],
  ['Subtlety', 'rogue'],
  ['Finesse', 'rogue'],
  ['Elemental', 'shaman'],
  ['Élémentaire', 'shaman'],
  ['Enhancement', 'shaman'],
  ['Amélioration', 'shaman'],
  ['Retribution', 'paladin'],
  ['Vindicte', 'paladin'],
  // Warrior bare specs (class-tuning subheads: <strong>Armes</strong> …)
  ['Armes', 'warrior'],
  ['Arms', 'warrior'],
  ['Fureur', 'warrior'],
  ['Fury', 'warrior'],
  // Protection shared with Paladin — lastClassSlug remaps under Guerrier
  ['Protection', 'paladin'],
  ['Blood', 'death-knight'],
  ['Sang', 'death-knight'],
  ['Unholy', 'death-knight'],
  ['Impie', 'death-knight'],
  ['Shadow', 'priest'],
  ['Ombre', 'priest'],
  ['Holy', 'paladin'], // lastClassSlug can remap to priest
  ['Sacré', 'paladin'],
  // Druid bare specs
  ['Équilibre', 'druid'],
  ['Equilibre', 'druid'],
  ['Balance', 'druid'],
  ['Farouche', 'druid'],
  ['Feral', 'druid'],
  ['Gardien', 'druid'],
  ['Guardian', 'druid'],
  ['Restauration', 'druid'], // lastClassSlug remaps under Chaman
  // Spec alone. Ambiguous ones (Augmentation, Préservation, …) are gated in
  // isLikelyClassOrSpecReference so "augmentation des PV" is never colored.
  ['Tisse-brume', 'monk'],
  ['Marche-vent', 'monk'],
  ['Maître brasseur', 'monk'],
  ['Maitre brasseur', 'monk'],
  ['Brasseur', 'monk'],
  ['Mistweaver', 'monk'],
  ['Windwalker', 'monk'],
  ['Brewmaster', 'monk'],
  ['Dévoreur', 'demon-hunter'],
  ['Devourer', 'demon-hunter'],
  // FR "Dévastation" = DH Havoc OR Evoker Devastation — default DH, remapped by lastClassSlug
  ['Dévastation', 'demon-hunter'],
  // EN: Devastation = Evoker only; Havoc = DH only
  ['Devastation', 'evoker'],
  ['Havoc', 'demon-hunter'],
  ['Augmentation', 'evoker'],
  ['Préservation', 'evoker'],
  ['Preservation', 'evoker'],
  ['Discipline', 'priest']
].sort((a, b) => b[0].length - a[0].length);

/** Bare labels whose class color depends on the last class heading in the article. */
const SPEC_PARENT_OPTIONS = {
  frost: ['mage', 'death-knight'],
  givre: ['mage', 'death-knight'],
  fire: ['mage'],
  feu: ['mage'],
  arcane: ['mage'],
  arcanes: ['mage'],
  holy: ['paladin', 'priest'],
  sacré: ['paladin', 'priest'],
  sacre: ['paladin', 'priest'],
  shadow: ['priest'],
  ombre: ['priest'],
  protection: ['paladin', 'warrior'],
  restoration: ['shaman', 'druid'],
  restauration: ['shaman', 'druid'],
  survival: ['hunter'],
  survie: ['hunter'],
  fury: ['warrior'],
  fureur: ['warrior'],
  arms: ['warrior'],
  armes: ['warrior'],
  blood: ['death-knight'],
  sang: ['death-knight'],
  unholy: ['death-knight'],
  impie: ['death-knight'],
  affliction: ['warlock'],
  destruction: ['warlock'],
  demonology: ['warlock'],
  démonologie: ['warlock'],
  demonologie: ['warlock'],
  // FR Dévastation shared by DH Havoc + Evoker Devastation
  dévastation: ['demon-hunter', 'evoker'],
  devastation: ['demon-hunter', 'evoker'],
  vengeance: ['demon-hunter'],
  havoc: ['demon-hunter'],
  brasseur: ['monk'],
  brewmaster: ['monk'],
  'maître brasseur': ['monk'],
  'maitre brasseur': ['monk'],
  préservation: ['evoker'],
  preservation: ['evoker'],
  augmentation: ['evoker'],
  discipline: ['priest'],
  // Druid bare
  gardien: ['druid'],
  guardian: ['druid'],
  équilibre: ['druid'],
  equilibre: ['druid'],
  balance: ['druid'],
  farouche: ['druid'],
  feral: ['druid']
};

/**
 * Bare SPEC labels that are also everyday FR/EN words.
 * Only color with class context, as a whole heading, or not followed by de/du/des.
 */
const AMBIGUOUS_BARE_SPECS = new Set([
  'augmentation',
  'préservation',
  'preservation',
  'dévastation',
  'devastation',
  'brasseur',
  'protection',
  'survie',
  'survival',
  'ombre',
  'shadow',
  'feu',
  'fire',
  'givre',
  'frost',
  'fureur',
  'fury',
  'armes',
  'arms',
  'équilibre',
  'balance',
  'farouche',
  'feral',
  'gardien',
  'guardian',
  'sacré',
  'holy',
  'discipline',
  'vengeance',
  'havoc',
  // Common FR/EN words that double as specs — only color as whole node / after class name
  'précision',
  'precision',
  'marksmanship',
  'destruction',
  'affliction',
  'sang',
  'blood',
  'finesse',
  'amélioration',
  'enhancement',
  'élémentaire',
  'elemental',
  'arcane',
  'arcanes'
]);

/**
 * Bare CLASS labels that double as common nouns (FR especially).
 * Require Title Case / ALL CAPS, reject "chasseur de trésors", allow "Chasseur :" headers.
 */
const AMBIGUOUS_BARE_CLASSES = new Set([
  'chasseur',
  'hunter',
  'mage',
  'moine',
  'monk',
  'guerrier',
  'warrior',
  'voleur',
  'rogue',
  'prêtre',
  'priest',
  'chaman',
  'shaman',
  'druide',
  'druid',
  'démoniste',
  'warlock',
  'paladin',
  'évocateur',
  'evoker'
]);

/** Common dungeon names (EN marketing + a few FR) promoted to section titles. */
const DUNGEON_NAMES = [
  'Ruby Life Pools',
  'Temple of Sethraliss',
  'Altar of Fangs',
  'Den of Nalorakk',
  'Murder Row',
  'Voidscar Arena',
  'The Blinding Vale',
  "Kings' Rest",
  'Kings’ Rest',
  'Operation: Mechagon',
  'The MOTHERLODE!!',
  'Theater of Pain',
  'The Necrotic Wake',
  'Mists of Tirna Scithe',
  'Halls of Atonement',
  'Tazavesh',
  'Priory of the Sacred Flame',
  'Cinderbrew Meadery',
  'Darkflame Cleft',
  'The Rookery',
  'The Stonevault',
  'Ara-Kara, City of Echoes',
  'City of Threads',
  'The Dawnbreaker',
  'Bassins de la Vie rubis',
  'Temple de Sethraliss'
].sort((a, b) => b.length - a.length);

function escapeAttr(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;');
}

function escapeHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escapeRe(s) {
  return String(s || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Match a class/spec label plus common plurals:
 * - first-word FR: Chevalier → Chevaliers de la mort
 * - last-word EN: Death Knight → Death Knights
 * - extra trailing s (LLM): maîtrise des bêtess, armess
 * Group 1 = full phrase; group 2 = extra s on single-word labels.
 */
function labelMatchSource(label) {
  const words = String(label || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '()';
  if (words.length === 1) {
    return `(${escapeRe(words[0])})(s)?`;
  }
  const first = `${escapeRe(words[0])}s?`;
  const middle = words.slice(1, -1).map(escapeRe).join('\\s+');
  const last = `${escapeRe(words[words.length - 1])}s?`;
  const inner = [first, middle, last].filter(Boolean).join('\\s+');
  return `(${inner})`;
}

/** Drop LLM extra "s" when the canonical label already ends with s (bêtess → bêtes). */
function normalizeLabelDisplay(canonical, captured, extraS) {
  const matched = extraS ? `${captured}${extraS}` : String(captured || '');
  const canon = String(canonical || '');
  if (/s$/i.test(canon) && matched.toLowerCase() === `${canon.toLowerCase()}s`) {
    return matched.slice(0, -1);
  }
  return matched;
}

/**
 * Fix glued tags around inline HTML (links, strong, class chips…).
 * e.g. Overview</a>pour → Overview</a> pour
 *      Consultez<a → Consultez <a
 * Also drop erroneous French elision before EN proper nouns / link titles.
 */
function fixInlineSpacing(html) {
  let out = String(html || '');

  // 1) Bad elision BEFORE spacing (order matters)
  // l'<a>Midnight… → <a>Midnight…  (keep l'<a>Omnium / l'<a>Invitation for real FR)
  // Only known EN systems/expansions — never all Capitals (wiped "l'Omnium" in quest titles).
  const BAD_ELISION_EN =
    /^(Midnight|Dragonflight|Shadowlands|Classic|Overview|Story|Season|Patch|Heroic|Mythic|Normal|Raid|Delves|PTR|Hotfix|War Within|The\s)/i;
  out = out.replace(
    /\bl['’]\s*(<(?:a|span)\b[^<>]*>)([^<]*)/gi,
    (full, openTag, inner) => {
      const t = String(inner || '').replace(/^\s+/, '');
      if (BAD_ELISION_EN.test(t)) {
        return `${openTag}${inner}`;
      }
      return full;
    }
  );
  // l'Midnight / l’Overview as plain text (whitelist only)
  out = out.replace(
    /\bl['’](?=Midnight|Dragonflight|Shadowlands|Classic|Overview|Story|Season|Patch|Heroic|Mythic|Normal|Raid|Delves|PTR|Hotfix|War Within|The War Within)\b/g,
    ''
  );

  // 2) Spaces around inline tags (do NOT treat apostrophe as a "word" that needs space before <a)
  const openInline = 'a|strong|em|b|i|u|span|code|mark';
  out = out.replace(
    new RegExp(`([A-Za-zÀ-ÿ0-9])(<(?:${openInline})\\b)`, 'gi'),
    '$1 $2'
  );
  out = out.replace(
    new RegExp(`(<\\/(?:${openInline})>)([A-Za-zÀ-ÿ0-9])`, 'gi'),
    '$1 $2'
  );
  // Adjacent strong pairs
  out = out.replace(/<\/strong>\s*<strong>/gi, '</strong> <strong>');
  out = out.replace(/<\/em>\s*<em>/gi, '</em> <em>');
  out = out.replace(/(<\/(?:strong|em|a|span)>)([:!?])/gi, '$1 $2');

  // 2b) Colon glued to link / bare URL — FR: "préféré : <a>…" / "voir : https://…"
  // Fixes LLM output like "préféré:<a href=…>" or "préféré:https://…"
  out = out.replace(
    /([A-Za-zÀ-ÿ0-9%)\]»])\s*:\s*(?=<a\b)/gi,
    '$1 : '
  );
  out = out.replace(
    /([A-Za-zÀ-ÿ0-9%)\]»])\s*:\s*(?=https?:\/\/)/gi,
    '$1 : '
  );
  // Colon alone glued to link (no letter context left)
  out = out.replace(/:(?=<a\b)/g, ': ');
  out = out.replace(/:(?=https?:\/\/)/g, ': ');
  // Closing link glued to following punctuation already handled; ensure space after </a> before (
  out = out.replace(/(<\/a>)(?=[(«"“])/gi, '$1 ');

  // 3) Collapse double spaces in text nodes only
  out = out
    .split(/(<[^<>]+>)/g)
    .map((p) => (p.startsWith('<') ? p : p.replace(/ {2,}/g, ' ').replace(/^\s+|(?<!\s)\s+$/g, (m) => m)))
    .join('');
  // Clean "word  <a" double spaces created above
  out = out.replace(/ {2,}/g, ' ');
  return out;
}

/**
 * Known Wowhead BB tag names only. Do NOT strip arbitrary `[Word]` / `[Word Word]` —
 * Wowhead FR marks untranslated PTR spell names as `[Rattle]`, and a broad strip
 * emptied spell chips to icon-only (see news/382350).
 *
 * Layout-only tags (grid/box/model/…) that are not rendered → strip so readers
 * never see raw BB chrome. `[tabs]`/`[toggler]`/`[decor]` are converted in
 * markup; leftovers here are a safety net.
 */
const LEFTOVER_BB_TAGS = [
  'div', 'center', 'b', 'i', 'u', 's', 'code', 'quote', 'ul', 'ol', 'li',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'img', 'url', 'icon', 'table', 'tr', 'td',
  'th', 'toc', 'db', 'cta-button', 'screenshot', 'video', 'spell', 'item', 'npc',
  'object', 'currency', 'achievement', 'faction', 'title', 'small', 'html',
  'color', 'size', 'font', 'list', 'listitem', 'hr', 'br', 'p', 'span',
  // Wowhead layout / widget chrome (unsupported → strip, never show raw)
  // box-highlight BEFORE box (alternation left-to-right; else `box` leaves `-highlight…]`)
  // anchor: converted to <a id> first in stripLeftoverBbMarkup; residual → strip
  'box-highlight', 'tabs', 'tab', 'toggler', 'grid', 'box', 'decor', 'model', 'large', 'pad', 'section',
  'columns', 'column', 'row', 'cell', 'card', 'slider', 'carousel', 'gallery',
  'outfit', 'itemset', 'pin', 'float', 'clear', 'iframe', 'html5', 'script',
  'style', 'nocolor', 'bc', 'time', 'date', 'user', 'achievementpoints',
  'sup', 'sub', 'map', 'pin', 'spoiler', 'anchor'
].join('|');

/**
 * Strip leftover Wowhead BB that slipped past the converter (esp. [div align=center]).
 * Only known BB tag names — never bare `[Proper Noun]` spell/item labels.
 */
/**
 * Collapse nested anchors that share the same href (common on Blizzard FAQ copy):
 *   <a href="U" …><a href="U" …>U</a></a>  →  <a href="U" …>U</a>
 */
function unwrapNestedDuplicateAnchors(html) {
  let out = String(html || '');
  // Repeat a few times in case of deeper nesting
  for (let i = 0; i < 4; i += 1) {
    const next = out.replace(
      /<a\b([^<>]{0,2000}?\bhref="([^"<>]{1,2000})"[^<>]{0,2000})>\s*<a\b([^<>]{0,2000}?\bhref="\2"[^<>]{0,2000})>((?:(?!<\/?a\b)[\s\S]){0,20000}?)<\/a>\s*<\/a>/gi,
      '<a$1>$4</a>'
    );
    if (next === out) break;
    out = next;
  }
  return out;
}

function stripLeftoverBbMarkup(html) {
  let out = String(html || '');
  // Wowhead deep-link landmarks before generic leftover strip
  try {
    const { convertAnchorBb } = require('./wow-news-markup');
    out = convertAnchorBb(out);
  } catch {
    /* ignore */
  }
  // Footnotes: [sup]***[/sup] / [sub]…[/sub] (Adventure Guide, patch notes)
  out = replaceUpToLast(/\[\/sup\]/gi, out, /\[sup\]([\s\S]*?)\[\/sup\]/gi, '<sup>$1</sup>');
  out = replaceUpToLast(/\[\/sub\]/gi, out, /\[sub\]([\s\S]*?)\[\/sub\]/gi, '<sub>$1</sub>');
  // Center wrappers already half-parsed as text
  out = replaceUpToLast(/\]\s*/g, out,
    /<p>\s*\[div[^\]]*align\s*=\s*["']?center["']?[^\]]*\]\s*/gi,
    '<p class="news-center">'
  );
  out = out.replace(/\[div\s+align\s*=\s*["']?center["']?\s*\]/gi, '');
  out = out.replace(/\[\/div\]/gi, '');
  out = replaceUpToLast(/\]/g, out, /\[div[^\]]*\]/gi, '');

  // [model …] often half-linkified (] lands inside <a href="…jpg][/model]">)
  out = replaceUpToLast(/\[\/model\]/gi, out, /\[model\b[\s\S]*?\[\/model\]/gi, '');
  out = out.replace(/\[model\b[^\n<\]]{0,300}(?:\]|$)/gi, '');
  out = out.replace(/\]?\[\/model\]/gi, '');
  // Broken model leftovers as anchor text/href tails
  out = replaceUpToLast(/<\/a>/gi, out,
    /<a\b[^<>]*href="[^"]*\[\/?model[^\"]*"[^<>]*>[\s\S]*?<\/a>/gi,
    ''
  );
  out = out.replace(/(?<!\s)\s*\]?\[\/model\]/gi, '');

  // Orphan tail after partial strip/linkify of [model img=…]:
  //   </figure> <p>" target="_blank" rel="noopener noreferrer">http://…/view-in-model-viewer-800.jpg</a>
  // Must NOT match real <a href="…" target="_blank">URL</a> (quote before target is from href).
  out = out.replace(
    /((?:<\/[a-z][a-z0-9]*\s*>|<p\b[^<>]*>)\s*)"\s*target="_blank"\s+rel="noopener noreferrer">\s*https?:\/\/[^<]*<\/a>/gi,
    '$1'
  );
  // Full anchors that only point at the Wowhead model-viewer button art (UI chrome, not content)
  out = replaceUpToLast(/<\/a>/gi, out,
    /<a\b[^<>]*href="[^"]*view-in-model-viewer[^"]*"[^<>]*>[\s\S]*?<\/a>/gi,
    ''
  );
  // Bare leftover model-viewer button URLs / figures (not real article media)
  out = out.replace(
    /<figure\b[^<>]*>\s*<img\b[^<>]*view-in-model-viewer[^<>]*>\s*<\/figure>/gi,
    ''
  );
  out = out.replace(
    /https?:\/\/(?:www\.)?wow\.zamimg\.com\/images\/news\/view-in-model-viewer[^\s<"']*/gi,
    ''
  );

  // Self-closing / void layout widgets: [decor=21101 card], [card …]
  out = replaceUpToLast(/\]/g, out, /\[(?:decor|card)(?:=[^\]]*)?(?:\s[^\]]*)?\]/gi, '');

  // Remaining known BB tags only (open/close, optional =attrs or space attrs)
  const known = new RegExp(
    `\\[\\/?(?:${LEFTOVER_BB_TAGS})(?:=[^\\]]*)?(?:\\s[^\\]]*)?\\]`,
    'gi'
  );
  out = replaceUpToLast(/\]/g, out, known, '');

  // Empty shells left after stripping layout chrome
  out = out.replace(/<p>\s*<\/p>/gi, '');
  out = out.replace(/<div class="news-center">\s*<\/div>/gi, '');
  out = out.replace(/<div class="news-list-fallback">\s*<\/div>/gi, '');
  // Paragraphs that only contained whitespace / orphan brackets / quote crumbs
  out = out.replace(/<p>\s*[\[\]"'\s]*<\/p>/gi, '');
  return out;
}

/**
 * Convert broken / leftover image markup into real <figure><img>.
 */
function repairImagesInHtml(html) {
  let out = String(html || '');

  // Leftover BB: [img src=URL …] or [img src=<a href=…>
  out = replaceUpToLast(/\]/g, out, /\[img([^\]]*)\](?:(?:(?!\[img\b)[\s\S])*?\[\/img\])?/gi, (full, attrs = '') => {
    const m = String(attrs).match(/https?:\/\/[^\s\]"'<>]+/i)
      || String(full).match(/https?:\/\/[^\s\]"'<>]+/i);
    if (!m) return '';
    const src = m[0].replace(/[),.;]+$/g, '');
    return `<figure class="news-figure"><img src="${escapeAttr(src)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer"></figure>`;
  });

  // <a href="image.png">…anything…</a> where href is clearly media → figure
  out = replaceUpToLast(/<\/a>/gi, out,
    /<a\b[^<>]*href="(https?:\/\/[^"]+)"[^<>]*>[\s\S]*?<\/a>/gi,
    (full, href) => {
      const isMedia =
        /\.(png|jpe?g|gif|webp)(\?|$)/i.test(href)
        || /\/cms\/content_entry_media\//i.test(href)
        || /wow\.zamimg\.com\/uploads/i.test(href);
      if (!isMedia) return full;
      // Don't convert if the link has meaningful non-URL text (caption-style rare)
      const text = stripTags(full).replace(href, '').trim();
      if (text && text.length > 8 && !/\[img/i.test(text) && !/^https?:\/\//i.test(text)) {
        // keep as link but still show image above if label is empty-ish
        return full;
      }
      return `<figure class="news-figure"><img src="${escapeAttr(href)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer"></figure>`;
    }
  );

  // Bare image URLs on their own line / paragraph
  out = out.replace(
    /<p>\s*(https?:\/\/[^\s<]+\.(?:png|jpe?g|gif|webp)(?:\?[^\s<]*)?)\s*<\/p>/gi,
    (_, src) => `<figure class="news-figure"><img src="${escapeAttr(src)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer"></figure>`
  );

  return out;
}

/**
 * Promote dungeon / section <strong> blocks to real headings for TOC + readability.
 */
function promoteStructure(html) {
  let out = String(html || '');
  let hCounter = 0;
  const usedIds = new Set();

  function makeId(text, level) {
    hCounter += 1;
    let base = `sec-${hCounter}-${slugifyHeading(text)}`;
    while (usedIds.has(base)) {
      hCounter += 1;
      base = `sec-${hCounter}-${slugifyHeading(text)}`;
    }
    usedIds.add(base);
    return base;
  }

  // Collect existing ids so we don't collide
  for (const m of out.matchAll(/\bid="([^"]+)"/gi)) usedIds.add(m[1]);

  // Section banners like "Dungeon Update" / "Mise à jour des donjons"
  const sectionTitles = [
    'Dungeon Update',
    'Mise à jour des donjons',
    'Mises à jour des donjons',
    'Dungeon Changes',
    'Changements de donjons',
    'Classes',
    'Player versus Player',
    'Joueur contre Joueur',
    'World Bosses',
    'Boss de monde'
  ];
  for (const title of sectionTitles) {
    const re = new RegExp(
      `<p>\\s*<strong>\\s*(${title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})\\s*</strong>\\s*</p>`,
      'gi'
    );
    out = out.replace(re, (_, t) => {
      const id = makeId(t, 2);
      return `<h2 class="news-h2" id="${id}">${t}</h2>`;
    });
  }

  // Dungeon names: <p><strong>Ruby Life Pools</strong></p> → h2
  for (const name of DUNGEON_NAMES) {
    const re = new RegExp(
      `<p>\\s*<strong>\\s*(${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})\\s*</strong>\\s*</p>`,
      'gi'
    );
    out = out.replace(re, (_, t) => {
      const id = makeId(t, 2);
      return `<h2 class="news-h2 news-h2--dungeon" id="${id}">${t}</h2>`;
    });
    // Also bare <strong>Name</strong> not already in a heading (between blocks)
    const re2 = new RegExp(
      `(?<!</h[23]>)(?<!<h[23][^<>]*>)<strong>\\s*(${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})\\s*</strong>(?!\\s*</h)`,
      'gi'
    );
    // Simpler approach without lookbehind for older node: paragraph-wrapped only is enough
  }

  // Boss / ability lines that sit as orphan text before a list:
  // "Hailbombs" / "Merektha" / "Tempest Winds" as bare text nodes → h3 when short
  // Pattern: (end of block) Name (start of ul)
  out = out.replace(
    /(<\/(?:ul|ol|p|h2|h3)>)\s*([A-ZÀ-Ÿ][A-Za-zÀ-ÿ0-9'’\-]+(?:\s+[A-ZÀ-Ÿ][A-Za-zÀ-ÿ0-9'’\-]+){0,5})\s*(?=<ul\b)/g,
    (full, close, name) => {
      const plain = name.trim();
      if (plain.length < 3 || plain.length > 48) return full;
      // Skip if looks like a sentence
      if (/[.!?]$/.test(plain) || /^(The|Les|Des|Une?|And|Et)\s/i.test(plain) && plain.split(/\s+/).length > 4) {
        return full;
      }
      // Skip dungeon names already handled
      if (DUNGEON_NAMES.some((d) => d.toLowerCase() === plain.toLowerCase())) {
        const id = makeId(plain, 2);
        return `${close}\n<h2 class="news-h2 news-h2--dungeon" id="${id}">${escapeHtml(plain)}</h2>\n`;
      }
      const id = makeId(plain, 3);
      return `${close}\n<h3 class="news-h3 news-h3--boss" id="${id}">${escapeHtml(plain)}</h3>\n`;
    }
  );

  // Nested broken lists: promote first <li><strong?>Boss or bare boss at start of li with inner p
  // <li>BossName\n<p>Ability</p> → structure as boss subhead
  out = out.replace(
    /<li>\s*([A-ZÀ-Ÿ][A-Za-zÀ-ÿ0-9'’\-\s]{2,40}?)\s*(<p>)/g,
    (full, boss, p) => {
      const plain = boss.trim();
      if (plain.split(/\s+/).length > 6) return full;
      return `<li class="news-boss-block"><div class="news-boss-name">${escapeHtml(plain)}</div>${p}`;
    }
  );

  // Clean illegal nesting leftovers: </ul></p> → </ul>
  out = out.replace(/<\/ul>\s*<\/p>/gi, '</ul>');
  out = out.replace(/<\/ol>\s*<\/p>/gi, '</ol>');
  out = out.replace(/<p>\s*<ul/gi, '<ul');
  out = out.replace(/<p>\s*<ol/gi, '<ol');

  return out;
}

/**
 * Merge split class/spec strong pairs so "Chevalier de la mort" + "Sang" color as one unit.
 */
function mergeClassSpecStrongPairs(html) {
  const pairs = [
    ['Chevalier de la mort', 'Sang|Givre|Impie'],
    ['Death Knight', 'Blood|Frost|Unholy'],
    ['Chasseur de démons', 'Dévastation|Vengeance|Dévoreur'],
    ['Demon Hunter', 'Havoc|Vengeance|Devourer'],
    ['Chaman', 'restauration|élémentaire|amélioration|Restauration|Élémentaire|Amélioration'],
    ['Shaman', 'Restoration|Elemental|Enhancement'],
    ['Druide', 'restauration|équilibre|farouche|gardien|Restauration|Équilibre|Farouche|Gardien'],
    ['Druid', 'Restoration|Balance|Feral|Guardian'],
    ['Moine', 'maître brasseur|maitre brasseur|brasseur|tisse-brume|marche-vent|Brasseur|Tisse-brume|Marche-vent|Maître brasseur'],
    ['Monk', 'Brewmaster|Mistweaver|Windwalker'],
    ['Paladin', 'sacré|protection|vindicte|Sacré|Protection|Vindicte|Holy|Retribution'],
    ['Prêtre', 'discipline|sacré|ombre|Discipline|Sacré|Ombre'],
    ['Priest', 'Discipline|Holy|Shadow'],
    ['Guerrier', 'armes|fureur|protection|Armes|Fureur|Protection'],
    ['Warrior', 'Arms|Fury|Protection'],
    ['Évocateur', 'augmentation|dévastation|préservation|Augmentation|Dévastation|Préservation'],
    ['Evoker', 'Augmentation|Devastation|Preservation'],
    ['Chasseur', 'maîtrise des bêtes|précision|survie|Maîtrise des bêtes|Précision|Survie'],
    ['Hunter', 'Beast Mastery|Marksmanship|Survival'],
    ['Mage', 'arcanes|feu|givre|Arcanes|Feu|Givre|Arcane|Fire|Frost'],
    ['Démoniste', 'affliction|démonologie|destruction|Affliction|Démonologie|Destruction'],
    ['Warlock', 'Affliction|Demonology|Destruction'],
    ['Voleur', 'assassinat|Outlaw|finesse|Assassinat|Hors-la-loi|Bandit|Finesse'],
    ['Rogue', 'Assassination|Outlaw|Subtlety']
  ];
  let out = String(html || '');
  for (const [cls, specs] of pairs) {
    const re = new RegExp(
      `<strong>\\s*(${cls.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\$&')})\\s*</strong>\\s*<strong>\\s*(${specs})\\s*</strong>`,
      'gi'
    );
    out = out.replace(re, '<strong>$1 $2</strong>');
    // Spec-then-class (EN raid comps / leftover EN order): <strong>Arms</strong><strong>Warrior</strong>
    const clsPlural = cls.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + (/\s/.test(cls) ? '' : 's?');
    const reRev = new RegExp(
      `<strong>\\s*(${specs})\\s*</strong>\\s*<strong>\\s*(${clsPlural})\\s*</strong>`,
      'gi'
    );
    out = out.replace(reRev, '<strong>$1 $2</strong>');
  }
  return out;
}

/** Remove existing news-class spans so we can re-colorize cleanly (fixes false positives). */
function stripClassColorSpans(html) {
  let out = String(html || '');
  // Nested-safe-ish iterative unwrap
  for (let i = 0; i < 6; i += 1) {
    const next = replaceUpToLast(/<\/span>/gi, out,
      /<span\b[^<>]*\bnews-class\b[^<>]*>([\s\S]*?)<\/span>/gi,
      '$1'
    );
    if (next === out) break;
    out = next;
  }
  return out;
}

/** Bare single-token labels that exist only as specs (not also class names). */
function isBareSpecOnlyLabel(label) {
  const lower = String(label || '').toLowerCase();
  if (!lower || /\s/.test(lower)) return false;
  const inSpec = SPEC_LABELS.some(([n]) => String(n).toLowerCase() === lower);
  if (!inSpec) return false;
  const inClass = CLASS_LABELS.some(([n]) => String(n).toLowerCase() === lower);
  return !inClass;
}

/**
 * Class slug if `afterText` starts with a class name (" Évocateurs", " Warriors").
 * Longest CLASS_LABELS first so "Chasseur de démons" wins over "Chasseur".
 */
function classSlugImmediatelyAfter(afterText) {
  const after = String(afterText || '').replace(/^\s+/, '');
  if (!after) return null;
  for (const [label, slug] of CLASS_LABELS) {
    const re = new RegExp(`^${labelMatchSource(label)}(?![\\p{L}\\p{N}_])`, 'iu');
    if (re.test(after)) return slug;
  }
  return null;
}

/** Class slug if `beforeText` ends with a class name ("Chevaliers de la mort ", "Chasseur "). */
function classSlugImmediatelyBefore(beforeText) {
  const before = String(beforeText || '').replace(/(?<!\s)\s+$/, '');
  if (!before) return null;
  for (const [label, slug] of CLASS_LABELS) {
    const re = new RegExp(`(?<![\\p{L}\\p{N}_])${labelMatchSource(label)}$`, 'iu');
    if (re.test(before)) return slug;
  }
  return null;
}

function normalizeSpecKey(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[\s-]+/g, ' ')
    .replace(/s+$/u, '')
    .trim();
}

/** True when a bare spec belongs to this class (Vengeance → DH, maître brasseur → monk). */
function specFitsClassSlug(specText, classSlug) {
  const slug = String(classSlug || '').toLowerCase();
  if (!slug || !specText) return false;
  const key = normalizeSpecKey(specText);
  const rawLower = String(specText || '').toLowerCase();
  const parents = SPEC_PARENT_OPTIONS[rawLower] || SPEC_PARENT_OPTIONS[key];
  if (parents) return parents.includes(slug);
  for (const [label, specSlug] of SPEC_LABELS) {
    if (normalizeSpecKey(label) !== key) continue;
    if (CLASS_LABELS.some(([n]) => n.toLowerCase() === label.toLowerCase())) continue;
    if (specSlug === slug) return true;
  }
  return false;
}

/** Class of the chip just before "et/ou/and/or" in the current text node. */
function classSlugFromPrecedingChip(before, tokens) {
  const m = String(before || '').match(/\uE000(\d+)\uE001\s*(?:,|et|ou|and|or)\s*$/i);
  if (!m) return null;
  const html = (tokens && tokens[Number(m[1])]) || '';
  return ((html.match(/\bnews-class--([a-z0-9-]+)/i) || [])[1] || null);
}

/**
 * True when this match is a real class/spec reference, not a common noun.
 * e.g. reject "augmentation des points de vie", keep stand-alone heading "Préservation".
 * Full multi-word labels ("Chaman restauration", "Chasseur de démons") skip this gate.
 *
 * Bare specs (Gardien, Fire, Brasseur, …) are colored ONLY when:
 * - paired with a class name in the same phrase, or
 * - the whole text node is just that bare spec under a class section (lastClassSlug).
 * NPC/boss names like "Corrompu Gardien" / "Corrupted Guardian" must never paint.
 */
function isLikelyClassOrSpecReference(label, match, text, index, opts = {}) {
  const matchLower = String(match || '').toLowerCase();
  const labelLower = String(label || '').toLowerCase();
  // Multi-word labels (class + spec, or DH full name) are unambiguous references
  if (/\s/.test(label)) return true;

  const lastClassSlug = opts.lastClassSlug || null;
  const isAmbiguousSpec = AMBIGUOUS_BARE_SPECS.has(labelLower) || AMBIGUOUS_BARE_SPECS.has(matchLower);
  const isAmbiguousClass = AMBIGUOUS_BARE_CLASSES.has(labelLower) || AMBIGUOUS_BARE_CLASSES.has(matchLower);
  const isSpecOnly = isBareSpecOnlyLabel(label) || isBareSpecOnlyLabel(match);

  const after = text.slice(index + match.length, index + match.length + 36);
  const before = text.slice(Math.max(0, index - 48), index);
  const beforeTrim = before.replace(/(?<!\s)\s+$/g, '');
  const conjClassSlug = classSlugFromPrecedingChip(before, opts.tokens);

  // Genre terms, not the class: "Rogue-lite" / "Rogue lite" / "Voleur-lite"
  if (/rogue|voleur/i.test(labelLower) && /^\s*(?:-\s*)?lites?\b/i.test(after)) return false;

  // After class name: "Évocateur Augmentation", "Chevaliers de la mort Sang", "Chasseur maîtrise des bêtes"
  const afterClassName = Boolean(classSlugImmediatelyBefore(before));
  // Spec then class (EN order / leftover EN class): "Préservation Évocateurs", "Armes Warriors"
  const beforeClassName = Boolean(classSlugImmediatelyAfter(after));
  const afterSameClassConjunction = Boolean(
    conjClassSlug && specFitsClassSlug(match, conjClassSlug)
  );

  // --- Bare specs: require class context (user rule: color only class+spec talk) ---
  if (isSpecOnly) {
    if (afterClassName || beforeClassName) {
      const cls = classSlugImmediatelyBefore(before) || classSlugImmediatelyAfter(after);
      // "Chasseur de démons Démonologie" is a Warlock mistranslation, not a DH spec
      if (cls && !specFitsClassSlug(match, cls)) return false;
      return true;
    }
    if (afterSameClassConjunction) return true;
    // "augmentation des PV", "Gardien de Lumière", "Fire of the …"
    if (/^\s*(de|du|des|d'|d’|de la|de l'|of|to|the|le|la|les)\b/i.test(after)) return false;
    if (/^\s*(multiplicative|additive|linéaire|linear|globale|global)\b/i.test(after)) return false;
    // Title-case token immediately before → NPC/boss adjective ("Corrompu Gardien")
    if (/[A-ZÀ-Ÿ][A-Za-zÀ-ÿ'’\-]+$/.test(beforeTrim)) return false;
    // Whole node is only the bare spec under the matching class section
    if (text.trim().toLowerCase() === matchLower && lastClassSlug) {
      const parents = SPEC_PARENT_OPTIONS[matchLower] || SPEC_PARENT_OPTIONS[labelLower];
      if (!parents || parents.includes(lastClassSlug)) return true;
    }
    return false;
  }

  if (!isAmbiguousSpec && !isAmbiguousClass) return true;

  if (afterClassName || beforeClassName || afterSameClassConjunction) return true;

  // Entire text node is just the label (section heading / strong chip) — classes only here
  if (text.trim().toLowerCase() === matchLower) return true;

  if (isAmbiguousSpec) {
    // French "augmentation des/du/de …" = increase of …, not the Evoker spec
    if (/^\s*(de|du|des|d'|d’|de la|de l'|of|to)\b/i.test(after)) return false;
    if (/^\s*(multiplicative|additive|linéaire|linear|globale|global)\b/i.test(after)) return false;
    // Mid-sentence lowercase common noun
    if (match[0] === match[0].toLowerCase()) return false;
    const afterRest = after.replace(/^\s+/, '');
    if (!afterRest || /^[.,;:!?)\]]/.test(afterRest)) return true;
    return false;
  }

  // Ambiguous bare class (Chasseur, Mage, …)
  // Reject "chasseur de trésors" (longer "Chasseur de démons" already matched as multi-word)
  if (/^\s+de\b/i.test(after)) return false;
  // Compound proper names, not the class: "Treasure Hunter", "Treasure Chasseur", "Bounty Hunter"
  if (
    isAmbiguousClass
    && /hunter|chasseur/i.test(labelLower)
    && /\b(treasure|trésor|trésors|bounty|prime|shadow\s*hunter|chasseur\s*de)\s*$/i.test(before)
  ) {
    return false;
  }
  // "… Hunter" when the whole node is a renown/track title (e.g. "Treasure Hunter")
  if (
    isAmbiguousClass
    && /hunter|chasseur/i.test(labelLower)
    && /\b(treasure|trésor)\s+$/i.test(before)
  ) {
    return false;
  }
  // Warlock pet: Felhunter / Chasseur corrompu (never the Hunter class)
  if (isAmbiguousClass && /hunter|chasseur/i.test(labelLower)) {
    if (/^\s+corrompu\b/i.test(after)) return false;
    if (/\b(fel|gangr[ée]?)\s*$/i.test(before)) return false;
  }
  // NPC / creature names: "Sandswept Hunter", "Fel Hunter", "Warp Hunter"
  // Require a determiner or start of node before coloring bare Hunter/Chasseur mid-sentence.
  if (isAmbiguousClass && /hunter|chasseur/i.test(labelLower)) {
    const beforeTrim = before.replace(/(?<!\s)\s+$/g, '');
    const hasDeterminer =
      /(^|[\s(«"“'’])(the|a|an|le|la|les|un|une|du|des|au|aux|this|that|ces?|cet|cette)\s*$/i.test(
        `${before} `
      )
      || beforeTrim === ''
      || /[:\-–—]\s*$/.test(before);
    // Title-case word immediately before → almost always a proper-name modifier
    if (/[A-ZÀ-Ÿ][A-Za-zÀ-ÿ'’\-]+$/.test(beforeTrim) && !hasDeterminer) {
      return false;
    }
    // Lowercase adjective/noun immediately before (sandswept-style after LLM lowercasing)
    if (/[a-zà-ÿ]{3,}$/.test(beforeTrim) && !hasDeterminer) {
      return false;
    }
  }
  // Lowercase mid-sentence common noun
  if (match[0] === match[0].toLowerCase()) return false;
  // Title Case / ALL CAPS: treat as class reference ("le Chaman a reçu", "CHASSEUR", "Chasseur :")
  return true;
}

/**
 * Colorize class / spec names in HTML text nodes (skip tags, spell chips).
 * Only colors real class/spec references — not common words like "augmentation".
 */
// #147 perf: precompile class/spec label regexes once (was: new RegExp per label × per text node)
const COLORIZE_LABEL_RES = (() => {
  const all = [...SPEC_LABELS, ...CLASS_LABELS];
  return all.map(([label, slug]) => [
    label,
    slug,
    new RegExp('(?<![\\p{L}\\p{N}_])' + labelMatchSource(label) + '(?![\\p{L}\\p{N}_])', 'giu')
  ]);
})();

function colorizeClassNames(html) {
  html = stripClassColorSpans(html);
  html = mergeClassSpecStrongPairs(html);
  const parts = String(html || '').split(/(<[^<>]+>)/g);
  let insideSkip = 0; // news-spell, news-wh-item, news-class, news-entity, …
  // #147 v2: dungeon journal blocks mention "Mage" hundreds of times — skip colorize inside
  let newsDjDepth = 0;
  let lastClassSlug = null;
  const out = [];

  for (const part of parts) {
    if (part.startsWith('<')) {
      const isClose = /^<\//.test(part);
      if (newsDjDepth === 0) {
        if (!isClose && /\bnews-dj\b(?!__)/.test(part)) newsDjDepth = 1;
      } else if (!isClose && /^<(div|section|article|aside)\b/i.test(part)) {
        newsDjDepth += 1;
      } else if (isClose && /^<\/(div|section|article|aside)>/i.test(part)) {
        newsDjDepth = Math.max(0, newsDjDepth - 1);
      }
      if (
        /^<(a|span)\b/i.test(part)
        && /news-spell|news-wh-item|news-class|news-boss|news-entity|news-npc|news-item__name|news-bluetweet/i.test(part)
      ) {
        insideSkip += 1;
        // Track last class chip so bare "Fire"/"Givre" under a Mage/DK heading get the right color
        const cls = (part.match(/\bnews-class--([a-z0-9-]+)/i) || [])[1];
        if (cls && CLASS_COLOR_BY_SLUG[cls]) lastClassSlug = cls;
      }
      if (/^<\/(a|span)>/i.test(part) && insideSkip > 0) {
        insideSkip -= 1;
      }
      out.push(part);
      continue;
    }
    if (insideSkip > 0 || newsDjDepth > 0 || !part) {
      out.push(part);
      continue;
    }

    let text = part;
    // Do not paint class names inside [dragonflight-talent-calc=demon-hunter/…]
    const bbMask = maskWowheadBbTags(text);
    text = bbMask.masked;

    // Specs first (longer), then classes — regexes precompiled in COLORIZE_LABEL_RES
    const tokens = [];
    for (const [label, slug, re] of COLORIZE_LABEL_RES) {
      re.lastIndex = 0;
      text = text.replace(re, (...args) => {
        const full = args[0];
        const captured = args[1];
        // Group 2 (extra s) exists only on single-word labels; otherwise args[2] is the offset
        const extraS = typeof args[2] === 'string' ? args[2] : undefined;
        const offset = args[args.length - 2];
        if (full.includes('\uE000')) return full;
        const display = normalizeLabelDisplay(label, captured, extraS);
        if (!isLikelyClassOrSpecReference(label, full, text, offset, { lastClassSlug, tokens })) {
          return full;
        }
        let resolvedSlug = slug;
        const parents = SPEC_PARENT_OPTIONS[String(captured || '').toLowerCase()]
          || SPEC_PARENT_OPTIONS[String(label || '').toLowerCase()];
        const followingClassSlug = classSlugImmediatelyAfter(text.slice(offset + full.length));
        const precedingClassSlug = classSlugImmediatelyBefore(text.slice(0, offset));
        const conjClassSlug = classSlugFromPrecedingChip(text.slice(0, offset), tokens);
        const isClassLabel = CLASS_LABELS.some(([n]) => n.toLowerCase() === label.toLowerCase());
        if (!isClassLabel && followingClassSlug && specFitsClassSlug(captured || label, followingClassSlug)) {
          // "Préservation Évocateurs" / "Givre Mage" — color spec with the class that follows
          resolvedSlug = followingClassSlug;
        } else if (
          !isClassLabel
          && precedingClassSlug
          && specFitsClassSlug(captured || label, precedingClassSlug)
        ) {
          // "Chevaliers de la mort Sang", "Chasseur maîtrise des bêtes", "Évocateurs dévastation"
          resolvedSlug = precedingClassSlug;
        } else if (!isClassLabel && conjClassSlug && specFitsClassSlug(captured || label, conjClassSlug)) {
          // "Dévastation et Vengeance"
          resolvedSlug = conjClassSlug;
        } else if (parents && lastClassSlug && parents.includes(lastClassSlug)) {
          resolvedSlug = lastClassSlug;
        }
        if (CLASS_COLOR_BY_SLUG[resolvedSlug]) lastClassSlug = resolvedSlug;
        const idx = tokens.length;
        const color = CLASS_COLOR_BY_SLUG[resolvedSlug] || '#e4e4e7';
        tokens.push(
          `<span class="news-class news-class--${resolvedSlug}" style="color:${color}">${display}</span>`
        );
        return `\uE000${idx}\uE001`;
      });
    }
    text = text.replace(/\uE000(\d+)\uE001/g, (_, n) => tokens[Number(n)] || _);
    out.push(restoreWowheadBbTags(text, bbMask.tokens));
  }
  return out.join('');
}

/**
 * Repair class-color artifacts:
 * - orphan " s" after a class chip ("Druide</span> s")
 * - class chip + trailing spec ("DRUID</span> Restoration")
 * - section header class + first-li spec (PALADIN / Sacré)
 * - missing space after </strong> before <em>
 * - runaway letter runs ("augmentésssssssssss")
 */
function repairClassMarkupArtifacts(html) {
  let out = String(html || '');

  // 0) "Treasure Hunter" / "Treasure Chasseur" must never be class-colored
  out = out.replace(
    /\bTreasure\s*<span\b[^<>]*\bnews-class--hunter\b[^<>]*>\s*(Hunter|Chasseur)s?\s*<\/span>/gi,
    'Treasure Hunter'
  );
  out = out.replace(/\bTreasure\s+Chasseur\b/gi, 'Treasure Hunter');
  out = out.replace(
    /\bTrésor(?:s)?\s*<span\b[^<>]*\bnews-class--hunter\b[^<>]*>\s*Chasseurs?\s*<\/span>/gi,
    'Chasseur de trésors'
  );
  // NPC / creature "Sandswept Hunter", "Fel Hunter", … — strip false class color
  out = out.replace(
    /\b([A-ZÀ-Ÿ][A-Za-zÀ-ÿ'’\-]{2,})\s*<span\b[^<>]*\bnews-class--hunter\b[^<>]*>\s*(Hunter|Chasseur)s?\s*<\/span>/g,
    (full, mod, noun) => {
      if (/^(The|Le|La|Les|Un|Une|A|An|Beast|Marksmanship|Survival|Maîtrise|Précision|Survie)$/i.test(mod)) {
        return full;
      }
      return `${mod} ${noun}`;
    }
  );
  out = out.replace(
    /<span\b[^<>]*\bnews-class--hunter\b[^<>]*>\s*(Hunter|Chasseur)s?\s*<\/span>\s+corrompu\b/gi,
    (_, noun) => `${noun} corrompu`
  );
  out = out.replace(
    /\b(Fel|Gangr[ée]?)\s*<span\b[^<>]*\bnews-class--hunter\b[^<>]*>\s*(Hunter|Chasseur)s?\s*<\/span>/gi,
    (_, mod, noun) => `${mod} ${noun}`
  );
  // Boss/NPC "Corrompu Gardien" / "Corrupted Guardian" — never paint bare Guardian as Druid
  out = out.replace(
    /\b([A-ZÀ-Ÿ][A-Za-zÀ-ÿ'’\-]{2,})\s*<span\b[^<>]*\bnews-class--druid\b[^<>]*>\s*(Gardien|Guardian)s?\s*<\/span>/g,
    (full, mod, noun) => {
      if (/^(The|Le|La|Les|Un|Une|A|An|Druide|Druid|Balance|Équilibre|Feral|Farouche|Restauration|Restoration)$/i.test(mod)) {
        return full;
      }
      return `${mod} ${noun}`;
    }
  );

  // 0b) "The Evoker Discord" / "Évocateur Discord" → Discord then class
  out = out.replace(
    /\b(?:The|Le|La|Les)\s+(<span\b[^<>]*\bnews-class\b[^<>]*>[^<]+<\/span>)s?\s+Discord\b/gi,
    'le Discord $1'
  );
  out = out.replace(
    /(<span\b[^<>]*\bnews-class\b[^<>]*>[^<]+<\/span>)s?\s+Discord\b/gi,
    'Discord $1'
  );
  // Leftover EN conjunctions glued to class chips
  out = out.replace(
    /(<\/span>)\s*,?\s*\band\s+(<span\b[^<>]*\bnews-class)/gi,
    '$1 et $2'
  );
  out = out.replace(
    /(<\/span>)\s+\bor\s+(<span\b[^<>]*\bnews-class)/gi,
    '$1 ou $2'
  );
  // Elision before Évocateur chip
  out = out.replace(
    /\b[Ll]e\s+(<span\b[^<>]*\bnews-class--evoker\b[^<>]*>\s*Évocateur)/g,
    "L'$1"
  );
  // EN leftover inside class chips
  out = out.replace(
    /(<span\b[^<>]*\bnews-class--evoker\b[^<>]*>)\s*Evokers\s*(<\/span>)/gi,
    '$1Évocateurs$2'
  );
  out = out.replace(
    /(<span\b[^<>]*\bnews-class--evoker\b[^<>]*>)\s*Evoker\s*(<\/span>)/gi,
    '$1Évocateur$2'
  );
  out = out.replace(
    /<p>(<span\b[^<>]*\bnews-class\b[^<>]*>[^<]+<\/span>)\s+(font face|subissent|ont)\b/gi,
    '<p>Les $1 $2'
  );

  // 1) Orphan plural s after class chip
  out = out.replace(
    /(<span\b[^<>]*\bnews-class\b[^<>]*>)([^<]+?)(<\/span>)\s*s\b/gi,
    (_, open, name, close) => {
      const n = String(name).replace(/(?<!\s)\s+$/g, '');
      if (/s$/i.test(n)) return `${open}${n}${close}`;
      return `${open}${n}s${close}`;
    }
  );

  // 2) Class chip + EN/FR spec still outside the span (inside a strong heading)
  const classToken =
    'DRUIDES?|DRUIDS?|PALADINS?|PR[ÊE]TRES?|PRIESTS?|CHASSEURS DE D[ÉE]MONS|DEMON HUNTERS?|CHASSEURS?|HUNTERS?|MOINES?|MONKS?|[ÉE]VOCATEURS?|EVOKERS?|CHAMANS?|SHAMANS?|GUERRIERS?|WARRIORS?|MAGES?|D[ÉE]MONISTES?|WARLOCKS?|VOLEURS?|ROGUES?|CHEVALIERS? DE LA MORT|DEATH KNIGHTS?';
  const specToken =
    'Restoration|Restauration|Holy|Sacr[ée]|Protection|Retribution|Vindicte|Discipline|Shadow|Ombre|Blood|Sang|Frost|Givre|Unholy|Impie|Ma[îi]tre[\\s-]brasseur|Brewmaster|Brasseur|Mistweaver|Tisse-brume|Windwalker|Marche-vent|Elemental|[ÉE]l[ée]mentaire|Enhancement|Am[ée]lioration|Balance|[ÉE]quilibre|Feral|Farouche|Guardian|Gardien|Havoc|D[ée]vastation|Vengeance|Devourer|D[ée]voreur|Augmentation|Pr[ée]servation|Preservation|Affliction|Demonology|D[ée]monologie|Destruction|Arms|Armes|Fury|Fureur|Arcane|Arcanes|Fire|Feu|Ma[îi]trise\\s+des\\s+b[êe]tes|Beast Mastery|Marksmanship|Survival|Pr[ée]cision|Survie|Assassination|Outlaw|Subtlety|Assassinat|Hors-la-loi|Finesse';

  const niceClass = (c) => {
    const map = {
      DRUID: 'Druide', DRUIDE: 'Druide',
      PALADIN: 'Paladin',
      PRIEST: 'Prêtre', PRETRE: 'Prêtre', 'PRÊTRE': 'Prêtre',
      HUNTER: 'Chasseur', CHASSEUR: 'Chasseur',
      MONK: 'Moine', MOINE: 'Moine',
      EVOKER: 'Évocateur', EVOCATEUR: 'Évocateur', 'ÉVOCATEUR': 'Évocateur',
      SHAMAN: 'Chaman', CHAMAN: 'Chaman',
      WARRIOR: 'Guerrier', GUERRIER: 'Guerrier',
      MAGE: 'Mage',
      WARLOCK: 'Démoniste', DEMONISTE: 'Démoniste', 'DÉMONISTE': 'Démoniste',
      ROGUE: 'Voleur', VOLEUR: 'Voleur',
      'DEATH KNIGHT': 'Chevalier de la mort', 'DEATH KNIGHTS': 'Chevaliers de la mort',
      'CHEVALIER DE LA MORT': 'Chevalier de la mort', 'CHEVALIERS DE LA MORT': 'Chevaliers de la mort'
    };
    const key = String(c || '').toUpperCase().normalize('NFD').replace(/\p{M}/gu, '');
    const keyRaw = String(c || '').toUpperCase();
    return map[keyRaw] || map[key] || (c.charAt(0) + c.slice(1).toLowerCase());
  };
  const niceSpec = (s) => {
    const map = {
      HOLY: 'sacré', SACRE: 'sacré', 'SACRÉ': 'sacré',
      RESTORATION: 'restauration', RESTAURATION: 'restauration',
      PROTECTION: 'protection', RETRIBUTION: 'vindicte', VINDICTE: 'vindicte',
      DISCIPLINE: 'discipline', SHADOW: 'ombre', OMBRE: 'ombre',
      BLOOD: 'sang', SANG: 'sang', FROST: 'givre', GIVRE: 'givre',
      UNHOLY: 'impie', IMPIE: 'impie',
      BREWMASTER: 'brasseur', BRASSEUR: 'brasseur', 'MAITRE BRASSEUR': 'maître brasseur', 'MAÎTRE BRASSEUR': 'maître brasseur',
      MISTWEAVER: 'tisse-brume', 'TISSE-BRUME': 'tisse-brume',
      WINDWALKER: 'marche-vent', 'MARCHE-VENT': 'marche-vent',
      ELEMENTAL: 'élémentaire', ENHANCEMENT: 'amélioration',
      BALANCE: 'équilibre', FERAL: 'farouche', GUARDIAN: 'gardien',
      HAVOC: 'dévastation', VENGEANCE: 'vengeance', DEVOURER: 'dévoreur',
      AUGMENTATION: 'augmentation', PRESERVATION: 'préservation',
      AFFLICTION: 'affliction', DEMONOLOGY: 'démonologie', DESTRUCTION: 'destruction',
      ARMS: 'armes', FURY: 'fureur', ARCANE: 'arcanes', FIRE: 'feu',
      SURVIVAL: 'survie', MARKSMANSHIP: 'précision', 'BEAST MASTERY': 'maîtrise des bêtes',
      ASSASSINATION: 'assassinat', OUTLAW: 'Outlaw', 'HORS-LA-LOI': 'Outlaw', BANDIT: 'Outlaw', SUBTLETY: 'finesse'
    };
    const key = String(s || '').toUpperCase().normalize('NFD').replace(/\p{M}/gu, '');
    const keyRaw = String(s || '').toUpperCase();
    return map[keyRaw] || map[key] || String(s || '').toLowerCase();
  };

  out = out.replace(
    new RegExp(
      `(<span\\b[^<>]*\\bnews-class--([a-z0-9-]+)[^<>]*>)(${classToken})(<\\/span>)\\s*(${specToken})\\b`,
      'gi'
    ),
    (full, open, slug, cls, close, spec) => {
      if (slug && !specFitsClassSlug(spec, slug)) return full;
      return `${open}${niceClass(cls)} ${niceSpec(spec)}</span>`;
    }
  );

  // "Dévastation</span> et Vengeance" — second spec inherits the chip's class color
  out = out.replace(
    new RegExp(
      `(<span\\b[^<>]*\\bnews-class--([a-z0-9-]+)[^<>]*>)([^<]{1,80})<\\/span>\\s+(et|ou|and|or)\\s+(${specToken})s?\\b`,
      'gi'
    ),
    (full, open, slug, inner, conj, spec) => {
      if (!specFitsClassSlug(spec, slug)) return full;
      const color = CLASS_COLOR_BY_SLUG[slug] || '#e4e4e7';
      return `${open}${inner}</span> ${conj} <span class="news-class news-class--${slug}" style="color:${color}">${spec}</span>`;
    }
  );

  // Spec immediately before a class chip: "Préservation <span>Évocateurs</span>"
  out = out.replace(
    new RegExp(
      `(?<![\\p{L}\\p{N}_>])(${specToken})s?(?![\\p{L}\\p{N}_])\\s*(<span\\b[^<>]*\\bnews-class--[a-z0-9-]+[^<>]*>)([^<]{1,80})(<\\/span>)`,
      'giu'
    ),
    (full, spec, open, inner, close) => {
      if (!spec || spec[0] !== spec[0].toUpperCase()) return full;
      const innerTrim = String(inner || '').trim();
      if (innerTrim.toLowerCase().startsWith(String(spec).toLowerCase())) return full;
      const slug = ((open.match(/\bnews-class--([a-z0-9-]+)/i) || [])[1] || '');
      if (slug && !specFitsClassSlug(spec, slug)) return full;
      return `${open}${spec} ${innerTrim}${close}`;
    }
  );

  // Uncolored class immediately before a spec chip: "Chevaliers de la mort <span>Sang</span>"
  out = out.replace(
    new RegExp(
      `(?<![\\p{L}\\p{N}_>])(${classToken})(?![\\p{L}\\p{N}_])\\s*(<span\\b[^<>]*\\bnews-class\\b[^<>]*>)([^<]{1,80})(<\\/span>)`,
      'giu'
    ),
    (full, cls, open, inner, close) => {
      const innerTrim = String(inner || '').trim();
      if (innerTrim.toLowerCase().includes(String(cls).toLowerCase())) return full;
      return `${open}${niceClass(cls)} ${innerTrim}${close}`;
    }
  );

  // Adjacent chips of the same class ("Préservation" + "Évocateurs", "Mage" + "arcanes")
  for (let i = 0; i < 4; i += 1) {
    const next = out.replace(
      /<span\b([^<>]*\bnews-class--([a-z0-9-]+)[^<>]*)>([^<]+)<\/span>\s*<span\b[^<>]*\bnews-class--\2\b[^<>]*>([^<]+)<\/span>/gi,
      (_, attrs, _slug, a, b) => `<span${attrs}>${String(a).trim()} ${String(b).trim()}</span>`
    );
    if (next === out) break;
    out = next;
  }

  // 3) Section header ALLCAPS class + first list item bare spec
  // <strong><span>PALADIN</span></strong><ul><li><strong>Sacré</strong> → Paladin sacré in header
  out = out.replace(
    new RegExp(
      `(<strong>\\s*)(<span\\b[^<>]*\\bnews-class\\b[^<>]*>)(${classToken})(<\\/span>)(\\s*<\\/strong>)\\s*`
      + `(<ul\\b[^<>]*>\\s*<li\\b[^<>]*>\\s*)<strong>\\s*(${specToken})\\s*<\\/strong>`,
      'gi'
    ),
    (_, sOpen, spanOpen, cls, spanClose, sClose, ulLi, spec) =>
      `${sOpen}${spanOpen}${niceClass(cls)} ${niceSpec(spec)}${spanClose}${sClose}${ulLi}`
  );

  // 4) Spacing after closing strong/em/span
  out = out.replace(/<\/strong>\s*<em>/gi, '</strong> <em>');
  out = out.replace(/<\/strong>(?=[A-Za-zÀ-ÿ«"“])/gi, '</strong> ');
  out = out.replace(/<\/em>(?=[A-Za-zÀ-ÿ«"“])/gi, '</em> ');
  out = out.replace(/<\/span>(?=[A-Za-zÀ-ÿ])/gi, '</span> ');
  // "Druides</span>,<span" → space after comma between chips
  out = out.replace(/(<\/span>)\s*,\s*(?=<span\b)/gi, '$1, ');
  out = out.replace(/(<\/span>)\s+et\s+(?=<span\b)/gi, '$1 et ');

  // 5) Runaway repeated letters (LLM glitch): augmentésssssssssss → augmentés
  // IMPORTANT: only touch text nodes — never style="color:#FFFFFF" (would become #FF)
  out = out
    .split(/(<[^<>]+>)/g)
    .map((part) => {
      if (!part || part.startsWith('<')) return part;
      let t = part;
      t = t.replace(/\b(augment[ée])s{2,}/gi, '$1s');
      t = t.replace(/\b([a-záàâäéèêëïîôùûüçœ]{3,})s{4,}\b/gi, (_, stem) => `${stem.replace(/s+$/i, '')}s`);
      // General triple+ letter runs in words (not hex colors / codes)
      t = t.replace(/([a-záàâäéèêëïîôùûüçœ])\1{3,}/gi, '$1$1');
      return t;
    })
    .join('');

  return out;
}

/**
 * Ensure heading ids for TOC.
 */
function ensureHeadingIds(html) {
  let auto = 0;
  const used = new Set();
  for (const m of String(html || '').matchAll(/\bid="([^"]+)"/gi)) used.add(m[1]);
  return String(html || '').replace(/<(h[23])(\b[^<>]*)>/gi, (full, tag, attrs = '') => {
    const existing = (attrs.match(/\bid=["']([^"']+)["']/i) || [])[1];
    if (existing) {
      used.add(existing);
      return full;
    }
    auto += 1;
    let id = `sec-auto-${auto}`;
    while (used.has(id)) {
      auto += 1;
      id = `sec-auto-${auto}`;
    }
    used.add(id);
    return `<${tag}${attrs} id="${id}">`;
  });
}

function extractHeadings(html) {
  const headings = [];
  const re = /<(h[23])(\b[^<>]*)>([\s\S]*?)<\/\1>/gi;
  let m;
  while ((m = re.exec(html))) {
    const level = m[1].toLowerCase() === 'h2' ? 2 : 3;
    const attrs = m[2] || '';
    let text = stripTags(m[3]).replace(/\s+/g, ' ').trim();
    if (!text || text.length > 120) continue;
    const id = (attrs.match(/\bid=["']([^"']+)["']/i) || [])[1];
    if (!id) continue;
    headings.push({ id, level, text });
  }
  return headings;
}

/**
 * Full enhance pipeline for article body HTML (EN or FR).
 */
/** Fix class-name mistakes before colorization (display path may skip full naturalize). */
function fixClassNameMistakes(html) {
  return String(html || '')
    .split(/(<[^<>]+>)/g)
    .map((part) => {
      if (part.startsWith('<')) return part;
      return withWowheadBbTagsProtected(part, (partText) => {
      let t = partText;
      // Rogue Outlaw: keep EN (never Bandit / Hors-la-loi).
      // Do NOT match Bandit's … (item names) — require end / non-possessive after Bandit.
      t = t.replace(/\bHors[- ]la[- ]loi\b/gi, 'Outlaw');
      t = t.replace(/\bBandit\b(?!['’]s\b)(?!['’])/g, 'Outlaw');
      t = t.replace(/Voleur\s+Outlaw/gi, 'Voleur Outlaw');
      // Rogue-lite genre (not the class) — keep EN "Rogue lite"
      t = t.replace(/\bVoleur[- ]lites?\b/gi, 'Rogue lite');
      t = t.replace(/\bRogue[- ]lites?\b/gi, 'Rogue lite');
      // Singular DH → official plural (avoids Hunter-green miscolor)
      // Negative lookahead (?!s) prevents "démons" → "démonss" on re-apply
      t = t.replace(/Chasseurs? de démon(?!s)/gi, 'Chasseur de démons');
      // LLM: "Demonology Warlock" → "Chasseur de démons Démonologie" (DH, not Warlock)
      t = t.replace(
        /Chasseurs de démons?\s+(Affliction|D[ée]monologie|Destruction|Demonology)\b/gi,
        (_, spec) => `Démonistes ${/afflict/i.test(spec) ? 'Affliction' : /destruct/i.test(spec) ? 'Destruction' : 'Démonologie'}`
      );
      t = t.replace(
        /Chasseur de démons?\s+(Affliction|D[ée]monologie|Destruction|Demonology)\b/gi,
        (_, spec) => `Démoniste ${/afflict/i.test(spec) ? 'Affliction' : /destruct/i.test(spec) ? 'Destruction' : 'Démonologie'}`
      );
      // LLM extra plural on already-plural spec nouns
      t = t.replace(/\b(ma[îi]trise des bêtes)s\b/gi, '$1');
      t = t.replace(/\b(armes)s\b/gi, '$1');
      t = t.replace(/\b(arcanes)s\b/gi, '$1');
      // Schedule / raid label leftovers still in EN
      t = t.replace(/\bWeek of August (\d+)(?:st|nd|rd|th)?/gi, 'Semaine du $1 août');
      t = t.replace(/\bWeek of September (\d+)(?:st|nd|rd|th)?/gi, 'Semaine du $1 septembre');
      t = t.replace(/\bWeek of (\d+)\s+(janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre)/gi, 'Semaine du $1 $2');
      t = t.replace(/\bWeek of\b/gi, 'Semaine du');
      t = t.replace(/\bRaid Details\s*:?/gi, 'Détails du raid');
      t = t.replace(/\bRaid Unlock Schedule\s*:?/gi, 'Calendrier de déblocage du raid');
      t = t.replace(/\bWhere\s*:/gi, 'Où :');
      t = t.replace(/\bRaid Bosses\s*:/gi, 'Boss de raid :');
      t = t.replace(/\bLevel\s*:/gi, 'Niveau :');
      t = t.replace(/\bDifficulties\s*:/gi, 'Difficultés :');
      t = t.replace(/\bClass Armor Sets\b/gi, 'Sets d’armure de classe');
      t = t.replace(/\bclasse armure Sets\b/gi, 'Sets d’armure de classe');
      t = t.replace(/\bAchievements\b/gi, 'Hauts faits');
      return t;
      });
    })
    .join('');
}

/**
 * Wowhead often dumps reward tables as many short <p> cells inside a <div>.
 * Rebuild them into real <table class="news-table"> or compact loot lists.
 */
function plainCellText(html) {
  return String(html || '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^<>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractParagraphCells(inner) {
  const cells = [];
  const re = /<p\b[^<>]*>([\s\S]*?)<\/p>/gi;
  let m;
  while ((m = re.exec(inner))) {
    const raw = String(m[1] || '').trim();
    if (!raw) continue;
    cells.push(raw);
  }
  return cells;
}

function looksLikeHeaderCell(cell) {
  const plain = plainCellText(cell);
  if (!plain || plain.length > 72) return false;
  // Strong-only or mostly header-ish labels
  if (/^<strong>[\s\S]*<\/strong>$/i.test(cell.replace(/\s+/g, ' ').trim())) return true;
  if (/<strong>/i.test(cell) && plain.length <= 48) return true;
  return false;
}

/**
 * Split cells where a long item link + type + cost collapsed into one <p>
 * (common when line length ≥ 160 joined a multi-line table row).
 */
function expandCollapsedTableCells(cells) {
  const out = [];
  const costRe =
    /(\d{1,5}(?:[.,]\d{3})*(?:[.,]\d+)?\s*(?:Trader['’]?s\s+Tender|Gold|G|Badges?|Points?|Écus?|Pièces?))\s*$/i;
  for (const c of cells) {
    const raw = String(c || '').trim();
    if (!raw) continue;
    // <a…>Name</a> Type Cost
    const withLink = raw.match(
      /^(<a\b[^<>]*>[\s\S]*?<\/a>)\s+(.+?)\s+(\d{1,5}(?:[.,]\d{3})*(?:[.,]\d+)?\s*(?:Trader['’]?s\s+Tender|Gold|G|Badges?|Points?))\s*$/i
    );
    if (withLink) {
      out.push(withLink[1].trim(), withLink[2].trim(), withLink[3].trim());
      continue;
    }
    // plain Name Type Cost (no link)
    const plain = plainCellText(raw);
    const costM = plain.match(costRe);
    if (costM && !/^<a\b/i.test(raw) && plain.length > costM[1].length + 8) {
      const before = plain.slice(0, plain.length - costM[1].length).trim();
      // Prefer splitting last short type token(s) from a multi-word name
      const typeM = before.match(/^(.+?)\s+((?:Head|Chest|Legs|Feet|Waist|Shoulder|Hands|Wrist|Back|Cloak|Shirt|Tabard|Gun|Dagger|Staff|Shield|Mount|One-Hand|Two-Hand|Tête|Torse|Jambes|Pieds|Taille|Épaule|Mains|Monture)[\w\s/×x,.-]*)$/i);
      if (typeM) {
        out.push(typeM[1].trim(), typeM[2].trim(), costM[1].trim());
        continue;
      }
    }
    out.push(raw);
  }
  return out;
}

function rebuildParagraphGrid(cells) {
  if (cells.length < 6) return null;

  // Loot-only list: each cell is a single item link
  if (cells.every((c) => /^<a\b/i.test(c.trim()) && plainCellText(c).length < 90)) {
    return `<ul class="news-list-block news-loot-list">${cells.map((c) => `<li>${c}</li>`).join('')}</ul>`;
  }

  let headerCount = 0;
  while (headerCount < cells.length && headerCount < 8 && looksLikeHeaderCell(cells[headerCount])) {
    headerCount += 1;
  }
  // Merge broken header pairs like "<strong>Recommended</p><p>Item Level</strong>"
  // already separate cells — if consecutive short strong fragments, keep as-is.
  if (headerCount < 2) return null;

  const headers = cells.slice(0, headerCount).map((h) => plainCellText(h) || h);
  let body = cells.slice(headerCount);
  if (!body.length) return null;

  // Expand collapsed Item|Type|Cost rows before choosing grid width
  const headerSuggestsCost =
    headers.some((h) => /^(cost|coût|price|prix)$/i.test(String(h).trim()))
    || headers.some((h) => /cost|coût|tender|prix/i.test(String(h)));
  if (headerSuggestsCost || headerCount === 3) {
    const expanded = expandCollapsedTableCells(body);
    if (expanded.length > body.length) body = expanded;
  }

  // Prefer exact column count; only use headerCount+1 when it clearly helps (ilvl tiers)
  const candidates = [headerCount, headerCount + 1, headerCount - 1]
    .filter((c) => c >= 2 && body.length % c === 0);
  let cellsPerRow = candidates[0] || 0;
  if (!cellsPerRow) {
    if (body.every((c) => plainCellText(c).length <= 64)) {
      return `<div class="news-compact-grid">${cells.map((c) => `<div class="news-compact-grid__cell">${c}</div>`).join('')}</div>`;
    }
    return null;
  }
  // If both headerCount and headerCount+1 fit, pick +1 only when first row looks like Difficulty + 2×ilvl + …
  if (candidates.includes(headerCount + 1) && candidates.includes(headerCount)) {
    const probe = body.slice(0, headerCount + 1).map(plainCellText);
    const nums = probe.filter((t) => /^\d{2,4}$/.test(t)).length;
    if (nums >= 2) cellsPerRow = headerCount + 1;
    else cellsPerRow = headerCount;
  }

  const rows = [];
  for (let i = 0; i < body.length; i += cellsPerRow) {
    const slice = body.slice(i, i + cellsPerRow);
    if (slice.length < cellsPerRow) break;
    let row;
    if (cellsPerRow === headerCount + 1 && headerCount >= 2) {
      // Extra cell: fold last two into final column (e.g. "Veteran 1/6" + "Veteran Mistcrest")
      row = slice.slice(0, headerCount - 1);
      row.push(slice.slice(headerCount - 1).join('<br>'));
    } else if (cellsPerRow === headerCount - 1 && headerCount >= 3) {
      row = slice.slice();
      while (row.length < headerCount) row.push('—');
    } else {
      row = slice.slice(0, headerCount);
    }
    rows.push(row);
  }
  if (!rows.length) return null;

  const thead = `<thead><tr>${headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead>`;
  const tbody = `<tbody>${rows.map((r) =>
    `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`
  ).join('')}</tbody>`;
  return `<div class="news-table-wrap"><table class="news-table">${thead}${tbody}</table></div>`;
}

function compactParagraphGrids(html) {
  // Scan <div>…</div> blocks without a catastrophic whole-doc regex.
  // Only rewrite divs whose content is almost entirely short <p> cells.
  const src = String(html || '');
  let out = '';
  let i = 0;
  const lower = src.toLowerCase();
  while (i < src.length) {
    const open = lower.indexOf('<div>', i);
    if (open === -1) {
      out += src.slice(i);
      break;
    }
    out += src.slice(i, open);
    const innerStart = open + 5;
    const close = lower.indexOf('</div>', innerStart);
    if (close === -1) {
      out += src.slice(open);
      break;
    }
    const inner = src.slice(innerStart, close);
    const innerTrim = inner.trim();
    // Skip divs that contain nested blocks / media / long prose
    if (
      /<(?:div|table|ul|ol|figure|h[1-6]|blockquote)\b/i.test(innerTrim)
      || innerTrim.length > 8000
    ) {
      out += src.slice(open, close + 6);
      i = close + 6;
      continue;
    }
    const pCount = (innerTrim.match(/<p\b/gi) || []).length;
    if (pCount < 4) {
      out += src.slice(open, close + 6);
      i = close + 6;
      continue;
    }
    const cells = extractParagraphCells(innerTrim);
    const rebuilt = rebuildParagraphGrid(cells);
    out += rebuilt || src.slice(open, close + 6);
    i = close + 6;
  }
  return out;
}

/**
 * Repair malformed Blizzard/Wowhead HTML that breaks the article CSS grid
 * (TOC falls under the article instead of the right column).
 * Common: <p><aside class="pull-right">…, extra trailing </div>, unbalanced divs.
 */
function repairNewsBodyStructure(html) {
  let out = String(html || '');

  // Blizzard pull-right media chrome → keep figure/embed only
  out = out.replace(
    /<aside\b[^<>]*\bpull-right\b[^<>]*>\s*<div\b[^<>]*\bimage\b[^<>]*>([\s\S]*?)<\/div>\s*<\/aside>/gi,
    (_, inner) => String(inner || '').trim()
  );
  out = out.replace(
    /<aside\b[^<>]*\bpull-right\b[^<>]*>([\s\S]*?)<\/aside>/gi,
    (_, inner) => String(inner || '').trim()
  );
  // Leftover empty asides
  out = out.replace(/<aside\b[^<>]*>\s*<\/aside>/gi, '');

  // Block elements wrongly wrapped in <p> (browser auto-closes and wrecks layout)
  out = out.replace(
    /<p>\s*(<(?:aside|div|figure|table|ul|ol|h[1-6]|hr|blockquote|section)\b)/gi,
    '$1'
  );
  out = out.replace(
    /(<\/(?:aside|div|figure|table|ul|ol|h[1-6]|blockquote|section)>)\s*<\/p>/gi,
    '$1'
  );
  // <p><hr…> / orphan closers after hr
  out = out.replace(/<p>\s*(<hr\b[^<>]*>)\s*<\/p>/gi, '$1');
  out = out.replace(/(<hr\b[^<>]*>)\s*<\/p>/gi, '$1');

  // Drop empty paragraphs
  out = out.replace(/<p>\s*<\/p>/gi, '');

  // Drop excess </div> that have no matching open (Blizzard quote footers often have one extra)
  {
    const parts = out.split(/(<\/?div\b[^<>]*>)/gi);
    let depth = 0;
    const rebuilt = [];
    for (const part of parts) {
      if (/^<div\b/i.test(part) && !/^<\/div/i.test(part)) {
        depth += 1;
        rebuilt.push(part);
      } else if (/^<\/div>/i.test(part)) {
        if (depth > 0) {
          depth -= 1;
          rebuilt.push(part);
        }
        // else: discard orphan closer
      } else {
        rebuilt.push(part);
      }
    }
    out = rebuilt.join('');
  }

  // Drop excess </p> (same idea as div balance) — Blizzard footers often leave orphans
  {
    const openP = (out.match(/<p\b/gi) || []).length;
    const closeP = (out.match(/<\/p>/gi) || []).length;
    if (closeP > openP) {
      let extra = closeP - openP;
      // Remove extras from the end first
      out = out.replace(/<\/p>/gi, (tag) => {
        // count from start; drop last `extra` closers by two-pass
        return tag;
      });
      // Simpler: walk and drop excess closers when depth would go negative
      const parts = out.split(/(<\/?p\b[^<>]*>)/gi);
      let depth = 0;
      const rebuilt = [];
      for (const part of parts) {
        if (/^<p\b/i.test(part) && !/^<\/p/i.test(part)) {
          depth += 1;
          rebuilt.push(part);
        } else if (/^<\/p>/i.test(part)) {
          if (depth > 0) {
            depth -= 1;
            rebuilt.push(part);
          }
        } else {
          rebuilt.push(part);
        }
      }
      out = rebuilt.join('');
    }
  }

  return out;
}

/**
 * Wowhead often leaves the blue-post greeting ("Hi, / We’ve made the following updates…")
 * after an early dungeon edit block. Move it under the "Dungeon Update" heading so it is
 * not nested visually under Temple of Sethraliss / Ruby Life Pools.
 */
function relocateDungeonUpdateIntro(html) {
  let out = String(html || '');
  const greetingRe =
    /(<p\b[^<>]*>\s*(?:Hi|Salut)\s*(?:,\s*)?<\/p>\s*)(<p\b[^<>]*>[\s\S]*?(?:updates?\s+to\s+dungeons|mises?\s+[àa]\s+jour[\s\S]{0,80}?donjons?)[\s\S]*?<\/p>\s*)/i;
  const headingRe =
    /<h2\b[^<>]*>\s*(?:Dungeon\s+Update|Donjon\s+Mise\s+[àa]\s+jour|Mise\s+[àa]\s+jour\s+(?:des\s+)?donjons?)\s*<\/h2>/i;

  const g = out.match(greetingRe);
  const h = out.match(headingRe);
  if (!g || !h) return out;

  const greetStart = g.index;
  const greetEnd = g.index + g[0].length;
  const headStart = h.index;
  // Only relocate when the greeting currently sits *before* the Dungeon Update heading
  // (classic Wowhead order: early dungeon edit → Hi → Dungeon Update).
  if (greetStart < 0 || headStart < 0 || greetEnd > headStart) return out;

  const greeting = g[0];
  const without = out.slice(0, greetStart) + out.slice(greetEnd);
  // Heading index may shift after removal
  const h2 = without.match(headingRe);
  if (!h2) return out;
  const insertAt = h2.index + h2[0].length;
  out = without.slice(0, insertAt) + greeting + without.slice(insertAt);
  return out;
}

/**
 * True when a table cell is only a Wowhead entity chip / inline tooltip host
 * (layout glue — not a data cell with text, costs, etc.).
 * Avoid strip-to-empty on nested <span> inside chips (news-wh-item__name).
 */
function isLayoutOnlyTableCell(html) {
  const c = String(html || '').trim();
  if (!c) return false;
  if (/<(?:p|table|ul|ol|h[1-6]|div)\b/i.test(c)) return false;
  const plain = plainCellText(c);
  if (!plain || plain.length > 120) return false;
  const hostOpens = (c.match(/<span\b[^<>]*\bnews-tooltip-host\b/gi) || []).length;
  const chipOpens = (
    c.match(/<a\b[^<>]*\b(?:news-wh-item|news-spell|news-npc|news-entity)\b/gi) || []
  ).length;
  const anchorOpens = (c.match(/<a\b/gi) || []).length;
  if (hostOpens > 1 || chipOpens > 1 || anchorOpens > 1) return false;
  if (hostOpens === 1) return true;
  if (chipOpens === 1) return true;
  // Bare single link (currency / legacy)
  return hostOpens === 0 && chipOpens === 0 && anchorOpens === 1;
}

/**
 * Convert layout-only news-tables (item/entity chips or inline tooltip cards) into a flex showcase.
 * Wowhead uses [table] purely to place tooltips side-by-side / in a 2×2 — not a bordered data grid
 * (their markup-table-wrapper has no borders). Multi-row OK when every cell is entity-only.
 * Tolerant of missing wrap </div> and huge whitespace (translator artifacts).
 */
function demoteLayoutOnlyTables(html) {
  return String(html || '').replace(
    /(?:<div class="news-table-wrap">\s*)?<table class="news-table">([\s\S]*?)<\/table>(?:\s*<\/div>)?/gi,
    (full, inner) => {
      if (/<th\b/i.test(inner)) return full;
      const rows = [...headUpToLast(/<\/tr>/gi, inner).matchAll(/<tr\b[^<>]*>([\s\S]*?)<\/tr>/gi)];
      if (rows.length < 1 || rows.length > 4) return full;
      const cells = rows.flatMap((row) =>
        [...headUpToLast(/<\/td>/gi, row[1]).matchAll(/<td\b[^<>]*>([\s\S]*?)<\/td>/gi)].map((m) => String(m[1] || '').trim())
      );
      if (cells.length < 1 || cells.length > 8) return full;
      if (!cells.every(isLayoutOnlyTableCell)) return full;
      return `<div class="news-item-showcase">${cells
        .map((c) => `<div class="news-item-showcase__item">${c}</div>`)
        .join('')}</div>`;
    }
  );
}

/** Collapse pathological runs of blank lines (LLM / BB artifacts). */
function collapseExcessBlankLines(html) {
  return String(html || '').replace(/(?:\n[ \t]*){4,}/g, '\n\n');
}

/**
 * Space between adjacent achievement chips (Wowhead often concatenates BB tags).
 * Also covers other news-entity chips stuck together without whitespace.
 */
function spaceAdjacentEntityChips(html) {
  return String(html || '').replace(
    /(<\/a>)([^\S\n]*)(<a\b[^<>]*\bclass="[^"]*\bnews-entity\b[^"]*"[^<>]*>)/gi,
    (full, close, ws, open) => (ws ? full : `${close} ${open}`)
  );
}

/**
 * Repair chip anchors that lost their closing </a> (icon + name span, never closed).
 * Browsers otherwise nest the rest of the article inside the first open chip; with
 * white-space:nowrap on .news-spell that becomes a multi-kilometre horizontal link.
 *
 * Important: never cross an existing </a> while searching for the name span
 * (avoids backtracking into following class-color spans).
 */
function repairUnclosedChipAnchors(html) {
  // (?:(?!<\/a>)[\s\S])*?  → stay inside this chip only
  // name span body [^<]*   → no nested tags / no expansion to later </span>
  return String(html || '').replace(
    /(<a\b[^<>]*\b(?:news-wh-item|news-spell|news-entity|news-npc)\b[^<>]*>)((?:(?!<\/a>|<a\b)[\s\S])*?<span\b[^<>]*class="[^"]*__name[^"]*"[^<>]*>[^<]*<\/span>)(?!\s*<\/a>)/gi,
    '$1$2</a>'
  );
}

/**
 * Clean broken <p>…</div> pairs left by stripped [tab]/[grid]/[box] wrappers.
 * Keep content; drop the orphan open <p> so the browser doesn't invent a broken tree.
 */
function repairOrphanParagraphs(html) {
  let out = String(html || '');
  // <p></div> / <p>   </div>
  out = out.replace(/<p\b[^<>]*>\s*<\/div>/gi, '</div>');
  // <p>…chip… Type : X</div>  (no </p> inside) → close the paragraph
  out = replaceUpToLast(/<\/div>/gi, out, /<p\b([^<>]*)>([\s\S]*?)<\/div>/gi, (full, attrs, inner) => {
    if (/<\/p>/i.test(inner)) return full;
    if (/<(?:p|div|table|ul|ol|h[1-6]|blockquote)\b/i.test(inner)) return full;
    return `<p${attrs}>${inner}</p></div>`;
  });
  // Last <p> in a quote body never closed before </div>
  out = out.replace(
    /<p\b([^<>]*)>((?:(?!<\/p>|<p\b|<div\b|<ul\b|<ol\b|<blockquote\b|<h[1-6]\b)[\s\S])+)(<\/div>)/gi,
    '<p$1>$2</p>$3'
  );
  // Empty leftover <p></p>
  out = out.replace(/<p\b[^<>]*>\s*<\/p>/gi, '');
  return out;
}

/**
 * Blizzard/Wowhead blog HTML ships Bootstrap accordion panels
 * (`panel-collapse collapse`). On guez.io Tailwind's `.collapse` utility
 * sets `visibility: collapse`, which hides ~all reward tables/lists.
 * Expand them into always-visible sections (no Bootstrap JS).
 */
function expandBlizzardBlogChrome(html) {
  let out = String(html || '');

  // Panel title links → real headings (toggle href is useless without Bootstrap JS)
  out = replaceUpToLast(/<\/a>\s*<\/div>/gi, out,
    /<div\b[^<>]*class="[^"]*\bpanel-title\b[^"]*"[^<>]*>\s*<a\b[^<>]*>([\s\S]*?)<\/a>\s*<\/div>/gi,
    (full, inner) => {
      const text = String(inner || '').replace(/\s+/g, ' ').trim();
      if (!text) return '';
      return `<h3 class="news-h3">${inner}</h3>`;
    }
  );

  // Rewrite class attributes: drop collapse/collapsed, map panel chrome → news classes
  out = out.replace(/\bclass="([^"]*)"/gi, (full, cls) => {
    if (!/\b(collapse|collapsed|panel-group|panel-collapse|panel-heading|panel-body|panel-title|center-block|table-responsive|table-striped)\b/i.test(cls)) {
      return full;
    }
    let next = ` ${cls} `
      .replace(/\bcollapsed\b/gi, ' ')
      .replace(/\bpanel-collapse\b/gi, ' news-accordion-body ')
      .replace(/\bcollapse\b/gi, ' ')
      .replace(/\bpanel-group\b/gi, ' news-accordion ')
      .replace(/\bpanel-heading\b/gi, ' news-accordion__head ')
      .replace(/\bpanel-body\b/gi, ' news-accordion__body ')
      .replace(/\bpanel-title\b/gi, ' news-accordion__title ')
      .replace(/(?:^|\s)panel(?:\s|$)/gi, ' news-accordion__panel ')
      .replace(/\bcenter-block\b/gi, ' news-center ')
      .replace(/\btable-responsive\b/gi, ' news-table-wrap ')
      .replace(/\btable-striped\b/gi, ' ')
      .replace(/(?:^|\s)table(?:\s|$)/gi, ' news-table ')
      .replace(/\s+/g, ' ')
      .trim();
    // Avoid double news-table if already present
    next = next.replace(/\bnews-table(\s+news-table)+\b/g, 'news-table');
    return next ? `class="${next}"` : '';
  });

  // Blizzard cells often force nowrap → clipped / horizontal sprawl
  out = out.replace(
    /<(t[hd])\b([^<>]*?)\sstyle="([^"]*)"/gi,
    (full, tag, attrs, style) => {
      const next = String(style)
        .replace(/white-space\s*:\s*nowrap\s*;?/gi, '')
        .replace(/;\s*;/g, ';')
        .trim()
        .replace(/^;|;$/g, '');
      if (!next) return `<${tag}${attrs}`;
      return `<${tag}${attrs} style="${next}"`;
    }
  );
  out = out.replace(/\sstyle="\s*"/gi, '');

  // Normalize tables: ensure news-table class + scroll wrap
  out = out.replace(/<table\b([^<>]*)>/gi, (full, attrs) => {
    if (/\bnews-table\b/i.test(attrs)) return full;
    if (/\bclass="/i.test(attrs)) {
      return `<table${attrs.replace(/\bclass="/i, 'class="news-table ')}`;
    }
    return `<table class="news-table"${attrs}>`;
  });
  out = out.replace(
    /(?:<div class="news-table-wrap">\s*)?<table\b([^<>]*\bnews-table\b[^<>]*)>([\s\S]*?)<\/table>(?:\s*<\/div>)?/gi,
    (full, attrs, inner) => {
      // Already wrapped
      if (/^<div class="news-table-wrap">/i.test(full.trim())) {
        return `<div class="news-table-wrap"><table${attrs.startsWith(' ') ? attrs : ` ${attrs}`}>${inner}</table></div>`;
      }
      return `<div class="news-table-wrap"><table${/^\s/.test(attrs) ? attrs : ` ${attrs}`}>${inner}</table></div>`;
    }
  );

  // Simpler image wrapper: <div class="image"><img …></div>
  out = out.replace(
    /<div class="image">\s*<img\b([^<>]*?)(?:\s*\/)?>\s*<\/div>/gi,
    '<figure class="news-figure"><img$1 alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer"></figure>'
  );

  // Strip empty accordion chrome leftovers
  out = out.replace(/<div\b[^<>]*class="[^"]*\bnews-accordion__head\b[^"]*"[^<>]*>\s*<\/div>/gi, '');
  return out;
}

/**
 * Patch notes often ship [div align=center] for image captions AND for
 * long housing blurbs / section intros. Centered prose reads poorly —
 * keep left-aligned flow except for pure media.
 *
 * Short labels → .news-caption (muted, NOT yellow bold).
 * Longer prose → normal <p>.
 */
function demoteUnjustifiedCenters(html) {
  return replaceUpToLast(/<\/(?:div|p)>/gi, String(html || ''),
    /<(div|p)\b([^<>]*\bclass="[^"]*\bnews-center\b[^"]*"[^<>]*)>([\s\S]*?)<\/\1>/gi,
    (full, tag, attrs, inner) => {
      const trimmed = String(inner || '').trim();
      if (!trimmed) return '';

      const mediaOnly =
        /^(?:<(?:figure|img|video|iframe)\b[\s\S]*)$/i.test(trimmed)
        || /^\s*<(?:figure|div)\b[^<>]*(?:news-figure|news-embed|news-item-showcase|news-cta|news-pet-row)[^<>]*>[\s\S]*<\/(?:figure|div)>\s*$/i.test(
          trimmed
        );
      if (mediaOnly || isTooltipHostRow(trimmed)) return full;

      const plain = trimmed
        .replace(/<[^<>]+>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      const words = plain ? plain.split(/\s+/).filter(Boolean).length : 0;
      const hasBlock = /<(?:p|ul|ol|div|h[1-6]|figure|blockquote|table)\b/i.test(trimmed);

      // Short image/section label — muted caption, not yellow subhead
      if (words > 0 && words <= 14 && !hasBlock) {
        return `<p class="news-caption">${trimmed}</p>`;
      }

      if (!hasBlock) {
        return `<p>${trimmed}</p>`;
      }
      return trimmed;
    }
  );
}

/** Inner HTML made only of [item/decor=ID tooltip] hosts (no prose around them). */
function isTooltipHostRow(inner) {
  const t = String(inner || '').trim();
  if (!/^<span\b[^<>]*\bclass="news-tooltip-host\b/i.test(t)) return false;
  return !replaceUpToLast(/<\/a>/gi, t, /<a\b[\s\S]*?<\/a>/gi, '')
    .replace(/<\/?span\b[^<>]*>/gi, '')
    .replace(/&nbsp;/gi, '')
    .trim();
}

/**
 * Wowhead wraps rows of tooltip cards in [center]; older passes demoted them
 * to <p>/<p class="news-caption"> (left-aligned / italic). Restore the centred row.
 */
function centerTooltipHostRows(html) {
  return replaceUpToLast(/<\/p>/gi, String(html || ''),
    /<p\b(?:\s+class="news-caption")?\s*>([\s\S]*?)<\/p>/gi,
    (full, inner) => (isTooltipHostRow(inner) ? `<div class="news-center">${inner.trim()}</div>` : full)
  );
}

function normalizeClassLabelKey(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/['’]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** True when chip text is a full class name (Death Knight / Druide), not a spec. */
function isClassRootLabel(text) {
  const t = normalizeClassLabelKey(text);
  if (!t) return false;
  for (const [label] of CLASS_LABELS) {
    if (normalizeClassLabelKey(label) === t) return true;
  }
  // ALL-CAPS patch-notes forms already lowercased above
  const roots = [
    'death knight', 'chevalier de la mort',
    'demon hunter', 'chasseurs de demons', 'chasseur de demons', 'chasseur de demon',
    'warrior', 'guerrier', 'paladin', 'hunter', 'chasseur',
    'rogue', 'voleur', 'priest', 'pretre', 'shaman', 'chaman',
    'mage', 'warlock', 'demoniste', 'monk', 'moine',
    'druid', 'druide', 'evoker', 'evocateur'
  ];
  return roots.includes(t);
}

function classHeaderKindFromChip(chipHtml) {
  const slug = ((chipHtml.match(/\bnews-class--([a-z0-9-]+)/i) || [])[1] || '').toLowerCase();
  const text = String(chipHtml).replace(/<[^<>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  if (isClassRootLabel(text)) {
    return { kind: 'root', slug, text };
  }
  return { kind: 'spec', slug, text };
}

function renderClassHeaderFromChip(chip) {
  const { kind, slug } = classHeaderKindFromChip(chip);
  if (kind === 'root') {
    const slugAttr = slug ? ` data-class="${slug}"` : '';
    return `<h3 class="news-h3 news-h3--class news-h3--class-root"${slugAttr}>${chip}</h3>\n`;
  }
  return `<h3 class="news-h3 news-h3--spec">${chip}</h3>\n`;
}

/**
 * CLASSES patch-notes markers (colored chips before a list):
 *   class root → h3.news-h3--class-root  (delimiter between classes)
 *   spec       → h3.news-h3--spec
 */
function promoteClassSectionHeaders(html) {
  let out = String(html || '');
  // Correct form: <strong><span class=news-class>X</span></strong><ul>
  out = out.replace(
    /<strong>\s*(?:▶\s*|►\s*)?(<span\b[^<>]*\bnews-class--[a-z0-9-]+[^<>]*>[^<]{1,60}<\/span>)\s*<\/strong>\s*(?=<ul\b)/gi,
    (full, chip) => renderClassHeaderFromChip(chip)
  );
  // Broken form from prior bugs: <strong><span class=news-class>X</span></h3>
  // (opening strong + closing h3 → unclosed strong bleeds bold/color to end of article)
  out = out.replace(
    /<strong>\s*(?:▶\s*|►\s*)?(<span\b[^<>]*\bnews-class--[a-z0-9-]+[^<>]*>[^<]{1,60}<\/span>)\s*<\/h3>\s*(?=<ul\b)/gi,
    (full, chip) => renderClassHeaderFromChip(chip)
  );
  return out;
}

/**
 * Close dangling <strong>/<em> before block boundaries so one unclosed tag
 * cannot bold/recolor the rest of the article (Farouche bug).
 */
function closeDanglingInlineBeforeBlocks(html) {
  let out = String(html || '');
  // Drop orphan closers
  out = out.replace(/<\/strong>(?=\s*<\/strong>)/gi, '');
  // Before a block tag, force-close open strong/em that have no close yet
  // Walk is expensive; use targeted fix: strong opened for class chip but closed as h3 already handled.
  // Generic: insert </strong> before <ul|<ol|<h[1-6]|<p|<div when strong is open.
  const parts = out.split(/(<\/?strong\b[^<>]*>|<\/?em\b[^<>]*>|<(?:ul|ol|h[1-6]|p|div|table|blockquote|figure)\b[^<>]*>)/gi);
  let strongDepth = 0;
  let emDepth = 0;
  const rebuilt = [];
  for (const part of parts) {
    if (!part) continue;
    if (/^<strong\b/i.test(part) && !/^<\/strong/i.test(part)) {
      strongDepth += 1;
      rebuilt.push(part);
      continue;
    }
    if (/^<\/strong>/i.test(part)) {
      if (strongDepth > 0) strongDepth -= 1;
      rebuilt.push(part);
      continue;
    }
    if (/^<em\b/i.test(part) && !/^<\/em/i.test(part)) {
      emDepth += 1;
      rebuilt.push(part);
      continue;
    }
    if (/^<\/em>/i.test(part)) {
      if (emDepth > 0) emDepth -= 1;
      rebuilt.push(part);
      continue;
    }
    if (/^<(?:ul|ol|h[1-6]|p|div|table|blockquote|figure)\b/i.test(part)) {
      while (strongDepth > 0) {
        rebuilt.push('</strong>');
        strongDepth -= 1;
      }
      while (emDepth > 0) {
        rebuilt.push('</em>');
        emDepth -= 1;
      }
      rebuilt.push(part);
      continue;
    }
    rebuilt.push(part);
  }
  while (strongDepth > 0) {
    rebuilt.push('</strong>');
    strongDepth -= 1;
  }
  while (emDepth > 0) {
    rebuilt.push('</em>');
    emDepth -= 1;
  }
  return rebuilt.join('');
}

/**
 * Repair artifacts from earlier overly-broad class-header promotion.
 * Never emit yellow .news-subhead for hero-talent leftovers.
 */
function repairClassSectionHeaders(html) {
  let out = String(html || '');

  // CRITICAL: mismatched open/close from prior promote bugs
  // <strong><span class="news-class…">X</span></h3>  → proper h3
  out = out.replace(
    /<strong>\s*(?:▶\s*|►\s*)?(<span\b[^<>]*\bnews-class--[a-z0-9-]+[^<>]*>[^<]{1,60}<\/span>)\s*<\/h3>/gi,
    (full, chip) => renderClassHeaderFromChip(chip)
  );
  // <h3…><span class="news-class…">X</span></strong> → proper h3
  out = out.replace(
    /<h3\b[^<>]*>\s*(?:▶\s*|►\s*)?(<span\b[^<>]*\bnews-class--[a-z0-9-]+[^<>]*>[^<]{1,60}<\/span>)\s*<\/strong>/gi,
    (full, chip) => renderClassHeaderFromChip(chip)
  );

  // Orphan </strong> after h3+chip
  out = out.replace(
    /(<h3\b[^<>]*\bnews-h3--(?:class|spec)\b[^<>]*>\s*<span\b[^<>]*\bnews-class--[a-z0-9-]+[^<>]*>[^<]{0,60}<\/span>)\s*<\/strong>/gi,
    '$1</h3>'
  );

  // Normalize any h3--class / legacy h3--class blocks
  out = replaceUpToLast(/<\/h3>/gi, out,
    /<h3\b([^<>]*\bnews-h3--(?:class|spec)[^<>]*)>([\s\S]*?)<\/h3>/gi,
    (full, attrs, inner) => {
      const chip = String(inner).match(
        /<span\b[^<>]*\bnews-class--[a-z0-9-]+[^<>]*>[^<]{1,60}<\/span>/i
      );
      if (chip) {
        return renderClassHeaderFromChip(chip[0]).trim();
      }
      const plain = String(inner)
        .replace(/<[^<>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (!plain) return '';
      // Mis-promoted labels (San'layn, Teintures, …) → normal bold label, not yellow
      if (plain.length > 70 || plain.split(/\s+/).length > 10) {
        return `<p>${inner}</p>`;
      }
      return `<p class="news-inline-label"><strong>${plain}</strong></p>`;
    }
  );

  // Legacy yellow subheads from prior demote → muted captions / labels
  out = replaceUpToLast(/<\/p>/gi, out,
    /<p class="news-subhead">([\s\S]*?)<\/p>/gi,
    (full, inner) => {
      const plain = String(inner).replace(/<[^<>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      const words = plain ? plain.split(/\s+/).length : 0;
      if (words > 0 && words <= 10) {
        return `<p class="news-caption">${inner}</p>`;
      }
      return `<p class="news-inline-label">${inner}</p>`;
    }
  );

  out = closeDanglingInlineBeforeBlocks(out);
  return out;
}

function clampNewsCtaLabels(html) {
  return replaceUpToLast(/<\/a>/gi, String(html || ''),
    /(<a\b[^<>]*\bclass="[^"]*\bnews-cta\b[^"]*"[^<>]*>)([\s\S]*?)(<\/a>)/gi,
    (full, open, inner, close) => {
      const text = String(inner).replace(/<[^<>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      if (text.length <= 96) return full;
      const dump = text.match(
        /^(.{16,100}?)(?:\s+(?:Le |La |Les |The |This |We |Il |Elle |Notre |Players|Aujourd)\b)/
      );
      let label = dump ? dump[1].trim() : '';
      if (!label) {
        const cut = text.slice(0, 90);
        const stop = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf(' : '));
        label = (stop >= 24 ? cut.slice(0, stop) : cut.replace(/\s+\S*$/, '')).trim();
      }
      if (!label || label.length < 12) return full;
      return `${open}${label}${close}`;
    }
  );
}

function clampWowheadInlineGuideLinks(html) {
  return replaceUpToLast(/<\/a>/gi, String(html || ''),
    /<a\b([^<>]*href="https?:\/\/(?:www\.)?wowhead\.com\/guide=\d+[^"]*"[^<>]*)>([\s\S]*?)<\/a>/gi,
    (full, attrs, inner) => {
      if (/\bnews-cta\b/.test(attrs)) return full;
      const text = String(inner).replace(/<[^<>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      if (text.length <= 80) return full;
      const dump = text.match(
        /^(.{16,80}?)(?:\s+(?:Le |La |Les |The |This |We |Il |Elle |Notre |Players|Aujourd|Cette)\b)/
      );
      let label = dump ? dump[1].trim() : '';
      if (!label) {
        const cut = text.slice(0, 72);
        const stop = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf(' : '));
        label = (stop >= 20 ? cut.slice(0, stop) : cut.replace(/\s+\S*$/, '')).trim();
      }
      if (!label || label.length < 12) return full;
      const withClass = /\bclass=/i.test(attrs)
        ? attrs.replace(/\bclass="/i, 'class="news-wh-guide ')
        : ` class="news-wh-guide"${attrs}`;
      return `<a${withClass}>${label}</a>`;
    }
  );
}

/**
 * Class-guide CTA buttons (Wowhead compendium): full label in the class color,
 * small spec icon in front. Exact folded label only, so "Kith'ix Raid" stays plain.
 * "Dévastation DH" is Havoc. "Évocateur dévastation" stays Devastation Evoker.
 */
const CLASS_GUIDE_SPEC_BUTTONS = [
  { specId: 250, slug: 'death-knight', labels: ['Blood DK', 'Sang DK', 'Blood Death Knight', 'Chevalier de la mort Sang'] },
  { specId: 251, slug: 'death-knight', labels: ['Frost DK', 'Givre DK', 'Frost Death Knight', 'Chevalier de la mort Givre'] },
  { specId: 252, slug: 'death-knight', labels: ['Unholy DK', 'Impie DK', 'Unholy Death Knight', 'Chevalier de la mort Impie'] },
  { specId: 1480, slug: 'demon-hunter', labels: ['Devourer DH', 'Dévoreur DH', 'Devourer Demon Hunter', 'Chasseur de démons Dévoreur', 'Chasseur de démons dévoreur'] },
  { specId: 577, slug: 'demon-hunter', labels: ['Havoc DH', 'Dévastation DH', 'Havoc Demon Hunter', 'Chasseur de démons Dévastation', 'Chasseur de démons dévastation'] },
  { specId: 581, slug: 'demon-hunter', labels: ['Vengeance DH', 'Vengeance Demon Hunter', 'Chasseur de démons Vengeance', 'Chasseur de démons vengeance'] },
  { specId: 102, slug: 'druid', labels: ['Balance Druid', 'Druide équilibre', 'Druide Équilibre'] },
  { specId: 103, slug: 'druid', labels: ['Feral Druid', 'Druide farouche', 'Druide Farouche'] },
  { specId: 104, slug: 'druid', labels: ['Guardian Druid', 'Druide gardien', 'Druide Gardien'] },
  { specId: 105, slug: 'druid', labels: ['Restoration Druid', 'Druide restauration', 'Druide Restauration'] },
  { specId: 1473, slug: 'evoker', labels: ['Aug Evoker', 'Aug Évocateur', 'Augmentation Evoker', 'Augmentation Évocateur', 'Évocateur augmentation', 'Évocateur Augmentation'] },
  { specId: 1467, slug: 'evoker', labels: ['Devastation Evoker', 'Évocateur dévastation', 'Évocateur Dévastation'] },
  { specId: 1468, slug: 'evoker', labels: ['Preservation Evoker', 'Évocateur préservation', 'Évocateur Préservation'] },
  { specId: 253, slug: 'hunter', labels: ['BM Hunter', 'BM Chasseur', 'Beast Mastery Hunter', 'Chasseur maîtrise des bêtes', 'Chasseur Maîtrise des bêtes'] },
  { specId: 254, slug: 'hunter', labels: ['MM Hunter', 'MM Chasseur', 'Marksmanship Hunter', 'Chasseur précision', 'Chasseur Précision'] },
  { specId: 255, slug: 'hunter', labels: ['Survival Hunter', 'Chasseur survie', 'Chasseur Survie'] },
  { specId: 62, slug: 'mage', labels: ['Arcane Mage', 'Mage arcanes', 'Mage Arcanes'] },
  { specId: 63, slug: 'mage', labels: ['Fire Mage', 'Mage feu', 'Mage Feu'] },
  { specId: 64, slug: 'mage', labels: ['Frost Mage', 'Mage givre', 'Mage Givre'] },
  { specId: 268, slug: 'monk', labels: ['Brewmaster Monk', 'Moine brasseur', 'Moine Brasseur'] },
  { specId: 270, slug: 'monk', labels: ['Mistweaver Monk', 'Moine tisse-brume', 'Moine Tisse-brume'] },
  { specId: 269, slug: 'monk', labels: ['Windwalker Monk', 'Moine marche-vent', 'Moine Marche-vent'] },
  { specId: 65, slug: 'paladin', labels: ['Holy Paladin', 'Paladin sacré', 'Paladin Sacré'] },
  { specId: 66, slug: 'paladin', labels: ['Protection Paladin', 'Paladin protection', 'Paladin Protection'] },
  { specId: 70, slug: 'paladin', labels: ['Retribution Paladin', 'Paladin vindicte', 'Paladin Vindicte'] },
  { specId: 256, slug: 'priest', labels: ['Discipline Priest', 'Prêtre discipline', 'Prêtre Discipline'] },
  { specId: 257, slug: 'priest', labels: ['Holy Priest', 'Prêtre sacré', 'Prêtre Sacré'] },
  { specId: 258, slug: 'priest', labels: ['Shadow Priest', 'Prêtre ombre', 'Prêtre Ombre'] },
  { specId: 259, slug: 'rogue', labels: ['Assassination Rogue', 'Voleur assassinat', 'Voleur Assassinat'] },
  { specId: 260, slug: 'rogue', labels: ['Outlaw Rogue', 'Voleur Outlaw', 'Voleur outlaw'] },
  { specId: 261, slug: 'rogue', labels: ['Subtlety Rogue', 'Voleur finesse', 'Voleur Finesse'] },
  { specId: 262, slug: 'shaman', labels: ['Elemental Shaman', 'Chaman élémentaire', 'Chaman Élémentaire'] },
  { specId: 263, slug: 'shaman', labels: ['Enhancement Shaman', 'Enhance Shaman', 'Enhance Chaman', 'Chaman amélioration', 'Chaman Amélioration'] },
  { specId: 264, slug: 'shaman', labels: ['Restoration Shaman', 'Chaman restauration', 'Chaman Restauration'] },
  { specId: 265, slug: 'warlock', labels: ['Affliction Warlock', 'Démoniste affliction', 'Démoniste Affliction'] },
  { specId: 266, slug: 'warlock', labels: ['Demonology Warlock', 'Demo Warlock', 'Demo Démoniste', 'Démoniste démonologie', 'Démoniste Démonologie'] },
  { specId: 267, slug: 'warlock', labels: ['Destruction Warlock', 'Destro Warlock', 'Destro Démoniste', 'Démoniste destruction', 'Démoniste Destruction'] },
  { specId: 71, slug: 'warrior', labels: ['Arms Warrior', 'Guerrier armes', 'Guerrier Armes'] },
  { specId: 72, slug: 'warrior', labels: ['Fury Warrior', 'Guerrier fureur', 'Guerrier Fureur'] },
  { specId: 73, slug: 'warrior', labels: ['Protection Warrior', 'Guerrier protection', 'Guerrier Protection'] }
];

function foldGuideLabel(value) {
  return String(value || '')
    .replace(/<[^<>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const CLASS_GUIDE_SPEC_BY_LABEL = new Map();
for (const row of CLASS_GUIDE_SPEC_BUTTONS) {
  const icon = SPEC_META[row.specId] && SPEC_META[row.specId].icon;
  const color = CLASS_COLOR_BY_SLUG[row.slug];
  if (!icon || !color) continue;
  for (const label of row.labels) {
    const key = foldGuideLabel(label);
    if (!key || CLASS_GUIDE_SPEC_BY_LABEL.has(key)) continue;
    CLASS_GUIDE_SPEC_BY_LABEL.set(key, { icon, color, slug: row.slug, specId: row.specId });
  }
}

function visibleGuideText(html) {
  return String(html || '')
    .replace(/<img\b[^<>]*\bnews-cta__spec\b[^<>]*>/gi, ' ')
    .replace(/<[^<>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function decorateClassGuideCtas(html) {
  return replaceUpToLast(/<\/a>/gi, String(html || ''), /<a\b([^<>]*)>([\s\S]*?)<\/a>/gi, (full, attrs, inner) => {
    const classMatch = String(attrs || '').match(/\bclass="([^"]*)"/i);
    if (!classMatch || !/(?:^|\s)news-cta(?:\s|$)/.test(classMatch[1])) return full;
    const text = visibleGuideText(inner);
    const hit = CLASS_GUIDE_SPEC_BY_LABEL.get(foldGuideLabel(text));
    if (!hit || !text) return full;
    const icon = `<img class="news-cta__spec" src="${escapeAttr(hit.icon)}" alt="" width="16" height="16" loading="lazy" decoding="async" referrerpolicy="no-referrer">`;
    const body = `<span class="news-class news-class--${hit.slug}" style="color:${hit.color}">${escapeHtml(text)}</span>`;
    return `<a${attrs}>${icon}${body}</a>`;
  });
}

function enhanceNewsHtml(html) {
  let out = String(html || '');
  try {
    const {
      convertTwitchBb,
      convertRedditBb,
      convertMoneyBb,
      wrapRaiderIoIframes,
      convertWowheadMaps,
      convertSpoilers,
      convertColorBb,
      convertHeroTalentSymbolBb,
      convertGuideUrls,
      convertBoxHighlightBb,
      wrapConsecutiveBoxHighlights,
      wrapConsecutiveFigures,
      normalizeBoxHighlightHeadings
    } = require('./wow-news-markup');
    out = convertTwitchBb(out);
    out = convertRedditBb(out);
    out = convertMoneyBb(out);
    out = wrapRaiderIoIframes(out);
    out = convertWowheadMaps(out);
    out = convertColorBb(out);
    out = convertHeroTalentSymbolBb(out);
    out = convertSpoilers(out);
    out = convertGuideUrls(out);
    // Half-converted store HTML often keeps [box-highlight]…[/box-highlight] as text
    out = convertBoxHighlightBb(out);
    // Stored HTML may already be asides without grid / heading wrapper — normalize for display
    out = normalizeBoxHighlightHeadings(out);
    out = wrapConsecutiveBoxHighlights(out);
    out = wrapConsecutiveFigures(out);
  } catch {
    /* markup helpers unavailable */
  }
  out = out.replace(/\^CC\b/g, '');
  out = clampNewsCtaLabels(out);
  out = clampWowheadInlineGuideLinks(out);
  // Fix known structural damage first (re-entry / stale store)
  out = repairClassSectionHeaders(out);
  out = collapseExcessBlankLines(out);
  out = repairNewsBodyStructure(out);
  out = expandBlizzardBlogChrome(out);
  out = stripLeftoverBbMarkup(out);
  out = unwrapNestedDuplicateAnchors(out);
  out = repairUnclosedChipAnchors(out);
  out = repairOrphanParagraphs(out);
  out = stripClassColorSpans(out);
  out = fixClassNameMistakes(out);
  out = repairImagesInHtml(out);
  out = compactParagraphGrids(out);
  out = demoteLayoutOnlyTables(out);
  out = spaceAdjacentEntityChips(out);
  out = fixInlineSpacing(out);
  out = promoteStructure(out);
  out = relocateDungeonUpdateIntro(out);
  out = ensureHeadingIds(out);
  out = fixInlineSpacing(out); // again after structure
  out = colorizeClassNames(out);
  out = repairClassMarkupArtifacts(out);
  out = repairClassSectionHeaders(out); // fix prior bad promotes first
  out = promoteClassSectionHeaders(out);
  out = demoteUnjustifiedCenters(out);
  out = repairNewsBodyStructure(out); // again after structure passes
  out = spaceAdjacentEntityChips(out);
  out = fixInlineSpacing(out);
  out = stripLeftoverBbMarkup(out);
  out = unwrapNestedDuplicateAnchors(out);
  out = repairUnclosedChipAnchors(out);
  out = repairOrphanParagraphs(out);
  out = expandBlizzardBlogChrome(out);
  out = demoteUnjustifiedCenters(out); // again after chrome rewrites
  out = centerTooltipHostRows(out);
  out = repairClassSectionHeaders(out);
  out = closeDanglingInlineBeforeBlocks(out);
  out = demoteLayoutOnlyTables(out);
  out = collapseExcessBlankLines(out);
  try {
    const { convertBluetweetBb, wrapConsecutiveFigures: wrapFigs } = require('./wow-news-markup');
    out = convertBluetweetBb(out);
    // After repairImagesInHtml — consecutive screenshots → side-by-side grid
    out = wrapFigs(out);
  } catch {
    /* ignore */
  }
  out = decorateClassGuideCtas(out);
  return out;
}

module.exports = {
  enhanceNewsHtml,
  demoteLayoutOnlyTables,
  demoteUnjustifiedCenters,
  promoteClassSectionHeaders,
  repairClassSectionHeaders,
  closeDanglingInlineBeforeBlocks,
  collapseExcessBlankLines,
  repairNewsBodyStructure,
  repairImagesInHtml,
  fixInlineSpacing,
  spaceAdjacentEntityChips,
  repairUnclosedChipAnchors,
  repairOrphanParagraphs,
  expandBlizzardBlogChrome,
  stripLeftoverBbMarkup,
  unwrapNestedDuplicateAnchors,
  promoteStructure,
  relocateDungeonUpdateIntro,
  colorizeClassNames,
  fixClassNameMistakes,
  repairClassMarkupArtifacts,
  classSlugImmediatelyAfter,
  classSlugImmediatelyBefore,
  specFitsClassSlug,
  compactParagraphGrids,
  stripClassColorSpans,
  ensureHeadingIds,
  extractHeadings,
  CLASS_COLOR_BY_SLUG,
  DUNGEON_NAMES
};

// fixInlineSpacing already exported above — kept for polishFrenchBodyHtml final pass
