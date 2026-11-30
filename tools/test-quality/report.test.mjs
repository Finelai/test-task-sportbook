import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summarizeCoverage, validateReport } from './report.mjs';

const go = `mode: set
github.com/finelai/test-task-sportbook/services/line/a.go:1.1,2.1 3 1
github.com/finelai/test-task-sportbook/services/line/a.go:3.1,4.1 7 0
github.com/finelai/test-task-sportbook/services/bets/b.go:1.1,2.1 2 1
github.com/finelai/test-task-sportbook/services/wallet/c.go:1.1,2.1 4 0
github.com/finelai/test-task-sportbook/services/line/internal/postgres/db/gen.go:1.1,2.1 100 1
`;
const lcov = `TN:\nSF:src/a.ts\nLF:10\nLH:4\nend_of_record\nSF:src/b.vue\nLF:2\nLH:2\nend_of_record\nSF:src/shared/api/generated/a.ts\nLF:100\nLH:100\nend_of_record\nSF:src/a.test.ts\nLF:100\nLH:100\nend_of_record\n`;

test('sums Go statements and selected web lines with their denominators', () => {
  assert.deepEqual(summarizeCoverage(go, lcov), [
    { component: 'line', unit: 'statements', covered: 3, total: 10 },
    { component: 'bets', unit: 'statements', covered: 2, total: 2 },
    { component: 'wallet', unit: 'statements', covered: 0, total: 4 },
    { component: 'web', unit: 'lines', covered: 6, total: 12 },
  ]);
});

test('rejects empty or damaged profiles', () => {
  for (const [g, l] of [['', lcov], ['mode: set\n', lcov], [go + 'broken\n', lcov], [go, ''], [go, 'SF:src/a.ts\nLF:2\n'], [go, 'SF:src/a.ts\nLF:1\nLH:2\nend_of_record\n']]) {
    assert.throws(() => summarizeCoverage(g, l));
  }
});

test('validates report metadata and coverage bounds', () => {
  const report = { version: 1, runId: 'run', revision: 'a'.repeat(40), branch: 'main', recordedAt: '2026-11-30T10:00:00.000Z', dirty: false, coverage: summarizeCoverage(go, lcov) };
  assert.doesNotThrow(() => validateReport(report));
  for (const change of [{ version: 2 }, { revision: 'abc' }, { recordedAt: 'bad' }, { dirty: 'false' }, { coverage: [{ component: 'web', unit: 'statements', covered: 2, total: 1 }] }]) {
    assert.throws(() => validateReport({ ...report, ...change }));
  }
});

test('validates optional CRAP results and analysis metadata', () => {
  const row = { component: 'line', namespace: 'example.line', name: 'Price', complexity: 5, coveragePct: 45.0, score: 9.1594 };
  const report = { version: 1, runId: 'run', revision: 'a'.repeat(40), branch: 'main', recordedAt: '2026-11-30T10:00:00.000Z', dirty: false, coverage: summarizeCoverage(go, lcov), crap: [row], analysis: { crap: { tool: 'crapper', revision: 'b'.repeat(40), scope: ['services/line', 'services/bets', 'services/wallet', 'apps/web/src'], coverage: 'existing', versions: { 'tree-sitter': '0.25.2', 'tree-sitter-language-pack': '1.28.0', 'edn-format': '0.7.5' }, excludes: ['generated'], webExtensions: ['.ts'] } } };
  assert.doesNotThrow(() => validateReport(report));
  for (const value of [{ ...row, score: -1 }, { ...row, coveragePct: 101 }, { ...row, complexity: 1.5 }, { ...row, component: 'other' }]) assert.throws(() => validateReport({ ...report, crap: [value] }));
  assert.throws(() => validateReport({ ...report, analysis: undefined }));
  assert.throws(() => validateReport({ ...report, analysis: { crap: { ...report.analysis.crap, versions: null } } }));
});

test('validates mutation counts and their recorded configuration', () => {
  const mutation = ['line', 'bets', 'wallet', 'web'].map(component => ({ component, killed: 3, survived: 1, uncovered: 2 }));
  const config = { tool: 'mutator', revision: 'c'.repeat(40), scope: { line: ['services/line/a.go'], bets: ['services/bets/b.go'], wallet: ['services/wallet/c.go'], web: ['apps/web/src/a.ts'] }, coverage: 'existing', maxWorkers: 2, webTestCommand: 'cd apps/web && npm run test:unit -- --config vitest.mutation.config.ts' };
  const report = { version: 1, runId: 'run', revision: 'a'.repeat(40), branch: 'main', recordedAt: '2026-11-30T10:00:00.000Z', dirty: false, coverage: summarizeCoverage(go, lcov), mutation, analysis: { mutation: config } };
  assert.doesNotThrow(() => validateReport(report));
  for (const rows of [[], [{ ...mutation[0], killed: -1 }], [...mutation, mutation[0]], mutation.map(row => ({ ...row, survived: 0.5 }))]) assert.throws(() => validateReport({ ...report, mutation: rows }));
  assert.throws(() => validateReport({ ...report, analysis: undefined }));
});

test('validates ordered unique duplication candidates and their settings', () => {
  const pair = { language: 'go', score: 0.8, left: { file: 'services/bets/a.go', startLine: 1, endLine: 5 }, right: { file: 'services/line/b.go', startLine: 3, endLine: 8 } };
  const config = { tool: 'dryer', revision: 'd'.repeat(40), scope: ['services/line', 'services/bets', 'services/wallet', 'apps/web/src'], threshold: 0.8, minLines: 4, minNodes: 20, excludes: ['integration', 'generated'] };
  const report = { version: 1, runId: 'run', revision: 'a'.repeat(40), branch: 'main', recordedAt: '2026-11-30T10:00:00.000Z', dirty: false, coverage: summarizeCoverage(go, lcov), duplication: [pair], analysis: { duplication: config } };
  assert.doesNotThrow(() => validateReport(report));
  assert.doesNotThrow(() => validateReport({ ...report, duplication: [] }));
  for (const candidates of [[pair, pair], [{ ...pair, score: 1.1 }], [{ ...pair, left: pair.right, right: pair.left }], [{ ...pair, left: { ...pair.left, file: 'services/bets/internal/postgres/db/x.go' } }]]) assert.throws(() => validateReport({ ...report, duplication: candidates }));
  assert.throws(() => validateReport({ ...report, analysis: undefined }));
});

test('accepts a complete report with high CRAP, surviving mutations and duplicates', () => {
  const report = {
    version: 1, runId: '123-2', revision: 'a'.repeat(40), branch: 'feat/test', recordedAt: '2026-11-30T10:00:00.000Z', dirty: false,
    coverage: summarizeCoverage(go, lcov),
    crap: [{ component: 'line', namespace: 'line', name: 'complex', complexity: 20, coveragePct: 0, score: 420 }],
    mutation: ['line', 'bets', 'wallet', 'web'].map(component => ({ component, killed: 3, survived: 1, uncovered: 2 })),
    duplication: [{ language: 'go', score: 0.99, left: { file: 'services/bets/a.go', startLine: 1, endLine: 5 }, right: { file: 'services/line/b.go', startLine: 3, endLine: 8 } }],
    analysis: {
      crap: { tool: 'crapper', revision: 'b'.repeat(40), scope: ['services/line'], coverage: 'existing', versions: { 'tree-sitter': '0.25.2', 'tree-sitter-language-pack': '1.28.0', 'edn-format': '0.7.5' }, excludes: ['generated'], webExtensions: ['.ts'] },
      mutation: { tool: 'mutator', revision: 'c'.repeat(40), scope: { line: ['services/line/a.go'], bets: ['services/bets/b.go'], wallet: ['services/wallet/c.go'], web: ['apps/web/src/a.ts'] }, coverage: 'existing', maxWorkers: 2, webTestCommand: 'cd apps/web && npm run test:unit -- --config vitest.mutation.config.ts' },
      duplication: { tool: 'dryer', revision: 'd'.repeat(40), scope: ['services/line'], threshold: 0.8, minLines: 4, minNodes: 20, excludes: ['generated'] },
    },
  };
  assert.doesNotThrow(() => validateReport(report));
});
