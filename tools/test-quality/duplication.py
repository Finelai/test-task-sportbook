import json
from pathlib import Path, PurePosixPath
import subprocess
import sys
from edn_format import Keyword, loads

ROOTS = (('services/line', '.go'), ('services/bets', '.go'), ('services/wallet', '.go'), ('apps/web/src', '.ts'))


def selected(relative):
    path = PurePosixPath(relative)
    if path.is_absolute() or '..' in path.parts or any(part in ('integration', 'generated', 'generator', 'generators', 'codegen', 'node_modules') for part in path.parts) or '/internal/postgres/db/' in relative or path.name.endswith(('_test.go', '.test.ts', '.d.ts')) or path.name.startswith(('generate_', 'generator_')):
        return False
    return any(relative.startswith(root + '/') and relative.endswith(ext) for root, ext in ROOTS)


def select_files(root):
    result = []
    for directory, ext in ROOTS:
        for path in sorted((root / directory).rglob('*' + ext)):
            relative = path.relative_to(root).as_posix()
            if selected(relative) and path.is_file():
                if ext == '.go' and 'Code generated' in path.read_text(encoding='utf-8', errors='replace')[:2048]:
                    continue
                result.append(relative)
    return result


def parse_snapshot(text):
    try:
        entries = loads(text, write_ply_tables=False)[Keyword('candidates')]
        if type(entries).__name__ != 'ImmutableList':
            raise ValueError('candidates must be a vector')
        candidates = {}
        for entry in entries:
            language, score = entry[Keyword('language')], entry[Keyword('score')]
            if language not in ('go', 'typescript') or type(score) not in (int, float) or not 0 <= score <= 1:
                raise ValueError('invalid candidate')
            sides = []
            for name in ('left', 'right'):
                side = entry[Keyword(name)]
                file, start, end = side[Keyword('file')], side[Keyword('start-line')], side[Keyword('end-line')]
                if not isinstance(file, str) or not selected(file) or not file.endswith('.go' if language == 'go' else '.ts') or type(start) is not int or type(end) is not int or start < 1 or end < start:
                    raise ValueError('invalid candidate location')
                sides.append((file, start, end))
            left, right = sorted(sides)
            if left == right:
                raise ValueError('candidate compares a position to itself')
            key = (language, left, right)
            candidates[key] = max(score, candidates.get(key, 0))
        return [dict(language=language, score=score, left=dict(file=left[0], startLine=left[1], endLine=left[2]), right=dict(file=right[0], startLine=right[1], endLine=right[2])) for (language, left, right), score in sorted(candidates.items())]
    except Exception as error:
        raise ValueError('Invalid Dryer EDN snapshot') from error


def main():
    if len(sys.argv) != 2:
        raise ValueError('Expected output path')
    root = Path.cwd()
    files = select_files(root)
    if not files:
        raise ValueError('No source files selected')
    snapshot = root / '.metrics/dry.edn'
    snapshot.unlink(missing_ok=True)
    subprocess.run([sys.executable, '-m', 'dryer', '--threshold', '0.80', '--min-lines', '4', '--min-nodes', '20', *files], check=True)
    Path(sys.argv[1]).write_text(json.dumps(parse_snapshot(snapshot.read_text(encoding='utf-8')), indent=2) + '\n', encoding='utf-8')


if __name__ == '__main__':
    try:
        main()
    except (ValueError, OSError, subprocess.CalledProcessError) as error:
        print(f'Duplication analysis failed: {error}', file=sys.stderr)
        sys.exit(1)
