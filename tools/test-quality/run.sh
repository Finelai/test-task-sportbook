#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
[ "${1:-}" = crap ] && [ "$#" -eq 1 ] || { echo 'Usage: run.sh crap' >&2; exit 1; }
report=${QUALITY_REPORT_PATH:-artifacts/test-quality/report.json}
mkdir -p "$(dirname "$report")"
report_dir=$(cd "$(dirname "$report")" && pwd)
report="$report_dir/$(basename "$report")"
rm -f "$report"
tmp=$(mktemp -d "$report_dir/.quality.XXXXXX")
trap 'rm -rf "$tmp"' EXIT HUP INT TERM
. tools/test-quality/versions.env
repo_dir=$(pwd)
git_dir=$(git rev-parse --absolute-git-dir)
docker build --build-arg "CRAPPER_SHA=$CRAPPER_SHA" \
    -f tools/test-quality/analyzer.Dockerfile -t sportsbook-test-quality-analyzer .
mkdir -p "$tmp/snapshot"
node tools/test-quality/snapshot.mjs "$tmp/snapshot"
(cd "$tmp/snapshot" && GIT_DIR="$git_dir" GIT_WORK_TREE="$repo_dir" QUALITY_REPORT_PATH=artifacts/coverage/report.json sh tools/test-quality/coverage.sh)
mkdir -p "$tmp/snapshot/target/coverage/go" "$tmp/snapshot/target/coverage/typescript"
cp "$tmp/snapshot/artifacts/coverage/raw/go.out" "$tmp/snapshot/target/coverage/go/coverage.out"
cp "$tmp/snapshot/artifacts/coverage/raw/lcov.info" "$tmp/snapshot/target/coverage/typescript/lcov.info"
docker run --rm --network none --user "$(id -u):$(id -g)" \
    -e HOME=/tmp -v "$tmp/snapshot:/work" sportsbook-test-quality-analyzer /work/crap-result.json
cp "$tmp/snapshot/crap-result.json" "$tmp/crap.json"
node tools/test-quality/assemble.mjs "$tmp/snapshot/artifacts/coverage/report.json" "$tmp/crap.json" "$CRAPPER_SHA" "$tmp/report.json"
mv "$tmp/report.json" "$report"
printf 'Quality report: %s\n' "$report"
