\getenv grafana_password GRAFANA_DB_PASSWORD
CREATE ROLE grafana_metrics LOGIN PASSWORD :'grafana_password';
REVOKE ALL ON DATABASE build_metrics FROM PUBLIC;
GRANT CONNECT ON DATABASE build_metrics TO grafana_metrics;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO grafana_metrics;
SET ROLE build_metrics;
CREATE TABLE build_metrics (
    build_id text PRIMARY KEY CHECK (btrim(build_id) <> ''),
    revision text NOT NULL CHECK (btrim(revision) <> ''),
    recorded_at timestamptz NOT NULL CHECK (isfinite(recorded_at)),
    recorded_at_rfc3339 text NOT NULL CHECK (
        recorded_at_rfc3339 ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]+)?Z$'
        AND recorded_at_rfc3339::timestamptz = recorded_at
    ),
    profile text NOT NULL CHECK (btrim(profile) <> ''),
    fcp_ms double precision NOT NULL CHECK (fcp_ms > 0 AND fcp_ms < 'Infinity'::double precision),
    lcp_ms double precision NOT NULL CHECK (lcp_ms > 0 AND lcp_ms < 'Infinity'::double precision),
    initial_js_bytes bigint NOT NULL CHECK (initial_js_bytes >= 0),
    initial_css_bytes bigint NOT NULL CHECK (initial_css_bytes >= 0),
    initial_js_gzip_bytes bigint NOT NULL CHECK (initial_js_gzip_bytes >= 0),
    initial_css_gzip_bytes bigint NOT NULL CHECK (initial_css_gzip_bytes >= 0)
);
REVOKE ALL ON build_metrics FROM PUBLIC;
GRANT SELECT ON build_metrics TO grafana_metrics;
RESET ROLE;
