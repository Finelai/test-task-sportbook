import { test } from 'node:test';
import assert from 'node:assert/strict';
import { importReport } from './import.mjs';

const report = { version: 1, runId: 'run-1', revision: 'a'.repeat(40), branch: 'main', recordedAt: '2026-11-30T10:00:00.000Z', dirty: false, coverage: ['line', 'bets', 'wallet', 'web'].map(component => ({ component, unit: component === 'web' ? 'lines' : 'statements', covered: 1, total: 2 })) };

test('imports the validated report using query parameters', async () => {
  let query;
  await importReport(report, { query: async (sql, values) => { query = { sql, values }; } });
  assert.match(query.sql, /ON CONFLICT\s*\(run_id\)\s*DO UPDATE/i);
  assert.deepEqual(query.values, ['run-1', 'a'.repeat(40), 'main', report.recordedAt, JSON.stringify(report)]);
  assert.ok(!query.sql.includes('run-1'));
});

test('rejects invalid reports before any database write', async () => {
  let writes = 0;
  for (const invalid of [{ ...report, revision: 'bad' }, { ...report, coverage: [] }, { ...report, mutation: 'invalid' }, { ...report, coverage: report.coverage.map(row => ({ ...row, unexpected: 1 })) }]) {
    await assert.rejects(importReport(invalid, { query: async () => { writes++; } }));
  }
  assert.equal(writes, 0);
});

test('imports validated CRAP results while accepting older coverage-only reports', async () => {
  const crap = { ...report, crap: [{ component: 'line', namespace: 'pkg', name: 'f', complexity: 2, coveragePct: 50, score: 2.5 }], analysis: { crap: { tool: 'crapper', revision: 'b'.repeat(40), scope: ['services/line'], coverage: 'existing', versions: { 'tree-sitter': '0.25.2', 'tree-sitter-language-pack': '1.28.0', 'edn-format': '0.7.5' }, excludes: ['generated'], webExtensions: ['.ts'] } } };
  let count = 0;
  const client = { query: async () => { count++; } };
  await importReport(report, client);
  await importReport(crap, client);
  await assert.rejects(importReport({ ...crap, crap: [{ ...crap.crap[0], score: -1 }] }, client));
  assert.equal(count, 2);
});

test('imports mutation results and rejects invalid counts before writing', async () => {
  const mutation = ['line', 'bets', 'wallet', 'web'].map(component => ({ component, killed: 3, survived: 1, uncovered: 2 }));
  const analysis = { mutation: { tool: 'mutator', revision: 'c'.repeat(40), scope: { line: ['services/line/a.go'], bets: ['services/bets/b.go'], wallet: ['services/wallet/c.go'], web: ['apps/web/src/a.ts'] }, coverage: 'existing', maxWorkers: 2, webTestCommand: 'cd apps/web && npm run test:unit -- --config vitest.mutation.config.ts' } };
  let writes = 0;
  const client = { query: async () => { writes++; } };
  await importReport({ ...report, mutation, analysis }, client);
  await assert.rejects(importReport({ ...report, mutation: [{ ...mutation[0], killed: -1 }, ...mutation.slice(1)], analysis }, client));
  assert.equal(writes, 1);
});

test('imports duplication candidates and rejects malformed coordinates before writing', async () => {
  const duplication = [{ language: 'go', score: 0.8, left: { file: 'services/bets/a.go', startLine: 1, endLine: 5 }, right: { file: 'services/line/b.go', startLine: 3, endLine: 8 } }];
  const analysis = { duplication: { tool: 'dryer', revision: 'd'.repeat(40), scope: ['services/line', 'services/bets', 'services/wallet', 'apps/web/src'], threshold: 0.8, minLines: 4, minNodes: 20, excludes: ['generated'] } };
  let writes = 0;
  const client = { query: async () => { writes++; } };
  await importReport({ ...report, duplication, analysis }, client);
  await assert.rejects(importReport({ ...report, duplication: [{ ...duplication[0], right: { ...duplication[0].right, startLine: 0 } }], analysis }, client));
  assert.equal(writes, 1);
});
