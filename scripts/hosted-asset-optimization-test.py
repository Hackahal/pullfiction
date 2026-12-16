#!/usr/bin/env python3
"""Small authored fixtures, no client game bytes."""
import gzip
import json
from pathlib import Path
import struct
import tempfile
import unittest

from classic_world import pack, parts
from hosted_assets import ChunkWriter, audit
from hosted_asset_optimization import trim_wmo_group, repack_hosted_assets

BUILD = {'product':'fixture','version':'1','buildKey':'a'*32}


class OptimizationTests(unittest.TestCase):
    def test_prune_preserves_prepared_resources_appearance_and_runtime_formats(self):
        with tempfile.TemporaryDirectory() as tmp:
            source,dest=Path(tmp)/'source',Path(tmp)/'dest'
            writer=ChunkWriter(source,BUILD,chunk_bytes=16)
            values={'catalog:spells':b'{}','model:id:3':b'MD20model','world:raid.wdt':b'world',
                    'map:533':b'{}','read:id:1':b'BLP2texture','read:id:2':b'BLP1texture',
                    'read:fonts/a.ttf':b'\0\1\0\0font','read:dbfilesclient/required.db2':b'WDC5appearance',
                    'read:id:3':b'MD21rawmodel','read:unused.db2':b'WDC5unused','read:id:99':b'SKINunused'}
            for key,value in values.items(): writer.add(key,value)
            writer.finish(appearanceInputs=['read:dbfilesclient/required.db2'],status='ready',aliases={'character/a.m2':'id:3'})
            original=(source/'manifest.json').read_bytes()
            with self.assertRaisesRegex(ValueError,'outside'): repack_hosted_assets(source,source/'nested')
            report=repack_hosted_assets(source,dest)
            result=json.loads((dest/'manifest.json').read_bytes())
            self.assertEqual(set(report['removed']),{'read:id:3','read:unused.db2','read:id:99'})
            self.assertEqual(set(result['files']),set(values)-set(report['removed']))
            self.assertEqual(result['aliases'],{'character/a.m2':'id:3'})
            self.assertEqual((source/'manifest.json').read_bytes(),original)
            self.assertEqual(audit(dest)['status'],'verified')
            with self.assertRaises(FileExistsError): repack_hosted_assets(source,dest)

    def test_explicit_world_exclusion_and_replacement(self):
        with tempfile.TemporaryDirectory() as tmp:
            source,dest=Path(tmp)/'source',Path(tmp)/'dest'
            writer=ChunkWriter(source,BUILD,chunk_bytes=16)
            writer.add('world:exterior.adt',b'exterior'); writer.add('world:raid.wdt',b'old');writer.add('map:533',b'oldmap')
            writer.finish(appearanceInputs=[])
            report=repack_hosted_assets(source,dest,{'world:raid.wdt':b'new','map:533':b'newmap'},{'world:exterior.adt'})
            result=json.loads((dest/'manifest.json').read_bytes())
            self.assertEqual(report['removed'],['world:exterior.adt'])
            self.assertEqual(result['files']['world:raid.wdt']['bytes'],3)
            with self.assertRaisesRegex(ValueError,'Only explicit world'): repack_hosted_assets(source,Path(tmp)/'bad',excluded_world={'model:id:3'})


    def test_group_trim_keeps_header_unknown_and_repeated_layers_exact(self):
        from classic_world import chunks
        # Converted groups have the vertex-lighting flag set. An arbitrary
        # 0..67 header instead signals an unconverted mask-only color layer.
        header=bytes(range(8))+struct.pack('<I',4)+bytes(range(12,68))
        kept=[('MOVT',struct.pack('<9f',0,0,0,1,0,0,0,1,0)),
              ('MOVI',struct.pack('<3H',0,1,2)),('MOPY',b'\0\0'),
              ('MOTV',bytes(24)),('MOTV',bytes([1])*24),('MOCV',bytes([255])*12),
              ('MODR',b'props'),('MOLR',b'lights'),('MLIQ',b'liquid'),('UNKN',b'unknown')]
        children=kept+[('MOBN',b'bspnodes'),('MOBR',b'bspfaces'),('MPY2',struct.pack('<2H',0,0))]
        source=pack({'MVER':struct.pack('<I',17),'MOGP':header+b''.join(pack({t:b}) for t,b in children),'OTHR':b'outer'})
        result=trim_wmo_group(source); group=parts(result)['MOGP']
        self.assertEqual(group[:68],header)
        self.assertEqual(list(chunks(group[68:])),kept)
        self.assertEqual(parts(result)['OTHR'],b'outer')
        self.assertEqual(trim_wmo_group(result),result)
        self.assertEqual(trim_wmo_group(pack({'MOHD':b'root'})),pack({'MOHD':b'root'}))

    def test_group_trim_rejects_invalid_blend_mask(self):
        header = bytes(8)+struct.pack('<I',0x01000000)+bytes(56)
        body = pack({'MOVT':bytes(36), 'MOVI':struct.pack('<3H',0,1,2), 'MOPY':bytes(2),
                     'MOCV':b'short', 'MPY2':bytes(4)})
        with self.assertRaisesRegex(ValueError,'mask vertex count mismatch'):
            trim_wmo_group(pack({'MOGP':header+body}))

    def test_group_trim_rejects_unconverted_conflicting_or_truncated_input(self):
        base=pack({'MOVT':struct.pack('<9f',0,0,0,1,0,0,0,1,0),'MOVI':struct.pack('<3H',0,1,2)})
        mp=pack({'MPY2':struct.pack('<2H',0,0)})
        for body in (base+mp,base+mp+pack({'MOPY':b'\1\0'})):
            with self.assertRaises(ValueError): trim_wmo_group(pack({'MOGP':b'\0'*68+body}))
        with self.assertRaisesRegex(ValueError,'Truncated'): trim_wmo_group(pack({'MOGP':b'short'}))

    def test_repack_trims_groups_without_changing_resource_keys(self):
        with tempfile.TemporaryDirectory() as tmp:
            source,dest=Path(tmp)/'source',Path(tmp)/'dest'
            original=pack({'MOGP':b'\0'*68+pack({'MOBN':b'node','MOBR':b'face','UNKN':b'keep'})})
            writer=ChunkWriter(source,BUILD)
            writer.add('world:room_000.wmo',original);writer.finish()
            report=repack_hosted_assets(source,dest)
            result=json.loads((dest/'manifest.json').read_bytes())
            self.assertEqual(set(result['files']),{'world:room_000.wmo'})
            self.assertEqual(report['removed'],[])
            self.assertEqual(report['groupTables'],{'files':1,'savedBytes':24})
            self.assertEqual(audit(dest)['status'],'verified')

if __name__=='__main__': unittest.main()
