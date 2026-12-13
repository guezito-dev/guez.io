# guez.io

WoW Mythic+ leaderboards and player tools (Monk Brewmaster, Mistweaver, etc.) for French realms.

## Stack

- **Frontend:** static HTML/JS (`index.html`, `tools/`, `leaderboard/`)
- **Backend:** Node.js + Express (`server/`)
- **Updaters:** `backend/update-leaderboard.js`, cron-driven JSON generation
- **Auth:** SQLite (`data/users.db`), bcrypt sessions

## Local setup

```bash
cd guez.io
npm install

# Secrets (required)
cp data/api-secrets.env.example data/api-secrets.env
cp data/cookie-secret.env.example data/cookie-secret.env
# Edit both files with real values, then:
chmod 600 data/api-secrets.env data/cookie-secret.env

# Optional: web push keys (or set VAPID_* in api-secrets.env)
cp data/vapid-keys.json.example data/vapid-keys.json

# Start auth/API server
npm start
# Default PORT=3457
```

## Regenerate leaderboards

```bash
cd backend
node update-leaderboard.js
```

Output JSON lands in project root and `regions/fr/`. Sync to your web root separately in production.

## What is not in this repo

- API keys, SMTP passwords, cookie secrets
- `users.db`, user avatars, per-user caches
- Generated leaderboard JSON and `backend/state/`

See `.gitignore` for the full list.