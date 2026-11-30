import { readFile, realpath } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { gzipSync } from "node:zlib";

export async function calculateInitialSizes(directory) {
  const root = await realpath(directory);
  const manifest = JSON.parse(
    await readFile(resolve(root, ".vite/manifest.json"), "utf8"),
  );
  const entry = manifest["index.html"];
  if (!entry?.isEntry || typeof entry.file !== "string")
    throw new Error("Missing HTML manifest entry");
  const visited = new Set();
  const files = new Set();
  function walk(key) {
    if (visited.has(key)) return;
    visited.add(key);
    const item = manifest[key];
    if (!item || typeof item.file !== "string")
      throw new Error(`Missing manifest import: ${key}`);
    files.add(item.file);
    for (const css of item.css ?? []) files.add(css);
    for (const dependency of item.imports ?? []) walk(dependency);
  }
  walk("index.html");
  const result = {
    initialJsBytes: 0,
    initialCssBytes: 0,
    initialJsGzipBytes: 0,
    initialCssGzipBytes: 0,
  };
  const counted = new Set();
  for (const file of files) {
    const path = resolve(root, file);
    if (!path.startsWith(root + sep))
      throw new Error("Invalid manifest file path");
    const actual = await realpath(path);
    if (!actual.startsWith(root + sep))
      throw new Error("Invalid manifest file path");
    if (counted.has(actual)) continue;
    counted.add(actual);
    const contents = await readFile(actual);
    const size = contents.length;
    const compressed = gzipSync(contents, { level: 9 }).length;
    if (file.endsWith(".js")) {
      result.initialJsBytes += size;
      result.initialJsGzipBytes += compressed;
    } else if (file.endsWith(".css")) {
      result.initialCssBytes += size;
      result.initialCssGzipBytes += compressed;
    }
  }
  return result;
}
export function median(values) {
  if (
    !Array.isArray(values) ||
    values.length !== 3 ||
    values.some((n) => typeof n !== "number" || !Number.isFinite(n) || n <= 0)
  )
    throw new Error(
      "Invalid measurement: expected three positive finite values",
    );
  return [...values].sort((a, b) => a - b)[1];
}
export function lighthouseMetrics(reports) {
  if (!Array.isArray(reports) || reports.length !== 3)
    throw new Error("Expected three Lighthouse runs");
  const values = (name, label) =>
    reports.map((r) => {
      const value = r?.audits?.[name]?.numericValue;
      if (typeof value !== "number" || !Number.isFinite(value) || value <= 0)
        throw new Error(`Invalid ${label} measurement`);
      return value;
    });
  return {
    fcpMs: median(values("first-contentful-paint", "FCP")),
    lcpMs: median(values("largest-contentful-paint", "LCP")),
  };
}
