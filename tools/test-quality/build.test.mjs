import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const makefile = resolve('Makefile');
function runBuild(options = {}) {
  const root = mkdtempSync(join(tmpdir(), 'quality-build-'));
  const log = join(root, 'events');
  for (const directory of ['tools/perf', 'tools/test-quality', 'bin']) mkdirSync(join(root, directory), { recursive: true });
  writeFileSync(join(root, 'Makefile'), readFileSync(makefile));
  writeFileSync(join(root, '.go-version'), '1.27.1\n');
  writeFileSync(join(root, 'tools/perf/build.sh'), 'printf "performance\\n" >> "$EVENT_LOG"\n');
  writeFileSync(join(root, 'tools/test-quality/run.sh'), 'printf "quality\\n" >> "$EVENT_LOG"\n[ "${FAIL_QUALITY:-0}" = 0 ] || exit 17\nfile=${QUALITY_REPORT_PATH:-artifacts/test-quality/report.json}\nmkdir -p "$(dirname "$file")"\nprintf "generated report" > "$file"\n');
  writeFileSync(join(root, 'bin/docker'), '#!/bin/sh\nprintf "import\\n" >> "$EVENT_LOG"\ncat > "$IMPORT_CAPTURE"\n[ "${FAIL_IMPORT:-0}" = 0 ] || exit 19\n');
  chmodSync(join(root, 'bin/docker'), 0o755);
  const report = options.custom ? 'artifacts/custom report.json' : 'artifacts/test-quality/report.json';
  const env = { ...process.env, PATH: `${join(root, 'bin')}:${process.env.PATH}`, EVENT_LOG: log, IMPORT_CAPTURE: join(root, 'imported'), ...(options.custom ? { QUALITY_REPORT_PATH: report } : {}), ...(options.failQuality ? { FAIL_QUALITY: '1' } : {}), ...(options.failImport ? { FAIL_IMPORT: '1' } : {}) };
  const result = spawnSync('make', ['--no-print-directory', options.target || 'build'], { cwd: root, env, encoding: 'utf8' });
  const events = existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n') : [];
  const captured = existsSync(env.IMPORT_CAPTURE) ? readFileSync(env.IMPORT_CAPTURE, 'utf8') : null;
  const saved = existsSync(join(root, report));
  rmSync(root, { recursive: true, force: true });
  return { result, events, captured, saved };
}

test('build collects performance then imports the generated quality report at a custom path', () => {
  const { result, events, captured } = runBuild({ custom: true });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(events, ['performance', 'quality', 'import']);
  assert.equal(captured, 'generated report');
});

test('build stops before import when collection fails', () => {
  const { result, events } = runBuild({ failQuality: true });
  assert.notEqual(result.status, 0);
  assert.deepEqual(events, ['performance', 'quality']);
});

test('build keeps the report when import fails', () => {
  const { result, events, saved } = runBuild({ failImport: true });
  assert.notEqual(result.status, 0);
  assert.deepEqual(events, ['performance', 'quality', 'import']);
  assert.equal(saved, true);
});

test('test-quality collects and imports the report at a custom path', () => {
  const { result, events, captured } = runBuild({ target: 'test-quality', custom: true });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(events, ['quality', 'import']);
  assert.equal(captured, 'generated report');
});

test('test-quality stops before import when collection fails', () => {
  const { result, events } = runBuild({ target: 'test-quality', failQuality: true });
  assert.notEqual(result.status, 0);
  assert.deepEqual(events, ['quality']);
});

test('test-quality keeps the report when import fails', () => {
  const { result, events, saved } = runBuild({ target: 'test-quality', failImport: true });
  assert.notEqual(result.status, 0);
  assert.deepEqual(events, ['quality', 'import']);
  assert.equal(saved, true);
});
