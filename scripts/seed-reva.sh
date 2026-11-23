#!/bin/bash
# Seed Vanta scouter from Reva JSONL exports using npx convex run
set -e
cd "$(dirname "$0")/.."
DATA="scripts/reva-data"
TMP="scripts/_batch.json"
BATCH=20

seed_table() {
  local fn="$1" key="$2" file="$3" bsize="${4:-$BATCH}"
  local total=$(wc -l < "$file")
  local batches=$(( (total + bsize - 1) / bsize ))
  local inserted=0
  echo "  $key: $total records, $batches batches of $bsize"
  for (( i=0; i<total; i+=bsize )); do
    local bnum=$(( i/bsize + 1 ))
    # Extract batch lines and wrap in JSON
    sed -n "$((i+1)),$((i+bsize))p" "$file" | node -e "
      const lines = require('fs').readFileSync('/dev/stdin','utf8').trim().split('\n');
      const arr = lines.map(l => JSON.parse(l));
      process.stdout.write(JSON.stringify({$key: arr}));
    " > "$TMP"
    local result
    result=$(npx convex run --no-push "$fn" "$(cat "$TMP")" 2>/dev/null | tail -1) || true
    local count=$(echo "$result" | grep -oE '^[0-9]+$' || echo 0)
    inserted=$((inserted + count))
    echo "    batch $bnum/$batches: +$count (total: $inserted)"
  done
  echo "  => $inserted $key imported"
}

echo "=== Seeding Vanta from Reva Intelligence ==="
echo ""

if [ -f "$DATA/sourceRegistry/documents.jsonl" ]; then
  echo "[1/4] Sources"
  seed_table "scouter:seedSourcesFromReva" "sources" "$DATA/sourceRegistry/documents.jsonl" 25
  echo ""
fi

if [ -f "$DATA/scrapedItems/documents.jsonl" ]; then
  echo "[2/4] Articles"
  seed_table "scouter:seedArticlesFromReva" "articles" "$DATA/scrapedItems/documents.jsonl" 15
  echo ""
fi

if [ -f "$DATA/scoutFindings/documents.jsonl" ]; then
  echo "[3/4] Findings → Ideas"
  seed_table "scouter:seedFindingsFromReva" "findings" "$DATA/scoutFindings/documents.jsonl" 25
  echo ""
fi

if [ -f "$DATA/initiatives/documents.jsonl" ]; then
  echo "[4/4] Initiatives → Ideas"
  seed_table "scouter:seedIdeasFromReva" "initiatives" "$DATA/initiatives/documents.jsonl" 25
  echo ""
fi

echo "=== SEED COMPLETE ==="
rm -f "$TMP"
