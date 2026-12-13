#!/usr/bin/env node
/**
 * Verifies en/fr i18n dictionaries stay in sync.
 * Run: node scripts/check-i18n.js
 */
const fs = require('fs');
const path = require('path');

const I18N_PATH = path.join(__dirname, '../assets/i18n.js');
const src = fs.readFileSync(I18N_PATH, 'utf8');

function extractDictKeys(lang) {
  const marker = `${lang}: {`;
  const start = src.indexOf(marker);
  if (start < 0) throw new Error(`Missing ${lang} dictionary in i18n.js`);

  let i = start + marker.length;
  let depth = 1;
  const keys = [];

  while (i < src.length && depth > 0) {
    const ch = src[i];
    if (ch === '{') depth += 1;
    else if (ch === '}') depth -= 1;
    else if (depth === 1) {
      const rest = src.slice(i);
      const keyMatch = rest.match(/^\s*'([^']+)':/);
      if (keyMatch) {
        keys.push(keyMatch[1]);
        i += keyMatch[0].length;
        continue;
      }
    }
    i += 1;
  }

  return keys;
}

const enKeys = extractDictKeys('en');
const frKeys = extractDictKeys('fr');
const enSet = new Set(enKeys);
const frSet = new Set(frKeys);

const missingInFr = enKeys.filter((k) => !frSet.has(k));
const missingInEn = frKeys.filter((k) => !enSet.has(k));
const dupEn = enKeys.filter((k, idx) => enKeys.indexOf(k) !== idx);
const dupFr = frKeys.filter((k, idx) => frKeys.indexOf(k) !== idx);

let failed = false;

if (dupEn.length) {
  failed = true;
  console.error('Duplicate keys in en:', [...new Set(dupEn)]);
}
if (dupFr.length) {
  failed = true;
  console.error('Duplicate keys in fr:', [...new Set(dupFr)]);
}
if (missingInFr.length) {
  failed = true;
  console.error(`Missing in fr (${missingInFr.length}):`, missingInFr);
}
if (missingInEn.length) {
  failed = true;
  console.error(`Missing in en (${missingInEn.length}):`, missingInEn);
}

if (failed) {
  process.exit(1);
}

console.log(`i18n OK: ${enKeys.length} en keys, ${frKeys.length} fr keys`);