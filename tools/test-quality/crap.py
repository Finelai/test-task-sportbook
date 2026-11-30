import json
import os
from pathlib import Path
import subprocess
import sys
from edn_format import loads, Keyword


def parse_snapshot(text, component):
    try:
        snapshot = loads(text, write_ply_tables=False)
        entries = snapshot[Keyword('entries')]
        if not isinstance(entries, (list, tuple)) and type(entries).__name__ != 'ImmutableList':
            raise ValueError('entries must be a vector')
        result = []
        for entry in entries:
            name, namespace, complexity, coverage, score = (entry[Keyword(key)] for key in ('name', 'namespace', 'complexity', 'coverage', 'crap'))
            if not isinstance(name, str) or not name or not isinstance(namespace, str) or not namespace or type(complexity) is not int or complexity < 1 or type(coverage) not in (int, float) or not 0 <= coverage <= 100 or type(score) not in (int, float) or not 0 <= score < float('inf'):
                raise ValueError('invalid CRAP entry')
            result.append(dict(component=component, namespace=namespace, name=name, complexity=complexity, coveragePct=coverage, score=score))
        return result
    except Exception as error:
        raise ValueError('Invalid CRAP EDN snapshot') from error


def main():
    root = Path.cwd()
    for profile in ('target/coverage/go/coverage.out', 'target/coverage/typescript/lcov.info'):
        path = root / profile
        if not path.is_file() or not path.stat().st_size:
            raise ValueError(f'Missing coverage profile: {profile}')
    collected = []
    for component, directory, extension in [('line', 'services/line', '.go'), ('bets', 'services/bets', '.go'), ('wallet', 'services/wallet', '.go'), ('web', 'apps/web/src', '.ts')]:
        files = []
        for path in sorted((root / directory).rglob('*' + extension)):
            relative = path.relative_to(root).as_posix()
            if any(part in ('integration', 'generated', 'node_modules') for part in path.parts) or '/internal/postgres/db/' in relative or relative.endswith(('_test.go', '.test.ts', '.d.ts')):
                continue
            files.append(relative)
        if not files:
            raise ValueError(f'No source files for {component}')
        snapshot = root / '.metrics/crap.edn'
        snapshot.unlink(missing_ok=True)
        subprocess.run([sys.executable, '-m', 'crapper', '--use-existing-coverage', *files], check=True, env=os.environ.copy())
        collected.extend(parse_snapshot(snapshot.read_text(encoding='utf-8'), component))
    Path(sys.argv[1]).write_text(json.dumps(collected, indent=2) + '\n', encoding='utf-8')


if __name__ == '__main__':
    try:
        main()
    except (ValueError, OSError, subprocess.CalledProcessError) as error:
        print(f'CRAP analysis failed: {error}', file=sys.stderr)
        sys.exit(1)
