import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { mergeGoCoverage } from './merge-go-coverage.mjs';
import { summarizeCoverage } from './report.mjs';

const first = 'github.com/example/services/line/a.go:1.1,2.1';
const second = 'github.com/example/services/line/a.go:3.1,4.1';

test('merges set blocks once regardless of hit order', () => {
  const input = `mode: set\n${first} 3 0\n${first} 3 1\n${first} 3 1\n${second} 2 0\n${second} 2 0\n`;
  const output = mergeGoCoverage(input);
  assert.equal(output, `mode: set\n${first} 3 1\n${second} 2 0\n`);
  const lcov = 'SF:src/a.ts\nLF:1\nLH:1\nend_of_record\n';
  assert.deepEqual(summarizeCoverage(output, lcov)[0], { component: 'line', unit: 'statements', covered: 3, total: 5 });
});

test('adds execution counts for count and atomic modes', () => {
  for (const mode of ['count', 'atomic']) {
    assert.equal(mergeGoCoverage(`mode: ${mode}\n${first} 3 2\n${first} 3 4\n`), `mode: ${mode}\n${first} 3 6\n`);
  }
});

test('rejects invalid or inconsistent profiles', () => {
  for (const input of ['', 'mode: set\n', 'mode: invalid\n', 'mode: set\nbroken\n', `mode: set\n${first} 3 2\n`, `mode: set\n${first} 3 0\n${first} 4 1\n`, `mode: count\n${first} 3 9007199254740991\n${first} 3 1\n`]) {
    assert.throws(() => mergeGoCoverage(input));
  }
});

test('preserves the coverage reported by go tool cover', () => {
  const dir = mkdtempSync(join(tmpdir(), 'go-coverage-'));
  try {
    const source = join(dir, 'a.go');
    writeFileSync(source, 'package a\nfunc F(x bool) int {\n if x { return 1 }\n return 0\n}\n');
    const profile = `mode: set\n${source}:2.20,3.7 1 1\n${source}:3.7,3.19 1 0\n${source}:4.2,4.10 1 0\n${source}:2.20,3.7 1 0\n${source}:3.7,3.19 1 1\n${source}:4.2,4.10 1 0\n`;
    const original = join(dir, 'original.out');
    const merged = join(dir, 'merged.out');
    writeFileSync(original, profile);
    writeFileSync(merged, mergeGoCoverage(profile));
    const cover = path => execFileSync('go', ['tool', 'cover', '-func', path], { encoding: 'utf8' });
    assert.equal(cover(merged), cover(original));
    assert.match(cover(merged), /F\s+66\.7%/);
    assert.equal(readFileSync(merged, 'utf8').trim().split('\n').length, 4);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
