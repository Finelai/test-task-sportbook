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
