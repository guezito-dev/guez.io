# Exigences — panneau Timed Keys / WCL (vue preview `/player`)

**Lire ce fichier avant toute modification du log panel WCL.**  
Dernière mise à jour : 2026-10-09 (règle 1b « run WCL pas encore sur Raider.io » ; règle 3 et « Interdit » alignés sur la règle active : log de la run affichée, jamais mélangé). Avant : 2026-07-11.

> Ce document existe parce que les mêmes demandes ont été répétées plusieurs fois en session.
> Toute régression listée ci-dessous est un **bug**, pas un choix de design.

---

## Règle principale — une ligne par donjon = une run = un fight

Pour chaque **donjon** affiché dans « Timed keys » :

1. Pour chaque donjon, la ligne affichée est la **dernière run** au **plus haut niveau** de clé (best runs + recent runs Raider.io). Une +18 plus récente remplace une +18 plus ancienne même si le score Rio est un peu plus bas. Une +19 reste devant une +18 plus récente.
1b. **Run timée vue sur Warcraft Logs mais pas encore sur Raider.io** (depuis 2026-10-09, `lib/wcl-pending-runs.js`, appelé juste après `pickDisplayedTimedRuns`) : si le cache `encounterRankings` WCL **déjà présent** du joueur (lecture cache-only, **0 requête WCL** en plus) contient pour ce donjon un fight
   - timé de façon **certaine** : médaille WCL `bronze`/`silver`/`gold` (`none` = dépassé) **et** durée ≤ timer Raider.io du donjon (`par_time_ms` de la ligne) ; sans timer connu → ignoré ;
   - **absent de Raider.io** : aucune run Rio (best + recent, timée ou non) du même donjon au même niveau avec une durée à ±2,5 s ou une fin à ±15 min ;
   - de la saison active ;
   - de **niveau plus haut** que la ligne Rio, **ou même niveau et plus récent** ;
   
   alors ce fight **remplace** la ligne (le plus haut, puis le plus récent). Tout vient de **ce fight** : temps restant (timer Rio − durée WCL), date (début + durée), lien WCL, DPS (`amount`), Parse % (`todayPercent`), couleur ; Deaths / Def % calculés ensuite sur ce même fight. **Score Rio = aucun** (WCL ne donne pas le score Rio, on n’invente pas) ; le lien Rio de la ligne pointe vers le profil. Upgrades : seuils 0,8 / 0,6 du timer recoupés avec la médaille, la plus petite valeur gagne (non affiché dans le tableau). `keystone_run_id` = `wcl-<code>-<fight>`. Une run WCL dépassée ne remplace **jamais** une run timée. Quand Raider.io ingère la run (même durée), elle est exclue et la ligne redevient **naturellement** la run Rio (même fight), sans doublon. Le tableau « Recent timed keys » reste 100 % Raider.io. Le module ne fait que lire le cache : si le cache rankings n’a pas encore le fight (pas de visite connectée récente / prewarm), la ligne reste Rio.
1c. **Depuis 2026-10-25 (`lib/best-dps-timed-runs.js`, appelé après la règle 1b)** : à **même niveau timé**, la ligne est la run Raider.io (best + recent) qui a le **DPS WCL le plus élevé** (`amount` du cache encounterRankings, cache-only, apparié niveau + durée ±2,5 s). Toute la ligne vient de **cette** run (temps, date, score, lien, DPS, Parse %, morts, Def %) — on change la run choisie, on ne mélange jamais (règle 2 inchangée). Le niveau le plus haut reste prioritaire. Si le DPS de la ligne ou du candidat est inconnu (pas de cache / pas de log) → sélection 1/1b conservée. Cas d’origine : Guez-Vol’jin KR +21, 296 816 DPS (24/10 23:34Z) affiché au lieu de 304 980 DPS (24/10 19:36Z). **Depuis 2026-10-29** : (a) si le DPS de la ligne est inconnu (cas normal juste après une nouvelle run : son fight n’est pas encore dans le cache) et qu’un concurrent de même niveau existe, **une** lecture rankings normale est faite avant de choisir (cache frais < 30 min sinon WCL, timeout 5 s, budget 8 s par page), seulement pour un utilisateur métriques quand le quota n’est pas en pause (mêmes garde-fous que `/wcl-log-panel`) ; (b) Raider.io ne donnant que 10 runs récentes + 1 best par donjon, un fight WCL **timé de façon certaine** (médaille + durée ≤ timer, saison active) de même niveau, absent du pool Rio, au DPS strictement supérieur devient la ligne, construite comme une ligne 1b (tout vient de ce fight, score Rio vide). Cas : Guez-Vol’jin BV +22, 407 860 DPS (29/10 00:51Z) affiché au lieu de 437 021 DPS (25/10 22:09Z) ; AOF +22 440 704 (24/10) au lieu de 446 517 (22/10, sortie des runs récentes Rio).
2. Le log, le DPS et le Parse % viennent de **cette** run (celle de la ligne), pas d’un autre fight du même niveau — même si un autre fight du même donjon + niveau a un meilleur DPS.
3. Deaths et Def % doivent correspondre à **ce même log** (celui de la run affichée), pas à un autre run du même +N.

### Interdit explicitement

- **Ne jamais** remplacer le log de la run affichée par le « meilleur DPS » d’un **autre** fight du même donjon + niveau (ancienne règle « meilleur DPS », abandonnée le 2026-09-30).
- **Ne jamais** mélanger dans une ligne le temps / la date d’une run et le DPS, le Parse %, les Deaths ou le Def % d’un autre fight.
- **Ne jamais** afficher une run WCL non certaine comme timée (pas de médaille, pas de timer, ou durée > timer).

---

## Parse % (tooltip + couleur)

Depuis 2026-09-25, Warcraft Logs n’affiche plus le Key % sur le log. Le pourcentage affiché est le **Parse %** tel qu’imprimé sur la page du report WCL (damage-done) pour **ce fight** = percentile **au niveau de clé** (bracket), valeur **actuelle**, arrondie **à l’entier inférieur** (74,43 → 74).

**Attention : le nom du champ dépend du payload WCL** (vérifié 2026-09-30, Base-Vol'jin DON +19 `t46rgGTZvWAkq2hB#fight=11` → WCL 74) :

| Source | Champ à utiliser | Ne pas utiliser |
|---|---|---|
| `character.encounterRankings(byBracket: true)` | `todayPercent` (repli `rankPercent`) | `rankPercent` seul = historique (figé au moment du log) |
| `report.rankings(fightIDs)` | **`bracketPercent`** | `rankPercent` = tous niveaux de clé (≈ 99 partout) → **jamais** |

Code : `wclRankPercentFromEntry` / `wclFightParsePercentFromCharacter` (`lib/wcl-parse-color.js`). Un fight où tout le groupe est à 0/0 (rank = totalParses) = non classé → pas de parse (pas un 0).

1. Afficher un **pourcentage** au survol du DPS (tooltip « Parse % »).
2. Le **pourcentage et la couleur** doivent correspondre au **même fight** que le DPS affiché.
3. La ligne donjon est la **dernière run** au plus haut niveau de clé (best + recent Raider.io, ou run WCL pas encore sur Raider.io selon la règle 1b), pas une run plus ancienne au score Rio légèrement supérieur.
4. La **couleur du texte DPS** suit le parse WCL (couleur du percentile), comme sur warcraftlogs.com.
5. DPS affiché en **gras** (`.player-log-dps-metric`).

### Interdit

- DPS affiché **sans** couleur ni tooltip Parse % quand WCL a les données.
- Parse % ou couleur issus d’un fight différent de celui du DPS affiché.

---

## Deaths / Def %

1. Doivent se remplir en **quelques secondes** après chargement de la page — **jamais de spinner infini**.
2. Si WCL ne répond pas dans le délai (~15 s max côté client) : afficher `n/a`, pas un loader éternel.
3. Les insights sont récupérés pour l’URL WCL de la **run affichée** (après résolution de l’URL), **pas avant** un éventuel changement d’URL.

### Interdit

- Spinners Deaths / Def % qui tournent 30+ secondes.
- Laisser `wcl_insights_ready === false` en réponse API finale.

---

## Ordre d’affichage des donjons

1. Trier par **Remaining décroissant** — clés avec le **plus de temps restant** en premier (`par_time_ms - clear_time_ms`).
2. Les clés en overtime (remaining négatif) passent après celles avec du temps restant.

---

## Ce qu’il ne faut PAS afficher sur `/player` (preview)

- Pas de **Top 100 FR** dans les objectifs de saison (retiré volontairement).
- Pas de **Favorite on board** (retiré volontairement).

## Ce qu’il faut garder sur `/player`

- Objectifs **Top 1 % EU** et **Top 0,1 % EU** (barres season goals).

---

## Rate limit WCL (429)

- WCL renvoie souvent **429 Too many requests** si trop d’appels GraphQL en parallèle.
- **Ne jamais** lancer 8+ encounter rankings en même temps : `rankingsConcurrency: 2` max.
- En cas de 429 : backoff ~90 s, réutiliser le **cache disque** (`data/wcl_encounter_rankings_cache.json`) même périmé.
- SSR : si rate limit actif, **ne pas** appeler `enrichLogPanelRunUrls` ni `forceRefresh` sur les rankings.
- Afficher `n/a` plutôt qu’un spinner si les métriques ne sont pas disponibles.

## Quota horaire > 90 % (sauf guezio)

- Si `pointsSpentThisHour / limitPerHour >= 0.90`, **tous les comptes sauf guezio** : pas d’appels métriques WCL (`wcl-log-panel`, `wcl-metrics`, enrich live `wcl-runs`).
- UI Timed Keys : même traitement que visiteur non connecté (placeholders floutés + encadré). Texte : revenir plus tard, API saturée.
- guezio continue d’avoir le panneau + la barre de quota admin.

---

## Pipeline technique (ordre obligatoire)

1. Hydrater URLs / métriques cache (`hydrateLogPanelRuns`).
2. Enrichir URLs Rio si manquantes (`enrichLogPanelRunUrls`).
3. **`applyEncounterRankDpsForRunGroups`** — métriques rankings (DPS / Parse % / couleur) **seulement** si c’est le même fight que la run affichée ; sinon on garde le log de la run (« Keep this run's log »).
4. **`invalidateStaleRunInsights`** — invalider deaths/def si l’URL de la run a changé.
5. Hydrater insights cache pour le **nouveau** fight (`hydrateLogPanelInsights`).
6. Fetch insights WCL (deaths / def) en parallèle (`attachInsightsForRuns` / `processLogPanelRun`).
7. **`finalizeLogPanelRuns`** avec `abandonInsights: true` — timeout → `n/a`, jamais spinner infini.

### SSR `/player` (preview Guezio)

Le handler **doit** appeler `prepareLogPanelTimedRuns` **avant** `buildLogPanelInitialRows` et `renderPlayerTimedKeysPanel`.

`prepareLogPanelTimedRuns` lance un **fetch WCL complet côté serveur** (budget ~14 s, sous l’écran de chargement) pour que **la première visite** affiche DPS / Deaths / Def % sans refresh. Le client ne complète que si le SSR timeout.

---

## Fichiers concernés

| Fichier | Rôle |
|---------|------|
| `lib/wcl-encounter-rankings.js` | `bestBracketRank`, `applyEncounterRankDpsForRunGroups`, Key % / couleur |
| `lib/wcl-pending-runs.js` | Règle 1b : run WCL timée pas encore sur Raider.io (cache rankings seulement) |
| `lib/wcl-log-panel.js` | `prepareLogPanelTimedRuns`, pipeline API, tri |
| `lib/wcl-fight-insights.js` | Deaths / Def % |
| `server/player-routes.js` | SSR, client `bootLogPanel`, API `wcl-log-panel` |

---

## Tests de régression rapides

```bash
cd "$GUEZ_APP_ROOT" && node -e "
const { fetchCharacterProfile, enrichBestTimedRuns } = require('./lib/player-profile');
const { prepareLogPanelTimedRuns } = require('./lib/wcl-log-panel');
(async () => {
  const profile = await fetchCharacterProfile('Guezio', 'voljin');
  let timed = enrichBestTimedRuns(profile.mythic_plus_best_runs);
  const extra = require('./lib/player-profile').collectExtraTimedRuns?.(profile) || [];
  const player = { name: profile.name, realmSlug: 'voljin', className: profile.class };
  timed = await prepareLogPanelTimedRuns(player, timed, extra, profile.active_spec_name, { skipNegativeCache: true });
  for (const r of timed.slice(0, 5)) {
    console.log(r.dungeon || r.short_name, '+' + r.mythic_level, r.wcl_metric_label, r.wcl_metric_color, r.wcl_deaths);
  }
})();
"
sudo systemctl restart guez-auth
```

Cas manuels :
- (Cas Guezio WS / Seat +22 « meilleur DPS » : obsolètes depuis la règle 2 du 2026-09-30 — le DPS est celui du log de la run affichée.)
- **Guez-Vol'jin** DON +19 du 2026-10-09 (WCL `bvqmdFZjJVT87H6y#fight=22`, ~+6:07, ~325K, 92 %) : affiché via la règle 1b tant que Raider.io ne l’a pas ingérée, puis même fight côté Rio.
- Aucun spinner DPS / Deaths / Def % après ~15 s max.