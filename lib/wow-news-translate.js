/**
 * FR translation for Wowhead news:
 * 1) Optional LLM (XAI_API_KEY / OPENAI_API_KEY) — best quality
 * 2) Free MT (Google gtx, then MyMemory) + glossary protect/restore
 * 3) Glossary-only — last resort
 *
 * Always run Wow glossary after MT so game terms match in-game FR
 * (or kept anglicisms like Delves / hotfixes).
 */

const https = require('https');
const { URL } = require('url');
const { replaceUpToLast, headUpToLast } = require('./wow-news-redos');
const {
  applyWowGlossary,
  applyWowGlossaryToHtml,
  withWowheadBbTagsProtected,
  PHRASE_GLOSSARY,
  WORD_GLOSSARY,
  translateItemTypeLabel,
  looksLikeItemTypeCell
} = require('./wow-news-glossary');
const { stripHtmlToText } = require('./wow-news-fetch');

const MYMEMORY_MAX = 450;
const CHUNK_PAUSE_MS = 400;

/** Phrase-level heading maps (applied before free MT). */
const HEADING_MAP = [
  [/^intro(?:duction)?$/i, 'Introduction'],
  [/^conclusions?$/i, 'Conclusion'],
  [/^overview$/i, 'Vue d’ensemble'],
  [/^summary$/i, 'Résumé'],
  [/^patch notes$/i, 'Notes de patch'],
  [/^unlock schedule$/i, 'Calendrier de disponibilité'],
  [/^what problems still remain$/i, 'Quels problèmes persistent'],
  // 2026-10-28 news-spec-class : « Restoration » seul est partagé (Druide / Chaman) → pas de classe devinée
  [/^is restoration shaman weak\?$/i, 'Le Chaman restauration est-il faible ?'],
  [/^is restoration druid weak\?$/i, 'Le Druide restauration est-il faible ?'],
  [/^is restoration weak\?$/i, 'La spé Restauration est-elle faible ?'],
  [/^is (.+) weak\?$/i, (_, x) => `${x} est-il faible ?`],
  [/^latest[s]? changes for (.+)$/i, (_, x) => `Derniers changements pour ${x}`],
  [/^latests changes for (.+)$/i, (_, x) => `Derniers changements pour ${x}`],
  [/^fixing (.+)$/i, (_, x) => `Correction de ${x}`],
  [/^freshening up (?:the )?talent tree$/i, "Remaniement de l'arbre de talents"],
  [/^freshening up (?:the )?(.+)$/i, (_, x) => `Remaniement de ${x}`],
  [/^helping out (.+)$/i, (_, x) => `Coup de pouce pour ${x}`],
  [/^the healing rain adjustment$/i, 'Ajustement de Pluie guérisseuse'],
  [/^the (.+) adjustment$/i, (_, x) => `Ajustement de ${x}`],
  [/^(.+) is a real boy now$/i, (_, x) => `${x} devient enfin un sort à part entière`],
  [/^where restoration shaman currently stands$/i, 'Où en est le Chaman restauration actuellement'],
  [/^where restoration druid currently stands$/i, 'Où en est le Druide restauration actuellement'],
  [/^where restoration currently stands$/i, 'Où en est la spé Restauration actuellement'],
  [/^where (.+) currently stands$/i, (_, x) => `Où en est ${x} actuellement`],
  [/^you can'?t know everything$/i, 'On ne peut pas tout savoir'],
  [/^mana issues$/i, 'Problèmes de mana'],
  [/^secondary stat imbalance$/i, 'Déséquilibre des caractéristiques secondaires'],
  [/^the totemic problem$/i, 'Le problème totémique'],
  [/^developers'? notes?:?\s*(.*)$/i, (_, rest) => (rest ? `Note des développeurs : ${rest}` : 'Note des développeurs')],
  // Full article titles (fallback when LLM is weak)
  [/^patch ([\d.]+) hotfixes for (\w+ \d+)(?:st|nd|rd|th)?\s*-?\s*bug fixes$/i,
    (_, patch, date) => `Hotfixes du ${date} (patch ${patch}) : corrections de bugs`],
  [/^mythic 0 and great vault clarifications during week 0 of midnight season (\d+)$/i,
    (_, s) => `Midnight saison ${s} : précisions sur le Mythic 0 et le Grand coffre en semaine 0`]
];

/**
 * Post-MT naturalization: elision, journalistic FR, WoW guide style.
 * Goal: kill literal calques that free MT leaves behind.
 */
const NATURALIZE_RULES = [
  // Expansion names: never leave a translated proper noun (LLM often → "Minuit")
  [/\bMinuit\b/g, 'Midnight'],

  // LLM maps Warlock Demonology → Demon Hunter + Démonologie
  [/Chasseurs de démons?\s+D[ée]monologie\b/gi, 'Démonistes Démonologie'],
  [/Chasseur de démons?\s+D[ée]monologie\b/gi, 'Démoniste Démonologie'],
  [/Chasseurs de démons?\s+Affliction\b/gi, 'Démonistes Affliction'],
  [/Chasseur de démons?\s+Affliction\b/gi, 'Démoniste Affliction'],
  [/Chasseurs de démons?\s+Destruction\b/gi, 'Démonistes Destruction'],
  [/Chasseur de démons?\s+Destruction\b/gi, 'Démoniste Destruction'],

  // Instance / dungeon / raid names: ALWAYS English (never FR calques)
  [/Bassins\s+de\s+l[’']Atrium\s+rubis/gi, 'Ruby Life Pools'],
  [/Bassins\s+de\s+la\s+Vie\s+rubis/gi, 'Ruby Life Pools'],
  [/Bassins\s+de\s+vie\s+rubis/gi, 'Ruby Life Pools'],
  [/Bassin\s+de\s+la\s+Vie\s+rubis/gi, 'Ruby Life Pools'],
  [/Temple\s+de\s+Sethraliss/gi, 'Temple of Sethraliss'],
  [/Repos\s+de\s+Nalorakk/gi, 'Den of Nalorakk'],
  [/Antre\s+de\s+Nalorakk/gi, 'Den of Nalorakk'],
  [/Autel\s+des\s+Crocs/gi, 'Altar of Fangs'],
  [/Allée\s+du\s+Meurtre/gi, 'Murder Row'],
  [/Ar[eè]ne\s+(?:des\s+)?(?:Cicatrices?\s+du\s+Vide|Voidscar)/gi, 'Voidscar Arena'],
  [/Vall[ée]e?\s+(?:de\s+la\s+)?C[ée]cit[ée]/gi, 'The Blinding Vale'],
  [/Repos\s+des\s+Rois/gi, "Kings' Rest"],
  [/Repos\s+des\s+rois/gi, "Kings' Rest"],
  [/Ab[îi]me\s+venimeux/gi, 'The Venomous Abyss'],
  [/L[’']Ab[îi]me\s+venimeux/gi, 'The Venomous Abyss'],
  // Drop leftover FR articles before EN instance names (Le Kings' Rest, les Ruby Life Pools, …)
  // Match straight and curly apostrophes in Kings' Rest.
  [/\b[Ll]es\s+(?=Ruby Life Pools|Temple of Sethraliss|The Venomous Abyss|Altar of Fangs|Den of Nalorakk|Voidscar Arena|The Blinding Vale|Kings['’]?\s*Rest|Murder Row|The Blinding Vale)/g, ''],
  [/\b[Ll]e\s+(?=Ruby Life Pools|Temple of Sethraliss|The Venomous Abyss|Altar of Fangs|Den of Nalorakk|Voidscar Arena|The Blinding Vale|Kings['’]?\s*Rest|Murder Row)/g, ''],
  [/\b[Ll]a\s+(?=Voidscar Arena|Murder Row)/g, ''],
  [/\bGuerre à l['’]intérieur\b/gi, 'The War Within'],
  [/\bLa Guerre à l['’]intérieur\b/gi, 'The War Within'],
  [/(?:The\s+){2,}War Within\b/gi, 'The War Within'],
  // Warbound: account binding (never “lié(e)(s) à la guerre” / “compte de guerre”)
  // Keep FR agreement (féminin/pluriel) — order: longer/more specific first
  [/\bliées\s+à\s+la\s+guerre\b/gi, 'liées au compte'],
  [/\bliée\s+à\s+la\s+guerre\b/gi, 'liée au compte'],
  [/\bliés\s+à\s+la\s+guerre\b/gi, 'liés au compte'],
  [/\blié\s+à\s+la\s+guerre\b/gi, 'lié au compte'],
  [/\bliées\s+au\s+compte\s+de\s+guerre\b/gi, 'liées au compte'],
  [/\bliée\s+au\s+compte\s+de\s+guerre\b/gi, 'liée au compte'],
  [/\bliés\s+au\s+compte\s+de\s+guerre\b/gi, 'liés au compte'],
  [/\blié\s+au\s+compte\s+de\s+guerre\b/gi, 'lié au compte'],
  [/\ben\s+lié\s+au\s+compte\b/gi, 'liés au compte'],
  [/\btemporairement\s+lié\s+au\s+compte\b/gi, 'temporairement liés au compte'],
  [/\btemporairement\s+liée\s+au\s+compte\b/gi, 'temporairement liée au compte'],
  [/\bdeviendront\s+temporairement\s+lié\s+au\s+compte\b/gi, 'deviendront temporairement liés au compte'],
  [/\bdeviendront\s+temporairement\s+liée\s+au\s+compte\b/gi, 'deviendront temporairement liées au compte'],
  // "transmog" = feminine anglicism in FR WoW (la transmog, de la transmog — never du/le transmog)
  // Longer phrases first
  [/\bdu\s+nouveau\s+transmog\b/gi, 'de la nouvelle transmog'],
  [/\bau\s+nouveau\s+transmog\b/gi, 'à la nouvelle transmog'],
  [/\ble\s+nouveau\s+transmog\b/gi, 'la nouvelle transmog'],
  [/\bun\s+nouveau\s+transmog\b/gi, 'une nouvelle transmog'],
  [/\bdu\s+transmog\b/gi, 'de la transmog'],
  [/\bau\s+transmog\b/gi, 'à la transmog'],
  [/\ble\s+transmog\b/gi, 'la transmog'],
  [/\bun\s+transmog\b/gi, 'une transmog'],
  [/\bce\s+transmog\b/gi, 'cette transmog'],

  // PTR / patch "build" = masculine anglicism in FR gaming (le nouveau build, never la nouvelle build)
  // Order: longer / more specific first
  [/\bla\s+plus\s+récente\s+build\b/gi, 'le plus récent build'],
  [/\bune\s+nouvelle\s+build\b/gi, 'un nouveau build'],
  [/\bla\s+nouvelle\s+build\b/gi, 'le nouveau build'],
  [/\bla\s+dernière\s+build\b/gi, 'le dernier build'],
  [/\bla\s+prochaine\s+build\b/gi, 'le prochain build'],
  [/\bla\s+précédente\s+build\b/gi, 'le précédent build'],
  [/\bla\s+récente\s+build\b/gi, 'le récent build'],
  [/\bdes\s+nouvelles\s+builds\b/gi, 'des nouveaux builds'],
  [/\bles\s+nouvelles\s+builds\b/gi, 'les nouveaux builds'],
  [/\bcette\s+build\b/gi, 'ce build'],
  [/\bde\s+la\s+build\b/gi, 'du build'],
  [/\bà\s+la\s+build\b/gi, 'au build'],
  [/\bune\s+build\b/gi, 'un build'],
  [/\bla\s+build\b/gi, 'le build'],
  [/\bnouvelle\s+build\b/gi, 'nouveau build'],
  [/\bdernière\s+build\b/gi, 'dernier build'],
  [/\bprochaine\s+build\b/gi, 'prochain build'],
  // Past participle agreement after masculine "build" (LLM often keeps feminine after fixing article)
  [/\bbuild\s+a\s+été\s+déployée\b/gi, 'build a été déployé'],
  [/\bbuild\s+a\s+été\s+ajoutée\b/gi, 'build a été ajouté'],
  [/\bbuild\s+a\s+été\s+publiée\b/gi, 'build a été publié'],
  [/\bbuild\s+a\s+été\s+mise\s+en\s+ligne\b/gi, 'build a été mis en ligne'],
  [/\bbuild\s+a\s+été\s+mise\s+à\s+jour\b/gi, 'build a été mis à jour'],
  [/\bbuild\s+a\s+été\s+livrée\b/gi, 'build a été livré'],
  [/\bbuilds\s+ont\s+été\s+déployées\b/gi, 'builds ont été déployés'],
  [/\bbuilds\s+ont\s+été\s+ajoutées\b/gi, 'builds ont été ajoutés'],
  [/\bVol du Dragon\b/gi, 'Dragonflight'],
  [/\bTerres de l['’]Ombre\b/gi, 'Shadowlands'],
  [/\bOmbreterre\b/gi, 'Shadowlands'],
  // Class names (LLM often drops the final "s" on DH) — never re-match "démons"
  [/\bAdventure Guide\b/gi, 'Guide de l’aventurier'],
  [/Traveler['’]s Log/gi, 'Journal du voyageur'],
  [/Chasseurs? de démon(?!s)/gi, 'Chasseur de démons'],
  [/\bdes Chasseur de démons\b/gi, 'des Chasseurs de démons'],
  // Spec names
  [/chaman de la restauration/gi, 'Chaman restauration'],
  [/chaman de restauration/gi, 'Chaman restauration'],
  [/chamans? de la restauration/gi, 'Chaman restauration'],
  [/druide de restauration/gi, 'Druide restauration'],
  [/druide de l['’]équilibre/gi, 'Druide équilibre'],
  [/moine tisse[- ]?brume/gi, 'Moine tisse-brume'],
  // Rogue Outlaw: keep EN name (LLM/MT often → Bandit or Hors-la-loi)
  [/\bHors[- ]la[- ]loi\b/gi, 'Outlaw'],
  // "Bandit" alone as the spec — never touch item names like Bandit's Midnight Highboot
  [/\bBandit\b(?!['’]s\b)(?!['’])/g, 'Outlaw'],
  [/Voleur\s+hors[- ]la[- ]loi/gi, 'Voleur Outlaw'],
  [/Voleur\s+Bandit\b(?!['’])/gi, 'Voleur Outlaw'],
  // Rogue-lite genre (not the class) — keep EN "Rogue lite", never "Voleur-lite"
  [/\bVoleur[- ]lites?\b/gi, 'Rogue lite'],
  [/\bRogue[- ]lites?\b/gi, 'Rogue lite'],
  [/spécification(s)?/gi, 'spé$1'],
  [/\bau spé\b/gi, 'à la spé'],
  [/\bdu spé\b/gi, 'de la spé'],
  [/\ble spé\b/gi, 'la spé'],
  [/\bun spé\b/gi, 'une spé'],

  // Systems
  [/pierre d['’]âme de mythe/gi, 'Clé mythique'],
  [/donjon mythique\+/gi, 'donjon Mythique +'],
  [/\bmythique\+/gi, 'Mythique +'],
  // Keep popular anglicisms if free MT over-translated them
  [/\bmythique 0\b/gi, 'Mythic 0'],
  [/\bMythique 0\b/g, 'Mythic 0'],
  // Upgrade currencies: keep EN community names (Crests / Sparks / Mistcrests).
  // Official FR "Cimier" / "Étincelle" is opaque on guez.io.
  [/\bCimiers\s+de\s+brume\b/gi, 'Mistcrests'],
  [/\bCimier\s+de\s+brume\b/gi, 'Mistcrest'],
  [/\bCimiers\s+mythiques\b/gi, 'Mythic Crests'],
  [/\bCimier\s+mythique\b/gi, 'Mythic Crest'],
  [/\bCimiers\s+h[ée]ro[ïi]ques\b/gi, 'Heroic Crests'],
  [/\bCimier\s+h[ée]ro[ïi]que\b/gi, 'Heroic Crest'],
  [/\bCimiers\s+dor[ée]s\b/gi, 'Gilded Crests'],
  [/\bCimier\s+dor[ée]\b/gi, 'Gilded Crest'],
  [/\bCimiers\s+runiques\b/gi, 'Runed Crests'],
  [/\bCimier\s+runique\b/gi, 'Runed Crest'],
  [/\bCimiers\s+grav[ée]s\b/gi, 'Carved Crests'],
  [/\bCimier\s+grav[ée]\b/gi, 'Carved Crest'],
  [/\bCimiers\s+us[ée]s\b/gi, 'Weathered Crests'],
  [/\bCimier\s+us[ée]\b/gi, 'Weathered Crest'],
  [/\bCimiers\b/gi, 'Crests'],
  [/\bCimier\b/gi, 'Crest'],
  // `\b` does not fire before É (not a JS \w char). Use unicode letter edges.
  [/\bl['’][ÉE]tincelles?\s+des?\s+mar[ée]es(?![\p{L}\p{N}])/giu, 'Spark of Tides'],
  [/(?<![\p{L}\p{N}])[ÉE]tincelles?\s+des?\s+mar[ée]es(?![\p{L}\p{N}])/giu, 'Spark of Tides'],
  [/\bl['’][ÉE]tincelles?\s+de\s+r[êe]ves(?![\p{L}\p{N}])/giu, 'Spark of Dreams'],
  [/(?<![\p{L}\p{N}])[ÉE]tincelles?\s+de\s+r[êe]ves(?![\p{L}\p{N}])/giu, 'Spark of Dreams'],
  [/\bl['’][ÉE]tincelles(?![\p{L}\p{N}])/giu, 'les Sparks'],
  [/\bl['’][ÉE]tincelle(?![\p{L}\p{N}])/giu, 'le Spark'],
  [/\bd['’][ÉE]tincelles(?![\p{L}\p{N}])/giu, 'de Sparks'],
  [/\bd['’][ÉE]tincelle(?![\p{L}\p{N}])/giu, 'de Spark'],
  [/(?<![\p{L}\p{N}])[ÉE]tincelles(?![\p{L}\p{N}])/giu, 'Sparks'],
  [/(?<![\p{L}\p{N}])[ÉE]tincelle(?![\p{L}\p{N}])/giu, 'Spark'],
  [/\b(?:Sparks|Crests)\s+manquantes\b/g, (m) => m.replace(/manquantes/i, 'manquants')],
  [/\b(?:Spark|Crest)\s+manquante\b/g, (m) => m.replace(/manquante/i, 'manquant')],
  [/\barbre de talent\b/gi, 'arbre de talents'],
  [/\ble arbre de talents/gi, "l'arbre de talents"],
  [/\bde arbre de talents/gi, "de l'arbre de talents"],
  [/\bde le arbre/gi, "de l'arbre"],
  [/\bRemaniement de arbre/gi, "Remaniement de l'arbre"],
  [/\bAjustement de soins Rain/gi, 'Ajustement de Pluie guérisseuse'],
  [/\bsoins Rain\b/gi, 'Pluie guérisseuse'],
  [/\bpluie soins/gi, 'Pluie guérisseuse'],
  [/\bsoins Stream Totem/gi, 'Totem de courant de soins'],
  [/\bHealing Stream Totem/gi, 'Totem de courant de soins'],
  [/\bHealing Rain/gi, 'Pluie guérisseuse'],
  [/\bChain Heal/gi, 'Salve de guérison'],
  [/\bUnleash Life/gi, 'Déchaînement de la vie'],
  [/\bRiptide\b/g, 'Remous'],
  [/\bFarseer\b/g, 'Farseer'],
  [/\bgrand voyant\b/gi, 'Farseer'],
  [/\bLong[- ]?voyant\b/gi, 'Farseer'],

  // Literal heading leftovers
  [/\bRéparer (Déchaînement|Remous|Accord|[A-ZÀ-Ÿ])/g, 'Correction de $1'],
  [/\bRafraîchir l['’]arbre de talents/gi, "Remaniement de l'arbre de talents"],
  [/\bRafraîchir le arbre de talents/gi, "Remaniement de l'arbre de talents"],
  [/\best un vrai garçon maintenant/gi, 'devient enfin un sort à part entière'],
  [/\best un vrai garçon/gi, 'devient un sort à part entière'],
  [/\bAider le grand voyant/gi, 'Coup de pouce pour Farseer'],
  [/\bAider Farseer/gi, 'Coup de pouce pour Farseer'],
  [/\bLe réglage de la pluie soins/gi, 'Ajustement de Pluie guérisseuse'],
  [/\bréglage de la Pluie guérisseuse/gi, 'ajustement de Pluie guérisseuse'],
  [/\bSecondary Stat Imbalance/gi, 'Déséquilibre des caractéristiques secondaires'],
  [/\bcaractères secondaires/gi, 'caractéristiques secondaires'],
  [/\bstatistiques secondaires/gi, 'caractéristiques secondaires'],

  // Journalistic calques
  [/\bse familiariser avec/gi, "s'attacher pour"],
  [/\bs['’]attacher pour le/gi, "s'attacher au"],
  [/\ble calendrier de sortie de sortie/gi, 'le calendrier de sortie'],
  [/\ble saison (\d+) calendrier de sortie/gi, 'le calendrier de sortie de la saison $1'],
  [/\ble saison (\d+)/gi, 'la saison $1'],
  [/\bLa Anniversaire/gi, "L'anniversaire"],
  [/\bla Anniversaire/gi, "l'anniversaire"],
  [/\bde la Anniversaire/gi, "de l'anniversaire"],
  [/\bMaintenant Live/gi, 'maintenant Live'],
  [/\bhotfixes du qui/gi, 'des hotfixes qui'],
  [/\bhotfixes du /gi, 'des hotfixes '],
  // Partial-translation leftovers of EN "damage" / "damages" (DaMage, daMages, …)
  [/\bNow\s+da\s*mages\b/gi, 'Inflige désormais des dégâts à'],
  [/\bda\s*mages\b/gi, 'inflige des dégâts à'],
  [/\bda\s*mage\b/gi, 'dégâts'],
  [/\bDam age\b/gi, 'dégâts'],
  [/\bdommages\b/gi, 'dégâts'],
  [/\bdamages\b/gi, 'inflige des dégâts à'],
  [/\bdamage\b/gi, 'dégâts'],
  [/\bdégâts initial\b/gi, 'dégâts initiaux'],
  [/\bdégâts initiaux réduit\b/gi, 'dégâts initiaux réduits'],
  [/\bdégâts périodique\b/gi, 'dégâts périodiques'],
  [/\bdégâts périodiques réduit\b/gi, 'dégâts périodiques réduits'],
  [/\baux donjon\b/gi, 'aux donjons'],
  [/\bDonjon Mise à jour\b/gi, 'Mise à jour des donjons'],
  [/\bDungeon Update\b/gi, 'Mise à jour des donjons'],
  [/\bsoins buff\b/gi, 'bonus de soins'],
  [/\bbonus de set\b/gi, 'bonus de set'],
  [/\b2-bonus de set\b/gi, 'bonus 2 pièces'],
  [/\b4-bonus de set\b/gi, 'bonus 4 pièces'],
  [/\b2-set bonus\b/gi, 'bonus 2 pièces'],
  [/\b4-set bonus\b/gi, 'bonus 4 pièces'],
  [/\bdirect soins\b/gi, 'soins directs'],
  [/\bpériodique soins\b/gi, 'soins périodiques'],
  [/\bsoins a augmenté/gi, 'soins ont augmenté'],
  [/\bsoins augmenté/gi, 'soins augmentés'],
  [/\bquantité d['’]absorption\b/gi, "montant d'absorption"],

  // Race / progress community FR (never "course au serveur")
  [/\bguildes de course au serveur\b/gi, 'guildes qui visent le World First'],
  [/\bguilde de course au serveur\b/gi, 'guilde qui vise le World First'],
  [/\bguildes de course serveur\b/gi, 'guildes qui visent le World First'],
  [/\bguildes? de course\b/gi, 'guildes qui visent le World First'],
  [/\bcourse au serveur\b/gi, 'course au World First'],
  [/\bserver[- ]first guilds?\b/gi, 'guildes qui visent le World First'],
  [/\brace guilds?\b/gi, 'guildes qui visent le World First'],
  [/\bhigh[- ]end guilds?\b/gi, 'guildes de haut niveau'],
  [/\bguildes de haut de gamme\b/gi, 'guildes de haut niveau'],
  [/\bguildes haut de gamme\b/gi, 'guildes de haut niveau'],
  [/\bguildes qui visent le World First qui /gi, 'guildes qui visent le World First et qui '],
  [/\bguilde qui vise le World First qui /gi, 'guilde qui vise le World First et qui '],

  // Boss / instance EN leftovers ("Rotmire in Sporefall" → FR prep)
  // Keep these specific (broad "X in Y" rewrites create false positives).
  [/\bRotmire\s+in\s+Sporefall\b/g, 'Rotmire dans le raid Sporefall'],
  [/\bin Sporefall\b/g, 'dans le raid Sporefall'],
  [/\bin The Tidebound Grotto\b/gi, 'dans le raid The Tidebound Grotto'],
  [/\bin the Tidebound Grotto\b/gi, 'dans le raid The Tidebound Grotto'],
  [/\bNymrissa Wavecaller\s+in\s+/gi, 'Nymrissa Wavecaller dans '],
  [/\bintroduite avec ([A-Z][\w'’ -]+?)\s+in\s+([A-Z][\w'’ -]+?)(?=\s+dans|\s+en|\s*[.,;!]|$)/g,
    'introduite avec $1 dans le raid $2'],
  // Grammar: "permet des affronter" / "de affronter"
  [/\bCela permet des affronter\b/gi, 'Cela permet de les affronter'],
  [/\bqui permet des affronter\b/gi, 'qui permet de les affronter'],
  [/\bpermet des affronter\b/gi, 'permet de les affronter'],
  [/\bdes affronter\b/gi, 'de les affronter'],
  [/\bde affronter\b/gi, "d'affronter"],
  [/\bpermet de affronter\b/gi, "permet d'affronter"],
  [/\bafin de affronter\b/gi, "afin d'affronter"],
  // Grammar: "du" + infinitive is always wrong → "de" + infinitive
  // LLM often confuses partitive "du" with "de" (ex. "rentable du récupérer", "tenté du choisir").
  // Verb whitelist only — never match nouns (dernier, coffre, pouvoir, savoir, …).
  [/\bdu\s+(récupérer|terminer|rendre|choisir|maintenir|prendre|utiliser|obtenir|compléter|activer|désactiver|augmenter|réduire|gagner|perdre|acheter|vendre|ouvrir|fermer|lancer|jouer|garder|passer|devenir|donner|recevoir|suivre|continuer|commencer|essayer|tenter|éviter|empêcher|aider|permettre|laisser|mettre|sortir|partir|venir|tenir|voir|vouloir|falloir|faire|retenir|retirer|enlever|ajouter|modifier|changer|améliorer|équiper|déséquiper|farmer|looter|reset(?:t)?er|caster|stacker)\b/gi, 'de $1'],
  // CTAs are stripped entirely (not translated)
  [/(?<!\s)\s*(?:Continue reading|Lire la suite|Read more|Lire plus)\s*»?/gi, ''],
  [/(?<!\s)(?!(?<=»)»)\s*»+\s*$/g, ''],
  [/July (\d+)(?:st|nd|rd|th)?/gi, '$1 juillet'],
  [/August (\d+)(?:st|nd|rd|th)?/gi, '$1 août'],
  // Day-first EN leftovers ("12 August", "11th August")
  [/(?<!\d)(\d+)(?:st|nd|rd|th)?\s+January\b/gi, '$1 janvier'],
  [/(?<!\d)(\d+)(?:st|nd|rd|th)?\s+February\b/gi, '$1 février'],
  [/(?<!\d)(\d+)(?:st|nd|rd|th)?\s+March\b/gi, '$1 mars'],
  [/(?<!\d)(\d+)(?:st|nd|rd|th)?\s+April\b/gi, '$1 avril'],
  [/(?<!\d)(\d+)(?:st|nd|rd|th)?\s+May\b/gi, '$1 mai'],
  [/(?<!\d)(\d+)(?:st|nd|rd|th)?\s+June\b/gi, '$1 juin'],
  [/(?<!\d)(\d+)(?:st|nd|rd|th)?\s+July\b/gi, '$1 juillet'],
  [/(?<!\d)(\d+)(?:st|nd|rd|th)?\s+August\b/gi, '$1 août'],
  [/(?<!\d)(\d+)(?:st|nd|rd|th)?\s+September\b/gi, '$1 septembre'],
  [/(?<!\d)(\d+)(?:st|nd|rd|th)?\s+October\b/gi, '$1 octobre'],
  [/(?<!\d)(\d+)(?:st|nd|rd|th)?\s+November\b/gi, '$1 novembre'],
  [/(?<!\d)(\d+)(?:st|nd|rd|th)?\s+December\b/gi, '$1 décembre'],
  // Raid / schedule leftovers (partial EN after LLM)
  [/\bWeek of August (\d+)(?:st|nd|rd|th)?/gi, 'Semaine du $1 août'],
  [/\bWeek of September (\d+)(?:st|nd|rd|th)?/gi, 'Semaine du $1 septembre'],
  [/\bWeek of July (\d+)(?:st|nd|rd|th)?/gi, 'Semaine du $1 juillet'],
  [/\bWeek of (\d+)\s+août/gi, 'Semaine du $1 août'],
  [/\bWeek of\b/gi, 'Semaine du'],
  [/\bRaid Details\s*:?/gi, 'Détails du raid'],
  [/\bRaid Unlock Schedule\s*:?/gi, 'Calendrier de déblocage du raid'],
  [/\bWhere\s*:/gi, 'Où :'],
  [/\bRaid Bosses\s*:/gi, 'Boss de raid :'],
  [/\bLevel\s*:/gi, 'Niveau :'],
  [/\bDifficulties\s*:/gi, 'Difficultés :'],
  [/\bRaid Finder Minimum Item Level\s*:/gi, 'Niveau d’objet minimum Outil Raids :'],
  [/\bClass Armor Sets\b/gi, 'Sets d’armure de classe'],
  [/\bclasse armure Sets\b/gi, 'Sets d’armure de classe'],
  [/\bAchievements\b/gi, 'Hauts faits'],
  [/\bNormal, Heroic, Mythic\b/gi, 'Normal, héroïque, mythique'],
  [/\bNormal, Heroic\b/gi, 'Normal, héroïque'],
  [/\bHeroic, Mythic\b/gi, 'héroïque, mythique'],
  // Difficulty only. Do not rewrite English proper names
  // (Heroic: The Witch…, Heroic Tale, Heroic Treasures, Heroic Crests).
  [/\bHeroic\b(?!\s*:)(?!\s+[Dd]ifficulty\b)(?!\s+[A-Z])/g, 'héroïque'],
  [/\bMythic Difficulty\b/gi, 'difficulté mythique'],
  [/\bNormal Difficulty\b/gi, 'difficulté normale'],
  [/\bHeroic Difficulty\b/gi, 'difficulté héroïque'],
  // Achievement criteria boilerplate (often left EN by LLM)
  [/\bDefeat the following bosses? within\b/gi, 'Vaincre le(s) boss suivant(s) dans'],
  [/\bDefeat the following bosses? on any difficulty\b/gi, 'Vaincre le(s) boss suivant(s) en n’importe quelle difficulté'],
  [/\bDefeat the following bosses?:\b/gi, 'Vaincre le(s) boss suivant(s) :'],
  [/\bon Normal difficulty or higher\b/gi, 'en difficulté normale ou supérieure'],
  [/\bon Heroic difficulty or higher\b/gi, 'en difficulté héroïque ou supérieure'],
  [/\bon Mythic difficulty\b/gi, 'en difficulté mythique'],
  [/\bon difficulté normale or higher\b/gi, 'en difficulté normale ou supérieure'],
  [/\bon normal or higher\b/gi, 'en normale ou supérieure'],
  [/\bor higher\b/gi, 'ou supérieure'],
  [/\bAll difficulties\b/gi, 'Toutes les difficultés'],
  [/\bNormal difficulty and higher\b/gi, 'Difficulté normale et supérieure'],
  [/\bNormal and higher\b/gi, 'Normale et supérieure'],
  [/\bRaid Finder Wing\b/gi, 'aile Outil Raids'],
  [/\bWing (\d+)\b/gi, 'aile $1'],
  [/\bwithin The Venomous Abyss\b/gi, 'dans The Venomous Abyss'],
  [/\bin The Venomous Abyss\b/gi, 'dans The Venomous Abyss'],
  [/\bInclude (.+) in the fight\b/gi, 'Inclure $1 dans le combat', / in the fight\b/gi],
  [/\bAll rings jumped through\b/gi, 'Tous les anneaux traversés'],
  [/\bAll players afflicted with\b/gi, 'Tous les joueurs affectés par'],
  [/\bare fflicted by\b/gi, 'sont affectés par'],
  [/\bafflicted by\b/gi, 'affectés par'],
  [/\bafflicted with\b/gi, 'affectés par'],
  [/\bwhile all players are\b/gi, 'tandis que tous les joueurs sont'],
  [/\bafter returning\b/gi, 'après avoir ramené'],
  [/\bafter each\b/gi, 'après que chaque'],
  [/\bafter killing\b/gi, 'après avoir tué'],
  [/\bafter feeding\b/gi, 'après avoir nourri'],
  [/\bwhile jumping through\b/gi, 'en sautant à travers'],
  [/\bbefore the\b/gi, 'avant que'],
  [/\bExperience an\b/gi, 'Vivre une'],
  [/\band comfort the\b/gi, 'et réconforter les'],
  [/\bscattered within\b/gi, 'dispersés dans'],
  [/\bReward:\s*Companion Pet:\s*/gi, 'Récompense : mascotte : '],
  [/\bCompanion Pet:\s*/gi, 'Mascotte : '],
  [/\bAhead of the Curve:\s*/gi, 'En avance sur la courbe : '],
  [/\bCutting Edge:\s*/gi, 'À la pointe du progrès : '],
  [/\bGlory of the\b/gi, 'Gloire de '],
  [/\bMythic:\s*/g, 'Mythique : '],

  // Class Discord community: Discord THEN class (never "Évocateur Discord")
  [/\b[Tt]he\s+(Évocateur|Evoker|Druide|Druid|Moine|Monk|Chaman|Shaman|Paladin|Guerrier|Warrior|Mage|Prêtre|Priest|Chasseur|Hunter|Voleur|Rogue|Démoniste|Warlock)\s+Discord\b/g,
    'le Discord $1'],
  [/\b[Ll]e\s+(Évocateur|Evoker|Druide|Druid|Moine|Monk|Chaman|Shaman|Paladin)\s+Discord\b/g,
    'le Discord $1'],
  [/\b(Évocateur|Evoker|Druide|Druid|Moine|Monk)s?\s+Discord\b/g, 'Discord $1'],
  [/\b[Ll]e Évocateur\b/g, "L'Évocateur"],
  [/\ble Évocateur\b/g, "l'Évocateur"],
  // Official in-game FR (capitalized ability names left EN by the LLM)
  [/\bBattle Visage\b/g, 'Forme anthropique de combat'],
  [/\bDeep Breath\b/g, 'Souffle profond'],
  [/\bDisintegrate\b/g, 'Désintégration'],
  [/\bHover\b/g, 'Survoler'],
  [/\bForme anthropique de combat est actif\b/g, 'Forme anthropique de combat est active'],
  [/\bpendant le planeur\b/g, 'pendant le vol plané'],
  [/\benviron 500 yards\b/gi, 'environ 500 mètres'],
  [/\bEvokers\b/g, 'Évocateurs'],
  [/\bEvoker\b/g, 'Évocateur'],

  // Elision / grammar polish
  // ONLY before lowercase French vowels — never before Capital (EN proper nouns / titles)
  // otherwise "le Midnight" / "le Overview" → "l'Midnight" / "l'Overview"
  [/\ble ([aeiouhâàáäéèêëíìîïóòôöúùûüœ])/g, "l'$1"],
  [/\bde le /gi, 'du '],
  // "de les" → "des" only before nouns, NEVER before infinitives (de les affronter)
  [/\bde les (?![a-zàâäéèêëïîôùûüçœ]+(?:er|ir|re)\b)/gi, 'des '],
  [/\bà le /gi, 'au '],
  [/\bà les (?![a-zàâäéèêëïîôùûüçœ]+(?:er|ir|re)\b)/gi, 'aux '],
  [/\bde l['’] /g, "de l'"],
  [/\bl['’] /g, "l'"],
  // Undo bad elision only before known EN proper nouns / systems (never all Capitals —
  // that wiped correct FR like "l'Omnium", "l'Invitation", "l'Amani" in quest titles).
  [/\bl['’](?=Midnight|Dragonflight|Shadowlands|Classic|Overview|Story|Season|Patch|Heroic|Mythic|Normal|Raid|Delves|PTR|Hotfix|War Within|The War Within|Crests?|Sparks?|Mistcrests?)\b/g, ''],
  // Post-contraction: restore object-pronoun + infinitive (LLM often "des affronter")
  [/\bCela permet des affronter\b/gi, 'Cela permet de les affronter'],
  [/\bpermet des affronter\b/gi, 'permet de les affronter'],
  [/\bdes (affronter|utiliser|vaincre|combattre|obtenir|débloquer|activer|soigner|tuer|voir|faire)\b/gi,
    'de les $1'],
  // Double spaces / punctuation
  [/\s{2,}/g, ' '],
  // Strip space before ,.;!? — NOT before ":" (FR keeps "préféré :" and we need
  // a trailing space so the next HTML <a> is not glued: "préféré: <a>…")
  [/(?<!\s)\s+([,.;!?])/g, '$1'],
  [/([([{])\s+/g, '$1'],
  // LLM glitches: runaway s / letter runs
  [/\b(augment[ée])s{2,}/gi, '$1s'],
  [/\b([a-záàâäéèêëïîôùûüçœ]{3,})s{4,}\b/gi, (_, stem) => `${stem.replace(/s+$/i, '')}s`]
];

function applyMtCleanup(text) {
  return naturalizeFrench(text);
}

function naturalizeFrench(text, { trim = true } = {}) {
  let out = String(text || '');
  for (const [re, fr, close] of NATURALIZE_RULES) {
    if (close) {
      out = replaceUpToLast(close, out, re, fr);
      continue;
    }
    // Identity /gi rules (e.g. "bonus de set") must not smash ALL-CAPS headings
    // such as "BONUS DE SET DE CLASSE DE LA SAISON 3" (#135, 2026-12-05).
    if (typeof fr === 'string' && !fr.includes('$')) {
      out = out.replace(re, (match) => (
        match.toLocaleLowerCase('fr-FR') === fr.toLocaleLowerCase('fr-FR') ? match : fr
      ));
    } else {
      out = out.replace(re, fr);
    }
  }
  return trim ? out.trim() : out;
}

/**
 * Professional FR titles: capital start, no AI em/en dashes, expansion names fixed.
 * Prefer colon / natural phrasing over " – " / " - " chat-model style.
 */
function polishFrenchTitle(title) {
  let t = naturalizeFrench(applyWowGlossary(String(title || '').trim()));
  if (!t) return t;
  // Strip wrapping quotes the model sometimes adds
  t = t.replace(/^["«]\s*/, '').replace(/\s*["»]$/, '').trim();
  // AI-like dashes → colon (keep hyphenated words: "tisse-brume", "12.0.7")
  t = t.replace(/\s*[–—]\s*/g, ' : ');
  t = t.replace(/\s+-\s+/g, ' : ');
  t = t.replace(/\s*:\s*/g, ' : ');
  t = t.replace(/(?:\s*:\s*){2,}/g, ' : ');
  t = t.replace(/\s{2,}/g, ' ').trim();
  // Hotfix title patterns (common literal leftovers)
  t = t.replace(/^(?:Des|Les)\s+hotfixes\s+(\d+)\s+/i, 'Hotfixes du $1 ');
  t = t.replace(/^Hotfixes\s+(\d+)\s+(janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre)/i,
    'Hotfixes du $1 $2');
  t = t.replace(/\bhotfixes\s+(\d+)\s+(janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre)/gi,
    'hotfixes du $1 $2');
  // Prefer "Midnight saison 2" over "Midnight Saison 2" mid-title noise
  t = t.replace(/\bMidnight\s+Saison\s+(\d+)\b/gi, 'Midnight saison $1');
  t = t.replace(/\bSaison\s+(\d+)\s+de\s+Midnight\b/gi, 'saison $1 de Midnight');
  // Instance names already restored by naturalizeFrench (Bassins… → Ruby Life Pools)
  // Leading capital
  t = t.charAt(0).toLocaleUpperCase('fr-FR') + t.slice(1);
  // Re-cap after our own lowercasing of "saison"
  if (t.startsWith('saison ')) t = 'Saison ' + t.slice(7);
  return t.trim();
}

/**
 * Light body polish after LLM (structure-safe: text nodes only when HTML).
 * Keep leading/trailing spaces so "préféré : " + "<a>" does not become "préféré:<a>".
 */
function polishFrenchBodyText(text) {
  const raw = String(text || '');
  // Keep [dragonflight-talent-calc=…] and other Wowhead tags intact.
  // naturalize runs after glossary, so the mask has to wrap both.
  return withWowheadBbTagsProtected(raw, (masked) => {
    const lead = (masked.match(/^\s*/) || [''])[0];
    const trail = (masked.match(/(?<!\s)\s*$/) || [''])[0];
    let t = naturalizeFrench(applyWowGlossary(masked), { trim: false });
    // Soften AI triple-dash / spaced em-dashes in prose → comma or colon
    t = t.replace(/(\w)\s+[–—]\s+(\w)/g, '$1 : $2');
    // Sentence start after .!? (pas après … ; pas après un chiffre : garder "12.2 notes")
    t = t.replace(/(?<!\d)([.!?])(\s+)([a-zàâäéèêëïîôùûüç])/g, (_, p, sp, ch) => p + sp + ch.toLocaleUpperCase('fr-FR'));
    // Collapse internal doubles but keep edge spaces for HTML adjacency
    t = t.replace(/[^\S\n]{2,}/g, ' ');
    if (!t.trim()) return lead || trail ? `${lead}${trail}` : t;
    // Re-attach a single edge space when the node originally had one (link glue prevention)
    const core = t.replace(/^\s+|(?<!\s)\s+$/g, '');
    return `${lead ? ' ' : ''}${core}${trail ? ' ' : ''}`;
  });
}

function mapHtmlTextNodes(html, fn) {
  // #147 v2: skip text nodes inside .news-dj (unbalanced divs common; depth may stay >0 until EOF)
  const parts = String(html || '').split(/(<[^<>]+>)/g);
  let newsDjDepth = 0;
  return parts.map((part) => {
    if (part.startsWith('<')) {
      const isClose = /^<\//.test(part);
      if (newsDjDepth === 0) {
        if (!isClose && /\bnews-dj\b(?!__)/.test(part)) newsDjDepth = 1;
      } else if (!isClose && /^<(div|section|article|aside)\b/i.test(part)) {
        newsDjDepth += 1;
      } else if (isClose && /^<\/(div|section|article|aside)>/i.test(part)) {
        newsDjDepth = Math.max(0, newsDjDepth - 1);
      }
      return part;
    }
    if (newsDjDepth > 0 || !part) return part;
    return fn(part);
  }).join('');
}

/** Deterministic FR labels for common Wowhead table headers / list leads / item types. */
function polishFrenchTableChrome(html) {
  let out = String(html || '');
  const thMap = [
    [/^Item Name$/i, 'Nom de l’objet'],
    [/^Item Type$/i, 'Type d’objet'],
    [/^Cost$/i, 'Coût'],
    [/^Name$/i, 'Nom'],
    [/^Type$/i, 'Type'],
    [/^Description$/i, 'Description'],
    [/^Renown$/i, 'Renom'],
    [/^Reward$/i, 'Récompense'],
    [/^Slot$/i, 'Emplacement'],
    [/^Source$/i, 'Source'],
    [/^Difficulty$/i, 'Difficulté'],
    [/^Difficulté$/i, 'Difficulté'],
    // Short headers so 4-col reward tables fit (avoids “empty” last columns)
    [/^Recommended\s*Item\s*Level$/i, 'ilvl reco.'],
    [/^Item\s*Level\s*of\s*Drops$/i, 'ilvl drops'],
    [/^Niveau\s*d[’']objet\s*recommandé$/i, 'ilvl reco.'],
    [/^Niveau\s*d[’']objet\s*des\s*drops$/i, 'ilvl drops'],
    [/^Mistcrests?$/i, 'Mistcrests']
  ];
  out = replaceUpToLast(/<\/th>/gi, out, /<th(\b[^<>]*)>([\s\S]*?)<\/th>/gi, (_, attrs, inner) => {
    const plain = String(inner).replace(/<[^<>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    for (const [re, fr] of thMap) {
      if (re.test(plain)) {
        // Keep simple text in th (drop nested <strong> noise)
        return `<th${attrs}>${fr}</th>`;
      }
    }
    // Fix glossary lowercasing of Renom
    if (/^renom$/i.test(plain)) return `<th${attrs}>Renom</th>`;
    // Type-like header leftovers
    if (looksLikeItemTypeCell(plain)) {
      return `<th${attrs}>${translateItemTypeLabel(plain)}</th>`;
    }
    return `<th${attrs}>${inner}</th>`;
  });

  // Type column cells in trading-post style tables (3 cols: name | type | cost)
  out = out.replace(/<table\b[^<>]*class="[^"]*news-table[^"]*"[^<>]*>([\s\S]*?)<\/table>/gi, (full, inner) => {
    // Detect header row labels
    const headerCells = [...headUpToLast(/<\/th>/gi, inner).matchAll(/<th\b[^<>]*>([\s\S]*?)<\/th>/gi)].map((m) =>
      String(m[1] || '').replace(/<[^<>]+>/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase()
    );
    const typeColIdx = headerCells.findIndex((h) =>
      /type|slot|emplacement/.test(h)
    );
    // Rebuild rows: translate type column or any pure type cell
    let rowI = 0;
    const nextInner = replaceUpToLast(/<\/tr>/gi, inner, /<tr\b[^<>]*>([\s\S]*?)<\/tr>/gi, (trFull, trInner) => {
      rowI += 1;
      let cellI = 0;
      const nextTr = replaceUpToLast(/<\/(?:td|th)>/gi, trInner, /<(td|th)(\b[^<>]*)>([\s\S]*?)<\/\1>/gi, (cellFull, tag, attrs, cellInner) => {
        cellI += 1;
        const plain = String(cellInner || '').replace(/<[^<>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        const isTypeCol = typeColIdx >= 0 && cellI === typeColIdx + 1 && tag.toLowerCase() === 'td';
        if (isTypeCol || looksLikeItemTypeCell(plain)) {
          const fr = translateItemTypeLabel(plain);
          if (fr && fr !== plain) {
            // Preserve pure-text cells; if cell had only text/simple markup, replace whole
            if (!/<a\b/i.test(cellInner) && !/<img\b/i.test(cellInner)) {
              return `<${tag}${attrs}>${fr}</${tag}>`;
            }
          }
        }
        return cellFull;
      });
      return trFull.replace(trInner, nextTr);
    });
    return full.replace(inner, nextInner);
  });

  // Also translate short type-only <td> outside detected tables
  out = replaceUpToLast(/<\/td>/gi, out, /<td(\b[^<>]*)>([\s\S]*?)<\/td>/gi, (full, attrs, inner) => {
    if (/<a\b|<img\b|<table\b/i.test(inner)) return full;
    const plain = String(inner).replace(/<[^<>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    if (!looksLikeItemTypeCell(plain)) return full;
    const fr = translateItemTypeLabel(plain);
    if (fr === plain) return full;
    return `<td${attrs}>${fr}</td>`;
  });

  // Caption blocks: second <strong> is often the type (Mount / Head / …)
  out = out.replace(
    /(<div class="news-center">[\s\S]*?<strong>)([\s\S]*?)(<\/strong>\s*<strong>)([\s\S]*?)(<\/strong>)/gi,
    (full, a, name, mid, typeInner, close) => {
      const typePlain = String(typeInner).replace(/<[^<>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      if (!looksLikeItemTypeCell(typePlain) && !/^(Mount|Head|Gun|Dagger|Shield|Waist|Chest)/i.test(typePlain)) {
        return full;
      }
      return `${a}${name}${mid}${translateItemTypeLabel(typePlain)}${close}`;
    }
  );

  // Name+type glued in one <strong>: "… Hand Cannon Gun", "… Knife Dagger", "… Brand One-Hand Axe"
  out = replaceUpToLast(/<\/strong>/gi, out, /<strong>([\s\S]*?)<\/strong>/gi, (full, inner) => {
    const plain = String(inner).replace(/<[^<>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    const m = plain.match(
      /^(.*?)(?<!\s)\s+(One-Hand Axe|Two-Hand Axe|One-Hand Mace|Two-Hand Mace|One-Hand Sword|Two-Hand Sword|Dagger|Gun|Bow|Staff|Stave|Shield|Mount|Head|Chest|Waist|Legs|Feet|Shoulder|Hands)$/i
    );
    if (!m) return full;
    const name = m[1].trim();
    const typeFr = translateItemTypeLabel(m[2]);
    return `<strong>${name}</strong> <strong>${typeFr}</strong>`;
  });

  // List leads: "Toy :" / "Mount :" / "Decor :" kept in EN by LLM sometimes
  out = out.replace(/(^|>)(\s*)Toy(\s*[:：])/gi, '$1$2Jouet$3');
  out = out.replace(/(^|>)(\s*)Mount(\s*[:：])/gi, '$1$2Monture$3');
  out = out.replace(/(^|>)(\s*)Decor(?:s)?(\s*[:：])/gi, '$1$2Décor$3');
  // Renown track name: never partial-translate "Treasure Hunter" → "Treasure Chasseur"
  out = out.replace(/\bTreasure\s+Chasseur\b/gi, 'Treasure Hunter');
  out = out.replace(
    /\bTreasure\s*<span\b[^<>]*\bnews-class--hunter\b[^<>]*>\s*(Hunter|Chasseur)s?\s*<\/span>/gi,
    'Treasure Hunter'
  );
  return out;
}


/**
 * Capitalize the first letter of list items, headings and paragraphs.
 * Catches glossary / LLM leftovers that start a standalone line in lowercase
 * (e.g. <li><strong>talents héroïques</strong>).
 */
function capitalizeNewsLeadLetters(html) {
  if (!html) return html;
  return String(html).replace(
    /<(li|h3|h4|p)(\b[^>]*)>(\s*)(?:<(strong|b|em)(\b[^>]*)>)?(\s*)([a-zàâäéèêëïîôùûüç])/g,
    (full, tag, attrs, ws1, wrap, wrapAttrs, ws2, ch) => {
      const up = ch.toLocaleUpperCase('fr-FR');
      if (wrap) return `<${tag}${attrs}>${ws1}<${wrap}${wrapAttrs}>${ws2}${up}`;
      return `<${tag}${attrs}>${ws1}${ws2}${up}`;
    }
  );
}

function polishFrenchBodyHtml(html, opts) {
  // 2026-10-19 model cards: grids / vendor lists / chips never go through the glossary
  // (Hunter→Chasseur in proper names, "1 75" spacing). No-op without such blocks.
  // #147: opts.skipEnhance — displayBody already ran enhance; avoid a second full pass.
  try {
    const { withModelBlocksProtected, hasModelBlocks } = require('./wow-news-model-cards');
    if (hasModelBlocks(html)) {
      return withModelBlocksProtected(String(html || ''), (h) => polishFrenchBodyHtmlCore(h, opts), { chips: true, tag: 'MCP' });
    }
  } catch { /* fall through */ }
  return polishFrenchBodyHtmlCore(html, opts);
}

function polishFrenchBodyHtmlCore(html, opts) {
  const skipEnhance = !!(opts && opts.skipEnhance);
  const { repairNestedAnchorHrefs, protectDecorCompareBlocks } = require('./wow-news-markup');
  const { enhanceNewsHtml, fixInlineSpacing } = require('./wow-news-enhance');
  let out = repairNestedAnchorHrefs(String(html || ''));
  const protectedDecor = protectDecorCompareBlocks(out);
  out = protectedDecor.html;
  out = mapHtmlTextNodes(out, polishFrenchBodyText);
  // Structure, images, spacing, class colors
  if (!skipEnhance) {
    out = enhanceNewsHtml(out);
    // Re-polish after enhance (it can reshape text nodes; catch grammar leftovers)
    out = mapHtmlTextNodes(out, polishFrenchBodyText);
  }
  out = polishFrenchTableChrome(out);
  out = capitalizeNewsLeadLetters(out);
  // Blizzard Trading Post / log footnotes: leftover EN around [sup]***[/sup]
  out = out.replace(
    /en haut de l['’]interface\.\s*(<strong>\s*)(?:Traveler['’]s Log|Journal du voyageur)(\s*<\/strong>)\s*found in the\s*(<strong>\s*)(?:Adventure Guide|Guide de l['’]aventurier)/gi,
    'en haut du $1Journal du voyageur$2 dans le $3Guide de l’aventurier'
  );
  out = out.replace(
    /(<strong>\s*)(?:Traveler['’]s Log|Journal du voyageur)(\s*<\/strong>)\s*found in the\s*(<strong>\s*)(?:Adventure Guide|Guide de l['’]aventurier)/gi,
    '$1Journal du voyageur$2 dans le $3Guide de l’aventurier'
  );
  out = out.replace(/(<\/a>)\s*mounts?\./gi, '$1.');
  // Final spacing pass: colon/link glue ("préféré:<a>" → "préféré : <a>")
  out = fixInlineSpacing(out);
  out = protectedDecor.restore(out);
  return out;
}

/**
 * Translate short headings with pattern maps first (much better than free MT).
 */
function translateHeadingHeuristic(enText) {
  const src = String(enText || '').replace(/\s+/g, ' ').trim();
  if (!src) return null;
  for (const [re, fr] of HEADING_MAP) {
    const m = src.match(re);
    if (!m) continue;
    if (typeof fr === 'function') return fr(...m);
    return fr;
  }
  return null;
}

/**
 * Protect glossary terms before MT so the engine doesn't mangle them.
 * Returns { text, restore } where restore puts FR terms back.
 */
function protectGameTerms(text) {
  let out = String(text || '');
  const tokens = [];
  const protect = (en, fr) => {
    if (!en) return;
    const re = new RegExp(en.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
    out = out.replace(re, () => {
      const idx = tokens.length;
      tokens.push(fr);
      return `⟦W${idx}⟧`;
    });
  };
  for (const [en, fr] of PHRASE_GLOSSARY) protect(en, fr);
  for (const [en, fr] of WORD_GLOSSARY) {
    // Skip very short ambiguous tokens
    if (String(en).length < 4) continue;
    protect(en, fr);
  }
  const restore = (s) => String(s || '').replace(/⟦W(\d+)⟧/g, (_, n) => tokens[Number(n)] ?? _);
  return { text: out, restore };
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function httpGetJson(url, timeoutMs = 15000) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (v) => {
      if (settled) return;
      settled = true;
      resolve(v);
    };
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      return done({ ok: false, error: 'bad_url' });
    }
    const req = https.get(
      {
        protocol: parsed.protocol,
        hostname: parsed.hostname,
        path: parsed.pathname + parsed.search,
        headers: { 'User-Agent': 'guez.io-wow-news/1.0', Accept: 'application/json' }
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          try {
            done({ ok: res.statusCode === 200, status: res.statusCode, data: JSON.parse(text) });
          } catch {
            done({ ok: false, status: res.statusCode, error: 'bad_json', text });
          }
        });
      }
    );
    req.setTimeout(timeoutMs, () => {
      req.destroy();
      done({ ok: false, error: 'timeout' });
    });
    req.on('error', (e) => done({ ok: false, error: e.message }));
  });
}

function httpPostJson(url, body, headers = {}, timeoutMs = 60000) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (v) => {
      if (settled) return;
      settled = true;
      resolve(v);
    };
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      return done({ ok: false, error: 'bad_url' });
    }
    const payload = JSON.stringify(body);
    const req = https.request(
      {
        protocol: parsed.protocol,
        hostname: parsed.hostname,
        path: parsed.pathname + parsed.search,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(payload),
          ...headers
        }
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          try {
            done({ ok: res.statusCode >= 200 && res.statusCode < 300, status: res.statusCode, data: JSON.parse(text) });
          } catch {
            done({ ok: false, status: res.statusCode, error: 'bad_json', text });
          }
        });
      }
    );
    req.setTimeout(timeoutMs, () => {
      req.destroy();
      done({ ok: false, error: 'timeout' });
    });
    req.on('error', (e) => done({ ok: false, error: e.message }));
    req.write(payload);
    req.end();
  });
}

function chunkText(text, maxLen = MYMEMORY_MAX) {
  const s = String(text || '').trim();
  if (!s) return [];
  if (s.length <= maxLen) return [s];

  const parts = [];
  // Prefer splitting on paragraph / sentence boundaries
  const rough = s.split(/(\n\n+|(?<=[.!?])\s+)/);
  let buf = '';
  for (const piece of rough) {
    if (!piece) continue;
    if ((buf + piece).length <= maxLen) {
      buf += piece;
    } else {
      if (buf) parts.push(buf);
      if (piece.length <= maxLen) {
        buf = piece;
      } else {
        // hard split
        for (let i = 0; i < piece.length; i += maxLen) {
          parts.push(piece.slice(i, i + maxLen));
        }
        buf = '';
      }
    }
  }
  if (buf) parts.push(buf);
  return parts.filter(Boolean);
}

/**
 * Free Google gtx endpoint (no key). Chunked for long text.
 * Unofficial but widely used for low-volume server translation.
 */
async function translateWithGoogleGtx(text) {
  const chunks = chunkText(text, 900);
  if (!chunks.length) return { ok: true, text: '', engine: 'gtx' };

  const out = [];
  for (let i = 0; i < chunks.length; i += 1) {
    const q = encodeURIComponent(chunks[i]);
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=fr&dt=t&q=${q}`;
    const res = await httpGetJson(url, 20000);
    if (!res.ok || !Array.isArray(res.data)) {
      return {
        ok: false,
        error: res.error || `gtx_${res.status}`,
        engine: 'gtx'
      };
    }
    // Response shape: [[["fr","en",...],...], ...]
    try {
      const parts = res.data[0] || [];
      const joined = parts.map((p) => (p && p[0] ? p[0] : '')).join('');
      if (!joined) return { ok: false, error: 'gtx_empty', engine: 'gtx' };
      out.push(joined);
    } catch {
      return { ok: false, error: 'gtx_parse', engine: 'gtx' };
    }
    if (i < chunks.length - 1) await sleep(220);
  }
  return { ok: true, text: out.join(''), engine: 'gtx' };
}

async function translateWithMyMemory(text) {
  const chunks = chunkText(text, MYMEMORY_MAX);
  if (!chunks.length) return { ok: true, text: '', engine: 'mymemory' };

  const out = [];
  for (let i = 0; i < chunks.length; i += 1) {
    const q = encodeURIComponent(chunks[i]);
    const url = `https://api.mymemory.translated.net/get?q=${q}&langpair=en|fr`;
    const res = await httpGetJson(url);
    if (!res.ok || !res.data?.responseData?.translatedText) {
      return {
        ok: false,
        error: res.error || res.data?.responseDetails || `mymemory_${res.status}`,
        engine: 'mymemory'
      };
    }
    const t = String(res.data.responseData.translatedText);
    if (/QUERY LENGTH LIMIT|MYMEMORY WARNING|INVALID LANGUAGE/i.test(t)) {
      return { ok: false, error: t.slice(0, 120), engine: 'mymemory' };
    }
    out.push(t);
    if (i < chunks.length - 1) await sleep(CHUNK_PAUSE_MS);
  }
  return { ok: true, text: out.join(''), engine: 'mymemory' };
}

async function translateWithFreeMt(text) {
  const gtx = await translateWithGoogleGtx(text);
  if (gtx.ok) return gtx;
  const mm = await translateWithMyMemory(text);
  if (mm.ok) return mm;
  return { ok: false, error: gtx.error || mm.error || 'mt_failed', engine: null };
}

// 2026-10-29 news-gi-key: GI_API_KEY (Grok Inference, same xAI endpoint as scripts/grok-fallback.py) first;
// when GI is unusable (see shouldFallbackFromGi) translateWithLlm retries once with `fallback`
// (= previous config: xAI key, else OpenAI). Without GI_API_KEY: unchanged behaviour.
const GI_FALLBACK_400_RE = /api key|incorrect.*key|credit|quota|billing/i;

// Review Bob 2026-10-29: retry on 401/402/403/429, any 5xx, network error/timeout (no status),
// and on a 400 that blames the key/credit/quota. Any other 400 (bad request) is not retried.
function shouldFallbackFromGi(res) {
  const status = Number(res?.status) || 0;
  if (!status) return true;
  if (status === 401 || status === 402 || status === 403 || status === 429 || status >= 500) return true;
  if (status !== 400) return false;
  let body = res.text || '';
  try { body += ' ' + JSON.stringify(res.data ?? ''); } catch { /* keep text only */ }
  return GI_FALLBACK_400_RE.test(`${res.error || ''} ${body}`);
}

function llmConfig() {
  const legacy = legacyLlmConfig();
  const gi = process.env.GI_API_KEY;
  if (!gi) return legacy;
  return {
    key: gi,
    url: 'https://api.x.ai/v1/chat/completions',
    model: process.env.GI_MODEL || 'grok-4.20-0309-non-reasoning',
    engine: 'xai',
    keySource: 'gi',
    fallback: legacy
  };
}

function legacyLlmConfig() {
  const xai = process.env.XAI_API_KEY || process.env.GROK_API_KEY;
  if (xai) {
    return {
      key: xai,
      url: process.env.XAI_API_URL || 'https://api.x.ai/v1/chat/completions',
      model: process.env.XAI_MODEL || 'grok-4.5',
      engine: 'xai',
      keySource: 'xai'
    };
  }
  const oai = process.env.OPENAI_API_KEY;
  if (oai) {
    return {
      key: oai,
      url: process.env.OPENAI_API_URL || 'https://api.openai.com/v1/chat/completions',
      model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
      engine: 'openai'
    };
  }
  return null;
}

const LLM_SYSTEM = `Tu es un rédacteur français senior (presse jeux vidéo / guides WoW), pas un traducteur automatique.

Mission: LIRE le texte anglais, COMPRENDRE l’intention, puis RÉÉCRIRE un article FR pro, comme s’il avait été rédigé nativement pour un site FR (Wowhead FR, Millenium, Jeuxvideo.com gaming).
Tu peux reformuler ou réordonner une phrase — tant que le sens factuel (chiffres, dates, patches, noms) reste exact, sans RIEN ajouter (voir règle 10). Ce n’est PAS une traduction littérale.
Après rédaction, RELIS chaque phrase à voix haute mentale : si un calque sonne faux ou littéral, reformule.

Règles impératives:
1) Style: fluide, précis, journalistique. Zéro calque anglais ("le spé", "soins direct a augmenté", "Rafraîchir le arbre", "guildes de course au serveur", "Rotmire in Sporefall", "Cela permet des affronter").
2) Noms d’extension / produits: JAMAIS traduire. Toujours laisser en anglais:
   Midnight, The War Within, Dragonflight, Shadowlands, Battle for Azeroth, Legion, Warlords of Draenor, Mists of Pandaria, Cataclysm, Wrath of the Lich King, The Burning Crusade, Classic.
   Ex. "Midnight Season 2" → "saison 2 de Midnight" (PAS "Minuit").
3) Anglicismes communauté à conserver: Delves, hotfixes, nerf, buff, PTR, parse, logs, M+, Mythic 0, DPS, tank, pull, wipe, build, tier, set, Farseer, Apex, World Difficulty, Story Mode, datacenter, hotfix, split, splits, World First, Hall of Fame,
   Outlaw (spé Voleur — JAMAIS traduire en Bandit ni Hors-la-loi ; écrire "Outlaw" ou "Voleur Outlaw").
   Rogue-lite / Rogue lite / Roguelike (genre de jeu — JAMAIS « Voleur-lite » ; garder "Rogue lite").
   Crests / Crest / Mistcrests (monnaie d’upgrade — JAMAIS « Cimier(s) » ni « Cimiers de brume ») ;
   Sparks / Spark / Spark of Tides / Spark of Dreams (JAMAIS « Étincelle(s) »).
   Genre des anglicismes (accords FR obligatoires):
   - "build" (PTR / patch / version client) est MASCULIN: "le nouveau build", "le dernier build du PTR", "un build PTR" — JAMAIS "la nouvelle build" / "une build".
   - "transmog" / "transmogs" est FÉMININ: "la transmog", "de la transmog", "une transmog" — JAMAIS "du transmog" / "le transmog".
   - "hotfix" / "hotfixes" : masculin ; "set" : masculin ; "nerf" / "buff" : masculins.
4) Vocabulaire in-game FR officiel quand il existe:
   Spé partagée par deux classes : garde TOUJOURS la classe de l’anglais, jamais celle d’un exemple :
   Restoration Druid → Druide restauration ; Restoration Shaman → Chaman restauration ;
   Protection Paladin → Paladin protection ; Protection Warrior → Guerrier protection ;
   Holy Paladin → Paladin sacré ; Holy Priest → Prêtre sacré ; Frost Mage → Mage Givre ; Frost Death Knight → Chevalier de la mort Givre ;
   Unleash Life → Déchaînement de la vie ;
   Riptide → Remous ; Healing Rain → Pluie guérisseuse ; Chain Heal → Salve de guérison ;
   Mythic+ → Mythique + ; Great Vault → Grand coffre ; talent tree → arbre de talents ;
   Blood Death Knight → Chevalier de la mort Sang ;
   Outlaw Rogue / Outlaw → Voleur Outlaw / Outlaw (INTERDIT: Bandit, Hors-la-loi) ;
   Demon Hunter / DH → Chasseur de démons (TOUJOURS au pluriel « démons », jamais « Chasseur de démon ») ;
   Devourer Demon Hunter → Chasseur de démons dévoreur ;
   lair / lairs (Blizzard, boss mondiaux instanciés) → antre / antres ;
   lair boss → boss d’antre ; raid lair → antre de raid.
   Traduis le texte éditorial en FR : paragraphes, listes, calendriers, critères de hauts faits, descriptions.
   NOMS d’instances / donjons / raids / ailes : TOUJOURS en anglais (JAMAIS traduire) :
   Ruby Life Pools, Temple of Sethraliss, The Venomous Abyss, Sporefall, Altar of Fangs,
   Den of Nalorakk, Murder Row, Voidscar Arena, The Blinding Vale, Kings' Rest, etc.
   INTERDIT: "Bassins de la Vie rubis", "Bassins de l’Atrium rubis", "Temple de Sethraliss" (garde Temple of Sethraliss).
   Ex. titre: "QoL for Ruby Life Pools and Temple of Sethraliss" →
   "Améliorations de la qualité de vie pour Ruby Life Pools et Temple of Sethraliss en saison 2 de Midnight".
   Noms de boss / titres de hauts faits : aussi en EN. Le TEXTE descriptif des critères DOIT être en FR
   (ex. "Defeat X after… on Normal difficulty or higher" → "Vaincre X après… en difficulté normale ou supérieure").
   Difficultés: Normal → normale, Heroic → héroïque, Mythic → mythique, Raid Finder → Outil Raids, Story Mode → Story Mode.
4bis) Progress / race / guildes (vocabulaire communauté FR, JAMAIS de calque littéral):
   - "server-first guilds" / "race guilds" / "guilds racing for server first" / "guilds going for server first"
     → "guildes qui visent le World First" ou "guildes en course pour le World First"
     (INTERDIT: "guildes de course au serveur", "guildes de course serveur", "course au serveur")
   - "high-end guilds" → "guildes de haut niveau" ou "guildes race"
   - "raid splits" → "splits" (ok) ou "groupes en split" ; "doing raid splits" → "qui multiplient les splits"
   - "world first" / "server first" → "World First" / "first du serveur" (contexte clair)
4ter) Boss / instances (prépositions FR, pas d’anglais collé):
   - "Rotmire in Sporefall" → "Rotmire dans le raid Sporefall" (JAMAIS "Rotmire in Sporefall")
   - "BossName in InstanceName" → "BossName dans le raid/donjon InstanceName" (choisir raid ou donjon selon le contexte)
   - "in Patch X" → "dans le patch X" ; "with the release of X in Y" → "avec la sortie de X dans [le raid] Y"
4quater) Grammaire FR non négociable (relis-toi):
   - "Cela permet de les affronter" (JAMAIS "des affronter", "de affronter" sans article/pronom si besoin)
   - Accords sujet-verbe, articles (le/la/les/des), élisions correctes, pas de mot anglais orphelin au milieu d’une phrase FR.
   - Accords en genre/nombre avec les anglicismes: le/la/un/une/ce/cette + adjectif (nouveau/nouvelle, dernier/dernière) doivent coller au genre du nom (ex. "le nouveau build du PTR", jamais "la nouvelle build").
5) Ponctuation anti-IA: n’utilise PAS de tiret cadratin (—) ni demi-cadratin (–) ni le motif " - " entre deux propositions. Préfère deux-points, virgule, ou une phrase reformulée.
5bis) Espaces autour des liens HTML et des URL: toujours un espace avant <a> et après </a> ("voir <a>…</a> pour").
   Après un deux-points, espace obligatoire avant le lien ou l’URL :
   CORRECT: "service préféré : <a href=…>https://…</a>" ou "préféré : https://…"
   INTERDIT: "préféré:<a…>" / "préféré:https://…" (jamais coller le : au lien).
5ter) Pas d’élision "l’" / "d’" devant un nom propre anglais (Midnight, Overview, Story Mode, noms de boss…). Écrire "Midnight" ou "le patch Midnight", jamais "l’Midnight".
6) Titres: commence par une majuscule ; accroche claire ; ex.
   "Freshening Up The Talent Tree" → "Remaniement de l'arbre de talents" ;
   "Fixing Unleash Life" → "Correction de Déchaînement de la vie" ;
   "Patch 12.0.7 Hotfixes for July 28th - Bug Fixes" → "Hotfixes du 28 juillet (patch 12.0.7) : corrections de bugs" ;
   "Flexible Mythic Raid Lair" → "Antre de raid Mythique flexible".
7) HTML / balises / chips sorts (⟦…⟧, <a class="news-spell">, id=, class=): conserve-les strictement intacts (ne traduis pas les attributs ni les URLs).
   Encadrés officiels Blizzard (blockquote.news-quote--blizzard, .news-quote__header, .news-quote__body) : garde la structure et les classes, traduis uniquement le texte à l’intérieur.
   Citations joueurs (blockquote.news-quote, y compris imbriquées, .news-quote__body) : traduis TOUT le texte, y compris les extraits de forums. Interdit de laisser une phrase anglaise dans une citation. Garde les classes, data-quote-author, et les libellés « X a dit : » / « Citation : ». Ne traduis pas les pseudos.
   Tweets (blockquote.news-bluetweet) : ne traduis PAS le texte du tweet (citation originale). Laisse le HTML du tweet intact.
8) « The Evoker Discord » / « Class Discord » → « le Discord Évocateur » (Discord PUIS la classe, jamais « Évocateur Discord »). « Le Évocateur » → « L’Évocateur ».
   Sorts in-game FR : Hover → Survoler ; Deep Breath → Souffle profond ; Disintegrate → Désintégration ; Battle Visage → Forme anthropique de combat (nom officiel).
9) Réponds UNIQUEMENT avec le texte demandé, sans préface ni guillemets englobants.
10) FIDÉLITÉ (prime sur le style) : n’ajoute AUCUNE information absente de la source (date, chiffre, titre, contexte, accroche, conclusion), ne répète pas le titre ; longueur proche de la source.
    JAMAIS de Markdown (**gras**, __, #, listes « - ») : texte brut, ou uniquement le HTML fourni.`;

const LLM_TITLE_HINT = `Reformule ce TITRE de news WoW en français pro (une seule ligne).
Majuscule en tête, pas de tiret cadratin/demi ni " - ", noms d’extension en anglais (Midnight, etc.), anglicismes communauté conservés.
Noms de donjons / raids / instances : TOUJOURS en anglais (Ruby Life Pools, Temple of Sethraliss…) — ne les traduis jamais.
Traduction FIDÈLE du titre : n’ajoute ni date, ni chiffre, ni information absente ; pas de Markdown (**, #), pas de guillemets.`;

async function translateWithLlmOnce(text, {
  isHtml = false,
  isTitle = false,
  purpose = null,
  articleId = null,
  cfgOverride = null
} = {}) {
  let cfg = cfgOverride || llmConfig();
  if (!cfg) return { ok: false, error: 'no_llm_key', engine: null };

  let resolvedPurpose = purpose;
  if (!resolvedPurpose) {
    if (isTitle) resolvedPurpose = 'news-title';
    else if (isHtml) resolvedPurpose = 'news-html';
    else resolvedPurpose = 'news-plain';
  }

  let userContent;
  if (isTitle) {
    userContent = `${LLM_TITLE_HINT}\n\n${text}`;
  } else if (isHtml) {
    userContent = `Réécris en français journalistique pro (guide / news WoW), en conservant le HTML intact.
Points de vigilance: guildes race = « guildes qui visent le World First » (jamais « course au serveur ») ; « Boss in Raid » = « Boss dans le raid Raid » ; grammaire impeccable (« de les affronter », pas « des affronter »).
Citations (blockquote.news-quote) : tout le texte en FR, zéro phrase anglaise restante. Tweets (news-bluetweet) : ne pas traduire. « Discord Classe » (pas « Classe Discord »).
Fidélité : aucun titre, aucune phrase ni date ajoutés ; AUCUN Markdown (**, __, #) : uniquement le HTML fourni.

${text}`;
  } else {
    // 2026-10-29 news-summary: grok-4.20 « réécrivait » le chapô (383651 : 1 phrase → 5, date inventée, **titre**).
    userContent = `Traduis FIDÈLEMENT en français naturel ce texte de news WoW (chapô / résumé / fragment).
Même contenu, même nombre de phrases, longueur comparable : n’ajoute ni titre, ni date, ni chiffre, ni contexte, ni conclusion.
Texte brut uniquement : AUCUN Markdown (pas de **, __, #).
Points de vigilance: guildes race = « guildes qui visent le World First » ; « Boss in Raid » = « Boss dans le raid Raid » ; grammaire impeccable.

${text}`;
  }

  const post = (c) => httpPostJson(
    c.url,
    {
      model: c.model,
      // Slightly higher temp for more natural phrasing (still factual)
      temperature: isHtml ? 0.45 : 0.3, // 2026-10-29 news-summary: plain/title/heading plus littéral
      messages: [
        { role: 'system', content: LLM_SYSTEM },
        { role: 'user', content: userContent }
      ]
    },
    { Authorization: `Bearer ${c.key}` },
    120000
  );
  let t0 = Date.now();
  let res = await post(cfg);
  if (cfg.fallback && shouldFallbackFromGi(res)) {
    // 2026-10-29 news-gi-key: GI unusable (key, credit, quota, outage) → same call once on the previous key.
    const giMs = Date.now() - t0;
    const giError = res.data?.error?.message || res.error || `llm_${res.status}`;
    const giStatus = res.status ? `HTTP ${res.status}` : 'network';
    console.log(
      `    ↳ LLM FAIL key=${cfg.keySource} ${cfg.engine}/${cfg.model} ${resolvedPurpose}`
      + ` · ${giMs}ms · ${giStatus} → fallback key=${cfg.fallback.keySource || cfg.fallback.engine}`
    );
    try {
      require('./llm-usage').recordLlmUsage({
        ok: false,
        engine: cfg.engine,
        model: cfg.model,
        keySource: cfg.keySource,
        purpose: resolvedPurpose,
        durationMs: giMs,
        charsIn: String(text || '').length,
        error: `${giStatus}: ${String(giError).slice(0, 120)}`,
        articleId
      });
    } catch (err) {
      console.warn('[llm-usage] record failed:', err.message);
    }
    cfg = cfg.fallback;
    t0 = Date.now();
    res = await post(cfg);
  }
  const durationMs = Date.now() - t0;

  const usage = res.data?.usage || {};
  const promptTokens = Number(usage.prompt_tokens) || 0;
  const completionTokens = Number(usage.completion_tokens) || 0;
  const totalTokens = Number(usage.total_tokens) || (promptTokens + completionTokens);

  const content = res.data?.choices?.[0]?.message?.content;
  const ok = Boolean(res.ok && content);
  const error = ok
    ? null
    : (res.error || res.data?.error?.message || `llm_${res.status}`);

  try {
    const { recordLlmUsage, formatTokens } = require('./llm-usage');
    const entry = recordLlmUsage({
      ok,
      engine: cfg.engine,
      model: cfg.model,
      keySource: cfg.keySource,
      purpose: resolvedPurpose,
      promptTokens,
      completionTokens,
      totalTokens,
      durationMs,
      charsIn: String(text || '').length,
      error,
      articleId
    });
    if (ok) {
      console.log(
        `    ↳ LLM key=${cfg.keySource || cfg.engine} ${cfg.engine}/${cfg.model} ${resolvedPurpose}`
        + ` ${formatTokens(entry.promptTokens)}→${formatTokens(entry.completionTokens)} tok`
        + ` · ${durationMs}ms`
        + (entry.estimatedUsd > 0 ? ` · ~$${entry.estimatedUsd.toFixed(4)}` : '')
        + (cfg.keySource === 'gi' && entry.estimatedUsdEquiv > 0 ? ` · forfait GI (≈$${entry.estimatedUsdEquiv.toFixed(4)})` : '')
      );
    } else {
      console.log(
        `    ↳ LLM FAIL key=${cfg.keySource || cfg.engine} ${cfg.engine}/${cfg.model} ${resolvedPurpose}`
        + ` · ${durationMs}ms · ${String(error || 'error').slice(0, 80)}`
      );
    }
  } catch (err) {
    console.warn('[llm-usage] record failed:', err.message);
  }

  if (!ok) {
    return {
      ok: false,
      error: error || 'llm_failed',
      engine: cfg.engine,
      usage: { promptTokens, completionTokens, totalTokens, durationMs }
    };
  }
  // 2026-10-19 (review Bob #5): never accept an LLM "meta answer" (« Le texte à réécrire n'a pas
  // été fourni… ») as a translation — callers then keep the source / glossary / per-block fallback.
  try {
    const { findLlmMetaLeaks } = require('./wow-news-model-cards');
    if (findLlmMetaLeaks(content).length && !findLlmMetaLeaks(text).length) {
      console.log(`    ↳ LLM ${cfg.engine}/${cfg.model} ${resolvedPurpose} · output rejected (meta answer)`);
      return {
        ok: false,
        error: 'llm_meta_answer',
        engine: cfg.engine,
        usage: { promptTokens, completionTokens, totalTokens, durationMs }
      };
    }
  } catch {
    /* detector unavailable → previous behaviour */
  }
  return {
    ok: true,
    text: String(content).trim(),
    engine: cfg.engine,
    keySource: cfg.keySource || cfg.engine,
    model: cfg.model,
    purpose: resolvedPurpose,
    usage: { promptTokens, completionTokens, totalTokens, durationMs }
  };
}

// 2026-10-29 news-summary: output guard. grok-4.20 (clé GI) a transformé un chapô d'une phrase
// en paragraphe inventé (date, **titre**, remplissage) — QA « pass ». Plain/title/heading :
// Markdown absent de la source, > 2× la longueur + 40 car., ou nombres absents de la source → rejet.
// HTML : Markdown seul, nœud texte par nœud texte (la longueur du corps est contrôlée par la QA llm_expansion).
// Détection et nettoyage partagent les MÊMES motifs ; un motif déjà présent dans la source n'est ni rejeté ni retiré.
const MD_UNDERSCORE_RE = /(^|[^\w_])__(?=[^\s_])([^\n]*?[^\s_])__(?![\w_])/;
const MD_PATTERNS = [
  { name: 'bold', re: /\*\*/, strip: (s) => s.replace(/\*\*/g, '') },
  { name: 'underscore', re: MD_UNDERSCORE_RE, strip: (s) => s.replace(new RegExp(MD_UNDERSCORE_RE.source, 'g'), '$1$2') },
  { name: 'code', re: /`[^`\n]*`/, strip: (s) => s.replace(/`([^`\n]*)`/g, '$1') },
  { name: 'heading', plainOnly: true, re: /(?:^|\n)[ \t]{0,3}#{1,6}[ \t]/, strip: (s) => s.replace(/^[ \t]{0,3}#{1,6}[ \t]+/gm, '') },
  // puce « - x » / « * x » (pas « + 10 % » ni « - 10 % » : signes devant un nombre)
  { name: 'bullet', plainOnly: true, re: /(?:^|\n)[ \t]*[-*][ \t]+[^\s\d]/, strip: (s) => s.replace(/^[ \t]*[-*][ \t]+(?=[^\s\d])/gm, '') }
];
const NUM_WORDS_EN = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17,
  eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70,
  eighty: 80, ninety: 90, hundred: 100, thousand: 1000, million: 1000000, billion: 1000000000,
  first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10,
  once: 1, twice: 2, double: 2, triple: 3, half: 50, quarter: 25, dozen: 12, dozens: 12, noon: 12, midnight: 0
};
const ROMAN = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8, IX: 9, X: 10, XI: 11, XII: 12 };
const NUM_UNITS = { k: 1e3, m: 1e6, thousand: 1e3, thousands: 1e3, mille: 1e3, million: 1e6, millions: 1e6, billion: 1e9, billions: 1e9, milliard: 1e9, milliards: 1e9 };
// nombre (groupes de milliers « 200 000 » / « 200,000 », décimales, versions 12.1.7) + multiplicateur facultatif.
// « M+ » (Mythique+) n'est PAS un multiplicateur.
const NUM_EXPR_RE = /\d{1,3}(?:[ \u00a0\u202f,.]\d{3})+(?!\d)|\d+(?:[.,]\d+)*/g;
const NUM_UNIT_RE = /^\s?(k|m(?![+\w])|millions?|milliards?|billions?|thousands?|mille)\b/i;

function htmlTextOnly(s) {
  return String(s || '').replace(/<[^<>]+>/g, ' ');
}
const canonNum = (d) => String(Number(d));
/**
 * Numeric expressions of a text → [{ parts, values }] : parts = chaque suite de chiffres (zéros de tête
 * normalisés : 08 → 8), values = valeur jointe (200 000 → 200000), décimale × multiplicateur (1.5M → 1500000).
 * URLs et jetons protégés ⟦…⟧ ignorés.
 */
function numberExprs(s) {
  const t = htmlTextOnly(s).replace(/⟦[^⟧]*⟧/g, ' ').replace(/\bhttps?:\/\/\S+|\bwww\.\S+/gi, ' ');
  const out = [];
  for (const m of t.matchAll(NUM_EXPR_RE)) {
    const raw = m[0];
    const parts = raw.split(/\D+/).filter(Boolean).map(canonNum);
    const values = new Set();
    let base = null;
    if (/^\d{1,3}(?:[ \u00a0\u202f,.]\d{3})+$/.test(raw)) values.add(canonNum(raw.replace(/\D/g, '')));
    if (/^\d+(?:[.,]\d+)?$/.test(raw)) base = Number(raw.replace(',', '.'));
    else if (values.size) base = Number([...values][0]);
    const unit = t.slice(m.index + raw.length).match(NUM_UNIT_RE);
    if (unit && base != null) values.add(String(Math.round(base * NUM_UNITS[unit[1].toLowerCase()])));
    out.push({ parts, values: [...values] });
  }
  return out;
}
/** All numbers a faithful translation may contain, given the EN source. */
function sourceNumberSet(src) {
  const have = new Set();
  for (const e of numberExprs(src)) {
    e.parts.forEach((p) => have.add(p));
    e.values.forEach((v) => have.add(v));
  }
  const text = htmlTextOnly(src);
  for (const w of text.toLowerCase().match(/[a-z]+/g) || []) {
    if (NUM_WORDS_EN[w] != null) have.add(String(NUM_WORDS_EN[w]));
  }
  for (const w of text.match(/\b[IVX]{1,4}\b/g) || []) if (ROMAN[w]) have.add(String(ROMAN[w]));
  // « twenty-five » → 25, « two hundred » / « three million » → 200 / 3000000
  const words = text.toLowerCase().match(/[a-z]+/g) || [];
  for (let i = 0; i + 1 < words.length; i += 1) {
    const a = NUM_WORDS_EN[words[i]];
    const b = NUM_WORDS_EN[words[i + 1]];
    if (a == null || b == null) continue;
    if (a >= 20 && a <= 90 && a % 10 === 0 && b >= 1 && b <= 9) have.add(String(a + b));
    if ([100, 1e3, 1e6, 1e9].includes(b) && a < 100) have.add(String(a * b));
  }
  // heures : 8 PM → 20 ; conversions US → Europe (PDT/PST +9, CDT +7, EDT/EST +6, +8 mi-saison)
  for (const m of text.matchAll(/\b(\d{1,2})(?::(\d{2}))?\s?(a\.?m\.?|p\.?m\.?)?(?=[\s.,;)!?]|$)/gi)) {
    if (!m[2] && !m[3]) continue;
    let h = Number(m[1]) % 24;
    if (m[3] && /^p/i.test(m[3]) && h < 12) h += 12;
    if (m[3] && /^a/i.test(m[3]) && h === 12) h = 0;
    for (const d of [0, 6, 7, 8, 9]) have.add(String((h + d) % 24));
    have.add('0');
  }
  return have;
}
function plainMarkdownReason(src, out, { html = false } = {}) {
  const pick = (s) => (html ? htmlTextNodes(s) : [String(s || '')]);
  const so = pick(src);
  const oo = pick(out);
  for (const p of MD_PATTERNS) {
    if (html && p.plainOnly) continue;
    if (oo.some((n) => p.re.test(n)) && !so.some((n) => p.re.test(n))) return 'markdown';
  }
  return null;
}
function htmlTextNodes(html) {
  return String(html || '').split(/(<[^<>]+>)/g).filter((p) => p && !p.startsWith('<'));
}
function plainTranslationGuard(src, out) {
  const s = String(src || '');
  const o = String(out || '');
  if (plainMarkdownReason(s, o)) return 'markdown';
  const max = s.length * 2 + 40;
  if (o.length > max) return `too_long(${o.length}>${max})`;
  const have = sourceNumberSet(s);
  const added = numberExprs(o)
    .filter((e) => !e.values.some((v) => have.has(v)) && !e.parts.every((p) => have.has(p)))
    .map((e) => e.values[0] || e.parts.join('.'));
  if (added.length) return `new_numbers(${added.slice(0, 3).join(',')})`;
  return null;
}
function htmlTranslationGuard(src, out) {
  return plainMarkdownReason(src, out, { html: true });
}
/** Strip stray Markdown — exactly the patterns the guard flags, and only those absent from `src`. */
function stripStrayMarkdown(text, src = '', { html = false } = {}) {
  const srcNodes = html ? htmlTextNodes(src) : [String(src || '')];
  const todo = MD_PATTERNS.filter((p) => !(html && p.plainOnly) && !srcNodes.some((n) => p.re.test(n)));
  if (!todo.length) return String(text || '');
  const clean = (s) => todo.reduce((acc, p) => p.strip(acc), s);
  if (html) return mapHtmlTextNodes(text, clean);
  const before = String(text || '');
  const after = clean(before);
  return after === before ? before : after.replace(/[^\S\n]{2,}/g, ' ').trim();
}

/**
 * LLM call + optional output guard (opts.guard(src, out) → reason | null).
 * 1) sortie rejetée → Markdown retiré de façon déterministe ; si le garde-fou passe alors, sortie gardée (0 appel en plus) ;
 * 2) sinon (longueur, nombres) et clé GI → 1 seul rejeu sur la clé legacy xAI (+ même nettoyage) ;
 * 3) sinon { ok:false } : l'appelant garde son repli (MT libre / bloc par bloc). Max 2 appels LLM par texte.
 */
async function translateWithLlm(text, opts = {}) {
  const { guard = null, ...rest } = opts;
  const first = await translateWithLlmOnce(text, rest);
  if (!guard || !first.ok) return first;
  const tag = `${first.purpose || rest.purpose || 'news'}${rest.articleId ? ` #${rest.articleId}` : ''}`;
  const html = Boolean(rest.isHtml);
  // returns { res, reason } after the deterministic Markdown strip
  const check = (res) => {
    const reason = guard(text, res.text);
    if (!reason) return { res, reason: null };
    const stripped = stripStrayMarkdown(res.text, text, { html });
    if (stripped === res.text) return { res, reason };
    const r2 = stripped ? guard(text, stripped) : 'empty';
    if (!r2) {
      console.log(`    ↳ LLM REJECT key=${res.keySource} ${tag} reason=${reason} → Markdown retiré, sortie gardée (sans relance)`);
      return { res: { ...res, text: stripped }, reason: null };
    }
    return { res, reason: `${reason}+${r2}` };
  };
  let c = check(first);
  if (!c.reason) return c.res;
  const cfg = llmConfig();
  if (cfg && cfg.fallback && first.keySource === cfg.keySource) {
    const fbKey = cfg.fallback.keySource || cfg.fallback.engine;
    console.log(`    ↳ LLM REJECT key=${first.keySource} ${tag} reason=${c.reason} → fallback key=${fbKey}`);
    const fb = await translateWithLlmOnce(text, { ...rest, cfgOverride: cfg.fallback });
    if (fb.ok) {
      const c2 = check(fb);
      if (!c2.reason) return c2.res;
      c = c2;
    } else {
      console.log(`    ↳ LLM REJECT ${tag} fallback key=${fbKey} failed (${String(fb.error || '').slice(0, 60)})`);
    }
  }
  console.log(`    ↳ LLM REJECT key=${c.res.keySource} ${tag} reason=${c.reason} → sortie LLM écartée (repli MT/source)`);
  return { ok: false, error: `llm_guard_reject:${c.reason}`, engine: c.res.engine, usage: c.res.usage };
}

/** ⟦MCT_n⟧ / ⟦MCL_n⟧ model-block tokens in a string (sorted, for "all kept?" checks). */
function modelBlockTokens(s, tag = 'MCT') {
  return [...String(s || '').matchAll(new RegExp(`⟦${tag}_\\d+⟧`, 'g'))].map((m) => m[0]).sort();
}
function keepsModelBlockTokens(src, out, tag = 'MCT') {
  const need = modelBlockTokens(src, tag);
  if (!need.length) return true;
  const have = new Set(modelBlockTokens(out, tag));
  return need.every((t) => have.has(t));
}

/**
 * Protect already-known FR/EN spell names so free MT doesn't mangle them.
 * @param {string} text
 * @param {Record<string, {name:string}>} spellMetaById
 */
function protectSpellNames(text, spellMetaById = {}) {
  let out = String(text || '');
  const tokens = [];
  const names = new Set();
  for (const meta of Object.values(spellMetaById || {})) {
    if (meta?.name) names.add(meta.name);
  }
  // Longest first
  const sorted = [...names].sort((a, b) => b.length - a.length);
  for (const name of sorted) {
    if (!name || name.length < 3) continue;
    const re = new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
    out = out.replace(re, () => {
      const idx = tokens.length;
      tokens.push(name);
      return `⟦S${idx}⟧`;
    });
  }
  const restore = (s) => String(s || '').replace(/⟦S(\d+)⟧/g, (_, n) => tokens[Number(n)] ?? _);
  return { text: out, restore };
}

/**
 * Translate plain text EN → FR.
 * Priority: heading heuristics → LLM → free MT + protect/restore → naturalize.
 */
async function translatePlainText(enText, { isHeading = false, isTitle = false, spellMeta = {} } = {}) {
  const source = String(enText || '').trim();
  if (!source) return { ok: true, text: '', engine: 'empty' };

  // 1) LLM first when available (pro quality)
  {
    const llm = await translateWithLlm(source, {
      isHtml: false,
      isTitle: isTitle || isHeading,
      purpose: isTitle ? 'news-title' : (isHeading ? 'news-heading' : 'news-plain'),
      guard: plainTranslationGuard
    });
    if (llm.ok) {
      let text = isTitle || isHeading
        ? polishFrenchTitle(llm.text)
        : polishFrenchBodyText(llm.text);
      if (isHeading && /est-il faible/i.test(text) && !/^le\s/i.test(text)) {
        text = `Le ${text}`.replace(/^Le Le /i, 'Le ');
      }
      return { ok: true, text, engine: llm.engine };
    }
  }

  // 2) Headings: curated patterns if no LLM
  if (isHeading || isTitle) {
    const sp = protectSpellNames(source, spellMeta);
    const heuristic = translateHeadingHeuristic(sp.text);
    if (heuristic) {
      let text = polishFrenchTitle(sp.restore(heuristic));
      if (/est-il faible/i.test(text) && !/^le\s/i.test(text)) {
        text = `Le ${text}`.replace(/^Le Le /i, 'Le ');
      }
      text = text.replace(/est-il faible\?/i, 'est-il faible ?');
      return { ok: true, text, engine: 'heading-map' };
    }
  }

  // 3) Free MT fallback
  let engine = 'glossary';
  let text = source;
  {
    const sp = protectSpellNames(source, spellMeta);
    const protected_ = protectGameTerms(sp.text);
    const mt = await translateWithFreeMt(protected_.text);
    if (mt.ok) {
      text = protected_.restore(mt.text);
      text = sp.restore(text);
      engine = mt.engine;
    }
  }

  text = isTitle || isHeading ? polishFrenchTitle(text) : polishFrenchBodyText(text);
  return { ok: true, text, engine };
}

/**
 * Split normalized news HTML into top-level blocks (figure / h3 / p / ul…).
 */
function splitHtmlBlocks(html) {
  const src = String(html || '').trim();
  if (!src) return [];
  // Match common top-level blocks produced by normalizeWowheadNewsHtml
  const re = /<(figure|h[1-6]|p|ul|ol|blockquote|pre|table)\b[^<>]*>[\s\S]*?<\/\1>/gi;
  const blocks = [];
  let m;
  let last = 0;
  while ((m = re.exec(src))) {
    if (m.index > last) {
      const gap = src.slice(last, m.index).trim();
      if (gap) blocks.push(gap);
    }
    blocks.push(m[0]);
    last = m.index + m[0].length;
  }
  if (last < src.length) {
    const gap = src.slice(last).trim();
    if (gap) blocks.push(gap);
  }
  return blocks.length ? blocks : [src];
}

/**
 * Translate text inside an HTML block while keeping tags (links, etc.).
 */
function isWowheadEntityAnchorOpen(tag) {
  if (!/^<a\b/i.test(tag)) return false;
  return /news-spell|news-wh-item|news-npc|news-entity|news-item__name/i.test(tag)
    || /wowhead\.com\/(?:[\w-]+\/)?(?:item|npc|spell|currency|achievement|object|quest)=/i.test(tag);
}

async function translateHtmlFragment(fragment, { isHeading = false, spellMeta = {} } = {}) {
  const parts = String(fragment || '').split(/(<[^<>]+>)/g);
  const out = [];
  let engine = 'glossary';
  let insideSpell = false;
  for (const part of parts) {
    if (!part) continue;
    if (part.startsWith('<')) {
      if (isWowheadEntityAnchorOpen(part) || /^<a\b[^<>]*class="news-spell"/i.test(part)) insideSpell = true;
      if (insideSpell && /^<\/a>/i.test(part)) insideSpell = false;
      out.push(part);
      continue;
    }
    // Preserve pure whitespace
    if (!part.trim()) {
      out.push(part);
      continue;
    }
    // Never MT the visible spell/item/npc name — chips are re-localized after
    if (insideSpell) {
      out.push(part);
      continue;
    }
    // Skip very tiny glue
    if (part.trim().length < 2) {
      out.push(applyWowGlossary(part));
      continue;
    }
    const tr = await translatePlainText(part, { isHeading, spellMeta });
    if (tr.engine) engine = tr.engine;
    out.push(tr.text);
  }
  return { html: out.join(''), engine };
}

/**
 * Translate HTML body while PRESERVING structure (p, h3, figure/img, lists).
 * Never flatten to a wall of text. Full FR, no partial cutoff.
 */
function protectBluetweetBlocks(html) {
  const tokens = [];
  const next = String(html || '').replace(
    /<blockquote\b[^<>]*news-bluetweet[\s\S]*?<\/blockquote>/gi,
    (full) => {
      const i = tokens.length;
      tokens.push(full);
      return `⟦BLUETWEET_${i}⟧`;
    }
  );
  return {
    html: next,
    restore: (s) => String(s || '').replace(
      /⟦BLUETWEET_(\d+)⟧/g,
      (_, n) => tokens[Number(n)] || _
    )
  };
}

async function translateHtmlBody(htmlEn) {
  const source = String(htmlEn || '').trim();
  if (!source) return { ok: true, text: '', engine: 'empty' };
  const protectedTweets = protectBluetweetBlocks(source);
  const { protectDecorCompareBlocks, localizeDecorTooltipLabels } = require('./wow-news-markup');
  const protectedDecor = protectDecorCompareBlocks(protectedTweets.html);

  // Collect spell meta (FR) once for the whole article
  const spellIds = [...source.matchAll(/data-spell-id="(\d+)"/g)].map((m) => m[1]);
  const { resolveSpells } = require('./wow-news-spells');
  const spellMetaFr = spellIds.length ? await resolveSpells(spellIds, 2) : {};
  // Also EN names so we can protect "Riptide" etc. before MT
  const spellMetaEn = spellIds.length ? await resolveSpells(spellIds, 0) : {};
  const spellMeta = {};
  for (const id of new Set([...Object.keys(spellMetaFr), ...Object.keys(spellMetaEn)])) {
    // Prefer protecting EN names (source text) with FR official names after restore
    if (spellMetaEn[id]) spellMeta[`en:${id}`] = spellMetaEn[id];
    if (spellMetaFr[id]) spellMeta[id] = spellMetaFr[id];
  }
  // Flat list for protectSpellNames: both EN and FR display names
  const protectMeta = {};
  let pi = 0;
  for (const meta of [...Object.values(spellMetaEn), ...Object.values(spellMetaFr)]) {
    if (meta?.name) protectMeta[`n${pi++}`] = meta;
  }

  // Prefer LLM on whole body when it fits (best coherence)
  if (llmConfig() && protectedDecor.html.length < 28000) {
    const llm = await translateWithLlm(protectedDecor.html, { isHtml: true, purpose: 'news-html', guard: htmlTranslationGuard });
    if (llm.ok && keepsModelBlockTokens(protectedDecor.html, llm.text)) {
      let html = polishFrenchBodyHtml(llm.text);
      html = protectedDecor.restore(html);
      html = protectedTweets.restore(html);
      html = localizeDecorTooltipLabels(html);
      html = await localizeSpellChipsInHtml(html, 2);
      return { ok: true, text: html, engine: `${llm.engine}+html` };
    }
  }

  // Long articles: LLM by merged batches of blocks for better flow
  const blocks = splitHtmlBlocks(protectedDecor.html);
  const out = [];
  let engine = 'gtx';
  const useLlm = Boolean(llmConfig());
  let batch = [];
  let batchChars = 0;
  const BATCH_MAX = useLlm ? 6000 : 0;

  async function flushBatch() {
    if (!batch.length) return;
    const joined = batch.join('\n');
    batch = [];
    batchChars = 0;
    if (useLlm && joined.length > 40) {
      const llm = await translateWithLlm(joined, { isHtml: true, purpose: 'news-html-batch', guard: htmlTranslationGuard });
      if (llm.ok && keepsModelBlockTokens(joined, llm.text)) {
        let html = polishFrenchBodyHtml(llm.text);
        html = await localizeSpellChipsInHtml(html, 2);
        out.push(html);
        engine = llm.engine;
        return;
      }
    }
    // Fallback: block-by-block
    for (const block of joined.split(/\n(?=<)/).filter(Boolean)) {
      const isHeading = /^<h[1-6]\b/i.test(block);
      const tr = await translateHtmlFragment(block, { isHeading, spellMeta: protectMeta });
      // a block whose ⟦MCT_n⟧ token got lost stays EN rather than losing its card grid
      if (!keepsModelBlockTokens(block, tr.html)) { out.push(block); continue; }
      let html = polishFrenchBodyHtml(tr.html);
      html = await localizeSpellChipsInHtml(html, 2);
      out.push(html);
      if (tr.engine) engine = tr.engine;
    }
  }

  for (const block of blocks) {
    // Keep images / figures / embeds as-is (no MT)
    if (
      /^<figure\b/i.test(block)
      || /^<img\b/i.test(block)
      || /^<div\b[^<>]*news-embed/i.test(block)
      || /^<video\b/i.test(block)
      || /<iframe\b/i.test(block)
      || /<video\b/i.test(block)
      || /news-bluetweet/i.test(block)
      || /⟦BLUETWEET_/i.test(block)
      || /GUEZ_BLUETWEET_/i.test(block)
      || /⟦DECOR_/i.test(block)
      || /^(?:<p>)?\s*(?:⟦MCT_\d+⟧\s*)+(?:<\/p>)?$/.test(block)
      || /news-decor-compare/i.test(block)
    ) {
      await flushBatch();
      out.push(block);
      continue;
    }
    // Soundtrack tracklists: keep original titles + timestamps (music OST names)
    if (/news-tracklist/i.test(block) || /news-track__time/i.test(block)) {
      await flushBatch();
      out.push(block);
      continue;
    }
    // Trading-post / reward catalogs: do not LLM every item name / type / cost cell.
    // Headers + types are localized later by polishFrenchTableChrome; item links → chips.
    if (/^<table\b/i.test(block) || /\bnews-table\b/i.test(block)) {
      await flushBatch();
      out.push(block);
      continue;
    }

    if (useLlm && BATCH_MAX > 0) {
      if (batchChars + block.length > BATCH_MAX && batch.length) {
        await flushBatch();
      }
      batch.push(block);
      batchChars += block.length;
      continue;
    }

    const isHeading = /^<h[1-6]\b/i.test(block);
    const tr = await translateHtmlFragment(block, { isHeading, spellMeta: protectMeta });
    if (!keepsModelBlockTokens(block, tr.html)) { out.push(block); continue; }
    let html = polishFrenchBodyHtml(tr.html);
    html = await localizeSpellChipsInHtml(html, 2);
    out.push(html);
    if (tr.engine) engine = tr.engine;
  }
  await flushBatch();

  return {
    ok: true,
    text: localizeDecorTooltipLabels(protectedDecor.restore(protectedTweets.restore(out.join('\n')))),
    engine: `${engine}+naturalized`
  };
}

/**
 * Replace spell chip display names/icons with FR locale metadata.
 */
async function localizeSpellChipsInHtml(html, locale = 2) {
  const ids = [...String(html || '').matchAll(/data-spell-id="(\d+)"/g)].map((m) => m[1]);
  if (!ids.length) return html;
  const { resolveSpells, renderSpellChip } = require('./wow-news-spells');
  const meta = await resolveSpells(ids, locale);
  return String(html).replace(
    /<a class="news-spell"[^<>]*data-spell-id="(\d+)"[\s\S]*?<\/a>/gi,
    (full, id) => (meta[id] ? renderSpellChip(meta[id], { locale }) : full)
  );
}

function escapeHtmlBasic(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function extractHeadingsFromHtml(html) {
  const headings = [];
  // Prefer explicit ids; also accept h2/h3/news-subhead without id (assign stable fallback)
  const re = /<(h[23])(\b[^<>]*)>([\s\S]*?)<\/\1>/gi;
  let m;
  let auto = 0;
  while ((m = re.exec(html))) {
    const level = m[1].toLowerCase() === 'h2' ? 2 : 3;
    const attrs = m[2] || '';
    const text = String(m[3] || '').replace(/<[^<>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    if (!text || text.length > 120) continue;
    // Skip obvious non-section noise (full sentences as fake subheads)
    if (/[.!?]\s/.test(text) && text.length > 70) continue;
    let id = (attrs.match(/\bid=["']([^"']+)["']/i) || [])[1];
    if (!id) {
      auto += 1;
      id = `sec-auto-${auto}`;
    }
    headings.push({ id, level, text });
  }
  // Cap very noisy TOCs (RSS false-positive subheads)
  if (headings.length > 48) {
    return headings.filter((h) => h.level === 2).slice(0, 40);
  }
  return headings;
}

/**
 * Ensure every h2/h3 has an id (mutates HTML string) so TOC anchors work.
 */
function ensureHeadingIdsInHtml(html) {
  let auto = 0;
  return String(html || '').replace(/<(h[23])(\b[^<>]*)>/gi, (full, tag, attrs = '') => {
    if (/\bid\s*=/i.test(attrs)) return full;
    auto += 1;
    return `<${tag}${attrs} id="sec-auto-${auto}">`;
  });
}

/**
 * Second pass: re-LLM text nodes that still look mostly English
 * (common on achievement criteria / patch lists).
 */
async function polishEnglishLeftoversInHtml(html) {
  const parts = String(html || '').split(/(<[^<>]+>)/g);
  const out = [];
  let engine = null;
  let insideBluetweet = 0;
  let insideSkip = 0;
  let insideTable = 0;
  for (const part of parts) {
    if (part && part.startsWith('<')) {
      if (/^<(blockquote|a|p|div|span)\b/i.test(part) && /news-bluetweet/i.test(part)) {
        insideBluetweet += 1;
      }
      if (/^<\/(blockquote|a|p|div|span)>/i.test(part) && insideBluetweet > 0) {
        insideBluetweet -= 1;
      }
      if (isWowheadEntityAnchorOpen(part)) insideSkip += 1;
      if (/^<\/a>/i.test(part) && insideSkip > 0) insideSkip -= 1;
      if (/^<table\b/i.test(part)) insideTable += 1;
      if (/^<\/table>/i.test(part) && insideTable > 0) insideTable -= 1;
      out.push(part);
      continue;
    }
    if (insideBluetweet > 0 || insideSkip > 0 || insideTable > 0) {
      out.push(part);
      continue;
    }
    if (!part || !part.trim()) {
      out.push(part);
      continue;
    }
    const text = part.trim();
    // Skip short glue / pure proper nouns
    if (text.length < 28) {
      out.push(polishFrenchBodyText(part));
      continue;
    }
    const words = text.split(/\s+/).filter(Boolean);
    const enHits = words.filter((w) =>
      /^(the|and|of|to|for|with|from|in|on|a|an|is|are|was|were|will|have|has|been|this|that|their|by|as|or|at|into|defeat|complete|kill|boss(?:es)?|raid|heroic|mythic|normal|achievement|criteria|players?|damage|health|during|before|after|week|wing|finder|story|mode|unlock|schedule|details|where|level|difficulties|including|while|after|returning|following|within|higher|any|difficulty|slay|feed(?:ing)?|jump(?:ing)?|through|each|ring|afflicted|all|players?|uses?|restore|more|than|half|total|order|during|reward|companion|pet|experience|comfort|trapped|spirits|scattered)$/i.test(w)
    ).length;
    const hasFr = /[àâäéèêëïîôùûüç]/i.test(text) || /\b(le|la|les|des|une?|dans|pour|avec|après|avant|vaincre|difficulté|semaine)\b/i.test(text);
    const looksEnglish = enHits >= 3 || (enHits >= 2 && !hasFr && words.length >= 6);
    if (!looksEnglish) {
      out.push(polishFrenchBodyText(part));
      continue;
    }
    // Re-LLM this leftover
    // eslint-disable-next-line no-await-in-loop
    const llm = await translateWithLlm(
      `Traduis en français journalistique WoW (critères de hauts faits / notes de patch). `
      + `Garde les noms propres de boss/donjons/hauts faits en EN si besoin, mais le reste DOIT être en FR.\n\n${text}`,
      { isHtml: false, purpose: 'news-polish-en' }
    );
    if (llm.ok && llm.text) {
      engine = llm.engine;
      out.push(polishFrenchBodyText(llm.text));
    } else {
      out.push(polishFrenchBodyText(part));
    }
  }
  return { html: out.join(''), engine };
}

async function translateArticle(article) {
  const { scrubNewsChrome } = require('./wow-news-fetch');
  const { repairNestedAnchorHrefs } = require('./wow-news-markup');
  const titleEn = scrubNewsChrome(article.titleEn || '');
  const summaryEn = scrubNewsChrome(article.summaryEn || '');
  let bodyEn = scrubNewsChrome(article.bodyHtmlEn || '');
  bodyEn = repairNestedAnchorHrefs(bodyEn);

  // 2026-10-19 model cards: EN grids + patch-diff vendor list never go to the LLM
  // (token ⟦MCT_n⟧), FR version rebuilt from data after translation.
  let modelCards = null;
  let modelProt = null;
  try {
    modelCards = require('./wow-news-model-cards');
    modelProt = modelCards.protectModelBlocksIfAny(bodyEn, { chips: false, tag: 'MCT' });
  } catch {
    modelProt = null;
  }

  const title = await translatePlainText(titleEn, { isTitle: true });
  const summary = await translatePlainText(summaryEn);
  const body = await translateHtmlBody(modelProt && modelProt.blocks.length ? modelProt.html : bodyEn);

  const engines = [title.engine, summary.engine, body.engine].filter(Boolean);
  let engine = engines.find((e) => String(e).includes('xai'))
    || engines.find((e) => String(e).includes('openai'))
    || engines.find((e) => e && String(e).includes('gtx'))
    || engines.find((e) => e === 'mymemory')
    || engines[0]
    || 'glossary';

  let bodyHtmlFr = scrubNewsChrome(
    body.text || applyWowGlossaryToHtml((modelProt && modelProt.blocks.length ? modelProt.html : bodyEn) || '')
  );
  try {
    const { convertWowheadItemAnchorsToChips } = require('./wow-news-markup');
    bodyHtmlFr = await convertWowheadItemAnchorsToChips(bodyHtmlFr, 2);
  } catch {
    /* keep bare item links */
  }
  try {
    const { syncDecorChipsToLocale, syncMountChipsToLocale } = require('./wow-news-entities');
    bodyHtmlFr = await syncDecorChipsToLocale(bodyHtmlFr, 2);
    bodyHtmlFr = await syncMountChipsToLocale(bodyHtmlFr, 2);
  } catch {
    /* keep EN decor / mount labels */
  }
  // 2026-10-19: FR model blocks restored only now, so the anchor→chip converters
  // above never see the card name links.
  if (modelProt && modelProt.blocks.length) {
    try {
      const ent = require('./wow-news-entities');
      const restored = await modelCards.restoreModelBlocksFr(bodyHtmlFr, modelProt, {
        resolvers: { resolveItems: ent.resolveItems, resolveMounts: ent.resolveMounts, resolveNpcs: ent.resolveNpcs, resolveDecors: ent.resolveDecors },
        renderItemLink: ent.renderItemLink
      });
      bodyHtmlFr = restored.html;
    } catch {
      // EN blocks as fallback (QA parity still holds, names stay EN)
      bodyHtmlFr = modelProt.restore(bodyHtmlFr);
    }
  }
  // 2026-10-28 news-spec-class : spé partagée (Restauration/Protection/Sacré/Givre) → classe de la source EN (news 383617)
  try {
    const { reconcileSharedSpecClasses } = require('./wow-news-spec-class');
    bodyHtmlFr = reconcileSharedSpecClasses(bodyHtmlFr, bodyEn).html;
  } catch (e) {
    console.warn('[news-spec-class]', e && e.message); // HTML traduit conservé
  }
  bodyHtmlFr = polishFrenchBodyHtml(bodyHtmlFr);

  // Second pass on leftover English (achievements, mixed lists…)
  try {
    // 2026-10-19: model blocks (FR card names / vendor list) stay out of the EN-leftover LLM pass
    const leftProt = modelCards ? modelCards.protectModelBlocksIfAny(bodyHtmlFr, { chips: false, tag: 'MCL' }) : null;
    const protectedTweets = protectBluetweetBlocks(leftProt ? leftProt.html : bodyHtmlFr);
    const pass2 = await polishEnglishLeftoversInHtml(protectedTweets.html);
    const pass2Html = protectedTweets.restore(pass2.html);
    if (leftProt && leftProt.blocks.length && !keepsModelBlockTokens(leftProt.html, pass2Html, leftProt.tag || 'MCL')) {
      throw new Error('mcl_tokens_lost'); // keep first pass (review Bob #5)
    }
    bodyHtmlFr = polishFrenchBodyHtml(leftProt ? leftProt.restore(pass2Html) : pass2Html);
    if (pass2.engine) engine = pass2.engine;
  } catch {
    /* keep first pass */
  }
  try {
    const { hydrateBluetweetsInHtml } = require('./wow-news-markup');
    bodyHtmlFr = await hydrateBluetweetsInHtml(bodyHtmlFr);
  } catch {
    /* keep */
  }

  // 2026-10-29 news-summary: never publish stray Markdown (**, __gras__, `code`, # titre, - puce) absent from the EN source.
  const desMd = (out, src, field, o) => {
    const clean = stripStrayMarkdown(out, src, o);
    if (clean !== out) console.log(`    ↳ news-summary #${article.id} ${field}: Markdown retiré`);
    return clean;
  };
  bodyHtmlFr = desMd(bodyHtmlFr, bodyEn, 'bodyHtmlFr', { html: true });
  bodyHtmlFr = ensureHeadingIdsInHtml(bodyHtmlFr);

  const titleFr = desMd(polishFrenchTitle(scrubNewsChrome(title.text || titleEn)), titleEn, 'titleFr');
  const summaryFr = desMd(polishFrenchBodyText(scrubNewsChrome(summary.text || summaryEn)), summaryEn, 'summaryFr');

  let next = {
    ...article,
    titleEn,
    summaryEn,
    bodyHtmlEn: bodyEn || article.bodyHtmlEn,
    titleFr,
    summaryFr,
    bodyHtmlFr,
    headingsFr: extractHeadingsFromHtml(bodyHtmlFr).map((h) => ({
      ...h,
      text: polishFrenchTitle(h.text)
    })),
    headingsEn: article.headingsEn?.length
      ? article.headingsEn
      : extractHeadingsFromHtml(bodyEn || article.bodyHtmlEn || ''),
    translationStatus: 'done',
    translationEngine: engine,
    translatedAt: new Date().toISOString(),
    translationError: null
  };

  // Quality gate: auto-polish + structural checks (tables, chips, EN leftovers…)
  try {
    const { gateArticleForPublish } = require('./wow-news-qa');
    const gated = gateArticleForPublish(next);
    next = gated.article;
    if (!gated.report.ok) {
      // Still store FR (for debugging) but do not publish until fixed
      next.translationStatus = 'qa_fail';
      next.translationError = `QA: ${gated.report.errors.join('; ')}`.slice(0, 500);
    }
  } catch {
    /* non-fatal if QA module missing */
  }

  return next;
}

/**
 * Max automatic retries after a hard LLM/runtime error (not QA fail).
 * QA fails already spent a full pass — re-running does not fix gate issues.
 */
const MAX_TRANSLATE_ERROR_ATTEMPTS = 5;
/** Min wait between error retries (avoid cron thrash on outages). */
const ERROR_RETRY_COOLDOWN_MS = 2 * 60 * 60 * 1000; // 2h

function hasFrenchBody(article) {
  return Boolean(
    article
    && String(article.titleFr || '').trim()
    && String(article.bodyHtmlFr || '').trim()
  );
}

function nextTranslationAttemptCount(article) {
  return (Number(article?.translationAttemptCount) || 0) + 1;
}

/**
 * Whether this article should spend LLM/MT tokens on a full FR pass.
 *
 * Quality-preserving rules:
 * - First translate: pending / missing FR → yes
 * - done + FR → no (unless force)
 * - qa_fail + FR → NO automatic re-translate (was burning $1–2/day on patch notes).
 *   Gate failures need markup/QA fixes or an intentional --force-translate.
 *   EN source updates clear FR + set pending via merge/enrich → one new pass.
 * - error → limited retries with cooldown (transient API failures only)
 * - force → always
 */
function articleNeedsTranslation(article, { force = false } = {}) {
  if (!article) return false;
  if (force) return true;

  const status = String(article.translationStatus || 'pending');
  const hasFr = hasFrenchBody(article);

  // Full LLM pass already done (published or held for QA). Never auto-rebill.
  if (hasFr && (status === 'done' || status === 'qa_fail')) {
    return false;
  }

  // Hard errors: bounded retries only.
  if (status === 'error') {
    const attempts = Number(article.translationAttemptCount) || 0;
    if (attempts >= MAX_TRANSLATE_ERROR_ATTEMPTS) return false;
    const lastMs = Date.parse(
      article.translationAttemptAt || article.translatedAt || ''
    );
    if (Number.isFinite(lastMs) && Date.now() - lastMs < ERROR_RETRY_COOLDOWN_MS) {
      return false;
    }
    return true;
  }

  // pending / unknown: only if FR is missing (source change clears FR first).
  if (!hasFr) return true;

  // FR present but odd status — do not re-burn tokens.
  return false;
}

/**
 * Translate pending articles in store (mutates array order preserved via map).
 * @param {{ limit?: number, force?: boolean, onProgress?: Function, onArticleDone?: Function }} opts
 *   force=true re-translates already-done / qa_fail articles (pro re-pass).
 */
async function translatePendingArticles(articles, { limit = 8, force = false, ids = null, onProgress, onArticleDone } = {}) {
  let isEnrichedEnough = () => true;
  try {
    isEnrichedEnough = require('./wow-news-qa').isEnrichedEnough;
  } catch {
    isEnrichedEnough = (a) => a && a.markupSource === 'wowhead-page';
  }
  // Short articles first so the feed fills quickly; long guides last.
  // Never spend LLM tokens on RSS stubs — enrich must run first.
  const want = ids && ids.length ? new Set(ids.map(String)) : null;
  const pending = articles
    .filter((a) => {
      if (want && !want.has(String(a.id))) return false;
      if (!isEnrichedEnough(a)) return false;
      return articleNeedsTranslation(a, { force });
    })
    .sort((a, b) => (a.bodyHtmlEn || '').length - (b.bodyHtmlEn || '').length);
  const batch = pending.slice(0, Math.max(0, limit));
  let done = 0;
  let errors = 0;
  const byId = new Map(articles.map((a) => [String(a.id), a]));

  for (const article of batch) {
    const t0 = Date.now();
    const attemptCount = nextTranslationAttemptCount(article);
    const attemptAt = new Date().toISOString();
    try {
      if (onProgress) {
        onProgress({
          phase: 'translate',
          id: article.id,
          title: article.titleEn,
          chars: (article.bodyHtmlEn || '').length,
          attempt: attemptCount
        });
      }
      const translated = {
        ...await translateArticle(article),
        translationAttemptCount: attemptCount,
        translationAttemptAt: attemptAt
      };
      byId.set(String(article.id), translated);
      done += 1;
      if (onArticleDone) {
        // eslint-disable-next-line no-await-in-loop
        await onArticleDone({
          article: translated,
          articles: articles.map((a) => byId.get(String(a.id)) || a),
          ms: Date.now() - t0
        });
      }
    } catch (err) {
      errors += 1;
      const failed = {
        ...article,
        translationStatus: 'error',
        translationError: err.message || String(err),
        translationAttemptCount: attemptCount,
        translationAttemptAt: attemptAt
      };
      byId.set(String(article.id), failed);
      if (onArticleDone) {
        // eslint-disable-next-line no-await-in-loop
        await onArticleDone({
          article: failed,
          articles: articles.map((a) => byId.get(String(a.id)) || a),
          ms: Date.now() - t0,
          error: err
        });
      }
    }
  }

  try {
    require('./llm-usage').flushLlmUsageSync();
  } catch { /* ignore */ }

  const heldQaFail = (articles || []).filter(
    (a) => String(a.translationStatus || '') === 'qa_fail' && hasFrenchBody(a)
  ).length;

  return {
    articles: articles.map((a) => byId.get(String(a.id)) || a),
    translated: done,
    errors,
    remaining: Math.max(0, pending.length - done),
    heldQaFail
  };
}

module.exports = {
  translateArticle,
  translatePendingArticles,
  articleNeedsTranslation,
  hasFrenchBody,
  MAX_TRANSLATE_ERROR_ATTEMPTS,
  ERROR_RETRY_COOLDOWN_MS,
  translatePlainText,
  translateWithLlm,
  plainTranslationGuard,
  htmlTranslationGuard,
  stripStrayMarkdown,
  applyWowGlossary,
  applyWowGlossaryToHtml,
  polishFrenchTitle,
  polishFrenchBodyHtml,
  polishFrenchBodyText,
  polishFrenchTableChrome,
  capitalizeNewsLeadLetters,
  ensureHeadingIdsInHtml,
  extractHeadingsFromHtml,
  llmConfig
};
