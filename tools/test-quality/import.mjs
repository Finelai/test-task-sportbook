import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { validateReport } from './report.mjs';

function validateImport(report) {
  validateReport(report);
  const allowed = new Set(['version', 'runId', 'revision', 'branch', 'recordedAt', 'dirty', 'coverage', 'crap', 'mutation', 'duplication', 'analysis']);
  if (Object.keys(report).some(key => !allowed.has(key))) throw new Error('Unsupported report field');
  if (report.coverage.some(row => Object.keys(row).some(key => !['component', 'unit', 'covered', 'total'].includes(key)))) throw new Error('Unsupported coverage field');
}

export async function importReport(report, client) {
  validateImport(report);
  await client.query(`INSERT INTO test_quality_reports (run_id, revision, branch, recorded_at, report)
    VALUES ($1, $2, $3, $4, $5::jsonb)
    ON CONFLICT (run_id) DO UPDATE SET revision = EXCLUDED.revision,
      branch = EXCLUDED.branch, recorded_at = EXCLUDED.recorded_at, report = EXCLUDED.report`,
  [report.runId, report.revision, report.branch, report.recordedAt, JSON.stringify(report)]);
}

async function main() {
  if (process.argv.length !== 3) throw new Error('Usage: node import.mjs <report.json|->');
  let input;
  if (process.argv[2] === '-') {
    const chunks = [];
    for await (const chunk of process.stdin) chunks.push(chunk);
    input = Buffer.concat(chunks).toString('utf8');
  } else input = await readFile(process.argv[2], 'utf8');
  const report = JSON.parse(input);
  validateImport(report);
  const { default: pg } = await import('pg');
  const client = new pg.Client();
  try {
    await client.connect();
    await importReport(report, client);
  } finally { await client.end(); }
  console.log(`Imported quality report ${report.runId}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => { console.error(`Report import failed: ${error.message}`); process.exitCode = 1; });
}
