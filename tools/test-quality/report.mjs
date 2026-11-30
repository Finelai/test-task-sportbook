import { readFileSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const components = ['line', 'bets', 'wallet'];
const excluded = /(?:^|\/)(?:internal\/postgres\/db|contracts\/generated|shared\/api\/generated|integration)(?:\/|$)|(?:_test\.go|\.test\.ts|\.d\.ts)$/;

export function summarizeCoverage(goProfile, lcov) {
  const result = components.map(component => ({ component, unit: 'statements', covered: 0, total: 0 }));
  const lines = goProfile.trim().split(/\r?\n/);
  if (!/^mode: (set|count|atomic)$/.test(lines.shift() ?? '') || !lines.length) throw new Error('Empty or invalid Go profile');
  let blocks = 0;
  for (const line of lines) {
    const match = /^(\S+):\d+\.\d+,\d+\.\d+ (\d+) (\d+)$/.exec(line);
    if (!match) throw new Error('Invalid Go profile block');
    const [, file, statements, count] = match;
    const component = components.find(name => file.includes(`/services/${name}/`));
    if (!component || excluded.test(file)) continue;
    const row = result.find(item => item.component === component);
    row.total += Number(statements);
    if (Number(count) > 0) row.covered += Number(statements);
    blocks++;
  }
  if (!blocks) throw new Error('Empty Go coverage');
  const web = { component: 'web', unit: 'lines', covered: 0, total: 0 };
  let file, total, covered, records = 0;
  for (const line of lcov.split(/\r?\n/)) {
    if (line.startsWith('SF:')) {
      if (file !== undefined) throw new Error('Invalid LCOV record');
      file = line.slice(3); total = undefined; covered = undefined;
    } else if (line.startsWith('LF:')) {
      if (file === undefined || total !== undefined || !/^\d+$/.test(line.slice(3))) throw new Error('Invalid LCOV total');
      total = Number(line.slice(3));
    } else if (line.startsWith('LH:')) {
      if (file === undefined || covered !== undefined || !/^\d+$/.test(line.slice(3))) throw new Error('Invalid LCOV covered');
      covered = Number(line.slice(3));
    } else if (line === 'end_of_record') {
      if (file === undefined || total === undefined || covered === undefined || covered > total) throw new Error('Invalid LCOV record');
      const normalized = file.replaceAll('\\', '/');
      if (/(?:^|\/)src\//.test(normalized) && /\.(ts|vue)$/.test(normalized) && !excluded.test(normalized)) {
        web.total += total; web.covered += covered; records++;
      }
      file = undefined;
    }
  }
  if (file !== undefined || !records) throw new Error('Empty or incomplete LCOV');
  return [...result, web];
}

export function validateReport(report) {
  if (!report || report.version !== 1 || typeof report.runId !== 'string' || !report.runId.trim() || !/^[0-9a-f]{40}$/.test(report.revision) || typeof report.branch !== 'string' || !report.branch.trim() || typeof report.recordedAt !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/.test(report.recordedAt) || !Number.isFinite(Date.parse(report.recordedAt)) || typeof report.dirty !== 'boolean' || !Array.isArray(report.coverage)) throw new Error('Invalid report metadata');
  const seen = new Set();
  for (const row of report.coverage) {
    if (!row || ![...components, 'web'].includes(row.component) || seen.has(row.component) || row.unit !== (row.component === 'web' ? 'lines' : 'statements') || !Number.isSafeInteger(row.covered) || !Number.isSafeInteger(row.total) || row.covered < 0 || row.covered > row.total) throw new Error('Invalid coverage');
    seen.add(row.component);
  }
  if (seen.size !== 4) throw new Error('Missing coverage component');
  if (report.crap !== undefined) {
    const config = report.analysis?.crap;
    if (!Array.isArray(report.crap) || !config || config.tool !== 'crapper' || !/^[0-9a-f]{40}$/.test(config.revision) || config.coverage !== 'existing' || !Array.isArray(config.scope) || config.scope.some(path => typeof path !== 'string' || !path)) throw new Error('Invalid CRAP metadata');
    const arrays = [config.scope, config.excludes, config.webExtensions];
    if (Object.keys(config).some(key => !['tool', 'revision', 'scope', 'coverage', 'versions', 'excludes', 'webExtensions'].includes(key)) || arrays.some(value => !Array.isArray(value) || value.length === 0 || value.some(item => typeof item !== 'string' || !item)) || !config.versions || typeof config.versions !== 'object' || Array.isArray(config.versions) || Object.keys(config.versions).sort().join(',') !== 'edn-format,tree-sitter,tree-sitter-language-pack' || Object.values(config.versions).some(value => typeof value !== 'string' || !value)) throw new Error('Invalid CRAP metadata');
    for (const row of report.crap) {
      if (!row || ![...components, 'web'].includes(row.component) || typeof row.name !== 'string' || !row.name || typeof row.namespace !== 'string' || !row.namespace || !Number.isSafeInteger(row.complexity) || row.complexity < 1 || !Number.isFinite(row.coveragePct) || row.coveragePct < 0 || row.coveragePct > 100 || !Number.isFinite(row.score) || row.score < 0 || Object.keys(row).some(key => !['component', 'namespace', 'name', 'complexity', 'coveragePct', 'score'].includes(key))) throw new Error('Invalid CRAP entry');
    }
  }
  if (report.mutation !== undefined) {
    const config = report.analysis?.mutation;
    if (!Array.isArray(report.mutation) || !config || config.tool !== 'mutator' || !/^[0-9a-f]{40}$/.test(config.revision) || config.coverage !== 'existing' || config.maxWorkers !== 2 || config.webTestCommand !== 'cd apps/web && npm run test:unit -- --config vitest.mutation.config.ts' || !config.scope || typeof config.scope !== 'object' || Array.isArray(config.scope) || Object.keys(config.scope).sort().join(',') !== 'bets,line,wallet,web' || Object.keys(config).some(key => !['tool', 'revision', 'scope', 'coverage', 'maxWorkers', 'webTestCommand', 'crapperRevision'].includes(key)) || (config.crapperRevision !== undefined && !/^[0-9a-f]{40}$/.test(config.crapperRevision))) throw new Error('Invalid mutation metadata');
    for (const component of [...components, 'web']) {
      const paths = config.scope[component];
      const prefix = component === 'web' ? 'apps/web/src/' : `services/${component}/`;
      if (!Array.isArray(paths) || paths.length === 0 || paths.some(path => typeof path !== 'string' || !path.startsWith(prefix) || path.includes('..'))) throw new Error('Invalid mutation scope');
    }
    const selected = new Set();
    for (const row of report.mutation) {
      if (!row || ![...components, 'web'].includes(row.component) || selected.has(row.component) || Object.keys(row).some(key => !['component', 'killed', 'survived', 'uncovered'].includes(key)) || ['killed', 'survived', 'uncovered'].some(key => !Number.isSafeInteger(row[key]) || row[key] < 0)) throw new Error('Invalid mutation entry');
      selected.add(row.component);
    }
    if (selected.size !== 4) throw new Error('Missing mutation component');
  }
  if (report.duplication !== undefined) {
    const config = report.analysis?.duplication;
    if (!Array.isArray(report.duplication) || !config || config.tool !== 'dryer' || !/^[0-9a-f]{40}$/.test(config.revision) || config.threshold !== 0.8 || config.minLines !== 4 || config.minNodes !== 20 || !Array.isArray(config.scope) || !config.scope.length || config.scope.some(path => typeof path !== 'string' || !path) || !Array.isArray(config.excludes) || !config.excludes.length || config.excludes.some(path => typeof path !== 'string' || !path) || Object.keys(config).some(key => !['tool', 'revision', 'scope', 'threshold', 'minLines', 'minNodes', 'excludes'].includes(key))) throw new Error('Invalid duplication metadata');
    const pairs = new Set();
    for (const row of report.duplication) {
      if (!row || !['go', 'typescript'].includes(row.language) || !Number.isFinite(row.score) || row.score < 0 || row.score > 1 || Object.keys(row).some(key => !['language', 'score', 'left', 'right'].includes(key))) throw new Error('Invalid duplicate candidate');
      const positions = [row.left, row.right].map(side => {
        if (!side || typeof side.file !== 'string' || !Number.isSafeInteger(side.startLine) || !Number.isSafeInteger(side.endLine) || side.startLine < 1 || side.endLine < side.startLine || Object.keys(side).some(key => !['file', 'startLine', 'endLine'].includes(key)) || !/^(services\/(line|bets|wallet)\/.*\.go|apps\/web\/src\/.*\.ts)$/.test(side.file) || side.file.split('/').some(part => ['..', '.', 'integration', 'generated', 'generator', 'generators', 'codegen', 'node_modules'].includes(part)) || /\/internal\/postgres\/db\//.test(side.file) || /(_test\.go|\.test\.ts|\.d\.ts)$/.test(side.file) || side.file.split('/').at(-1).startsWith('generate_') || side.file.split('/').at(-1).startsWith('generator_') || !side.file.endsWith(row.language === 'go' ? '.go' : '.ts')) throw new Error('Invalid duplicate location');
        return side;
      });
      const [left, right] = positions;
      const order = left.file < right.file ? -1 : left.file > right.file ? 1 : left.startLine - right.startLine || left.endLine - right.endLine;
      const key = JSON.stringify([row.language, left.file, left.startLine, left.endLine, right.file, right.startLine, right.endLine]);
      if (order >= 0 || pairs.has(key)) throw new Error('Unordered or duplicate candidate');
      pairs.add(key);
    }
  }
  if (report.analysis !== undefined && (!report.analysis || typeof report.analysis !== 'object' || Array.isArray(report.analysis) || Object.keys(report.analysis).some(key => !['crap', 'mutation', 'duplication'].includes(key)) || Boolean(report.analysis.crap) !== (report.crap !== undefined) || Boolean(report.analysis.mutation) !== (report.mutation !== undefined) || Boolean(report.analysis.duplication) !== (report.duplication !== undefined))) throw new Error('Unexpected analysis metadata');
  return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
    const branch = process.env.QUALITY_BRANCH || git('branch', '--show-current');
    if (!branch) throw new Error('Set QUALITY_BRANCH when HEAD is detached');
    const report = validateReport({ version: 1, runId: process.env.QUALITY_RUN_ID || (process.env.GITHUB_RUN_ID && process.env.GITHUB_RUN_ATTEMPT ? `${process.env.GITHUB_RUN_ID}-${process.env.GITHUB_RUN_ATTEMPT}` : randomUUID()), revision: git('rev-parse', 'HEAD'), branch, recordedAt: new Date().toISOString(), dirty: Boolean(git('status', '--porcelain', '--untracked-files=normal')), coverage: summarizeCoverage(readFileSync(process.argv[2], 'utf8'), readFileSync(process.argv[3], 'utf8')) });
    writeFileSync(process.argv[4], `${JSON.stringify(report, null, 2)}\n`);
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
