#!/bin/sh
# 2026-10-20 — Aperçu « Activité FR en Mythique+ » : collecte Raider.io hebdo (mardi soir, avant le reset du mercredi)
# ~4 100 appels profil, 3 en parallèle max. Puis agrégats. Les anciens rio-runs-*.json sont compressés.
cd "$(dirname "$0")" || exit 1
today=$(date -u +%F)
if [ -f "../data/mplus-activity/rio-runs-$today.json" ]; then echo "[mplus-activity] $today déjà collecté, pas de nouvel appel"; exit 0; fi
/usr/bin/node collect-mplus-activity.js --sample=1000 --delay=300 --conc=3 && /usr/bin/node build-mplus-activity.js || exit 1
# brouillon du récap hebdo (APERÇU admin seulement, jamais publié)
/usr/bin/node build-mplus-recap.js || echo "[mplus-recap] échec, aperçu non régénéré"
latest=$(ls -1 ../data/mplus-activity/rio-runs-*.json 2>/dev/null | sort | tail -1)
for f in ../data/mplus-activity/rio-runs-*.json; do
  [ -f "$f" ] && [ "$f" != "$latest" ] && gzip -9 "$f"
done
exit 0
