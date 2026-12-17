#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
report=${QUALITY_REPORT_PATH:-artifacts/coverage/report.json}
report_dir=$(dirname "$report")
mkdir -p "$report_dir" artifacts/coverage
rm -f "$report"
tmp=$(mktemp -d "$report_dir/.coverage.XXXXXX")
tmp=$(cd "$tmp" && pwd)
trap 'rm -rf "$tmp"' EXIT HUP INT TERM
packages=$(go list ./services/line/... ./services/bets/... ./services/wallet/... | awk '!/\/internal\/postgres\/db($|\/)/ && !/\/integration($|\/)/' | paste -sd, -)
[ -n "$packages" ] || { echo 'No Go packages selected' >&2; exit 1; }
go test -coverpkg="$packages" -coverprofile="$tmp/go-original.out" ./services/line/... ./services/bets/... ./services/wallet/...
node tools/test-quality/merge-go-coverage.mjs "$tmp/go-original.out" "$tmp/go.out"
npm --prefix apps/web run test:unit -- --coverage --coverage.reportsDirectory="$tmp/web"
node tools/test-quality/report.mjs "$tmp/go.out" "$tmp/web/lcov.info" "$tmp/report.json"
rm -rf artifacts/coverage/raw
mkdir -p artifacts/coverage/raw
cp "$tmp/go.out" artifacts/coverage/raw/go.out
cp "$tmp/web/lcov.info" artifacts/coverage/raw/lcov.info
mv "$tmp/report.json" "$report"
printf 'Coverage report: %s\n' "$report"
