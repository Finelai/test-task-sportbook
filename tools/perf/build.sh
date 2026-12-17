#!/bin/sh
set -eu
repo=$(CDPATH= cd -- "$(dirname "$0")/../.." && pwd)
cd "$repo"
if [ ! -x apps/web/node_modules/.bin/vite ]; then npm ci --prefix apps/web --include=dev; fi
if [ ! -x tools/perf/node_modules/.bin/lhci ]; then npm ci --prefix tools/perf --include=dev; fi
node -e 'if(require("./tools/perf/node_modules/@lhci/cli/package.json").version!=="0.16.1"||require("./tools/perf/node_modules/lighthouse/package.json").version!=="13.6.0") { console.error("Run npm ci --prefix tools/perf to restore pinned Lighthouse versions"); process.exit(1); }'
chrome=$(node --input-type=module -e 'import {chromium} from "./apps/web/node_modules/playwright/index.mjs";process.stdout.write(chromium.executablePath())')
if [ ! -x "$chrome" ]; then npm --prefix apps/web exec -- playwright install chromium; fi
version=$("$chrome" --version)
case "$version" in 'Chromium 141.0.7390.37'*) ;; *) echo "Unexpected Chromium version: $version" >&2; exit 1;; esac
if [ -n "${BUILD_METRICS_DATABASE_URL:-}" ]; then
    node tools/perf/wait-db.mjs
else
    docker compose up -d --wait --wait-timeout 60 postgres
    docker compose exec -T postgres psql -U postgres -d build_metrics -c 'SELECT 1 FROM build_metrics LIMIT 1' >/dev/null
fi
BUILD_ID=${BUILD_ID:-"$(node -e 'process.stdout.write(require("node:crypto").randomUUID())')"}
case "$BUILD_ID" in ''|*[!a-zA-Z0-9._-]*|.|..) echo 'Invalid BUILD_ID' >&2; exit 1;; esac
export BUILD_ID PERF_REPO="$repo" PERF_REVISION="$(git rev-parse HEAD)"
report=${PERF_REPORT_PATH:-"$repo/artifacts/performance/$BUILD_ID.json"}
case "$report" in /*) ;; *) report="$repo/$report";; esac
work=$(mktemp -d /tmp/sportbook-perf.XXXXXX)
project="sportbook-perf-$(node -e 'process.stdout.write(require("node:crypto").randomBytes(6).toString("hex"))')"
export PERF_DIST_DIR="$work/dist"
cleanup() {
    result=$?
    trap - EXIT HUP INT TERM
    if ! docker compose -p "$project" -f "$repo/tools/perf/compose.yaml" down --volumes --remove-orphans >/dev/null; then
        echo "Could not clean up Compose project: $project" >&2
        if [ "$result" -eq 0 ]; then result=1; fi
    fi
    if ! rm -rf "$work"; then
        echo "Could not remove temporary directory: $work" >&2
        if [ "$result" -eq 0 ]; then result=1; fi
    fi
    exit "$result"
}
trap cleanup EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM
npm --prefix apps/web run typecheck
node tools/perf/build-vite.mjs "$PERF_DIST_DIR" "$work/vite-build-ms.json"
docker compose -p "$project" -f "$repo/tools/perf/compose.yaml" up -d --wait --wait-timeout 60
addr=$(docker compose -p "$project" -f "$repo/tools/perf/compose.yaml" port app 8080)
export PERF_URL="http://$addr/" PERF_CHROME_PATH="$chrome" PERF_WORK_DIR="$work" TMPDIR="$work"
node -e 'fetch(process.env.PERF_URL,{signal:AbortSignal.timeout(5000)}).then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))'
(cd "$work" && node "$repo/tools/perf/collect.mjs")
node tools/perf/create-report.mjs "$PERF_DIST_DIR" "$work/runs" "$report" "$work/vite-build-ms.json"
