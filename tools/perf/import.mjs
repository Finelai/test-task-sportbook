import { readFile } from "node:fs/promises";
import { importReport } from "./report.mjs";

try {
  if (process.argv.length !== 3)
    throw new Error("Usage: node import.mjs <report.json>");
  let input;
  if (process.argv[2] === "-") {
    const chunks = [];
    for await (const chunk of process.stdin) chunks.push(chunk);
    input = Buffer.concat(chunks).toString("utf8");
  } else {
    input = await readFile(process.argv[2], "utf8");
  }
  const report = JSON.parse(input);
  await importReport(report);
  console.log(`Imported build report ${report.buildId}`);
} catch (error) {
  console.error(`Report import failed: ${error.message}`);
  process.exitCode = 1;
}
