'use strict';
/**
 * 2026-10-28 : garde « spé partagée → bonne classe ».
 * Restauration (Druide/Chaman), Protection (Paladin/Guerrier), Sacré (Paladin/Prêtre),
 * Givre (Mage/DK) : le LLM peut écrire « Chaman restauration » alors que l'EN dit
 * « Restoration Druid » (news 383617). On aligne la classe FR sur la paire EN
 * UNIQUEMENT quand l'EN ne cite qu'une seule classe pour cette spé ; sinon (doute) on ne touche pas.
 *
 * + translateSpecHeadings : titre / libellé de spé resté en anglais (« Fire » sous Mage, 383568 / 383617)
 * → nom FR officiel, UNIQUEMENT si (1) le nœud texte est exactement le nom EN d'une spé, (2) il est seul dans
 * un titre / gras / span de classe (balise ouvrante juste avant, fermante juste après), (3) la dernière
 * classe rencontrée (data-class ou titre de classe) possède cette spé. Sinon (doute) : rien.
 */

// spé FR → { en: regex source EN, classes: [slugs] }
const SHARED_SPECS = {
  restauration: { fr: 'restaurations?', en: 'restoration|resto', classes: ['druid', 'shaman'] },
  protection: { fr: 'protections?', en: 'protection|prot', classes: ['paladin', 'warrior'] },
  'sacré': { fr: 'sacr[ée]e?s?', en: 'holy', classes: ['paladin', 'priest'] },
  givre: { fr: 'givres?', en: 'frost', classes: ['mage', 'death-knight'] }
};

// slug → [regex FR (forme + pluriel), libellé singulier, libellé pluriel]
const CLASS_FR = {
  druid: ['[Dd]ruides?', 'Druide', 'Druides'],
  shaman: ['[Cc]hamans?', 'Chaman', 'Chamans'],
  paladin: ['[Pp]aladins?', 'Paladin', 'Paladins'],
  warrior: ['[Gg]uerriers?', 'Guerrier', 'Guerriers'],
  priest: ['[Pp]rêtres?', 'Prêtre', 'Prêtres'],
  mage: ['[Mm]ages?', 'Mage', 'Mages'],
  'death-knight': ['[Cc]hevaliers? de la mort|DKs?', 'Chevalier de la mort', 'Chevaliers de la mort']
};
const CLASS_EN = {
  druid: 'druids?', shaman: 'shamans?', paladin: 'paladins?', warrior: 'warriors?',
  priest: 'priests?', mage: 'mages?', 'death-knight': 'death\\s*knights?|dks?'
};

function stripTags(html) {
  return String(html || '').replace(/<[^<>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');
}

/** Classes citées en EN pour chaque spé partagée ({ restauration: Set(['druid']) , … }). */
function sourceSpecClasses(htmlEn) {
  const text = stripTags(htmlEn);
  const out = {};
  for (const [spec, meta] of Object.entries(SHARED_SPECS)) {
    out[spec] = new Set();
    for (const slug of meta.classes) {
      const c = CLASS_EN[slug];
      // même proposition (≤ 40 car. sans ponctuation forte) : « Restoration Druids and Shamans »,
      // « Shaman (Restoration) » comptent aussi → doute → rien (revue B1)
      const re = new RegExp(`\\b(?:(?:${meta.en})\\b[^.;:!?]{0,40}?\\b(?:${c})|(?:${c})\\b[^.;:!?]{0,40}?\\b(?:${meta.en}))\\b`, 'i');
      if (re.test(text)) out[spec].add(slug);
    }
  }
  return out;
}

/** Profondeur de lien après la balise `tag` (tout <a …> ouvre, </a> ferme). */
function linkDepth(tag, depth) {
  if (/^<a\b/i.test(tag)) return depth + 1;
  if (/^<\/a\s*>/i.test(tag) && depth > 0) return depth - 1;
  return depth;
}

function isPlural(word) {
  return /s$/i.test(word.split(/\s+/)[0]);
}

/**
 * Corrige dans le HTML FR les paires « Classe spé » / « spé Classe » dont la classe
 * contredit la source EN. Retourne { html, fixes: [{ from, to }] }.
 */
function reconcileSharedSpecClasses(htmlFr, htmlEn) {
  const fr = String(htmlFr || '');
  if (!fr || !htmlEn) return { html: fr, fixes: [] };
  const src = sourceSpecClasses(htmlEn);
  const fixes = [];
  let inLink = 0;
  const html = fr.split(/(<[^<>]+>)/g).map((part) => {
    if (part.startsWith('<')) {
      inLink = linkDepth(part, inLink); // jamais dans un lien, quel qu'il soit (chips, Wowhead nu, model cards…)
      return part;
    }
    if (inLink || !part.trim()) return part;
    let t = part;
    for (const [spec, meta] of Object.entries(SHARED_SPECS)) {
      const enSet = src[spec];
      if (enSet.size !== 1) continue; // 0 = pas de preuve, 2 = doute → on ne touche pas
      const target = [...enSet][0];
      for (const wrong of meta.classes) {
        if (wrong === target) continue;
        const [cre] = CLASS_FR[wrong];
        const re = new RegExp(
          `(?<![\\p{L}])(?:(${cre})(\\s+)(${meta.fr})|(${meta.fr})(\\s+)(${cre}))(?![\\p{L}])`,
          'giu'
        );
        t = t.replace(re, (full, c1, s1, sp1, sp2, s2, c2) => {
          const cls = c1 || c2;
          const [, sing, plur] = CLASS_FR[target];
          let label = isPlural(cls) ? plur : sing; // « DKs » = pluriel, « DK » = singulier
          if (/^[a-zà-ÿ]/.test(cls)) label = label.charAt(0).toLowerCase() + label.slice(1);
          const fixed = c1 ? `${label}${s1}${sp1}` : `${sp2}${s2}${label}`;
          fixes.push({ from: full, to: fixed });
          return fixed;
        });
      }
    }
    return t;
  }).join('');
  return { html, fixes };
}

// ---------------------------------------------------------------------------------------------
// Titres de spé restés en anglais → FR (affichage)
// ---------------------------------------------------------------------------------------------
let CLASSES = null;
function classTable() {
  if (CLASSES) return CLASSES;
  const base = require('./class-spec-fr').CLASSES;
  const out = {};
  for (const [slug, c] of Object.entries(base)) {
    const specs = {};
    for (const [key, [fr, en]] of Object.entries(c.specs)) {
      // « Outlaw » reste « Outlaw » dans les news (terme courant FR, cf. SPEC_LABELS de wow-news-enhance)
      specs[en.toLowerCase()] = key === 'outlaw' ? 'Outlaw' : fr;
    }
    out[slug] = { names: [c.fr.toLowerCase(), c.en.toLowerCase()], specs };
  }
  CLASSES = out;
  return out;
}

const norm = (s) => String(s || '').replace(/&nbsp;|\u00a0/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
const HEADING_OPEN = /^<(h[2-6]|strong|b)\b[^>]*>$/i;
const CLASS_SPAN_OPEN = /^<span\b[^>]*\bclass="[^"]*\bnews-class\b[^"]*"[^>]*>$/i;

/** Classe nommée par un nœud texte (titre « Mage », « MAGE », « Chevalier de la mort »), sinon null. */
function classOfText(text) {
  const t = norm(text).replace(/\s*:$/, '');
  if (!t) return null;
  for (const [slug, c] of Object.entries(classTable())) if (c.names.includes(t)) return slug;
  return null;
}

/**
 * Traduit les titres de spé restés en anglais sous leur classe. Retourne { html, fixes: [{ from, to, cls }] }.
 * Même chaîne renvoyée quand rien ne correspond.
 */
function translateSpecHeadings(html) {
  const src = String(html || '');
  if (!src) return { html: src, fixes: [] };
  const table = classTable();
  const parts = src.split(/(<[^<>]+>)/g);
  const fixes = [];
  let cls = null;
  let inLink = 0;
  const prevTag = (i) => { for (let j = i - 1; j >= 0; j--) { if (parts[j].startsWith('<')) return parts[j]; if (parts[j].trim()) return null; } return null; };
  const nextTag = (i) => { for (let j = i + 1; j < parts.length; j++) { if (parts[j].startsWith('<')) return parts[j]; if (parts[j].trim()) return null; } return null; };
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (p.startsWith('<')) {
      inLink = linkDepth(p, inLink);
      if (/^<h2\b/i.test(p)) cls = null; // nouvelle section : plus de classe en cours
      const m = p.match(/\bdata-class="([a-z-]+)"/i);
      if (m && table[m[1]]) cls = m[1];
      continue;
    }
    if (!p.trim() || inLink) continue; // jamais dans un lien
    const named = classOfText(p);
    if (named) { cls = named; continue; }
    if (!cls) continue;
    const t = norm(p).replace(/\s*:$/, '');
    const fr = table[cls].specs[t];
    if (!fr || fr.toLowerCase() === t) continue; // pas une spé de cette classe, ou identique en FR
    const before = prevTag(i), after = nextTag(i);
    if (!before || !after || !/^<\//.test(after)) continue;
    if (!HEADING_OPEN.test(before) && !CLASS_SPAN_OPEN.test(before)) continue;
    const word = p.trim();
    const core = word.replace(/(?:\s|&nbsp;)*:$/i, '');
    const upper = core.length > 1 && core === core.toUpperCase() && core !== core.toLowerCase();
    // typographie FR : espace insécable avant « : » (« Feu&nbsp;: »)
    const colon = word.length > core.length ? '&nbsp;:' : '';
    const label = (upper ? fr.toUpperCase() : fr) + colon;
    parts[i] = p.replace(word, label);
    fixes.push({ from: word, to: label, cls });
  }
  return fixes.length ? { html: parts.join(''), fixes } : { html: src, fixes };
}

module.exports = { reconcileSharedSpecClasses, sourceSpecClasses, translateSpecHeadings, SHARED_SPECS };
