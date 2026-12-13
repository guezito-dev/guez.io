# Clés récentes des Amis (guez.io)

Page listant les dernières clés Mythic+ **timed** (+1 ou plus) par les potes trackés.

## Fichiers

- `backend/update-recent-keys.js` — Script Node (fetch Raider.io)
- `recent-keys.json` — Données générées (consommées par `cles/index.html`)
- Accès via `/cles` (ou `/cles.html` en fallback) — page standalone (même thème que l'index)

## Joueurs trackés (modifiables)

Édite le tableau `TRACKED_FRIENDS` dans le script backend :

```js
const TRACKED_FRIENDS = [
  { name: "Séquøiâ", realm: "hyjal" },
  { name: "Guezio", realm: "voljin" },
  { name: "Euregöttin", realm: "alexstrasza" },
  { name: "Bingchillíng", realm: "alexstrasza" },
  { name: "Akyria", realm: "hyjal" },
  { name: "Epiroul", realm: "hyjal" },
  { name: "Biløute", realm: "hyjal" },
  // ajoute d'autres ici
];
```

Le nom doit être **exactement** celui retourné par Raider.io (accents inclus).

## Lancer manuellement

```bash
cd backend
node update-recent-keys.js
```

## Cron

Le cron tourne **toutes les 5 min** (`*/5`) sur le serveur :

```cron
*/5 * * * * (cd "$GUEZ_APP_ROOT/backend" && /usr/bin/node update-recent-keys.js && cp "$GUEZ_APP_ROOT/recent-keys.json" "$GUEZ_WEB_ROOT/") >> "$GUEZ_LOG_DIR/recent-keys-update.log" 2>&1
```

Comportement du script (mode `--auto` par défaut) :
- **Public `/cles`** : chaque tick (5 min)
- **User `guezio`** : chaque tick (5 min)
- **Autres users watchlist** : uniquement aux minutes `:00` / `:15` / `:30` / `:45` Paris (15 min)

Flags utiles : `--full`, `--fast-only`, `--users=name`, `--skip-public`, `--only-public` (voir `node update-recent-keys.js --help`).

## Liens WCL

Chaque run affiche une icône Warcraft Logs qui pointe vers :
`https://www.warcraftlogs.com/character/eu/<realm>/<name>?zone=47&metric=dps&bybracket=1`

(Zone 47 + focus DPS par bracket). Si un log a été uploadé pour la run, il sera visible dans les parses récents du perso. L’icône Raider.io (même asset que sur l’index guez.io) mène à la page complète du run (groupe + temps + logs attachés si présents).

## Confidentialité

La page **n’est plus liée publiquement** depuis l’index guez.io (plus de badge "Clés Amis" dans le header).  
Seules les personnes qui connaissent l’URL directe (`/cles`) y ont accès. C’est maintenant "privé par non-découverte". Si tu veux une vraie protection (basic auth .htpasswd), dis-le moi.

## Intégration

- Aucun lien public dans l’index (page privée, accessible uniquement en allant directement sur `/cles`)
- Page accessible directement : `https://guez.io/cles` (dossier avec index.html) ou `/cles.html`
- Thème identique (zinc + emerald accents, Tailwind + Font Awesome)

## Données exposées (extrait)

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

`num_keystone_upgrades >= 1` = la clé a été timed.
