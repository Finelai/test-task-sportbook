import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { calculateInitialSizes, lighthouseMetrics } from "./measure.mjs";
import { saveThenImport } from "./artifact.mjs";
import { importReport } from "./report.mjs";

const [dist, runs, output, durationPath] = process.argv.slice(2);
if (
  !dist ||
  !runs ||
  !output ||
  !durationPath ||
  !process.env.BUILD_ID ||
  !process.env.PERF_REVISION
)
  throw new Error("Missing build report arguments");
const reports = await Promise.all(
  [1, 2, 3].map(async (i) =>
    JSON.parse(await readFile(resolve(runs, `run-${i}.json`), "utf8")),
  ),
);
const report = {
  buildId: process.env.BUILD_ID,
  revision: process.env.PERF_REVISION,
  recordedAt: new Date().toISOString(),
  profile: "mobile-360x640-simulated-v1",
  viteBuildMs: JSON.parse(await readFile(durationPath, "utf8")),
  ...lighthouseMetrics(reports),
  ...(await calculateInitialSizes(dist)),
};
await saveThenImport(report, output, async (_report, path) => {
  console.log(`Report saved: ${path}\nBuild ID: ${report.buildId}`);
  if (process.env.BUILD_METRICS_DATABASE_URL) {
    await importReport(report);
    return;
  }
  const content = await readFile(path);
  const result = spawnSync(
    "docker",
    [
      "compose",
      "--profile",
      "tools",
      "run",
      "--rm",
      "-T",
      "--build",
      "perf-import",
      "-",
    ],
    {
      cwd: process.env.PERF_REPO,
      input: content,
      stdio: ["pipe", "inherit", "inherit"],
    },
  );
  if (result.error) throw result.error;
  if (result.status !== 0)
    throw new Error(`Database import failed (${result.status})`);
});
console.log(`Report imported: ${output}`);
