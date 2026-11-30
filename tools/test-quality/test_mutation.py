import unittest
from mutation import summarize_snapshot, read_snapshots


class MutationSnapshotTest(unittest.TestCase):
    def test_sums_forms_and_preserves_uncovered(self):
        data = '{:version 1 :namespace "pkg" :forms [{:killed 2 :survived 1 :uncovered 0 :sites 3} {:killed 1 :survived 0 :uncovered 2 :sites 3}]}'
        self.assertEqual(summarize_snapshot(data), (3, 1, 2))

    def test_rejects_corrupt_or_inconsistent_snapshots(self):
        for data in ('', '{:forms [', '{:version 1 :namespace "pkg" :forms [{:killed -1 :survived 0 :uncovered 0 :sites 0}]}', '{:version 1 :namespace "pkg" :forms [{:killed 1 :survived 0 :uncovered 0 :sites 2}]}'):
            with self.subTest(data=data), self.assertRaises(ValueError):
                summarize_snapshot(data)

    def test_failed_baseline_removes_stale_snapshot_and_publishes_nothing(self):
        import os
        import sys
        import tempfile
        from pathlib import Path
        from unittest.mock import patch
        import mutation

        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            for relative in ('target/coverage/go/coverage.out', 'target/coverage/typescript/lcov.info', 'services/line/a.go', '.metrics/mutate/old.edn'):
                path = root / relative
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_text('old')
            old = os.getcwd()
            try:
                os.chdir(root)
                with patch.object(sys, 'argv', ['mutation.py', str(root / 'result.json'), 'services/line/a.go', 'b', 'c', 'd']), patch.object(mutation.subprocess, 'run') as run:
                    run.return_value.returncode = 2
                    with self.assertRaises(ValueError):
                        mutation.main()
                self.assertFalse((root / '.metrics/mutate/old.edn').exists())
                self.assertFalse((root / 'result.json').exists())
            finally:
                os.chdir(old)

    def test_finds_namespaces_in_nested_directories(self):
        from pathlib import Path
        import tempfile
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            nested = root / 'example.com/pkg.edn'
            nested.parent.mkdir()
            nested.write_text('{:version 1 :namespace "pkg" :forms [{:killed 1 :survived 0 :uncovered 0 :sites 1}]}')
            self.assertEqual(read_snapshots(root), (1, 0, 0))
