import { mkdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import LighthouseRunner from "@lhci/cli/src/collect/node-runner.js";

const require = createRequire(import.meta.url);
const config = require("./lighthouserc.cjs").ci.collect;
if (
  config.numberOfRuns !== 3 ||
  !process.env.PERF_URL ||
  !process.env.PERF_CHROME_PATH ||
  !process.env.PERF_WORK_DIR
)
  throw new Error("Invalid Lighthouse collection configuration");
delete process.env.LHCITEST_MOCK_LHR;
const output = resolve(process.env.PERF_WORK_DIR, "runs");
await mkdir(output, { recursive: true });
const runner = new LighthouseRunner();
for (let i = 0; i < config.numberOfRuns; i++) {
  const profile = resolve(process.env.PERF_WORK_DIR, `chrome-profile-${i + 1}`);
  await mkdir(profile);
  const options = {
    ...config,
    chromePath: process.env.PERF_CHROME_PATH,
    settings: {
      ...config.settings,
      chromeFlags: `${config.settings.chromeFlags} --user-data-dir=${profile}`,
    },
  };
  console.log(`Lighthouse run ${i + 1}/${config.numberOfRuns}`);
  // Use one attempt per run: a failed navigation must fail the build.
  const text = await runner.run(process.env.PERF_URL, options);
  const report = JSON.parse(text);
  await writeFile(resolve(output, `run-${i + 1}.json`), JSON.stringify(report));
}
