# Monk Mistweaver FR Leaderboard

Leaderboard des meilleurs Monk Mistweaver français (serveurs FR + exceptions FR sur serveurs anglais).

## Fichiers

- `backend/update-mistweaver-leaderboard.js` — Script Node à exécuter régulièrement (cron)
- `mistweaver-leaderboard.json` — Données générées (à consommer par le frontend)

## Ajout de joueurs français sur serveurs non-FR

Édite le tableau `MANUAL_FRENCH_PLAYERS` dans le script :

```js
const MANUAL_FRENCH_PLAYERS = new Set([
  "yursh-sylvanas",
  // "autre-nom-royaume"
]);
```

Format : `nom-en-minuscules-royaume-slug` (ex: yursh-sylvanas).

Le script force leur inclusion même s'ils n'apparaissent pas dans les runs scannées ou s'ils sont sur serveur EN.

## Exécution

```bash
cd backend
node update-mistweaver-leaderboard.js
```

## Cron (toutes les heures)

```cron
0 * * * * cd "$GUEZ_APP_ROOT/backend" && /usr/bin/node update-mistweaver-leaderboard.js >> "$GUEZ_LOG_DIR/mistweaver-update.log" 2>&1
```

## Données exposées (exemple)

```json
{
  "rank": 3,
  "name": "Yursh",
  "realm": "Sylvanas",
  "score": 4210.2,
  "euRank": 18,
  "profile_url": "https://raider.io/characters/eu/sylvanas/Yursh?season=season-mn-1",
  "spec": "Mistweaver",
  "note": "FR (serveur EN)"
}
```

`note` n'est présent que pour les exceptions manuelles.

## Intégration frontend

Charge `mistweaver-leaderboard.json` et affiche un tableau classique (rank FR, nom, serveur, score, rang EU healer, lien profil).

Le script scanne les runs EU + enrichit chaque perso via /characters/profile (scores + class_healer rank).
