import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export function mergeGoCoverage(profile) {
  const lines = profile.trim().split(/\r?\n/);
  const header = lines.shift();
  const mode = /^mode: (set|count|atomic)$/.exec(header ?? '')?.[1];
  if (!mode || !lines.length) throw new Error('Empty or invalid Go coverage profile');

  const blocks = new Map();
  for (const line of lines) {
    const match = /^(\S+:\d+\.\d+,\d+\.\d+) (\d+) (\d+)$/.exec(line);
    if (!match) throw new Error(`Invalid Go coverage block: ${line}`);
    const [, location, statementText, countText] = match;
    const statements = Number(statementText);
    const count = Number(countText);
    if (!Number.isSafeInteger(statements) || !Number.isSafeInteger(count) || (mode === 'set' && count > 1)) {
      throw new Error(`Invalid Go coverage values: ${line}`);
    }
    const block = blocks.get(location);
    if (!block) {
      blocks.set(location, { statements, count });
      continue;
    }
    if (block.statements !== statements) throw new Error(`Conflicting statement counts for ${location}`);
    block.count = mode === 'set' ? Math.max(block.count, count) : block.count + count;
    if (!Number.isSafeInteger(block.count)) throw new Error(`Go coverage count overflow for ${location}`);
  }
  return `${header}\n${[...blocks].map(([location, block]) => `${location} ${block.statements} ${block.count}`).join('\n')}\n`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (process.argv.length !== 4) throw new Error('Usage: node merge-go-coverage.mjs <input> <output>');
    writeFileSync(process.argv[3], mergeGoCoverage(readFileSync(process.argv[2], 'utf8')));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
