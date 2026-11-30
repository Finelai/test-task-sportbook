#!/bin/sh
set -eu
base=${SPORTSBOOK_URL:-http://localhost:8080}
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
curl -fsS "$base/" > "$tmp/index"
grep -q '<div id="app"></div>' "$tmp/index"
curl -fsS "$base/api/v1/line" > "$tmp/line"
node -e 'const x = JSON.parse(require("node:fs").readFileSync(process.argv[1], "utf8")); if (!Array.isArray(x.matches) || x.matches.length !== 8) process.exit(1)' "$tmp/line"
curl -fsS "$base/api/v1/wallet" > "$tmp/wallet"
node -e 'const x = JSON.parse(require("node:fs").readFileSync(process.argv[1], "utf8")); if (typeof x.available !== "string" || typeof x.reserved !== "string") process.exit(1)' "$tmp/wallet"
curl -fsS "$base/api/v1/wallet/operations" > "$tmp/operations"
node -e 'const x = JSON.parse(require("node:fs").readFileSync(process.argv[1], "utf8")); if (!Array.isArray(x.items)) process.exit(1)' "$tmp/operations"
curl -fsS "$base/api/v1/bets" > "$tmp/bets"
node -e 'const x = JSON.parse(require("node:fs").readFileSync(process.argv[1], "utf8")); if (!Array.isArray(x.items)) process.exit(1)' "$tmp/bets"
for route in line/offers wallet/credits bets; do
  status=$(curl -sS -o /dev/null -w '%{http_code}' -X POST -H 'Content-Type: application/json' -d '{}' "$base/api/v1/$route")
  [ "$status" = 400 ] || { printf '%s returned %s, expected 400\n' "$route" "$status" >&2; exit 1; }
done
curl -fsS "$base/docs/" > /dev/null
curl -fsS "$base/docs/openapi.yaml" | grep -q 'openapi:'
node -e 'const http = require("node:http"); const req = http.get(process.argv[1], res => { if (res.statusCode !== 200 || !res.headers["content-type"]?.startsWith("text/event-stream")) process.exit(1); res.once("data", chunk => { if (!chunk.toString().includes("event: snapshot")) process.exit(1); req.destroy(); console.log("Routing and SSE OK"); }); }); req.setTimeout(5000, () => { req.destroy(); process.exit(1); }); req.on("error", () => process.exit(1));' "$base/api/v1/line/events"
