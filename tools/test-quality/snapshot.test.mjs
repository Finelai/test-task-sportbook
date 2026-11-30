import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readlinkSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createSnapshot } from './snapshot.mjs';

test('snapshot copies tracked and untracked source while excluding ignored files', () => {
  const root = mkdtempSync(join(tmpdir(), 'quality-snapshot-'));
  try {
    execFileSync('git', ['init', '-q', root]);
    mkdirSync(join(root, 'apps/web/node_modules'), { recursive: true });
    writeFileSync(join(root, '.gitignore'), 'ignored.txt\nnode_modules/\n');
    writeFileSync(join(root, 'tracked.txt'), 'tracked');
    execFileSync('git', ['-C', root, 'add', '.gitignore', 'tracked.txt']);
    writeFileSync(join(root, 'new.txt'), 'new');
    writeFileSync(join(root, 'ignored.txt'), 'ignored');
    const target = join(root, 'out');
    createSnapshot(root, target);
    assert.equal(readFileSync(join(target, 'tracked.txt'), 'utf8'), 'tracked');
    assert.equal(readFileSync(join(target, 'new.txt'), 'utf8'), 'new');
    assert.throws(() => readFileSync(join(target, 'ignored.txt')));
    assert.equal(readlinkSync(join(target, 'apps/web/node_modules')), join(root, 'apps/web/node_modules'));
  } finally { rmSync(root, { recursive: true, force: true }); }
});
