import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import pg from "pg";

const writerURL = process.env.PERF_TEST_DATABASE_URL;
const readerURL = process.env.PERF_TEST_READER_URL;
if (!writerURL || !readerURL)
  throw new Error(
    "PERF_TEST_DATABASE_URL and PERF_TEST_READER_URL are required; use a disposable database",
  );
const report = {
  buildId: "test-build",
  revision: "abc123",
  recordedAt: "2026-11-29T12:34:56.000Z",
  profile: "mobile",
  fcpMs: 1234.5,
  lcpMs: 2345,
  initialJsBytes: 1000,
  initialCssBytes: 200,
  initialJsGzipBytes: 500,
  initialCssGzipBytes: 100,
};

test("imports, updates, rejects invalid reports and enforces read-only Grafana", async () => {
  const dir = await mkdtemp(join(tmpdir(), "sportsbook-report-"));
  const path = join(dir, "report.json");
  const writer = new pg.Client({ connectionString: writerURL });
  const reader = new pg.Client({ connectionString: readerURL });
  await writer.connect();
  try {
    const run = (url = writerURL) =>
      spawnSync(process.execPath, ["tools/perf/import.mjs", path], {
        encoding: "utf8",
        env: { ...process.env, BUILD_METRICS_DATABASE_URL: url },
      });
    await writeFile(path, JSON.stringify(report));
    let result = run();
    assert.equal(result.status, 0, result.stderr);
    await reader.connect();
    const updated = { ...report, revision: "def456", fcpMs: 1300 };
    await writeFile(path, JSON.stringify(updated));
    result = run();
    assert.equal(result.status, 0, result.stderr);
    const rows = await writer.query(
      "SELECT * FROM build_metrics WHERE build_id=$1",
      [report.buildId],
    );
    assert.equal(rows.rowCount, 1);
    const r = rows.rows[0];
    assert.equal(r.vite_build_ms, null);
    assert.equal(r.recorded_at_rfc3339, updated.recordedAt);
    assert.deepEqual(
      [
        r.build_id,
        r.revision,
        r.recorded_at.toISOString(),
        r.profile,
        r.fcp_ms,
        r.lcp_ms,
        Number(r.initial_js_bytes),
        Number(r.initial_css_bytes),
        Number(r.initial_js_gzip_bytes),
        Number(r.initial_css_gzip_bytes),
      ],
      [
        updated.buildId,
        updated.revision,
        updated.recordedAt,
        updated.profile,
        updated.fcpMs,
        updated.lcpMs,
        updated.initialJsBytes,
        updated.initialCssBytes,
        updated.initialJsGzipBytes,
        updated.initialCssGzipBytes,
      ],
    );
    await writeFile(path, JSON.stringify({ ...updated, viteBuildMs: 1234.5 }));
    result = run();
    assert.equal(result.status, 0, result.stderr);
    await writeFile(path, JSON.stringify(updated));
    result = run();
    assert.equal(result.status, 0, result.stderr);
    const duration = await writer.query(
      "SELECT vite_build_ms FROM build_metrics WHERE build_id=$1",
      [report.buildId],
    );
    assert.equal(duration.rows[0].vite_build_ms, 1234.5);
    const selected = await reader.query(
      "SELECT build_id FROM build_metrics WHERE build_id=$1",
      [report.buildId],
    );
    assert.equal(selected.rowCount, 1);
    await assert.rejects(
      reader.query("UPDATE build_metrics SET revision=$1 WHERE build_id=$2", [
        "no",
        report.buildId,
      ]),
      { code: "42501" },
    );
    await assert.rejects(
      reader.query(
        "INSERT INTO build_metrics SELECT * FROM build_metrics LIMIT 1",
      ),
      { code: "42501" },
    );
    await assert.rejects(
      reader.query("DELETE FROM build_metrics WHERE build_id=$1", [
        report.buildId,
      ]),
      { code: "42501" },
    );
    await assert.rejects(reader.query("CREATE TABLE unexpected (value int)"), {
      code: "42501",
    });
    const access = await reader.query(
      "SELECT has_database_privilege(current_user,'wallet','CONNECT') AS allowed",
    );
    assert.equal(access.rows[0].allowed, false);
    for (const [column, value] of [
      ["fcp_ms", -1],
      ["vite_build_ms", 0],
      ["vite_build_ms", Infinity],
      ["lcp_ms", Infinity],
      ["initial_js_bytes", -1],
      ["revision", " "],
      ["recorded_at", "infinity"],
      ["recorded_at_rfc3339", "2026-11-29T12:34:56+00:00"],
    ]) {
      await assert.rejects(
        writer.query(
          `UPDATE build_metrics SET ${column}=$1 WHERE build_id=$2`,
          [value, report.buildId],
        ),
        { code: "23514" },
      );
    }
    const precise = {
      ...updated,
      recordedAt: "2026-11-29T12:34:56.123456789Z",
    };
    await writeFile(path, JSON.stringify(precise));
    result = run();
    assert.equal(result.status, 0, result.stderr);
    const exact = await writer.query(
      "SELECT recorded_at_rfc3339 FROM build_metrics WHERE build_id=$1",
      [report.buildId],
    );
    assert.equal(exact.rows[0].recorded_at_rfc3339, precise.recordedAt);
    for (const invalid of [
      { ...report, lcpMs: 0 },
      { ...report, recordedAt: "invalid" },
      (({ revision, ...rest }) => rest)(report),
    ]) {
      await writeFile(path, JSON.stringify(invalid));
      result = run();
      assert.notEqual(result.status, 0);
    }
    await writeFile(path, "{");
    result = run();
    assert.notEqual(result.status, 0);
    await rm(path);
    result = run();
    assert.notEqual(result.status, 0);
    await writeFile(path, JSON.stringify(report));
    result = run("postgres://nobody:bad@127.0.0.1:1/missing?connect_timeout=1");
    assert.notEqual(result.status, 0);
  } finally {
    await reader.end();
    await writer.end();
    await rm(dir, { recursive: true, force: true });
  }
});

test("creates and imports measured reports and preserves them on DB failure", async () => {
  const dir = await mkdtemp(join(tmpdir(), "sportsbook-measured-"));
  const dist = join(dir, "dist"),
    runs = join(dir, "runs"),
    output = join(dir, "report.json"),
    duration = join(dir, "vite-build-ms.json");
  try {
    await mkdir(join(dist, ".vite"), { recursive: true });
    await mkdir(runs);
    await writeFile(duration, "1234.5");
    await writeFile(join(dist, "main.js"), "console.log(1)");
    await writeFile(join(dist, "main.css"), "body{}");
    await writeFile(
      join(dist, ".vite", "manifest.json"),
      JSON.stringify({
        "index.html": { isEntry: true, file: "main.js", css: ["main.css"] },
      }),
    );
    for (let i = 1; i <= 3; i++) {
      await writeFile(
        join(runs, `run-${i}.json`),
        JSON.stringify({
          audits: {
            "first-contentful-paint": { numericValue: i * 100 },
            "largest-contentful-paint": { numericValue: i * 200 },
          },
        }),
      );
    }
    const run = (url, id) =>
      spawnSync(
        process.execPath,
        ["tools/perf/create-report.mjs", dist, runs, output, duration],
        {
          encoding: "utf8",
          env: {
            ...process.env,
            BUILD_METRICS_DATABASE_URL: url,
            BUILD_ID: id,
            PERF_REVISION: "test-sha",
          },
        },
      );
    const ready = spawnSync(process.execPath, ["tools/perf/wait-db.mjs"], {
      encoding: "utf8",
      env: { ...process.env, BUILD_METRICS_DATABASE_URL: writerURL },
    });
    assert.equal(ready.status, 0, ready.stderr);
    let result = run(writerURL, "measured-success");
    assert.equal(result.status, 0, result.stderr);
    let artifact = JSON.parse(await readFile(output, "utf8"));
    assert.equal(artifact.fcpMs, 200);
    assert.equal(artifact.lcpMs, 400);
    assert.equal(artifact.viteBuildMs, 1234.5);
    const writer = new pg.Client({ connectionString: writerURL });
    await writer.connect();
    try {
      const rows = await writer.query(
        "SELECT build_id, fcp_ms, lcp_ms, vite_build_ms FROM build_metrics WHERE build_id=$1",
        [artifact.buildId],
      );
      assert.equal(rows.rowCount, 1);
      assert.equal(rows.rows[0].fcp_ms, artifact.fcpMs);
      assert.equal(rows.rows[0].lcp_ms, artifact.lcpMs);
      assert.equal(rows.rows[0].vite_build_ms, artifact.viteBuildMs);
    } finally {
      await writer.end();
    }
    result = run(
      "postgres://nobody:bad@127.0.0.1:1/missing?connect_timeout=1",
      "measured-db-failure",
    );
    assert.notEqual(result.status, 0);
    artifact = JSON.parse(await readFile(output, "utf8"));
    assert.equal(artifact.buildId, "measured-db-failure");
    await writeFile(
      join(runs, "run-2.json"),
      JSON.stringify({
        audits: { "first-contentful-paint": { numericValue: 100 } },
      }),
    );
    result = run(writerURL, "measured-missing-lcp");
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /LCP/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
