const https = require('https');
const fs = require('fs');
const path = require('path');

const { getRioAccessKey } = require('../lib/load-api-secrets');
const API_KEY = getRioAccessKey();
const { SEASON } = require("../config/seasons");

// Liste officielle des serveurs FR (Retail EU)
const FRENCH_REALMS = new Set([
  "hyjal","archimonde","ysondre","dalaran","elune","cho-gall","khaz-modan","rashgarroth",
  "sargeras","naxxramas","nerzhul","varimathras","suramar","sinstralis","marecage-de-zangar",
  "medivh","kaelthas","garona","eldrethalas","chants-éternels","arakarahm","arathi",
  "drekthar","eitrigg","illidan","krasus","temple-noir","throkferoth","uldaman","voljin"
]);

// Joueurs français connus sur serveurs anglais / non-FR (ex: Yursh-Sylvanas)
const MANUAL_FRENCH_PLAYERS = new Set([
  "yursh-sylvanas",
  "razhäg-draenor"
  // Ajoute d'autres ici au format "nom-realmslug" en minuscules, ex: "autre-joueur-archimonde"
]);

function normalizeRealm(realm) {
  return realm.toLowerCase().replace(/[^a-z0-9]/g, '');
}

async function fetchJson(url) {
  return new Promise((resolve) => {
    https.get(url, (res) => {
      let data = '';
      res.setEncoding('utf8'); // utf8 decoder: multi-byte char split across chunks must not become U+FFFD (2026-10-24)
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try { resolve(JSON.parse(data)); }
        catch (e) { resolve(null); }
      });
    }).on('error', () => resolve(null));
  });
}

async function updateLeaderboard() {
  console.log("🔄 Mise à jour leaderboard Monk Mistweaver FR (incluant joueurs FR sur serveurs EN)...");

  const currentFile = path.join(__dirname, '../mistweaver-leaderboard.json');

  const uniqueHealers = new Map();

  // Scanner un grand nombre de pages pour attraper les tops (4200+ score = très haut, ils apparaissent tôt)
  // Increased thanks to registered higher-limit key
  const MAX_PAGES = 800;

  for (let page = 1; page <= MAX_PAGES; page++) {
    const url = `https://raider.io/api/v1/mythic-plus/runs?region=eu&season=${SEASON}&page=${page}&access_key=${API_KEY}`;
    const data = await fetchJson(url);
    if (!data?.rankings) {
      if (page > 5) break; // stop si plus de données
      continue;
    }

    for (const ranked of data.rankings) {
      const run = ranked.run;
      // Filtre Mistweaver : role healer + class Monk (la spec heal Monk = Mistweaver)
      const mistweaver = run.roster?.find(m =>
        m.role === "healer" &&
        m.character?.class?.name === "Monk"
      );
      if (!mistweaver) continue;

      const char = mistweaver.character;
      const realmSlug = char.realm.slug.toLowerCase();
      const playerKey = `${char.name.toLowerCase()}-${realmSlug}`;

      const isFrench = FRENCH_REALMS.has(realmSlug) || MANUAL_FRENCH_PLAYERS.has(playerKey);
      if (!isFrench) continue;

      // Clé unique robuste (char.id est stable)
      const uniqueKey = char.id ? `id-${char.id}` : `${char.name.toLowerCase()}-${normalizeRealm(char.realm.name)}`;
      if (uniqueHealers.has(uniqueKey)) continue;

      // Enrichir avec le vrai score global + rangs via /characters/profile
      const profileUrl = `https://raider.io/api/v1/characters/profile?region=eu&realm=${realmSlug}&name=${encodeURIComponent(char.name)}&fields=mythic_plus_scores_by_season:current,mythic_plus_ranks&access_key=${API_KEY}`;
      const profile = await fetchJson(profileUrl);

      let score = 0;
      let euRank = 9999;

      if (profile?.mythic_plus_scores_by_season?.[0]) {
        const s = profile.mythic_plus_scores_by_season[0];
        // Pour un healer on prend le healer score si dispo, sinon all
        score = (s.scores && (s.scores.healer || s.scores.all)) || s.score || 0;
      }

      // Rang EU healer (class_healer de préférence pour le classement spé)
      if (profile?.mythic_plus_ranks?.class_healer?.region) {
        euRank = profile.mythic_plus_ranks.class_healer.region;
      } else if (profile?.mythic_plus_ranks?.healer?.region) {
        euRank = profile.mythic_plus_ranks.healer.region;
      }

      uniqueHealers.set(uniqueKey, {
        rank: 0,
        name: char.name,
        realm: char.realm.name,
        score: score,
        euRank: euRank,
        profile_url: `https://raider.io/characters/eu/${realmSlug}/${encodeURIComponent(char.name)}?season=${SEASON}`,
        spec: "Mistweaver"
      });
    }

    // Petit délai pour éviter de surcharger l'API
    await new Promise(r => setTimeout(r, 120));
  }

  // === FORCE INCLUDE des joueurs FR sur serveurs non-FR (Yursh etc.) ===
  // On les ajoute seulement s'ils ne sont pas déjà présents via les runs (via id ou nom-realm)
  for (const manualKey of MANUAL_FRENCH_PLAYERS) {
    const [nameLower, realmSlug] = manualKey.split('-');
    if (!nameLower || !realmSlug) continue;

    // Vérifie si déjà présent (par nom+royaume normalisé)
    const alreadyPresent = Array.from(uniqueHealers.values()).some(p =>
      p.name.toLowerCase() === nameLower && normalizeRealm(p.realm) === realmSlug
    );
    if (alreadyPresent) continue;

    const profileUrl = `https://raider.io/api/v1/characters/profile?region=eu&realm=${realmSlug}&name=${encodeURIComponent(nameLower)}&fields=mythic_plus_scores_by_season:current,mythic_plus_ranks&access_key=${API_KEY}`;
    const profile = await fetchJson(profileUrl);
    if (!profile) {
      console.log(`⚠️ Impossible de charger le profil manuel: ${manualKey}`);
      continue;
    }

    let score = 0;
    let euRank = 9999;

    if (profile.mythic_plus_scores_by_season?.[0]) {
      const s = profile.mythic_plus_scores_by_season[0];
      score = (s.scores && (s.scores.healer || s.scores.all)) || s.score || 0;
    }

    if (profile.mythic_plus_ranks?.class_healer?.region) {
      euRank = profile.mythic_plus_ranks.class_healer.region;
    } else if (profile.mythic_plus_ranks?.healer?.region) {
      euRank = profile.mythic_plus_ranks.healer.region;
    }

    const displayRealm = profile.realm || realmSlug;
    // Utilise une clé "manual-" pour ne pas écraser un id existant
    const manualUniqueKey = `manual-${manualKey}`;
    uniqueHealers.set(manualUniqueKey, {
      rank: 0,
      name: profile.name || nameLower,
      realm: displayRealm,
      score: score,
      euRank: euRank,
      profile_url: `https://raider.io/characters/eu/${realmSlug}/${encodeURIComponent(profile.name || nameLower)}?season=${SEASON}`,
      spec: "Mistweaver",
      note: "FR (serveur EN)"
    });

    console.log(`✅ Ajouté manuellement (FR sur serveur anglais): ${profile.name} - ${displayRealm} (score ${score})`);
  }

  console.log(`🔍 Total Monk Mistweaver FR (ou FR exception) uniques trouvés : ${uniqueHealers.size}`);

  // Tri + dédoublonnage final par nom + royaume (sécurité)
  const seenFinal = new Set();
  const sortedUnique = Array.from(uniqueHealers.values())
    .sort((a, b) => b.score - a.score)
    .filter(p => {
      const k = `${p.name.toLowerCase()}-${normalizeRealm(p.realm)}`;
      if (seenFinal.has(k)) return false;
      seenFinal.add(k);
      return true;
    });

  const leaderboard = sortedUnique.slice(0, 50).map((entry, i) => ({
    ...entry,
    rank: i + 1
  }));

  fs.writeFileSync(currentFile, JSON.stringify(leaderboard, null, 2));

  console.log(`✅ Mistweaver leaderboard mis à jour : ${leaderboard.length} joueurs (top 50 max)`);
  if (leaderboard.length > 0) {
    console.log(`   #1: ${leaderboard[0].name}-${leaderboard[0].realm} (${leaderboard[0].score})`);
  }
}

updateLeaderboard().catch(err => {
  console.error("Erreur:", err);
  process.exit(1);
});
