import json
import os
from pathlib import Path
import shlex
import shutil
import subprocess
import sys
from edn_format import Keyword, loads


def summarize_snapshot(text):
    try:
        data = loads(text, write_ply_tables=False)
        if data[Keyword('version')] != 1 or not isinstance(data[Keyword('namespace')], str) or not data[Keyword('namespace')]:
            raise ValueError('invalid snapshot identity')
        forms = data[Keyword('forms')]
        if type(forms).__name__ != 'ImmutableList':
            raise ValueError('forms must be a vector')
        totals = [0, 0, 0]
        for form in forms:
            values = [form[Keyword(key)] for key in ('killed', 'survived', 'uncovered', 'sites')]
            if any(type(value) is not int or value < 0 for value in values) or sum(values[:3]) != values[3]:
                raise ValueError('invalid form counters')
            totals = [old + value for old, value in zip(totals, values[:3])]
        return tuple(totals)
    except Exception as error:
        raise ValueError('Invalid mutation EDN snapshot') from error


def read_snapshots(directory):
    paths = sorted(directory.rglob('*.edn'))
    if not paths:
        raise ValueError('Mutator produced no snapshots')
    totals = [0, 0, 0]
    for path in paths:
        totals = [old + value for old, value in zip(totals, summarize_snapshot(path.read_text(encoding='utf-8')))]
    return tuple(totals)


def main():
    if len(sys.argv) != 6:
        raise ValueError('Expected output and four component file lists')
    root = Path.cwd()
    for profile in ('target/coverage/go/coverage.out', 'target/coverage/typescript/lcov.info'):
        if not (root / profile).is_file() or not (root / profile).stat().st_size:
            raise ValueError(f'Missing coverage profile: {profile}')
    results = []
    for component, file_list in zip(('line', 'bets', 'wallet', 'web'), sys.argv[2:]):
        files = shlex.split(file_list)
        if not files:
            raise ValueError(f'No mutation files for {component}')
        totals = [0, 0, 0]
        for filename in files:
            path = root / filename
            if not path.is_file() or not filename.startswith(('services/' + component + '/') if component != 'web' else 'apps/web/src/'):
                raise ValueError(f'Invalid {component} file: {filename}')
            snapshots = root / '.metrics/mutate'
            shutil.rmtree(snapshots, ignore_errors=True)
            cmd = [sys.executable, '-m', 'mutator', '--use-existing-coverage', '--max-workers', '2']
            if component == 'web':
                cmd += ['--test-command', 'cd apps/web && npm run test:unit -- --config vitest.mutation.config.ts']
            code = subprocess.run([*cmd, filename], env=os.environ.copy()).returncode
            if code not in (0, 3):
                raise ValueError(f'Mutator failed for {filename}: exit {code}')
            values = read_snapshots(snapshots)
            totals = [old + value for old, value in zip(totals, values)]
        results.append(dict(component=component, killed=totals[0], survived=totals[1], uncovered=totals[2]))
    Path(sys.argv[1]).write_text(json.dumps(results, indent=2) + '\n', encoding='utf-8')


if __name__ == '__main__':
    try:
        main()
    except (ValueError, OSError) as error:
        print(f'Mutation analysis failed: {error}', file=sys.stderr)
        sys.exit(1)
