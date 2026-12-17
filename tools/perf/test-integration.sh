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
docker compose -p "$project" -f compose.yaml -f "$override" exec -T postgres \
    psql -X -v ON_ERROR_STOP=1 -U postgres -d build_metrics <<'SQL'
ALTER TABLE build_metrics DROP COLUMN vite_build_ms;
INSERT INTO build_metrics (build_id, revision, recorded_at, recorded_at_rfc3339, profile, fcp_ms, lcp_ms, initial_js_bytes, initial_css_bytes, initial_js_gzip_bytes, initial_css_gzip_bytes)
VALUES ('before-migration', 'abc', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z', 'mobile', 1, 1, 1, 1, 1, 1);
\i /etc/sportsbook/004-vite-build-duration.sql
\i /etc/sportsbook/004-vite-build-duration.sql
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM build_metrics WHERE build_id = 'before-migration' AND vite_build_ms IS NULL) THEN
    RAISE EXCEPTION 'Migration did not preserve the existing report';
  END IF;
END $$;
SQL
port=$(docker compose -p "$project" -f compose.yaml -f "$override" port postgres 5432 | awk -F: '{print $NF}')
PERF_TEST_DATABASE_URL="postgres://build_metrics:build_metrics@127.0.0.1:${port}/build_metrics" \
PERF_TEST_READER_URL="postgres://grafana_metrics:grafana_metrics@127.0.0.1:${port}/build_metrics" \
    node --test tools/perf/report.integration.test.mjs
