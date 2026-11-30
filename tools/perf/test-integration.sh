#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
project="sportbook-perf-test-$$"
export BUILD_METRICS_DB_PASSWORD=build_metrics GRAFANA_DB_PASSWORD=grafana_metrics POSTGRES_PASSWORD=postgres
override=$(mktemp "${TMPDIR:-/tmp}/sportbook-perf-compose.XXXXXX")
cleanup() {
    docker compose -p "$project" -f compose.yaml -f "$override" down -v --remove-orphans >/dev/null 2>&1 || true
    rm -f "$override"
}
trap cleanup EXIT HUP INT TERM
cat > "$override" <<'YAML'
services:
  postgres:
    ports:
      - "127.0.0.1::5432"
YAML
docker compose -p "$project" -f compose.yaml -f "$override" up -d --wait postgres
port=$(docker compose -p "$project" -f compose.yaml -f "$override" port postgres 5432 | awk -F: '{print $NF}')
PERF_TEST_DATABASE_URL="postgres://build_metrics:build_metrics@127.0.0.1:${port}/build_metrics" \
PERF_TEST_READER_URL="postgres://grafana_metrics:grafana_metrics@127.0.0.1:${port}/build_metrics" \
    node --test tools/perf/report.integration.test.mjs
