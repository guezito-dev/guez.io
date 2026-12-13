# Roadmap guez.io

Internal document (`/roadmap`, guezio only). Last updated: July 2026.

---

## Phase 4 — Messaging (continued)

- Page **inbox** `/messages` (list of threads)
- ~~User blocking~~ ✓ (modal `/availability` + Security tab)
- User reporting
- Admin moderation (message deletion, thread suspension)
- (Optional) Real-time WebSocket if the volume justifies it

### End criteria

- [ ] Dedicated Inbox with read marking
- [x] Functional user blocking
- [ ] Minimum admin view to moderate

---

## Phase 5 — SSO Battle.net

**Objective:** login and account creation via Battle.net (first login).

- « Continuer avec Battle.net » button on `/login` and `/register`
- First Bnet login → auto guez.io account (username derived from BattleTag)
- Existing account already linked → direct connection
- Merge accounts/email recovery (continued)

**Test:** `BNET_LOGIN_ENABLED=1` on `test.guez.io` only for now.

### End criteria

- [ ] SSO login + auto signup validated on test
- [ ] Prod deployment after validation
- [ ] Merge flow if Bnet already linked to another account

---

## Season transition Midnight (S1 → S2)

**Objective:** archive **`season-mn-1`** and switch to **season 2** (target **EU 2026-08-19 ~04:00 UTC** according to RIO).

### Archiving season 1

| Task | Detail |
|-------|--------|
| JSON Snapshot | `leaderboard-*.json`, `full-leaderboard-*.json`, `regions/fr/*` → `seasons/season-mn-1/` |
| Historical pages | Read-only S1 rankings (`/s1`) |
| Tools | Archive mode for watchlist / player under `/s1` |

### Season 2 preparation (pre-loaded, **not yet active**)

| Task | Detail | State |
|-------|--------|------|
| Multi-season setup | `config/seasons.js` — `ACTIVE=S1`, S2 `dataReady:false` | ✓ |
| Raider.io | Slug `season-mn-2`, blizz id 18, start dates, pool 8 dungeons + CDN icons | ✓ (2026-08-08) |
| WCL | Retail zone **55**, PTR **56**; encounter IDs S2 in rankings + match zones | ✓ |
| Dungeons / RESI / LFG pool | `lib/dungeon-display.js` S2 meta (abbr RIO, timers, WCL ids) | ✓ |
| Snapshot S1 | `node backend/snapshot-season.js` → `seasons/season-mn-1/` | ✓ (2026-08-13, to be restarted on D-Day) |
| Preview guezio | `/s2` prod, guezio account only. Public = 404 | ✓ |
| Specs S2 | 11 meta specs, Maxroll icons | ✓ |
| Cutover | Flip `ACTIVE_SEASON_ID` + `dataReady` + freeze S1 + restart | ⏳ Wednesday August 19 06:00 Paris |
| Updaters live S2 | `node update-leaderboard.js --season=season-mn-2` then flip ACTIVE | ⏳ |
| Tests | Preview `/s2` on prod (guezio) | ✓ ready |

### End criteria

- [x] S2 metadata (RIO + WCL) in place without breaking S1
- [ ] S1 snapshots frozen at cutover and viewable
- [ ] Operational S2 switchover
- [ ] Documented cutover procedure (`AGENTS.md`)

---

## Next priorities

1. **Midnight Season** — S1 archiving + S2 preparation (August 2026)
2. **Phase 5** — SSO Battle.net (test → prod)
3. **Phase 4** — inbox messaging + moderation

---

## Out of scope (for now)

- Live M+ key verification (proof of run)
- Complete replacement of auth email/password
- Discord / Twitch integration for groups

---

## References

- [Blizzard Dev Portal](https://community.developer.battle.net)
- [Raider.io — Link Battle.net](https://support.raider.io/kb/battle-dot-net/how-do-i-link-my-battle-dot-net-account)