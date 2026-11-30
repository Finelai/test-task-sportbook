#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
project="sportbook-quality-test-$$"
tmp=$(mktemp -d "${TMPDIR:-/tmp}/sportbook-quality.XXXXXX")
export POSTGRES_PASSWORD=postgres BUILD_METRICS_DB_PASSWORD=build_metrics GRAFANA_DB_PASSWORD=grafana_metrics
cleanup() {
    docker compose -p "$project" down -v --remove-orphans >/dev/null 2>&1 || true
    rm -rf "$tmp"
}
trap cleanup EXIT HUP INT TERM
cat > "$tmp/valid.json" <<'JSON'
{"version":1,"runId":"storage-check","revision":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","branch":"test","recordedAt":"2026-11-30T10:00:00.000Z","dirty":false,"coverage":[{"component":"line","unit":"statements","covered":1,"total":2},{"component":"bets","unit":"statements","covered":0,"total":1},{"component":"wallet","unit":"statements","covered":0,"total":0},{"component":"web","unit":"lines","covered":2,"total":2}]}
JSON
printf '%s\n' '{"version":1}' > "$tmp/invalid.json"
compose() { docker compose -p "$project" "$@"; }
sql() { compose exec -T postgres psql -X -v ON_ERROR_STOP=1 -U postgres -d build_metrics "$@"; }
value() { sql -Atc "$1" | tr -d '\r'; }
assert_eq() { [ "$1" = "$2" ] || { printf 'Expected %s, got %s\n' "$2" "$1" >&2; exit 1; }; }
migrate() { sql -f /etc/sportsbook/003-test-quality.sql; }
import_report() { compose --profile tools run --rm -T quality-import - < "$1"; }

compose up -d --wait postgres
assert_eq "$(value "SELECT count(*) FROM information_schema.tables WHERE table_schema='public' AND table_name='test_quality_reports'")" 1
printf 'Fresh volume: quality table exists\n'

# Reproduce the previous schema on this disposable volume, retaining a Lighthouse row.
sql <<'SQL'
DROP TABLE test_quality_reports;
INSERT INTO build_metrics (build_id, revision, recorded_at, recorded_at_rfc3339, profile, fcp_ms, lcp_ms, initial_js_bytes, initial_css_bytes, initial_js_gzip_bytes, initial_css_gzip_bytes)
VALUES ('old-build', 'old-revision', '2026-11-30T10:00:00Z', '2026-11-30T10:00:00Z', 'test', 1, 2, 3, 4, 5, 6);
SQL
migrate
migrate
assert_eq "$(value "SELECT count(*) FROM build_metrics WHERE build_id='old-build'")" 1
compose --profile tools build quality-import
import_report "$tmp/valid.json"
import_report "$tmp/valid.json"
assert_eq "$(value "SELECT count(*) FROM test_quality_reports WHERE run_id='storage-check'")" 1
if import_report "$tmp/invalid.json"; then echo 'Invalid report was accepted' >&2; exit 1; fi
assert_eq "$(value 'SELECT count(*) FROM test_quality_reports')" 1
assert_eq "$(value "SELECT report->>'runId' FROM test_quality_reports WHERE run_id='storage-check'")" storage-check
assert_eq "$(value 'SELECT count(*) FROM build_metrics')" 1
if compose exec -T -e PGPASSWORD=grafana_metrics postgres psql -X -v ON_ERROR_STOP=1 -h 127.0.0.1 -U grafana_metrics -d build_metrics -c "DELETE FROM test_quality_reports"; then
    echo 'Grafana role unexpectedly has write access' >&2; exit 1
fi
assert_eq "$(compose exec -T -e PGPASSWORD=grafana_metrics postgres psql -X -At -v ON_ERROR_STOP=1 -h 127.0.0.1 -U grafana_metrics -d build_metrics -c 'SELECT count(*) FROM test_quality_reports' | tr -d '\r')" 1
if sql -c 'BEGIN; SET LOCAL ROLE build_metrics; CREATE TABLE quality_rollback_check (id int); SELECT 1/0; COMMIT;'; then
    echo 'Expected transactional DDL failure' >&2; exit 1
fi
assert_eq "$(value "SELECT count(*) FROM information_schema.tables WHERE table_name='quality_rollback_check'")" 0
printf 'Storage checks passed: migration, import, preservation, permissions and rollback\n'
