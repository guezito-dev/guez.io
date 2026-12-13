/**
 * EN → FR glossary for WoW news (in-game / community terms).
 * Not a full dictionary: high-value terms that machine translation mangles.
 * Anglicisms kept on purpose when FR community uses them (Delves, hotfixes…).
 */

/** Longer phrases first (applied before single words). */
const PHRASE_GLOSSARY = [
  // Specs (full names)
  ['Restoration Shaman', 'Chaman restauration'],
  ['Elemental Shaman', 'Chaman élémentaire'],
  ['Enhancement Shaman', 'Chaman amélioration'],
  ['Restoration Druid', 'Druide restauration'],
  ['Balance Druid', 'Druide équilibre'],
  ['Feral Druid', 'Druide farouche'],
  ['Guardian Druid', 'Druide gardien'],
  ['Beast Mastery Hunter', 'Chasseur maîtrise des bêtes'],
  ['Marksmanship Hunter', 'Chasseur précision'],
  ['Survival Hunter', 'Chasseur survie'],
  ['Frost Death Knight', 'Chevalier de la mort givre'],
  ['Unholy Death Knight', 'Chevalier de la mort impie'],
  ['Blood Death Knight', 'Chevalier de la mort sang'],
  ['Brewmaster Monk', 'Moine brasseur'],
  ['Windwalker Monk', 'Moine marche-vent'],
  ['Mistweaver Monk', 'Moine tisse-brume'],
  ['Holy Paladin', 'Paladin sacré'],
  ['Protection Paladin', 'Paladin protection'],
  ['Retribution Paladin', 'Paladin vindicte'],
  ['Discipline Priest', 'Prêtre discipline'],
  ['Holy Priest', 'Prêtre sacré'],
  ['Shadow Priest', 'Prêtre ombre'],
  ['Assassination Rogue', 'Voleur assassinat'],
  // Keep EN "Outlaw" (community/spec name) — never "Bandit" / "Hors-la-loi"
  ['Outlaw Rogue', 'Voleur Outlaw'],
  ['Subtlety Rogue', 'Voleur finesse'],
  ['Affliction Warlock', 'Démoniste affliction'],
  ['Demonology Warlock', 'Démoniste démonologie'],
  ['Destruction Warlock', 'Démoniste destruction'],
  // LLM leftover: Warlock spec glued onto Demon Hunter
  ['Chasseurs de démons Démonologie', 'Démonistes démonologie'],
  // Article 383459: literal calque of "Labyrinth Bosses Should Now Give Credit".
  // Longer phrase first so the hotfix tail is rewritten with it.
  ['Labyrinthe boss devrait maintenant donner crédit : patch 12.1.5 hotfixes',
    'Les boss du Labyrinthe comptent enfin au second kill : hotfixes 12.1.5'],
  ['Labyrinthe boss devrait maintenant donner crédit',
    'Les boss du Labyrinthe comptent enfin au second kill'],
  ['le scénario boss devrait être crédité en cas de défaite pour la deuxième fois sur une course',
    'les boss de scénario donnent le crédit quand on les tue une seconde fois dans la même session'],
  ['Chasseur de démons Démonologie', 'Démoniste démonologie'],
  ['Chasseurs de démons Affliction', 'Démonistes affliction'],
  ['Chasseur de démons Affliction', 'Démoniste affliction'],
  ['Chasseurs de démons Destruction', 'Démonistes destruction'],
  ['Chasseur de démons Destruction', 'Démoniste destruction'],
  ['Arms Warrior', 'Guerrier armes'],
  ['Fury Warrior', 'Guerrier fureur'],
  ['Protection Warrior', 'Guerrier protection'],
  ['Havoc Demon Hunter', 'Chasseur de démons dévastation'],
  ['Vengeance Demon Hunter', 'Chasseur de démons vengeance'],
  ['Devourer Demon Hunter', 'Chasseur de démons dévoreur'],
  ['Demon Hunters', 'Chasseurs de démons'],
  ['Demon Hunter', 'Chasseur de démons'],
  // NOTE: do NOT glossary-replace "Chasseur de démon" → "…démons" without
  // a negative lookahead (it would turn "démons" into "démonss" on re-apply).
  ['Augmentation Evoker', 'Évocateur augmentation'],
  ['Devastation Evoker', 'Évocateur dévastation'],
  ['Preservation Evoker', 'Évocateur préservation'],
  ['Arcane Mage', 'Mage arcanes'],
  ['Fire Mage', 'Mage feu'],
  ['Frost Mage', 'Mage givre'],

  // Systems / modes
  ['Mythic+ dungeon', 'donjon Mythique +'],
  ['Mythic+ dungeons', 'donjons Mythique +'],
  ['Mythic Keystone', 'Clé mythique'],
  ['keystone level', 'niveau de clé'],
  ['Great Vault', 'Grand coffre'],
  ['Weekly Vault', 'Coffre hebdomadaire'],
  ['World Quests', 'Quêtes mondiales'],
  ['World Quest', 'Quête mondiale'],
  ['Timewalking', 'Marcheurs du temps'],
  // Warbound = account/warband binding (never “lié à la guerre”)
  ['Warbound Until Equipped', 'lié au compte jusqu’à l’équipement'],
  ['Warbound until equipped', 'lié au compte jusqu’à l’équipement'],
  ['become temporarily Warbound', 'devenir temporairement liés au compte'],
  ['become Warbound', 'devenir lié au compte'],
  ['temporarily Warbound', 'temporairement liés au compte'],
  // FR leftovers when LLM kept the EN term
  ['temporairement Warbound', 'temporairement liés au compte'],
  ['deviendront temporairement Warbound', 'deviendront temporairement liés au compte'],
  ['passeront temporairement en Warbound', 'passeront temporairement liés au compte'],
  ['en Warbound', 'liés au compte'],
  ['équipement Warbound', 'équipement lié au compte'],
  ['Warbound equipment', 'équipement lié au compte'],
  ['Warbound gear', 'équipement lié au compte'],
  ['Looking for Group', 'Recherche de groupe'],
  ['Looking for Raid', 'Recherche de raid'],
  ['Raid Finder', 'Outil Raids'],
  ['Player vs Player', 'JcJ'],
  ['Player versus Player', 'JcJ'],
  ['War Within', 'The War Within'],
  ['The War Within', 'The War Within'],
  ['Season of Discovery', 'Saison de la Découverte'],
  ['Burning Crusade Anniversary', 'Anniversaire de Burning Crusade'],
  ['Cataclysm Classic', 'Cataclysm Classic'],
  ['Wrath Classic', 'Wrath Classic'],
  ['Classic Era', 'Classic Era'],
  ['Heroic difficulty', 'difficulté héroïque'],
  ['Mythic difficulty', 'difficulté mythique'],
  ['Normal difficulty', 'difficulté normale'],
  ['raid tier', 'palier de raid'],
  ['tier set', 'set de tier'],
  ['set bonus', 'bonus de set'],
  ['talent tree', 'arbre de talents'],
  ['talent trees', 'arbres de talents'],
  ['class tree', 'arbre de classe'],
  ['spec tree', 'arbre de spé'],
  ['hero talents', 'talents héroïques'],
  ['Hero Talents', 'Talents héroïques'],
  ['dungeon journal', 'journal des donjons'],
  ['Encounter Journal', 'Journal des rencontres'],
  ['Adventure Guide', 'Guide de l’aventurier'],
  ['Traveler’s Log', 'Journal du voyageur'],
  ["Traveler's Log", 'Journal du voyageur'],
  ['patch notes', 'notes de patch'],
  ['Patch Notes', 'Notes de patch'],
  ['hotfixes for', 'hotfixes du'],
  ['bug fixes', 'corrections de bugs'],
  ['Bug Fixes', 'Corrections de bugs'],
  ['class changes', 'changements de classes'],
  ['Class Changes', 'Changements de classes'],
  ['spec changes', 'changements de spé'],
  ['tuning changes', 'ajustements d’équilibrage'],
  ['developer notes', 'notes des développeurs'],
  ['blue post', 'blue post'],
  ['Blue Post', 'Blue post'],
  ['datamined', 'dataminé'],
  ['Datamined', 'Dataminé'],
  ['ptr build', 'build PTR'],
  ['PTR build', 'build PTR'],
  ['public test realm', 'royaume de test public'],
  ['Public Test Realm', 'Royaume de test public (PTR)'],
  ['release schedule', 'calendrier de sortie'],
  ['Release Schedule', 'Calendrier de sortie'],
  ['season 2', 'saison 2'],
  ['Season 2', 'Saison 2'],
  ['season 1', 'saison 1'],
  ['Season 1', 'Saison 1'],
  // Expansion names: NEVER translate (community + marketing EN)
  ['Midnight Season 2', 'Midnight saison 2'],
  ['Midnight Season 1', 'Midnight saison 1'],
  ['Midnight Season', 'Midnight'],
  ['The War Within Season', 'The War Within'],
  // Instance / dungeon / raid names: keep English (identity)
  ['Ruby Life Pools', 'Ruby Life Pools'],
  ['Temple of Sethraliss', 'Temple of Sethraliss'],
  ['The Venomous Abyss', 'The Venomous Abyss'],
  ['Venomous Abyss', 'Venomous Abyss'],
  ['Sporefall', 'Sporefall'],
  ['Altar of Fangs', 'Altar of Fangs'],
  ['Den of Nalorakk', 'Den of Nalorakk'],
  ['Murder Row', 'Murder Row'],
  ['Voidscar Arena', 'Voidscar Arena'],
  ['The Blinding Vale', 'The Blinding Vale'],
  ["Kings' Rest", "Kings' Rest"],
  ['Operation: Mechagon', 'Operation: Mechagon'],
  ['in this week\'s hotfixes', 'dans les hotfixes de cette semaine'],
  // Keep expansion proper nouns as-is (identity mapping via protect + naturalize reverse)

  ['How to Get Attuned', 'Comment s’attacher'],
  ['get attuned to', "s'attacher pour"],
  ['get attuned', "s'attacher"],
  ['attuned to', 'attaché à'],
  ['attunement', 'attunement'],
  ['Release Date', 'date de sortie'],
  ['release date', 'date de sortie'],
  ['Bug Fixes', 'corrections de bugs'],
  ['bug fixes', 'corrections de bugs'],
  ['Clarifications', 'clarifications'],
  ['clarifications', 'clarifications'],
  ['Dungeon Tuning', 'ajustements de donjons'],
  ['dungeon tuning', 'ajustements de donjons'],
  ['Some Great Changes for the Spec', 'De bons changements pour la spé'],
  ['Review in', 'Review pour'],

  // Roles
  ['tanking', 'tanking'],
  ['healing', 'soins'],
  ['damage dealers', 'DPS'],
  ['damage dealer', 'DPS'],

  // Progress / race (community FR — never "course au serveur")
  ['server-first guilds', 'guildes qui visent le World First'],
  ['server first guilds', 'guildes qui visent le World First'],
  ['race guilds', 'guildes qui visent le World First'],
  ['high-end guilds', 'guildes de haut niveau'],
  ['high end guilds', 'guildes de haut niveau'],
  ['raid splits', 'splits'],
  ['doing raid splits', 'qui multiplient les splits'],
  ['Flexible Mythic Raid Lair', 'Antre de raid Mythique flexible'],
  ['Mythic Raid Lair', 'Antre de raid Mythique'],
  ['raid lair', 'antre de raid'],
  ['lair boss', 'boss d’antre'],
  ['lair bosses', 'boss d’antre'],
  ['world bosses', 'boss mondiaux'],
  ['world boss', 'boss mondial'],

  // Places (keep many EN proper nouns; only common FR)
  ['Black Temple', 'Temple noir'],
  ['Hyjal Summit', 'Sommet d’Hyjal'],
  ['Magisters\' Terrace', 'Terrasse des Magistères'],
  ['Magister\'s Terrace', 'Terrasse des Magistères'],
  ['Rotmire in Sporefall', 'Rotmire dans le raid Sporefall'],
  ['Battle Visage', 'Forme anthropique de combat'],
  ['Deep Breath', 'Souffle profond'],
  // Genre term (not the Rogue class) — protect before WORD Rogue→Voleur
  ['Rogue-lite', 'Rogue lite'],
  ['Rogue-Lite', 'Rogue lite'],
  ['Rogue lite', 'Rogue lite'],
  ['Roguelite', 'Rogue lite']
];

const WORD_GLOSSARY = [
  // Classes
  ['Shaman', 'Chaman'],
  ['Druid', 'Druide'],
  ['Hunter', 'Chasseur'],
  ['Death Knight', 'Chevalier de la mort'],
  ['Monk', 'Moine'],
  ['Paladin', 'Paladin'],
  ['Priest', 'Prêtre'],
  // Rogue alone → Voleur; Rogue-lite / Rogue lite kept EN via lookahead in applyWowGlossary
  ['Rogue', 'Voleur'],
  ['Warlock', 'Démoniste'],
  ['Warrior', 'Guerrier'],
  ['Demon Hunter', 'Chasseur de démons'],
  ['Demon Hunters', 'Chasseurs de démons'],
  ['Evokers', 'Évocateurs'],
  ['Evoker', 'Évocateur'],
  ['Mage', 'Mage'],

  // Specs short
  ['Brewmaster', 'Brasseur'],
  ['Windwalker', 'Marche-vent'],
  ['Mistweaver', 'Tisse-brume'],
  ['Guardian', 'Gardien'],
  ['Feral', 'Farouche'],
  ['Balance', 'Équilibre'],
  ['Restoration', 'Restauration'],
  ['Devourer', 'Dévoreur'],
  ['Havoc', 'Dévastation'],
  ['Vengeance', 'Vengeance'],
  ['Augmentation', 'Augmentation'],
  ['Devastation', 'Dévastation'],
  ['Preservation', 'Préservation'],
  ['Unholy', 'Impie'],
  ['Blood', 'Sang'],
  ['Frost', 'Givre'],
  ['Arcane', 'Arcanes'],
  ['Marksmanship', 'Précision'],
  ['Beast Mastery', 'Maîtrise des bêtes'],
  ['Subtlety', 'Finesse'],
  // Spec name stays English on guez.io /news
  ['Outlaw', 'Outlaw'],
  ['Assassination', 'Assassinat'],
  ['Retribution', 'Vindicte'],
  ['Protection', 'Protection'],
  ['Discipline', 'Discipline'],
  ['Shadow', 'Ombre'],
  ['Holy', 'Sacré'],
  ['Affliction', 'Affliction'],
  ['Demonology', 'Démonologie'],
  ['Destruction', 'Destruction'],
  ['Arms', 'Armes'],
  ['Fury', 'Fureur'],
  ['Elemental', 'Élémentaire'],
  ['Enhancement', 'Amélioration'],
  ['Survival', 'Survie'],

  // Systems — keep some anglicisms
  ['Mythic+', 'Mythique +'],
  ['Mythic Plus', 'Mythique +'],
  ['M+', 'M+'],
  ['Keystone', 'Clé'],
  ['keystones', 'clés'],
  ['keystone', 'clé'],
  // Binding: account-linked, never war/guerre calque
  ['Warbound', 'lié au compte'],
  ['warbound', 'lié au compte'],
  ['Delves', 'Delves'],
  ['Delve', 'Delve'],
  ['hotfixes', 'hotfixes'],
  ['Hotfixes', 'Hotfixes'],
  ['hotfix', 'hotfix'],
  ['Hotfix', 'Hotfix'],
  ['nerfs', 'nerfs'],
  ['Nerfs', 'Nerfs'],
  ['nerf', 'nerf'],
  ['buffs', 'buffs'],
  ['Buffs', 'Buffs'],
  ['buff', 'buff'],
  ['PTR', 'PTR'],
  ['Live', 'Live'],
  ['lairs', 'antres'],
  ['Lairs', 'Antres'],
  ['lair', 'antre'],
  ['Lair', 'Antre'],
  ['raid', 'raid'],
  ['Raid', 'Raid'],
  ['raids', 'raids'],
  ['dungeon', 'donjon'],
  ['Dungeon', 'Donjon'],
  ['dungeons', 'donjons'],
  ['Dungeons', 'Donjons'],
  ['bosses', 'boss'],
  ['Bosses', 'Boss'],
  ['boss', 'boss'],
  ['Boss', 'Boss'],
  ['loot', 'loot'],
  ['Loot', 'Loot'],
  ['trinket', 'bijou'],
  ['Trinket', 'Bijou'],
  ['trinkets', 'bijoux'],
  ['Trinkets', 'Bijoux'],
  ['cooldown', 'temps de recharge'],
  ['cooldowns', 'temps de recharge'],
  ['throughput', 'throughput'],
  ['survivability', 'survivabilité'],
  ['utility', 'utilitaire'],
  ['cleave', 'cleave'],
  ['AoE', 'AoE'],
  ['single-target', 'monocible'],
  ['single target', 'monocible'],
  ['multi-target', 'multicible'],
  ['open world', 'monde ouvert'],
  ['Open World', 'Monde ouvert'],
  ['questline', 'suite de quêtes'],
  ['campaign', 'campagne'],
  ['renown', 'renom'],
  ['Renown', 'Renom'],
  ['vault', 'coffre'],
  ['Vault', 'Coffre'],
  ['season', 'saison'],
  ['Season', 'Saison'],
  ['patch', 'patch'],
  ['Patch', 'Patch'],
  ['build', 'build'],
  ['Build', 'Build'],
  ['datamining', 'datamining'],
  ['Datamining', 'Datamining'],
  ['class', 'classe'],
  ['Class', 'Classe'],
  ['spec', 'spé'],
  ['Spec', 'Spé'],
  ['specs', 'spés'],
  ['Specs', 'Spés'],
  ['specialization', 'spécialisation'],
  ['specializations', 'spécialisations'],
  ['tank', 'tank'],
  ['Tank', 'Tank'],
  ['healer', 'soigneur'],
  ['Healer', 'Soigneur'],
  ['healers', 'soigneurs'],
  ['DPS', 'DPS'],
  ['PvP', 'JcJ'],
  ['PvE', 'JcE'],
  ['melee', 'mêlée'],
  ['ranged', 'distance'],
  ['caster', 'caster'],
  ['physical', 'physique'],
  ['magical', 'magique'],
  ['armor', 'armure'],
  ['Armor', 'Armure'],
  ['weapon', 'arme'],
  ['Weapon', 'Arme'],
  ['enchant', 'enchantement'],
  ['Enchant', 'Enchantement'],
  ['gems', 'gemmes'],
  ['Gems', 'Gemmes'],
  ['consumables', 'consommables'],
  ['affixes', 'affixes'],
  ['Affixes', 'Affixes'],
  ['affix', 'affixe'],
  ['Affix', 'Affixe'],
  ['timer', 'timer'],
  ['Timer', 'Timer'],
  ['pull', 'pull'],
  ['Pull', 'Pull'],
  ['wipes', 'wipes'],
  ['wipe', 'wipe'],
  ['prog', 'prog'],
  ['Progression', 'Progression'],
  ['progression', 'progression'],
  ['parse', 'parse'],
  ['parses', 'parses'],
  ['logs', 'logs'],
  ['Warcraft Logs', 'Warcraft Logs'],
  ['Raider.io', 'Raider.io'],
  ['Blizzard', 'Blizzard'],
  // Expansion / product names — keep EN (identity; naturalize undoes LLM "Minuit")
  ['Midnight', 'Midnight'],
  ['The War Within', 'The War Within'],
  ['Dragonflight', 'Dragonflight'],
  ['Shadowlands', 'Shadowlands'],
  ['Battle for Azeroth', 'Battle for Azeroth'],
  ['Warlords of Draenor', 'Warlords of Draenor'],
  ['Mists of Pandaria', 'Mists of Pandaria'],
  ['Cataclysm', 'Cataclysm'],
  ['Wrath of the Lich King', 'Wrath of the Lich King'],
  ['The Burning Crusade', 'The Burning Crusade'],
  ['Burning Crusade', 'Burning Crusade'],
  ['Classic', 'Classic'],
  // Popular anglicisms
  ['Mythic 0', 'Mythic 0'],
  ['Mythic0', 'Mythic 0'],
  ['World Difficulty', 'World Difficulty'],
  ['Story Mode', 'Story Mode'],
  ['Apex talent', 'talent Apex'],
  ['Apex Talent', 'talent Apex']
];


/**
 * If the English match starts with an uppercase letter, capitalize the FR
 * replacement. Glossary rows often store the mid-sentence FR form in lowercase
 * and rely on a second Title-Case row that never fires under /gi replacement.
 */
function matchGlossaryCase(enMatch, fr) {
  const src = String(enMatch || '');
  const out = String(fr ?? '');
  if (!out) return out;
  const ch = src.charAt(0);
  if (!ch) return out;
  // Uppercase letter in the source (EN) → capitalize FR lead letter.
  if (ch !== ch.toLocaleLowerCase('en-US') && ch === ch.toLocaleUpperCase('en-US')) {
    return out.charAt(0).toLocaleUpperCase('fr-FR') + out.slice(1);
  }
  return out;
}

function escapeRegExp(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Wowhead machine tags (`[dragonflight-talent-calc=…]`, `[symbol=…]`, `[minor-heading]`).
 * Hyphen is a word boundary, so glossary and class color would rewrite
 * `demon-hunter` / `tree=spec` inside the tag and the QA gate would block publish.
 * Placeholders use a private-use pair that class coloring does not use (\uE000).
 */
const WOWHEAD_BB_REGION = /\[[^\[\]]*\]/g;
const WOWHEAD_BB_TOKEN = /\uE020(\d+)\uE021/g;

function maskWowheadBbTags(text) {
  const tokens = [];
  const masked = String(text ?? '').replace(WOWHEAD_BB_REGION, (region) => {
    const i = tokens.length;
    tokens.push(region);
    return `\uE020${i}\uE021`;
  });
  return { masked, tokens };
}

function restoreWowheadBbTags(text, tokens) {
  const list = tokens || [];
  if (!list.length) return String(text ?? '');
  return String(text ?? '').replace(WOWHEAD_BB_TOKEN, (full, n) => {
    const i = Number(n);
    return list[i] != null ? list[i] : full;
  });
}

function withWowheadBbTagsProtected(text, fn) {
  const { masked, tokens } = maskWowheadBbTags(text);
  return restoreWowheadBbTags(fn(masked), tokens);
}

/**
 * Apply glossary replacements on plain text (or HTML text content).
 * Longer phrases first; word boundaries when the EN term is a single token-ish string.
 * Square-bracket Wowhead tags are left untouched.
 */
// #147 v2: precompile glossary regexes once (was: new RegExp × ~372 × every text node)
const GLOSSARY_PHRASE_RES = PHRASE_GLOSSARY.map(([en, fr]) => {
  if (!en || en === fr) return null;
  const enEsc = escapeRegExp(en);
  const frLower = String(fr).toLowerCase();
  const enLower = String(en).toLowerCase();
  if (frLower.endsWith(enLower) && fr.length > en.length) {
    const prefix = fr.slice(0, fr.length - en.length).replace(/(?<!\s)\s+$/, '');
    if (prefix) {
      return { fr, re: new RegExp(`(?:${escapeRegExp(prefix)}\\s+)+${enEsc}|${enEsc}`, 'gi') };
    }
  }
  return { fr, re: new RegExp(enEsc, 'gi') };
}).filter(Boolean);

const GLOSSARY_WORD_RES = WORD_GLOSSARY.map(([en, fr]) => {
  if (!en || en === fr) return null;
  const needsLoose = /[^a-zA-Z0-9+'\-\s]/.test(en);
  const skipLite = /^rogue$/i.test(en) ? '(?![- ]?lites?\\b)' : '';
  let re;
  try {
    re = needsLoose
      ? new RegExp(escapeRegExp(en), 'gi')
      : new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(en)}${skipLite}(?![\\p{L}\\p{N}])`, 'giu');
  } catch {
    re = new RegExp(escapeRegExp(en), 'gi');
  }
  return { fr, re };
}).filter(Boolean);

function applyWowGlossary(text) {
  if (!text) return text;
  // Tiny / non-letter nodes: glossary cannot match — skip (hot path on big HTML)
  if (!/[A-Za-zÀ-ÿ]/.test(text)) return text;
  return withWowheadBbTagsProtected(text, (masked) => {
  let out = String(masked);

  for (const { fr, re } of GLOSSARY_PHRASE_RES) {
    re.lastIndex = 0;
    out = out.replace(re, (match) => matchGlossaryCase(match, fr));
  }

  for (const { fr, re } of GLOSSARY_WORD_RES) {
    re.lastIndex = 0;
    const keepProperName = (...args) => {
      const match = args[0];
      const src = args[args.length - 1];
      const offset = args[args.length - 2];
      const before = String(src || '').slice(0, offset);
      const prev = before.match(/(?:^|[^\p{L}\p{N}])([A-Z][\p{L}'’]*)\s+$/u);
      if (prev && !/^(Le|La|Les|Un|Une|Des|Du|De|The|Ce|Cet|Cette|Ces|Mon|Ma|Mes|Ton|Ta|Tes|Son|Sa|Ses|Notre|Nos|Votre|Vos|Leur|Leurs|Au|Aux|En|Et|Ou|Mais|Puis|Donc|Or|Ni|Car|Avec|Sans|Pour|Par|Sur|Sous|Dans|Chez|A|À)$/u.test(prev[1])) {
        return match;
      }
      return matchGlossaryCase(match, fr);
    };
    out = out.replace(re, keepProperName);
  }

  return out;
  });
}

function applyWowGlossaryToHtml(html) {
  if (!html) return html;
  const parts = String(html).split(/(<[^<>]+>)/g);
  return parts
    .map((part) => (part.startsWith('<') ? part : applyWowGlossary(part)))
    .join('');
}

/**
 * Equipment / transmog type labels (Wowhead tables + item captions).
 * Longer phrases first.
 */
const ITEM_TYPE_PHRASES = [
  ['One-Hand Axe', 'Hache à une main'],
  ['Two-Hand Axe', 'Hache à deux mains'],
  ['One-Hand Mace', 'Masse à une main'],
  ['Two-Hand Mace', 'Masse à deux mains'],
  ['One-Hand Sword', 'Épée à une main'],
  ['Two-Hand Sword', 'Épée à deux mains'],
  ['One-Hand', 'À une main'],
  ['Two-Hand', 'À deux mains'],
  ['Fist Weapon', 'Arme de pugilat'],
  ['Polearm', 'Arme d’hast'],
  ['Warglaive', 'Glaive de guerre'],
  ['Crossbow', 'Arbalète'],
  ['Thrown', 'Arme de jet'],
  ['Wand', 'Baguette'],
  ['Off-hand', 'Main gauche'],
  ['Off Hand', 'Main gauche'],
  ['Held In Off-hand', 'Tenu en main gauche'],
  ['Cloak/Back', 'Cape/Dos'],
  ['Back/Cloak', 'Dos/Cape'],
  ['Dos/Quiver', 'Dos/Carquois'],
  ['Quiver/Back', 'Carquois/Dos'],
  ['Back/Quiver', 'Dos/Carquois'],
  ['Ammo Pouch', 'Poche de munitions'],
  ['Poche de munitions/Dos', 'Poche de munitions/Dos'],
  ['Head and Back/Cloak', 'Tête et Cape/Dos'],
  ['Head and Cloak/Back', 'Tête et Cape/Dos'],
  ['Chest and Legs', 'Torse et Jambes'],
  ['Torse et Jambes', 'Torse et Jambes'],
  ['Shoulders', 'Épaules'],
  ['Shoulder', 'Épaules'],
  ['Hands', 'Mains'],
  ['Wrist', 'Poignets'],
  ['Wrists', 'Poignets'],
  ['Waist', 'Taille'],
  ['Legs', 'Jambes'],
  ['Feet', 'Pieds'],
  ['Chest', 'Torse'],
  ['Head', 'Tête'],
  ['Back', 'Dos'],
  ['Cloak', 'Cape'],
  ['Shirt', 'Chemise'],
  ['Tabard', 'Tabard'],
  ['Neck', 'Cou'],
  ['Finger', 'Doigt'],
  ['Trinket', 'Bijou'],
  ['Mount', 'Monture'],
  ['Pet', 'Mascotte'],
  ['Toy', 'Jouet'],
  ['Shield', 'Bouclier'],
  ['Dagger', 'Dague'],
  ['Sword', 'Épée'],
  ['Axe', 'Hache'],
  ['Mace', 'Masse'],
  ['Staff', 'Bâton'],
  ['Stave', 'Bâton'],
  ['Gun', 'Fusil'],
  ['Bow', 'Arc'],
  ['Quiver', 'Carquois'],
  ['Transmog', 'Transmogrification'],
  ['Transmogrification', 'Transmogrification'],
  ['Cosmetic', 'Cosmétique'],
  ['Ensemble', 'Ensemble']
];

/** Translate a pure type cell / caption type fragment (may be compound). */
function translateItemTypeLabel(text) {
  let t = String(text || '').trim();
  if (!t) return t;
  // Already fully FR-looking short labels: leave structure, still map EN leftovers
  for (const [en, fr] of ITEM_TYPE_PHRASES) {
    if (!en || en === fr) continue;
    const re = new RegExp(`(?<![\\p{L}\\p{N}])${en.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'giu');
    t = t.replace(re, fr);
  }
  // EN connectors in type lists
  t = t.replace(/\band\b/gi, 'et');
  t = t.replace(/\bleft\b/gi, 'Gauche');
  t = t.replace(/\bright\b/gi, 'Droite');
  // Normalize double spaces
  t = t.replace(/\s{2,}/g, ' ').trim();
  return t;
}

/**
 * True if a short cell looks like an equipment-type label (not an item name / prose).
 */
function looksLikeItemTypeCell(text) {
  const t = String(text || '').trim();
  if (!t || t.length > 140) return false;
  if (/https?:\/\//i.test(t)) return false;
  if (/Trader|Tender|Gold|\d{2,}/i.test(t) && !/\bx\d\b/i.test(t)) {
    // pure cost cells
    if (/^\d/.test(t)) return false;
  }
  // Type-ish tokens
  return /^(Head|Chest|Legs|Feet|Waist|Shoulder|Hands|Wrist|Back|Cloak|Shirt|Tabard|Mount|Shield|Dagger|Staff|Stave|Gun|Bow|Axe|Mace|Sword|Quiver|One-Hand|Two-Hand|Tête|Torse|Jambes|Pieds|Taille|Épaules?|Mains|Poignets|Dos|Cape|Chemise|Monture|Bouclier|Dague|Bâton|Fusil|Arc|Hache|Masse|Épée|Carquois|Transmog|Ensemble|Poche|Gauche|Droite)/i.test(
    t
  )
    || /,\s*(Head|Chest|Tête|Torse|Cape|Dos|Épaules|Mains|Jambes|Pieds|Taille)/i.test(t)
    || /\bx2\b/i.test(t)
    || /\/(Back|Cloak|Quiver|Dos|Cape|Carquois)/i.test(t);
}

module.exports = {
  PHRASE_GLOSSARY,
  WORD_GLOSSARY,
  ITEM_TYPE_PHRASES,
  matchGlossaryCase,
  applyWowGlossary,
  applyWowGlossaryToHtml,
  maskWowheadBbTags,
  restoreWowheadBbTags,
  withWowheadBbTagsProtected,
  translateItemTypeLabel,
  looksLikeItemTypeCell
};
