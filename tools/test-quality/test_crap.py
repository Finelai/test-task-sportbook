import unittest
from crap import parse_snapshot

class SnapshotTest(unittest.TestCase):
    def test_preserves_fractions(self):
        data = '{:entries [{:name "Price" :namespace "line" :complexity 5 :coverage 45.25 :crap 9.1594}]}'
        self.assertEqual(parse_snapshot(data, 'line'), [{'component': 'line', 'namespace': 'line', 'name': 'Price', 'complexity': 5, 'coveragePct': 45.25, 'score': 9.1594}])

    def test_rejects_damaged_or_incomplete_data(self):
        for data in ('', '{:entries [', '{:entries [{:name "bad"}]}', '{:entries [{:name "bad" :namespace "x" :complexity 1 :coverage nil :crap nil}]}'):
            with self.subTest(data=data), self.assertRaises(ValueError):
                parse_snapshot(data, 'line')
