#!/usr/bin/env bash
# Przegląd w prawdziwej przeglądarce: serwuje katalog i sprawdza stronę w Chrome headless.
# Wymaga: python3, google-chrome. Zero zależności npm.
set -euo pipefail
cd "$(dirname "$0")/.."

PORT="${PORT:-8099}"
python3 -m http.server "$PORT" --bind 127.0.0.1 >/dev/null 2>&1 &
SERVER_PID=$!
trap 'kill $SERVER_PID 2>/dev/null || true' EXIT

for _ in $(seq 1 40); do
  if curl -fsS "http://127.0.0.1:$PORT/index.html" >/dev/null 2>&1; then break; fi
  sleep 0.1
done

CHROME="${CHROME:-google-chrome}"
OUT=$("$CHROME" --headless --no-sandbox --disable-gpu --hide-scrollbars \
  --virtual-time-budget=15000 --window-size=1400,1000 \
  --dump-dom "http://127.0.0.1:$PORT/tests/przeglad.html" 2>/dev/null || true)

REPORT=$(echo "$OUT" | sed -n '/<pre id="wynik">/,/<\/pre>/p' | sed 's/<[^>]*>//g' | sed '/^$/d')
echo "$REPORT"

if echo "$REPORT" | grep -q "PRZEGLAD: OK"; then
  echo "Wynik: OK"
  exit 0
fi
echo "Wynik: BŁĄD"
exit 1
