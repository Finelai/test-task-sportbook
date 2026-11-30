import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { validateReport } from "./report.mjs";

export async function saveThenImport(report, path, importer) {
  validateReport(report);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, JSON.stringify(report, null, 2) + "\n", { flag: "w" });
  await importer(report, path);
}
