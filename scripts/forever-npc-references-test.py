import unittest

from forever_npc_references import npc


class ReferenceTests(unittest.TestCase):
    def resolve(self, weights, later=None):
        rows = [dict(product='wowf', npc_id=10, display_id=i + 1, order_index=i,
                     probability=weight, scale=1) for i, weight in enumerate(weights)]
        document = dict(type='npc', product='wowf', id=10, children=dict(npc_display=rows[::-1]),
                        entity=dict(product='wowf', id=10, added_in_build=71346, removed_in_build=None),
                        history=[dict(build=71346, version='1.60.1.71346')])
        if later:
            document['history'].insert(0, later)
        return npc(document, 71346, {'1': {'modelID': 1}, '2': {'modelID': 2}},
                   {'1': {'fileDataID': 123}, '2': {'fileDataID': 456}})

    def test_only_one_eligible_display(self):
        self.assertEqual(self.resolve([0, 1]), ('10', [[2, 1, 456]]))
        self.assertEqual(self.resolve([1, 0]), ('10', [[1, 1, 123]]))

    def test_only_verified_health_changes_can_postdate_catalog(self):
        later = dict(build=71427, version='1.60.1.71427', change_kind=1, diff='{"health_multiplier":[5.6,7]}')
        self.assertEqual(self.resolve([1], later), ('10', [[1, 1, 123]]))
        for diff in [None, '{}', '{"health_multiplier":[5.6,7],"scale":[1,2]}']:
            with self.assertRaises(ValueError):
                self.resolve([1], dict(later, diff=diff))

    def test_mixed_models_or_uncertain_weights_still_rejected(self):
        for weights in [[1, 1], [0, 0], [.2, .8], [0, .8], [0, 2]]:
            with self.assertRaises(ValueError):
                self.resolve(weights)


if __name__ == '__main__':
    unittest.main()
