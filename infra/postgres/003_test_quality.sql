BEGIN;
SET LOCAL ROLE build_metrics;
CREATE TABLE IF NOT EXISTS test_quality_reports (
    run_id text PRIMARY KEY,
    revision text NOT NULL,
    branch text NOT NULL,
    recorded_at timestamptz NOT NULL,
    report jsonb NOT NULL
);
CREATE INDEX IF NOT EXISTS test_quality_reports_branch_recorded_at_idx
    ON test_quality_reports (branch, recorded_at DESC);
REVOKE ALL ON test_quality_reports FROM PUBLIC;
GRANT SELECT ON test_quality_reports TO grafana_metrics;
COMMIT;
