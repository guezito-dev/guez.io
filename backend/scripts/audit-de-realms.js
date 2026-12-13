const https = require('https');

function getLocale(realm) {
  return new Promise((resolve) => {
    https.get(`https://www.wowrealmpopulation.com/wow-eu-realm.php?realm=${encodeURIComponent(realm)}`, (res) => {
      let data = '';
      res.setEncoding('utf8'); // utf8 decoder: multi-byte char split across chunks must not become U+FFFD (2026-10-24)
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        const localeMatch = data.match(/European, [^,]+, ([^,]+),/);
        const titleMatch = data.match(/<h1[^>]*>\s*([^<]+?)\s*</);
        resolve({
          realm,
          title: titleMatch ? titleMatch[1].trim() : null,
          locale: localeMatch ? localeMatch[1].trim() : 'Unknown'
        });
      });
    }).on('error', () => resolve({ realm, title: null, locale: 'Error' }));
  });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const CANDIDATES = [
  'aegwynn', 'alleria', 'aman-thul', 'amanthul', 'ambossar', 'antonidas', 'anub-arak', 'anubarak',
  'area-52', 'azshara', 'baelgun', 'blackhand', 'blackmoore', 'blackrock', 'blutkessel',
  'das-konsortium', 'das-syndikat', 'der-abyssische-rat', 'destromath', 'dethecus',
  'die-aldor', 'die-arguswacht', 'die-todeskrallen', 'draenor', 'durotan', 'eredar',
  'forscherliga', 'frostwolf', 'garrosh', 'gilneas', 'gorgonnash', 'gul-dan', 'guldan',
  'kargath', 'kel-thuzad', 'kelthuzad', 'khaz-goroth', 'khazgoroth', 'kil-jaeden', 'kiljaeden',
  'kult-der-verdammten', 'malganis', 'malfurion', 'malorne', 'malygos', 'nathrezim',
  'norgannon', 'nozdormu', 'perenolde', 'proudmoore', 'rexxar', 'shattrath', 'thrall',
  'tichondrius', 'tirion', 'un-goro', 'ungoro', 'vek-lor', 'veklor', 'wildhammer', 'ysera', 'zuluhed'
];

(async () => {
  const seen = new Set();
  const results = [];
  for (const realm of CANDIDATES) {
    if (seen.has(realm)) continue;
    seen.add(realm);
    results.push(await getLocale(realm));
    await sleep(100);
  }

  const german = results.filter((r) => r.locale === 'German');
  const english = results.filter((r) => r.locale === 'English');
  const unknown = results.filter((r) => !['German', 'English'].includes(r.locale));

  const slugByTitle = new Map();
  for (const row of german) {
    const key = row.title ? row.title.toLowerCase() : row.realm;
    if (!slugByTitle.has(key) || row.realm.includes('-')) {
      slugByTitle.set(key, row.realm);
    }
  }

  const germanSlugs = [...new Set(german.map((r) => r.realm))].sort();
  console.log('GERMAN_SLUGS', JSON.stringify(germanSlugs, null, 2));
  console.log('ENGLISH_WRONG', JSON.stringify(english, null, 2));
  console.log('UNKNOWN', JSON.stringify(unknown, null, 2));
})();