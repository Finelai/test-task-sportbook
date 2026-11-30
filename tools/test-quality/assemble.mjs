import { readFileSync, writeFileSync } from 'node:fs';
import { validateReport } from './report.mjs';

const [coveragePath, outputPath, crapPath, crapRevision, mutationPath, mutationRevision, line, bets, wallet, web, duplicationPath, duplicationRevision] = process.argv.slice(2);
const report = JSON.parse(readFileSync(coveragePath, 'utf8'));
const analysis = {};
if (crapPath !== '-') {
  report.crap = JSON.parse(readFileSync(crapPath, 'utf8'));
  analysis.crap = { tool: 'crapper', revision: crapRevision, scope: ['services/line', 'services/bets', 'services/wallet', 'apps/web/src'], coverage: 'existing', versions: { 'tree-sitter': '0.25.2', 'tree-sitter-language-pack': '1.28.0', 'edn-format': '0.7.5' }, excludes: ['integration', 'internal/postgres/db', 'generated', '*_test.go', '*.test.ts', '*.d.ts'], webExtensions: ['.ts'] };
}
if (mutationPath !== '-') {
  report.mutation = JSON.parse(readFileSync(mutationPath, 'utf8'));
  analysis.mutation = { tool: 'mutator', revision: mutationRevision, crapperRevision: crapRevision, scope: { line: line.split(' '), bets: bets.split(' '), wallet: wallet.split(' '), web: web.split(' ') }, coverage: 'existing', maxWorkers: 2, webTestCommand: 'cd apps/web && npm run test:unit -- --config vitest.mutation.config.ts' };
}
if (duplicationPath !== '-') {
  report.duplication = JSON.parse(readFileSync(duplicationPath, 'utf8'));
  analysis.duplication = { tool: 'dryer', revision: duplicationRevision, scope: ['services/line', 'services/bets', 'services/wallet', 'apps/web/src'], threshold: 0.8, minLines: 4, minNodes: 20, excludes: ['integration', 'internal/postgres/db', 'generated', 'generator', 'generators', 'codegen', '*_test.go', '*.test.ts', '*.d.ts'] };
}
report.analysis = analysis;
validateReport(report);
writeFileSync(outputPath, `${JSON.stringify(report, null, 2)}\n`);
