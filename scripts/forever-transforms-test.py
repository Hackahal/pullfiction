import runpy
import unittest
from pathlib import Path

reader = runpy.run_path(str(Path(__file__).with_name('forever-transforms.py')))


def effect(spell, entry, difficulty=0, kind=6, aura=56):
    return {'Effect': kind, 'EffectAura': aura, 'SpellID': spell,
            'DifficultyID': difficulty, 'EffectMiscValue': [entry, 118]}


class ForeverTransformTest(unittest.TestCase):
    def test_only_direct_positive_unambiguous_transforms(self):
        rows = [effect(6, 105), effect(4, 101), effect(4, 101, difficulty=2),
                effect(5, 103), effect(5, 104, difficulty=2),
                effect(7, 106, difficulty=2), effect(8, 0), effect(9, -1),
                effect(10, 123, kind=1), effect(11, 124, aura=3)]
        self.assertEqual(list(reader['references'](rows).items()), [(4, 101), (6, 105)])

    def test_emits_numeric_reference_and_section_coverage(self):
        coverage = {'includedRecords': 2, 'sourceRecords': 3}
        output = reader['render']('1.60.1.1', [effect(4, 101)], reader['SPELL_EFFECT_LAYOUT'], coverage)
        self.assertIn('export const transformVersion = "1.60.1.1";', output)
        self.assertIn('2 of 3 records readable', output)
        self.assertIn('  4: 101,', output)
        self.assertNotIn('118', output)
        with self.assertRaises(reader['DB2Error']):
            reader['render']('1.60.1.1', [effect(4, 0)], reader['SPELL_EFFECT_LAYOUT'], coverage)


if __name__ == '__main__':
    unittest.main()
