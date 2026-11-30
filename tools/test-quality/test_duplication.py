import tempfile
import unittest
from pathlib import Path
from duplication import parse_snapshot, select_files


class DuplicationTest(unittest.TestCase):
    def test_normalizes_and_deduplicates_reversed_pairs(self):
        left = '{:file "services/line/a.go" :start-line 1 :end-line 5}'
        right = '{:file "services/bets/b.go" :start-line 3 :end-line 8}'
        data = '{:candidates [{:language "go" :score 0.8 :left ' + left + ' :right ' + right + '} {:language "go" :score 0.8 :left ' + right + ' :right ' + left + '}]}'
        result = parse_snapshot(data)
        self.assertEqual(len(result), 1)
        self.assertEqual(result[0]['left']['file'], 'services/bets/b.go')
        self.assertEqual(result[0]['score'], 0.8)

    def test_rejects_invalid_snapshots(self):
        for data in ('', '{:candidates [', '{:candidates [{:language "go" :score 1.5}]}'):
            with self.subTest(data=data), self.assertRaises(ValueError):
                parse_snapshot(data)

    def test_excludes_generated_tests_and_integration(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            names = ['services/line/a.go', 'services/bets/b.go', 'services/line/internal/postgres/db/x.go', 'services/line/integration/x.go', 'services/line/a_test.go', 'apps/web/src/shared/api/generated/a.ts', 'apps/web/src/shared/lib/a.ts', 'apps/web/src/shared/lib/a.test.ts', 'apps/web/src/shared/lib/a.d.ts']
            for name in names:
                p = root / name
                p.parent.mkdir(parents=True, exist_ok=True)
                p.write_text('source')
            self.assertEqual(select_files(root), ['services/line/a.go', 'services/bets/b.go', 'apps/web/src/shared/lib/a.ts'])
