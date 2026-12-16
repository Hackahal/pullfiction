import runpy
import struct
import unittest
from pathlib import Path

collect = runpy.run_path(str(Path(__file__).with_name("plan-areas.py")))["collect"]


def bits(value):
    return struct.unpack("<I", struct.pack("<f", value))[0]


def fixed(value):
    return dict(Radius=bits(value), RadiusMax=bits(value), RadiusPerLevel=0, RadiusMin=0)


class PlanAreas(unittest.TestCase):
    def setUp(self):
        self.row = dict(SpellID=10, Effect=2, EffectIndex=0, DifficultyID=0, EffectChainTargets=0,
                        ImplicitTarget=[24, 0], EffectRadiusIndex=[1, 0])
        self.tables = dict(SpellEffect={1: self.row}, SpellRadius={1: fixed(15), 2: fixed(10)},
                           SpellTargetRestrictions={1: dict(SpellID=10, ConeDegrees=bits(120), MaxTargets=0, Width=0)},
                           AreaTriggerCreateProperties={}, AreaTriggerSphere={})

    def test_multi_effect_cone(self):
        self.tables["SpellEffect"][2] = dict(self.row, EffectIndex=1, Effect=6, EffectAura=118, EffectRadiusIndex=[2, 0])
        self.assertEqual(collect(self.tables), {10: dict(angle=120, radii=[15, 10])})

    def test_scatter_distance_is_never_the_ground_area(self):
        self.row.update(Effect=179, EffectMiscValue=[123, 0], ImplicitTarget=[18, 91], EffectRadiusIndex=[0, 1])
        self.assertEqual(collect(self.tables), {})
        self.tables["AreaTriggerCreateProperties"][123] = dict(ShapeType=0, StartShapeID=22)
        self.tables["AreaTriggerSphere"][22] = dict(MaxRadius=bits(4))
        self.assertEqual(collect(self.tables), {10: dict(angle=0, radii=[4])})

    def test_competing_difficulties_or_chain_ranges_are_suppressed(self):
        self.tables["SpellEffect"][2] = dict(self.row, DifficultyID=3, EffectRadiusIndex=[2, 0])
        self.assertEqual(collect(self.tables), {})
        del self.tables["SpellEffect"][2]
        self.row.update(EffectChainTargets=3)
        self.assertEqual(collect(self.tables), {})


if __name__ == "__main__":
    unittest.main()
