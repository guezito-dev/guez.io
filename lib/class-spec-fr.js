/**
 * 2026-10-09 : libellé « Classe Spé » d'une entrée de leaderboard, en français (« Chaman Restauration »,
 * « Paladin Sacré », « Chevalier de la mort Givre ») ou en anglais (« Restoration Shaman »).
 * Source : `spec_icon` (…/class-icons/<classe>-<spé>-class-icon…), sinon `spec_name` + `boardId`.
 * Noms officiels du client WoW FR.
 */
const CLASSES = {
  'death-knight': { fr: 'Chevalier de la mort', en: 'Death Knight', color: '#C41E3A', specs: { blood: ['Sang', 'Blood'], frost: ['Givre', 'Frost'], unholy: ['Impie', 'Unholy'] } },
  'demon-hunter': { fr: 'Chasseur de démons', en: 'Demon Hunter', color: '#A330C9', specs: { havoc: ['Dévastation', 'Havoc'], vengeance: ['Vengeance', 'Vengeance'], devourer: ['Dévoreur', 'Devourer'] } },
  druid: { fr: 'Druide', en: 'Druid', color: '#FF7C0A', specs: { balance: ['Équilibre', 'Balance'], feral: ['Farouche', 'Feral'], guardian: ['Gardien', 'Guardian'], restoration: ['Restauration', 'Restoration'] } },
  evoker: { fr: 'Évocateur', en: 'Evoker', color: '#33937F', specs: { devastation: ['Dévastation', 'Devastation'], preservation: ['Préservation', 'Preservation'], augmentation: ['Augmentation', 'Augmentation'] } },
  hunter: { fr: 'Chasseur', en: 'Hunter', color: '#AAD372', specs: { 'beast-mastery': ['Maîtrise des bêtes', 'Beast Mastery'], marksmanship: ['Précision', 'Marksmanship'], survival: ['Survie', 'Survival'] } },
  mage: { fr: 'Mage', en: 'Mage', color: '#3FC7EB', specs: { arcane: ['Arcanes', 'Arcane'], fire: ['Feu', 'Fire'], frost: ['Givre', 'Frost'] } },
  monk: { fr: 'Moine', en: 'Monk', color: '#00FF98', specs: { brewmaster: ['Maître brasseur', 'Brewmaster'], mistweaver: ['Tisse-brume', 'Mistweaver'], windwalker: ['Marche-vent', 'Windwalker'] } },
  paladin: { fr: 'Paladin', en: 'Paladin', color: '#F48CBA', specs: { holy: ['Sacré', 'Holy'], protection: ['Protection', 'Protection'], retribution: ['Vindicte', 'Retribution'] } },
  priest: { fr: 'Prêtre', en: 'Priest', color: '#FFFFFF', specs: { discipline: ['Discipline', 'Discipline'], holy: ['Sacré', 'Holy'], shadow: ['Ombre', 'Shadow'] } },
  rogue: { fr: 'Voleur', en: 'Rogue', color: '#FFF468', specs: { assassination: ['Assassinat', 'Assassination'], outlaw: ['Hors-la-loi', 'Outlaw'], subtlety: ['Finesse', 'Subtlety'] } },
  shaman: { fr: 'Chaman', en: 'Shaman', color: '#0070DD', specs: { elemental: ['Élémentaire', 'Elemental'], enhancement: ['Amélioration', 'Enhancement'], restoration: ['Restauration', 'Restoration'] } },
  warlock: { fr: 'Démoniste', en: 'Warlock', color: '#8788EE', specs: { affliction: ['Affliction', 'Affliction'], demonology: ['Démonologie', 'Demonology'], destruction: ['Destruction', 'Destruction'] } },
  warrior: { fr: 'Guerrier', en: 'Warrior', color: '#C69B6D', specs: { arms: ['Armes', 'Arms'], fury: ['Fureur', 'Fury'], protection: ['Protection', 'Protection'] } }
};
const BOARD_PREFIX = { dk: 'death-knight', dh: 'demon-hunter' };
const slugify = (s) => String(s || '').trim().toLowerCase().replace(/\s+/g, '-');

/** { classSlug, specSlug, color } ou null. */
function resolveClassSpec(entry) {
  const icon = String(entry?.spec_icon || '');
  const m = icon.match(/class-icons\/([a-z-]+)-class-icon/);
  if (m) {
    for (const cls of Object.keys(CLASSES)) {
      if (m[1].startsWith(cls + '-')) {
        const spec = m[1].slice(cls.length + 1);
        return { classSlug: cls, specSlug: CLASSES[cls].specs[spec] ? spec : null, color: CLASSES[cls].color };
      }
    }
  }
  const spec = slugify(entry?.spec_name);
  const prefix = String(entry?.boardId || '').split('-')[0];
  const fromBoard = BOARD_PREFIX[prefix] || prefix;
  if (CLASSES[fromBoard]) {
    return { classSlug: fromBoard, specSlug: CLASSES[fromBoard].specs[spec] ? spec : null, color: CLASSES[fromBoard].color };
  }
  const owners = Object.keys(CLASSES).filter((c) => CLASSES[c].specs[spec]);
  if (owners.length === 1) return { classSlug: owners[0], specSlug: spec, color: CLASSES[owners[0]].color };
  return null;
}

/** FR : « Classe Spé » (majuscule initiale) ; EN : « Spec Class ». Chaîne vide si inconnu. */
function classSpecLabel(entry, lang = 'fr') {
  const r = resolveClassSpec(entry);
  if (!r) return lang === 'en' ? String(entry?.spec_name || '') : '';
  const c = CLASSES[r.classSlug];
  const s = r.specSlug ? c.specs[r.specSlug] : null;
  if (lang === 'en') return s ? `${s[1]} ${c.en}` : c.en;
  const label = s ? `${c.fr} ${s[0]}` : c.fr;
  return label.charAt(0).toUpperCase() + label.slice(1);
}

module.exports = { CLASSES, resolveClassSpec, classSpecLabel };
