import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { measureBuild } from "./build-vite.mjs";

test("records duration only for a successful build", async () => {
  const dir = await mkdtemp(join(tmpdir(), "sportsbook-vite-time-"));
  const output = join(dir, "duration.json");
  try {
    await measureBuild(process.execPath, ["-e", "process.exit(0)"], {}, output);
    const duration = JSON.parse(await readFile(output, "utf8"));
    assert.equal(typeof duration, "number");
    assert.ok(Number.isFinite(duration) && duration > 0);
    await rm(output);
    await assert.rejects(
      measureBuild(process.execPath, ["-e", "process.exit(1)"], {}, output),
      /Vite build failed/,
    );
    await assert.rejects(readFile(output), { code: "ENOENT" });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
