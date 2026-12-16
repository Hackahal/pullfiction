import struct
import unittest
from pathlib import Path
import pack_dependencies as audit

SOURCE = {'product':'wowf', 'version':'1.60.1.71346', 'buildKey':'a'*32}


class PackDependencies(unittest.TestCase):
    def test_source_proven_wmo_effect_keeps_its_own_consumer_in_global_inventory(self):
        catalog = {'source':SOURCE, 'effects':{'8':{'fileDataID':44,'assetFormat':'m2'},
                   '9':{'fileDataID':55,'assetFormat':'wmo'}}}
        catalogs = [(Path('graph.json'),catalog)]
        self.assertEqual(audit.inventory(catalogs,SOURCE),{44:['spell-effect:8']})
        self.assertEqual(audit.excluded_model_consumers(catalogs)[0]['consumer'],'world-WMO')
        self.assertEqual(audit.excluded_model_consumers(catalogs)[0]['fileDataID'],55)

    def test_inventory_deduplicates_categories_and_preserves_associations(self):
        catalog = {'source': SOURCE, 'models': {'1': {'fileDataID': 100}, '2': {'fileDataID': 0}},
                   'effects': {'3': {'fileDataID': 100}}, 'displays': {'4': {'models': [[{'file': 200}]]}},
                   'characterModelPaths': {'Character/test.m2': 100}}
        result = audit.inventory([(Path('catalog.json'), catalog)], SOURCE)
        self.assertEqual(list(result), [100, 200])
        self.assertEqual(result[100], ['creature:1', 'character:Character/test.m2', 'spell-effect:3'])
        with self.assertRaisesRegex(ValueError, 'build disagrees'):
            audit.inventory([(Path('catalog.json'), catalog)], dict(SOURCE, version='other'))

    def test_appearance_textures_include_creature_bakes_and_equipment(self):
        catalogs = [(Path('creatures'), {'source': SOURCE, 'models': {'3': {'fileDataID': 100}},
                    'displays': {'4': {'modelID': 3, 'textures': [55, 0], 'extraDisplayID': 7}},
                    'extras': {'7': {'bakeFileDataID': 56}}}),
                    (Path('items'), {'source': SOURCE, 'displays': {'5': {
                        'models': [[{'file': 100}]], 'textures': [[{'file': 57}]]}}})]
        textures = audit.appearance_dependencies(catalogs)
        self.assertEqual(textures, {100: {55, 56, 57}})

    def test_modern_texture_and_doodad_refs_are_deduplicated(self):
        material = bytearray(64)
        struct.pack_into('<I', material, 12, 123)
        refs = audit.root_dependencies({'MOMT': material, 'GFID': struct.pack('<2I', 55, 55),
                                        'MODI': struct.pack('<I', 123)})
        self.assertEqual(refs, ['id:123', 'id:55'])

    def test_terrain_model_references_are_tracked_without_copying_assets(self):
        record = bytearray(36)
        struct.pack_into('<I', record, 0, 777)
        struct.pack_into('<H', record, 34, 0x40)
        self.assertEqual(audit.object_dependencies({'MDDF': bytes(record)}), ['id:777'])


if __name__ == '__main__':
    unittest.main()
