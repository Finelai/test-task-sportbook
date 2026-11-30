import { readFileSync, writeFileSync } from 'node:fs';
import { validateReport } from './report.mjs';

const [coveragePath, crapPath, revision, outputPath] = process.argv.slice(2);
const report = JSON.parse(readFileSync(coveragePath, 'utf8'));
report.crap = JSON.parse(readFileSync(crapPath, 'utf8'));
report.analysis = { crap: { tool: 'crapper', revision, scope: ['services/line', 'services/bets', 'services/wallet', 'apps/web/src'], coverage: 'existing', versions: { 'tree-sitter': '0.25.2', 'tree-sitter-language-pack': '1.28.0', 'edn-format': '0.7.5' }, excludes: ['integration', 'internal/postgres/db', 'generated', '*_test.go', '*.test.ts', '*.d.ts'], webExtensions: ['.ts'] } };
validateReport(report);
writeFileSync(outputPath, `${JSON.stringify(report, null, 2)}\n`);
