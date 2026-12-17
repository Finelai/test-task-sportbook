import { spawnSync } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

export async function measureBuild(command, args, options, output) {
  const start = process.hrtime.bigint();
  const result = spawnSync(command, args, options);
  const durationMs = Number(process.hrtime.bigint() - start) / 1e6;
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`Vite build failed (${result.signal ?? result.status})`);
  }
  await writeFile(output, JSON.stringify(durationMs));
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  const [dist, output] = process.argv.slice(2);
  if (!dist || !output) throw new Error("Missing Vite build arguments");
  await measureBuild(
    process.execPath,
    [
      resolve("apps/web/node_modules/vite/bin/vite.js"),
      "build",
      "--outDir",
      dist,
      "--emptyOutDir",
    ],
    { cwd: resolve("apps/web"), stdio: "inherit" },
    output,
  );
}
