import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import {
  calculateInitialSizes,
  median,
  lighthouseMetrics,
} from "./measure.mjs";

test("counts static imports once and excludes dynamic chunks", async () => {
  const dir = await mkdtemp(join(tmpdir(), "sportbook-manifest-"));
  try {
    await mkdir(join(dir, ".vite"));
    const files = {
      "entry.js": "entry",
      "a.js": "a-file",
      "shared.js": "shared",
      "main.css": "body{}",
      "shared.css": ".x{}",
    };
    for (const [name, contents] of Object.entries(files))
      await writeFile(join(dir, name), contents);
    const manifest = {
      "index.html": {
        file: "entry.js",
        isEntry: true,
        imports: ["_a.js", "_shared.js"],
        dynamicImports: ["_lazy.js"],
        css: ["main.css"],
      },
      "_a.js": { file: "a.js", imports: ["_shared.js"], css: ["./shared.css"] },
      "_shared.js": { file: "shared.js", css: ["shared.css"] },
      "_lazy.js": { file: "lazy.js" },
    };
    await writeFile(join(dir, ".vite/manifest.json"), JSON.stringify(manifest));
    const sums = (names) => [
      names.reduce((sum, n) => sum + Buffer.byteLength(files[n]), 0),
      names.reduce(
        (sum, n) => sum + gzipSync(Buffer.from(files[n]), { level: 9 }).length,
        0,
      ),
    ];
    const [js, jsGzip] = sums(["entry.js", "a.js", "shared.js"]);
    const [css, cssGzip] = sums(["main.css", "shared.css"]);
    assert.deepEqual(await calculateInitialSizes(dir), {
      initialJsBytes: js,
      initialCssBytes: css,
      initialJsGzipBytes: jsGzip,
      initialCssGzipBytes: cssGzip,
    });
    delete manifest["index.html"];
    await writeFile(join(dir, ".vite/manifest.json"), JSON.stringify(manifest));
    await assert.rejects(calculateInitialSizes(dir), /entry/i);
    manifest["index.html"] = { file: "missing.js", isEntry: true };
    await writeFile(join(dir, ".vite/manifest.json"), JSON.stringify(manifest));
    await assert.rejects(calculateInitialSizes(dir), /missing|ENOENT/i);
    manifest["index.html"] = {
      file: "entry.js",
      isEntry: true,
      imports: ["_absent.js"],
    };
    await writeFile(join(dir, ".vite/manifest.json"), JSON.stringify(manifest));
    await assert.rejects(calculateInitialSizes(dir), /manifest import/i);
    await rm(join(dir, ".vite/manifest.json"));
    await assert.rejects(calculateInitialSizes(dir), /ENOENT/i);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("uses separate medians and rejects absent or invalid measurements", () => {
  assert.equal(median([120, 300, 180]), 180);
  assert.deepEqual(
    lighthouseMetrics([
      {
        audits: {
          "first-contentful-paint": { numericValue: 120 },
          "largest-contentful-paint": { numericValue: 500 },
        },
      },
      {
        audits: {
          "first-contentful-paint": { numericValue: 300 },
          "largest-contentful-paint": { numericValue: 200 },
        },
      },
      {
        audits: {
          "first-contentful-paint": { numericValue: 180 },
          "largest-contentful-paint": { numericValue: 300 },
        },
      },
    ]),
    { fcpMs: 180, lcpMs: 300 },
  );
  for (const values of [[], [0, 2, 3], [NaN, 2, 3], [1, 2], ["1", 2, 3]])
    assert.throws(() => median(values));
  assert.throws(
    () =>
      lighthouseMetrics(
        Array.from({ length: 3 }, () => ({
          audits: { "first-contentful-paint": { numericValue: 1 } },
        })),
      ),
    /LCP/i,
  );
});
