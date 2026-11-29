import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { saveThenImport } from "./artifact.mjs";

const report = {
  buildId: "test",
  revision: "abc",
  recordedAt: "2026-11-29T12:00:00Z",
  profile: "mobile",
  fcpMs: 1,
  lcpMs: 2,
  initialJsBytes: 1,
  initialCssBytes: 0,
  initialJsGzipBytes: 2,
  initialCssGzipBytes: 0,
};
test("keeps the completed report when database import fails", async () => {
  const dir = await mkdtemp(join(tmpdir(), "sportbook-artifact-"));
  const path = join(dir, "out", "report.json");
  try {
    await assert.rejects(
      saveThenImport(report, path, async () => {
        throw new Error("database unavailable");
      }),
      /database unavailable/,
    );
    assert.deepEqual(JSON.parse(await readFile(path, "utf8")), report);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
