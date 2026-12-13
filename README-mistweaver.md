# Monk Mistweaver FR Leaderboard

Leaderboard of the best French Monk Mistweaver (FR servers + FR exceptions on English servers).

## Files

- `backend/update-mistweaver-leaderboard.js` — Node script to run regularly (cron)
- `mistweaver-leaderboard.json` — Generated data (to be consumed by the frontend)

## Adding French players on non-FR servers

Edit the `MANUAL_FRENCH_PLAYERS` table in the script:

```js
const MANUAL_FRENCH_PLAYERS = new Set([
  "yursh-sylvanas",
  // "autre-nom-royaume"
]);
```

Format: `nom-en-minuscules-royaume-slug` (e.g.: yursh-sylvanas).

The script forces their inclusion even if they do not appear in the scanned runs or if they are on an EN server.

## Execution

```bash
cd backend
node update-mistweaver-leaderboard.js
```

## Cron (hourly)

```cron
0 * * * * cd "$GUEZ_APP_ROOT/backend" && /usr/bin/node update-mistweaver-leaderboard.js >> "$GUEZ_LOG_DIR/mistweaver-update.log" 2>&1
```

## Data exposed (example)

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

`note` is only present for manual exceptions.

## Frontend integration

Loads `mistweaver-leaderboard.json` and displays a classic table (FR rank, name, server, score, EU healer rank, profile link).

The script scans the EU runs + enriches each character via /characters/profile (scores + class_healer rank).
