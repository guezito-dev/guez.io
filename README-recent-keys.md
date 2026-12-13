# Recent Friends keys (guez.io)

Page listing the latest Mythic+ keys **timed** (+1 or more) by tracked friends.

## Files

- `backend/update-recent-keys.js` — Script Node (fetch Raider.io)
- `recent-keys.json` — Data generated (consumed by `cles/index.html`)
- Access via `/cles` (or `/cles.html` in fallback) — standalone page (same theme as the index)

## Tracked players (editable)

Edit the `TRACKED_FRIENDS` table in the backend script:

```js
const TRACKED_FRIENDS = [
  { name: "Séquøiâ", realm: "hyjal" },
  { name: "Guezio", realm: "voljin" },
  { name: "Euregöttin", realm: "alexstrasza" },
  { name: "Bingchillíng", realm: "alexstrasza" },
  { name: "Akyria", realm: "hyjal" },
  { name: "Epiroul", realm: "hyjal" },
  { name: "Biløute", realm: "hyjal" },
  // add more here
];
```

The name must be **exactly** the one returned by Raider.io (including accents).

## Launch manually

```bash
cd backend
node update-recent-keys.js
```

## Cron

The cron runs **every 5 min** (`*/5`) on the server:

```cron
*/5 * * * * (cd "$GUEZ_APP_ROOT/backend" && /usr/bin/node update-recent-keys.js && cp "$GUEZ_APP_ROOT/recent-keys.json" "$GUEZ_WEB_ROOT/") >> "$GUEZ_LOG_DIR/recent-keys-update.log" 2>&1
```

Behavior of the script (default `--auto` mode):
- **Public `/cles`**: each tick (5 min)
- **User `guezio`**: each tick (5 min)
- **Other users watchlist**: only at minutes `:00` / `:15` / `:30` / `:45` Paris (15 min)

Useful flags: `--full`, `--fast-only`, `--users=name`, `--skip-public`, `--only-public` (see `node update-recent-keys.js --help`).

## WCL links

Each run displays a Warcraft Logs icon that points to:
`https://www.warcraftlogs.com/character/eu/<realm>/<name>?zone=47&metric=dps&bybracket=1`

(zone 47 + DPS focus per bracket). If a log has been uploaded for the run, it will be visible in the character's recent parses. The Raider.io icon (same asset as on the guez.io index) leads to the complete run page (group + time + attached logs if present).

## Privacy

The page **is no longer publicly linked** from the guez.io index (no more “Clés Amis” badge in the header).  
Only people who know the direct URL (`/cles`) have access to it. It is now "private by non-discovery". If you want real protection (basic auth .htpasswd), tell me.

## Integration

- No public link in the index (private page, accessible only by going directly to `/cles`)
- Directly accessible page: `https://guez.io/cles` (folder with index.html) or `/cles.html`
- Identical theme (zinc + emerald accents, Tailwind + Font Awesome)

## Exposed data (excerpt)

```json
{
  "player": { "name": "Epiroul", "realm": "Hyjal", "profile_url": "..." },
  "run": {
    "dungeon": "Maisara Caverns",
    "short_name": "MC",
    "mythic_level": 19,
    "num_keystone_upgrades": 1,
    "clear_time_ms": 1937525,
    "par_time_ms": 1980999,
    "score": 470.8,
    "icon_url": "...",
    "url": "https://raider.io/mythic-plus-runs/season-mn-1/33966055-...",
    "affixes": [ ... ],
    "completed_at": "2026-06-07T22:15:41.000Z"
  }
}
```

`num_keystone_upgrades >= 1` = the key has been timed.
