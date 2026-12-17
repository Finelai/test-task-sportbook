BEGIN;
SET LOCAL ROLE build_metrics;
ALTER TABLE build_metrics ADD COLUMN IF NOT EXISTS vite_build_ms double precision
    CHECK (vite_build_ms > 0 AND vite_build_ms < 'Infinity'::double precision);
COMMIT;
