import test from "node:test";
import assert from "node:assert/strict";
import { validateReport } from "./report.mjs";

const valid = {
  buildId: "build-1",
  revision: "abc123",
  recordedAt: "2026-11-29T12:34:56Z",
  profile: "mobile",
  fcpMs: 1200.5,
  lcpMs: 2300,
  initialJsBytes: 1500,
  initialCssBytes: 500,
  initialJsGzipBytes: 700,
  initialCssGzipBytes: 250,
};

test("accepts a complete report including zero sizes", () => {
  assert.deepEqual(validateReport({ ...valid, initialCssBytes: 0 }), {
    ...valid,
    initialCssBytes: 0,
  });
});

test("accepts an optional positive Vite duration", () => {
  assert.equal(
    validateReport({ ...valid, viteBuildMs: 123.5 }).viteBuildMs,
    123.5,
  );
  for (const value of [0, -1, null, "1", Infinity, NaN]) {
    assert.throws(
      () => validateReport({ ...valid, viteBuildMs: value }),
      /viteBuildMs/,
    );
  }
});

test("rejects missing, invalid, and extra report fields", () => {
  for (const [key, value] of [
    ["buildId", ""],
    ["revision", "  "],
    ["profile", ""],
    ["recordedAt", "2026-02-30T12:00:00Z"],
    ["recordedAt", "2026-01-01T12:00:00+01:00"],
    ["recordedAt", "2026-01-01"],
    ["fcpMs", 0],
    ["lcpMs", NaN],
    ["fcpMs", Infinity],
    ["lcpMs", "1"],
    ["initialJsBytes", -1],
    ["initialCssBytes", 1.5],
    ["initialJsGzipBytes", Number.MAX_SAFE_INTEGER + 1],
  ])
    assert.throws(
      () => validateReport({ ...valid, [key]: value }),
      { message: /invalid/i },
      key,
    );
  for (const key of Object.keys(valid)) {
    const report = { ...valid };
    delete report[key];
    assert.throws(() => validateReport(report), { message: /invalid/i }, key);
  }
  assert.throws(() => validateReport({ ...valid, unexpected: true }), {
    message: /invalid/i,
  });
  for (const input of [null, [], "text"])
    assert.throws(() => validateReport(input), { message: /invalid/i });
});
