# Roadmap guez.io

Document interne (`/roadmap`, guezio uniquement). Dernière mise à jour : juillet 2026.

---

## Phase 4 — Messagerie (suite)

- Page **inbox** `/messages` (liste des fils)
- ~~Blocage utilisateur~~ ✓ (modal `/availability` + onglet Sécurité)
- Signalement utilisateur
- Modération admin (suppression message, suspension fil)
- (Optionnel) WebSocket temps réel si le volume le justifie

### Critère de fin

- [ ] Inbox dédiée avec marquage lu
- [x] Blocage utilisateur fonctionnel
- [ ] Vue admin minimale pour modérer

---

## Phase 5 — SSO Battle.net

**Objectif :** connexion et création de compte via Battle.net (première connexion).

- Bouton « Continuer avec Battle.net » sur `/login` et `/register`
- Premier login Bnet → compte guez.io auto (username dérivé du BattleTag)
- Compte existant déjà lié → connexion directe
- Merge comptes / email de récupération (suite)

**Test :** `BNET_LOGIN_ENABLED=1` sur `test.guez.io` uniquement pour l’instant.

### Critère de fin

- [ ] SSO login + signup auto validés sur test
- [ ] Déploiement prod après validation
- [ ] Parcours merge si Bnet déjà lié à un autre compte

---

## Transition de saison Midnight (S1 → S2)

**Objectif :** archiver **`season-mn-1`** et basculer vers **saison 2** (cible **EU 2026-08-19 ~04:00 UTC** d’après RIO).

### Archivage saison 1

| Tâche | Détail |
|-------|--------|
| Snapshot JSON | `leaderboard-*.json`, `full-leaderboard-*.json`, `regions/fr/*` → `seasons/season-mn-1/` |
| Pages historiques | Classements S1 en lecture seule (`/s1`) |
| Outils | Mode archive pour watchlist / player sous `/s1` |

### Préparation saison 2 (pré-chargée, **pas encore active**)

| Tâche | Détail | État |
|-------|--------|------|
| Config multi-saison | `config/seasons.js` — `ACTIVE=S1`, S2 `dataReady:false` | ✓ |
| Raider.io | Slug `season-mn-2`, blizz id 18, dates start, pool 8 donjons + icônes CDN | ✓ (2026-08-08) |
| WCL | Zone retail **55**, PTR **56** ; encounter IDs S2 dans rankings + match zones | ✓ |
| Donjons / RESI / LFG pool | `lib/dungeon-display.js` S2 meta (abbr RIO, timers, WCL ids) | ✓ |
| Snapshot S1 | `node backend/snapshot-season.js` → `seasons/season-mn-1/` | ✓ (2026-08-13, à relancer jour J) |
| Preview guezio | `/s2` prod, compte guezio only. Public = 404 | ✓ |
| Specs S2 | 11 specs meta, icônes Maxroll | ✓ |
| Cutover | Flip `ACTIVE_SEASON_ID` + `dataReady` + freeze S1 + restart | ⏳ mercredi 19 août 06:00 Paris |
| Updaters live S2 | `node update-leaderboard.js --season=season-mn-2` puis flip ACTIVE | ⏳ |
| Tests | Preview `/s2` sur prod (guezio) | ✓ prêt |

### Critère de fin

- [x] Métadonnées S2 (RIO + WCL) en place sans casser S1
- [ ] Snapshots S1 figés au cutover et consultables
- [ ] Bascule S2 opérationnelle
- [ ] Procédure de coupure documentée (`AGENTS.md`)

---

## Prochaines priorités

1. **Saison Midnight** — archivage S1 + préparation S2 (août 2026)
2. **Phase 5** — SSO Battle.net (test → prod)
3. **Phase 4** — inbox messagerie + modération

---

## Hors scope (pour l’instant)

- Vérification par clé M+ en direct (preuve de run)
- Remplacement complet de l’auth email/password
- Intégration Discord / Twitch pour groupes

---

## Références

- [Portail dev Blizzard](https://community.developer.battle.net)
- [Raider.io — Lier Battle.net](https://support.raider.io/kb/battle-dot-net/how-do-i-link-my-battle-dot-net-account)