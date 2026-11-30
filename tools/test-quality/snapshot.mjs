import { copyFileSync, mkdirSync, statSync, symlinkSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export function createSnapshot(root, destination) {
  const modules = join(root, 'apps/web/node_modules');
  if (!statSync(modules, { throwIfNoEntry: false })?.isDirectory()) throw new Error('Run npm ci --prefix apps/web first');
  const files = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: root }).toString().split('\0').filter(Boolean);
  for (const file of files) {
    const source = join(root, file);
    if (!statSync(source, { throwIfNoEntry: false })?.isFile()) continue;
    const target = join(destination, file);
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(source, target);
  }
  mkdirSync(join(destination, 'apps/web'), { recursive: true });
  symlinkSync(modules, join(destination, 'apps/web/node_modules'), 'dir');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.length !== 3) throw new Error('Usage: node snapshot.mjs <destination>');
  createSnapshot(process.cwd(), resolve(process.argv[2]));
}
