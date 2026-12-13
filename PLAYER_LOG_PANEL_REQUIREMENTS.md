# Requirements — Timed Keys / WCL panel (preview view `/player`)

**Read this file before making any modification to the WCL log panel.**  
Last update: 2026-10-09 (rule 1b « run WCL pas encore sur Raider.io »; rule 3 and « Interdit » aligned with the active rule: log of the run displayed, never mixed). Before: 2026-07-11.

> This document exists because the same requests were repeated several times in session.
> Any regression listed below is a **bug**, not a design choice.

---

## Main rule — one line per dungeon = one run = one fight

For each **dungeon** displayed in “Timed keys”:

1. For each dungeon, the line displayed is the **last run** at the **highest key level** (best runs + recent runs Raider.io). A more recent +18 replaces an older +18 even if the Rio score is a little lower. A +19 remains ahead of a more recent +18.
1b. **Timed run seen on Warcraft Logs but not yet on Raider.io** (since 2026-10-09, `lib/wcl-pending-runs.js`, called just after `pickDisplayedTimedRuns`): if the player's `encounterRankings` WCL cache **already present** (cache-only read, **0 WCL requests** in addition) contains a fight for this dungeon
   - timed with **certainty**: WCL medal `bronze`/`silver`/`gold` (`none` = over time) **and** duration ≤ Raider.io timer of the dungeon (`par_time_ms` of the line); without known timer → ignored;
   - **absent from Raider.io**: no Rio run (best + recent, timed or not) of the same dungeon at the same level with a duration within ±2.5 s or an end within ±15 min;
   - from the active season;
   - **higher level** than the Rio line, **or same level and more recent**;
   
   then this fight **replaces** the line (the highest, then the most recent). Everything comes from **this fight**: remaining time (Rio timer − WCL duration), date (start + duration), WCL link, DPS (`amount`), Parse % (`todayPercent`), color; Deaths / Def % then calculated on this same fight. **Rio score = none** (WCL does not give the Rio score, we are not making this up); the Rio link in the line points to the profile. Upgrades: thresholds 0.8 / 0.6 of the timer intersected with the medal, the smallest value wins (not displayed in the table). `keystone_run_id` = `wcl-<code>-<fight>`. An over-time WCL run **never** replaces a timed run. When Raider.io ingests the run (same duration), it is excluded and the line becomes **naturally** the Rio run (same fight), without duplicates. The “Recent timed keys” table remains 100% Raider.io. The module only reads the cache: if the rankings cache does not yet have the fight (no recent connected visit / prewarm), the line remains Rio.
1c. **Since 2026-10-25 (`lib/best-dps-timed-runs.js`, called after rule 1b)**: at **same timed level**, the line is the Raider.io run (best + recent) which has the **highest WCL DPS** (`amount` of encounterRankings cache, cache-only, matched level + duration ±2.5 s). The whole line comes from **this** run (time, date, score, link, DPS, Parse %, deaths, Def%) — we change the chosen run, we never mix (rule 2 unchanged). The highest level remains priority. If the DPS of the line or candidate is unknown (no cache / no log) → selection 1/1b kept. Original case: Guez-Vol'jin KR +21, 296,816 DPS (24/10 23:34Z) displayed instead of 304,980 DPS (24/10 19:36Z). **Since 2026-10-29**: (a) if the DPS of the line is unknown (normal case just after a new run: its fight is not yet in the cache) and a competitor of the same level exists, **a** normal rankings reading is done before choosing (fresh cache < 30 min otherwise WCL, timeout 5 s, budget 8 s per page), only for a metric user when the quota is not paused (same guardrails as `/wcl-log-panel`); (b) Raider.io giving only 10 recent runs + 1 best per dungeon, a WCL fight **timed with certainty** (medal + duration ≤ timer, active season) of the same level, absent from the Rio pool, with strictly higher DPS becomes the line, constructed like a 1b line (everything comes from this fight, empty Rio score). Case: Guez-Vol’jin BV +22, 407,860 DPS (29/10 00:51Z) displayed instead of 437,021 DPS (25/10 22:09Z); AOF +22 440 704 (24/10) instead of 446 517 (22/10, dropped out of Rio's recent runs).
2. The log, DPS and Parse % come from **this** run (the one in the line), not from another fight of the same level — even if another fight of the same dungeon + level has better DPS.
3. Deaths and Def % must correspond to **this same log** (that of the displayed run), not to another run of the same +N.

### Explicitly prohibited

- **Never** replace the log of the run displayed with the « meilleur DPS » of **another** fight of the same dungeon + level (old « meilleur DPS » rule, abandoned on 2026-09-30).
- **Never** mix in a line the time / date of a run and the DPS, Parse%, Deaths or Def% of another fight.
- **Never** display an uncertain WCL run as timed (no medal, no timer, or duration > timer).

---

## Parse % (tooltip + color)

Since 2026-09-25, Warcraft Logs no longer displays the Key % on the log. The percentage displayed is the **Parse %** as printed on the WCL (damage-done) report page for **this fight** = percentile **at key level** (bracket), **current** value, rounded **down to the nearest integer** (74.43 → 74).

**Attention: the name of the field depends on the WCL payload** (verified 2026-09-30, Base-Vol'jin DON +19 `t46rgGTZvWAkq2hB#fight=11` → WCL 74):

| Source | Field to use | Do not use |
|---|---|---|
| `character.encounterRankings(byBracket: true)` | `todayPercent` (fallback `rankPercent`) | `rankPercent` alone = history (frozen at log time) |
| `report.rankings(fightIDs)` | **`bracketPercent`** | `rankPercent` = all key levels (≈ 99 everywhere) → **never** |

Code: `wclRankPercentFromEntry` / `wclFightParsePercentFromCharacter` (`lib/wcl-parse-color.js`). A fight where the whole group is at 0/0 (rank = totalParses) = unranked → no parse (not a 0).

1. Display a **percentage** when hovering over the DPS (“Parse %” tooltip).
2. The **percentage and color** must correspond to the **same fight** as the DPS displayed.
3. The dungeon line is the **latest run** at the highest key level (best + recent Raider.io, or WCL run not yet on Raider.io per rule 1b), not an older run at slightly higher Rio score.
4. The **DPS text color** follows the WCL parse (percentile color), as on warcraftlogs.com.
5. DPS displayed in **bold** (`.player-log-dps-metric`).

### Prohibited

- DPS displayed **without** color or tooltip Parse % when WCL has the data.
- Parse % or color from a fight different from that of the DPS displayed.

---

## Deaths / Def %

1. Must fill within **a few seconds** after page load — **never infinite spinner**.
2. If WCL does not respond within the time limit (~15 s max on the client side): display `n/a`, not an eternal loader.
3. Insights are retrieved for the WCL URL of the displayed **run** (after URL resolution), **not before** a possible URL change.

### Prohibited

- Spinners Deaths / Def % that spin for 30+ seconds.
- Leave `wcl_insights_ready === false` as final API response.

---

## Dungeon display order

1. Sort by **Remaining descending** — keys with the **most time remaining** first (`par_time_ms - clear_time_ms`).
2. Keys in overtime (negative remaining) go after those with time remaining.

---

## What NOT to display on `/player` (preview)

- No **Top 100 FR** in the season objectives (voluntarily removed).
- No **Favorite on board** (voluntarily removed).

## What to keep on `/player`

- Objectives **Top 1% EU** and **Top 0.1% EU** (season goals bars).

---

## Rate limit WCL (429)

- WCL often returns **429 Too many requests** if too many GraphQL calls in parallel.
- **Never** run 8+ encounter rankings at the same time: `rankingsConcurrency: 2` max.
- In case of 429: backoff ~90 s, reuse the **disk cache** (`data/wcl_encounter_rankings_cache.json`) even if it is expired.
- SSR: if rate limit active, **do not** call `enrichLogPanelRunUrls` nor `forceRefresh` on rankings.
- Show `n/a` rather than a spinner if metrics are not available.

## Hourly quota > 90% (except guezio)

- If `pointsSpentThisHour / limitPerHour >= 0.90`, **all accounts except guezio**: no WCL metric calls (`wcl-log-panel`, `wcl-metrics`, enrich live `wcl-runs`).
- UI Timed Keys: same treatment as non-connected visitor (blurred placeholders + box). Text: come back later, API full.
- guezio continues to have the panel + the admin quota bar.

---

## Technical pipeline (order required)

1. Hydrate URLs/cache metrics (`hydrateLogPanelRuns`).
2. Enrich Rio URLs if missing (`enrichLogPanelRunUrls`).
3. **`applyEncounterRankDpsForRunGroups`** — rankings metrics (DPS / Parse % / color) **only** if it is the same fight as the displayed run; otherwise we keep the log of the run (“Keep this run's log”).
4. **`invalidateStaleRunInsights`** — invalidate deaths/def if the run URL has changed.
5. Hydrate cache insights for the **new** fight (`hydrateLogPanelInsights`).
6. Fetch WCL insights (deaths / def) in parallel (`attachInsightsForRuns` / `processLogPanelRun`).
7. **`finalizeLogPanelRuns`** with `abandonInsights: true` — timeout → `n/a`, never infinite spinner.

### SSR `/player` (Guezio preview)

The handler **must** call `prepareLogPanelTimedRuns` **before** `buildLogPanelInitialRows` and `renderPlayerTimedKeysPanel`.

`prepareLogPanelTimedRuns` runs a **full server-side WCL fetch** (budget ~14 s, under the loading screen) so that **the first visit** shows DPS / Deaths / Def % without refreshing. The client only completes if the SSR timeout.

---

## Affected files

| File | Role |
|--------|------|
| `lib/wcl-encounter-rankings.js` | `bestBracketRank`, `applyEncounterRankDpsForRunGroups`, Key % / color |
| `lib/wcl-pending-runs.js` | Rule 1b: WCL run timed not yet on Raider.io (cache rankings only) |
| `lib/wcl-log-panel.js` | `prepareLogPanelTimedRuns`, API pipeline, sort |
| `lib/wcl-fight-insights.js` | Deaths / Def % |
| `server/player-routes.js` | SSR, `bootLogPanel` client, `wcl-log-panel` API |

---

## Quick regression tests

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

Manual cases:
- (Case Guezio WS / Seat +22 « meilleur DPS »: obsolete since rule 2 of 2026-09-30 — the DPS is that of the log of the run displayed.)
- **Guez-Vol'jin** DON +19 from 2026-10-09 (WCL `bvqmdFZjJVT87H6y#fight=22`, ~+6:07, ~325K, 92%): displayed via rule 1b as long as Raider.io has not ingested it, then the same fight on the Rio side.
- No spinner DPS / Deaths / Def % after ~15 sec max.