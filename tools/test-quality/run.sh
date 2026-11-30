#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
case "${1:-}" in crap|mutation|duplication|all) [ "$#" -eq 1 ] || exit 1 ;; *) echo 'Usage: run.sh crap|mutation|duplication|all' >&2; exit 1 ;; esac
mode=$1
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
docker build --build-arg "CRAPPER_SHA=$CRAPPER_SHA" --build-arg "MUTATOR_SHA=$MUTATOR_SHA" --build-arg "DRYER_SHA=$DRYER_SHA" \
    --build-arg "GO_VERSION=$(cat .go-version)" --build-arg "NODE_VERSION=$(cat .node-version)" \
    -f tools/test-quality/analyzer.Dockerfile -t sportsbook-test-quality-analyzer .
mkdir -p "$tmp/snapshot"
node tools/test-quality/snapshot.mjs "$tmp/snapshot"
(cd "$tmp/snapshot" && GIT_DIR="$git_dir" GIT_WORK_TREE="$repo_dir" QUALITY_REPORT_PATH=artifacts/coverage/report.json sh tools/test-quality/coverage.sh)
mkdir -p "$tmp/snapshot/target/coverage/go" "$tmp/snapshot/target/coverage/typescript"
cp "$tmp/snapshot/artifacts/coverage/raw/go.out" "$tmp/snapshot/target/coverage/go/coverage.out"
cp "$tmp/snapshot/artifacts/coverage/raw/lcov.info" "$tmp/snapshot/target/coverage/typescript/lcov.info"
crap_path=-
mutation_path=-
duplication_path=-
if [ "$mode" = crap ] || [ "$mode" = all ]; then
    docker run --rm --network none --user "$(id -u):$(id -g)" \
        -e HOME=/tmp -v "$tmp/snapshot:/work" sportsbook-test-quality-analyzer /work/crap-result.json
    crap_path="$tmp/snapshot/crap-result.json"
fi
if [ "$mode" = mutation ] || [ "$mode" = all ]; then
    cp "$tmp/snapshot/tools/test-quality/vitest.mutation.config.ts" "$tmp/snapshot/apps/web/vitest.mutation.config.ts"
    rm "$tmp/snapshot/apps/web/node_modules"
    ln -s /opt/web/node_modules "$tmp/snapshot/apps/web/node_modules"
    docker run --rm --network none --user "$(id -u):$(id -g)" -e HOME=/tmp \
        -v "$tmp/snapshot:/work" --entrypoint python sportsbook-test-quality-analyzer /opt/mutation.py \
        /work/mutation-result.json "$LINE_MUTATION_FILES" "$BETS_MUTATION_FILES" "$WALLET_MUTATION_FILES" "$WEB_MUTATION_FILES"
    mutation_path="$tmp/snapshot/mutation-result.json"
fi
if [ "$mode" = duplication ] || [ "$mode" = all ]; then
    docker run --rm --network none --user "$(id -u):$(id -g)" -e HOME=/tmp \
        -v "$tmp/snapshot:/work" --entrypoint python sportsbook-test-quality-analyzer /opt/duplication.py /work/duplication-result.json
    duplication_path="$tmp/snapshot/duplication-result.json"
fi
node tools/test-quality/assemble.mjs "$tmp/snapshot/artifacts/coverage/report.json" "$tmp/report.json" \
    "$crap_path" "$CRAPPER_SHA" "$mutation_path" "$MUTATOR_SHA" \
    "$LINE_MUTATION_FILES" "$BETS_MUTATION_FILES" "$WALLET_MUTATION_FILES" "$WEB_MUTATION_FILES" \
    "$duplication_path" "$DRYER_SHA"
mv "$tmp/report.json" "$report"
printf 'Quality report: %s\n' "$report"
