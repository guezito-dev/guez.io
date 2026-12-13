#!/bin/sh
# 2026-10-20 — « Activité FR en Mythique+ » overview: weekly Raider.io collection (Tuesday evening, before Wednesday reset)
# ~4,100 profile calls, 3 in parallel max. Then aggregates. Old rio-runs-*.json are compressed.
cd "$(dirname "$0")" || exit 1
today=$(date -u +%F)
if [ -f "../data/mplus-activity/rio-runs-$today.json" ]; then echo "[mplus-activity] $today déjà collecté, pas de nouvel appel"; exit 0; fi
/usr/bin/node collect-mplus-activity.js --sample=1000 --delay=300 --conc=3 && /usr/bin/node build-mplus-activity.js || exit 1
# draft of the weekly recap (admin PREVIEW only, never published)
/usr/bin/node build-mplus-recap.js || echo "[mplus-recap] échec, aperçu non régénéré"
latest=$(ls -1 ../data/mplus-activity/rio-runs-*.json 2>/dev/null | sort | tail -1)
for f in ../data/mplus-activity/rio-runs-*.json; do
  [ -f "$f" ] && [ "$f" != "$latest" ] && gzip -9 "$f"
done
exit 0
