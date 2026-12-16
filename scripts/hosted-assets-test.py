#!/usr/bin/env python3
"""Portable fixtures for hosted chunks. No client game bytes are needed."""
import gzip
from contextlib import ExitStack
import importlib.util
from unittest.mock import patch
import json
import hosted_assets as hosted
from pathlib import Path
import tempfile
import unittest
from hosted_assets import ChunkWriter, audit, digest, json_bytes, revision

BUILD = {'product':'wow_classic_era','version':'1.15.9.70576','buildKey':'a'*32}

class ForeverInputs(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        spec = importlib.util.spec_from_file_location('prepare_forever', Path(__file__).with_name('prepare-hosted-assets.py'))
        cls.producer = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(cls.producer)

    def test_transform_templates_use_the_hosted_build_and_readable_sections(self):
        source = {'product':'wowf', 'version':'1.60.1.71346', 'buildKey':'a'*32}
        catalog = {'source':dict(source)}
        tools = self.producer.transform_tools
        rows = [{'Effect':6, 'EffectAura':56, 'SpellID':99, 'DifficultyID':0,
                 'EffectMiscValue':[123, 88]}]
        coverage = {'sourceRecords':4, 'includedRecords':3}
        with patch.object(tools, 'load_effects', return_value=(rows, tools.SPELL_EFFECT_LAYOUT, coverage)) as read:
            era = {'source':BUILD}
            self.producer.add_transform_templates(None, BUILD, era)
            self.assertEqual(era, {'source':BUILD})
            with self.assertRaises(ValueError):
                self.producer.add_transform_templates(None, source, era)
            read.assert_not_called()
            self.producer.add_transform_templates(None, source, catalog)
            result = json.loads(json_bytes(catalog))
            self.assertEqual(result['transformTemplates'], {'99':123})
            self.assertEqual(result['transformCoverage'], dict(coverage, layout=tools.SPELL_EFFECT_LAYOUT))
        invalid = {'source':source}
        with patch.object(tools, 'load_effects', return_value=(rows, 'unknown', coverage)):
            with self.assertRaisesRegex(ValueError, 'Unsupported Forever SpellEffect'):
                self.producer.add_transform_templates(None, source, invalid)
            self.assertNotIn('transformTemplates', invalid)

    def test_runtime_skin_aliases_must_agree_across_all_displays_of_a_file(self):
        catalog = {'models': {1: {'fileDataID': 44}, 2: {'fileDataID': 44}},
                   'displays': {100: {'modelID': 1, 'textures': [7, 7, 7]},
                                101: {'modelID': 2, 'textures': [8, 9, 8]}}}
        self.assertEqual(self.producer.identical_creature_skins(catalog), {'id:44': {13}})
        catalog['displays'][102] = {'modelID': 1, 'textures': [0, 0, 0]}
        self.assertEqual(self.producer.identical_creature_skins(catalog), {})

    def test_selects_only_active_matching_product_and_build(self):
        assets = self.producer.assets
        header = 'Active!DEC:1|Product!STRING:0|Version!STRING:0|Build Key!HEX:16\n'
        era = '1|wow_classic_era|1.15.9.70576|' + 'a'*32 + '\n'
        forever = '1|wowf|1.60.1.71346|' + 'b'*32 + '\n'
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp)/'.build.info'
            path.write_text(header + era + forever)
            self.assertEqual(assets.client_build(path.parent), BUILD)
            self.assertEqual(assets.client_build(path.parent, 'wowf')['version'], '1.60.1.71346')
            for rows in ('', forever+forever, '0'+forever[1:], forever.replace('1.60.1', '1.15.9')):
                path.write_text(header + era + rows)
                with self.assertRaises(assets.AssetError):
                    assets.client_build(path.parent, 'wowf')

    def test_listfile_binds_only_startup_files(self):
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp)/'test.csv'
            path.write_text('1;dbfilesclient/map.db2\n2;Textures/Moon.blp\n')
            self.assertEqual(self.producer.boot_file_ids(path), {'textures/moon.blp':2})
            path.write_text('2;textures/moon.blp\n3;textures/moon.blp\n')
            with self.assertRaisesRegex(ValueError, 'Conflicting'):
                self.producer.boot_file_ids(path)

    def test_check_reports_scene_inputs_independently_of_maps(self):
        producer = self.producer
        class Fixture:
            def read(self, name):
                if name == 'textures/moon.blp':
                    raise producer.assets.AssetError('Missing')
                return b'BLP2'
        rows = {2981:{'Directory':'2981','WdtFileDataID':7096265}}
        raids = [{'map':3052, 'directory':'3052', 'name':'Barrow'}, {'map':2981, 'directory':'2981', 'name':'Hyjal'}]
        tactical = {'tiles':[{'resource':'id:1'}]*2, 'floors':[{'indices':[0,1,2]}]}
        with patch.object(producer, 'named_table', return_value=(rows,'')), \
             patch.object(producer, 'convert_raid', return_value=(tactical,264)):
            report = producer.check_raids(Fixture(), {'product':'wowf', 'version':'1.60.1.71346'}, raids)
        self.assertEqual([row['status'] for row in report['maps']], ['failed','converted'])
        self.assertEqual(report['maps'][1]['textures'], 1)
        self.assertEqual(report['missingBootResources'], ['textures/moon.blp'])


class HostedTests(unittest.TestCase):
    def make(self, path):
        writer = ChunkWriter(path, BUILD, chunk_bytes=8)
        writer.add('read:id:1', b'abcdefghijklmnopq')
        writer.add('catalog:test', b'{}')
        writer.add('read:empty', b'')
        return writer, writer.finish(status='complete', appearanceInputs=['read:id:1'])

    def rewrite(self, path, manifest):
        manifest['revision'] = revision(manifest)
        (path/'manifest.json').write_bytes(json_bytes(manifest))

    def test_split_and_determinism(self):
        with tempfile.TemporaryDirectory() as temp:
            a,b = Path(temp)/'a',Path(temp)/'b'
            _, first = self.make(a); _, second = self.make(b)
            self.assertEqual(first,second)
            self.assertEqual(len(first['files']['read:id:1']['parts']),3)
            self.assertEqual(audit(a)['files'],3)
            for chunk in first['chunks']:
                self.assertEqual((a/'chunks'/(chunk+'.bin.gz')).read_bytes(), (b/'chunks'/(chunk+'.bin.gz')).read_bytes())

    def test_identical_payload_aliases_share_pending_and_flushed_parts(self):
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp)/'out'
            writer = ChunkWriter(path,BUILD,chunk_bytes=8,max_bytes=17)
            payload = b'abcdefghijklmnopq'
            writer.add('read:first',payload)
            pending = bytes(writer.pending)
            writer.add('model:second',payload)
            self.assertEqual(writer.total,len(payload))
            self.assertEqual(bytes(writer.pending),pending)
            first = writer.manifest['files']['read:first']
            second = writer.manifest['files']['model:second']
            self.assertEqual(first,second)
            self.assertIsNot(first['parts'],second['parts'])
            self.assertTrue(all(a is not b for a,b in zip(first['parts'],second['parts'])))
            manifest = writer.finish()
            self.assertEqual(first,second)
            self.assertTrue(all(part['chunk'] for part in second['parts']))
            self.assertEqual(sum(row['rawBytes'] for row in manifest['chunks'].values()),len(payload))
            self.assertEqual(audit(path)['files'],2)

    def test_resumed_writer_rebuilds_dedup_index_and_handles_empty_aliases(self):
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp)/'out'
            writer = ChunkWriter(path,BUILD,chunk_bytes=8,max_bytes=9)
            writer.add('read:first',b'abcdefghi')
            writer.add('read:empty',b'')
            writer.flush()
            before = {p.name:p.read_bytes() for p in (path/'chunks').iterdir()}
            # Match the existing producer checkpoint restore, including absence
            # of fields introduced by later ChunkWriter versions.
            restored = ChunkWriter.__new__(ChunkWriter)
            restored.output, restored.limit = path, writer.limit
            restored.max_bytes, restored.max_files = writer.max_bytes, writer.max_files
            restored.pending, restored.references, restored.total = bytearray(), [], writer.total
            restored.manifest = json.loads(json_bytes(writer.manifest))
            restored.add('model:alias',b'abcdefghi')
            restored.add('read:also-empty',b'')
            manifest = restored.finish()
            self.assertEqual(restored.total,9)
            self.assertEqual(manifest['files']['read:first'],manifest['files']['model:alias'])
            self.assertEqual(manifest['files']['read:also-empty']['parts'],[])
            self.assertEqual(before,{p.name:p.read_bytes() for p in (path/'chunks').iterdir()})
            self.assertEqual(audit(path)['files'],4)

    def test_fresh_integer_catalog_keys_retain_creature_skin_and_bake_closure(self):
        spec = importlib.util.spec_from_file_location('prepare_catalog_fixture',Path(__file__).with_name('prepare-hosted-assets.py'))
        producer = importlib.util.module_from_spec(spec); spec.loader.exec_module(producer)
        creature = {'source':BUILD,'models':{205:{'fileDataID':101}},
            'displays':{8269:{'modelID':205,'textures':[124950,0],'extraDisplayID':30}},
            'extras':{30:{'bakeFileDataID':88}}}
        pairs = producer.normalized_catalog_pairs({'creatures':creature})
        self.assertIn(101,producer.pack_dependencies.inventory(pairs,BUILD))
        self.assertEqual(producer.pack_dependencies.appearance_dependencies(pairs),{101:{124950,88}})
        self.assertEqual(producer.creature_texture_resources(creature),[88,124950])
        # Source textures still seed when an optional display model is absent.
        creature['models'] = {}
        self.assertEqual(producer.creature_texture_resources(creature),[88,124950])

    def test_corruption(self):
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp)/'out'; _, manifest = self.make(path)
            chunk = next(iter(manifest['chunks']))
            (path/'chunks'/(chunk+'.bin.gz')).write_bytes(b'broken')
            with self.assertRaisesRegex(ValueError,'integrity'): audit(path)

    def test_bounds_and_resource_hash(self):
        for mutation in ('bounds','hash','length'):
            with self.subTest(mutation=mutation), tempfile.TemporaryDirectory() as temp:
                path = Path(temp)/'out'; _, manifest = self.make(path)
                entry = manifest['files']['read:id:1']
                if mutation=='bounds': entry['parts'][0]['offset']=999
                elif mutation=='hash': entry['sha256']='0'*64
                else: entry['bytes']+=1
                self.rewrite(path,manifest)
                with self.assertRaises(ValueError): audit(path)

    def test_revision_and_missing_appearance(self):
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp)/'out'; _, manifest = self.make(path)
            manifest['appearanceInputs'].append('read:absent')
            (path/'manifest.json').write_bytes(json_bytes(manifest))
            with self.assertRaisesRegex(ValueError,'revision'): audit(path)
            self.rewrite(path, manifest)
            with self.assertRaisesRegex(ValueError,'appearance'): audit(path)

    def test_symlinks(self):
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp)/'out'; self.make(path)
            try:
                (path/'link').symlink_to(path/'manifest.json')
            except OSError as error:
                if getattr(error, 'winerror', None) == 1314:
                    self.skipTest('Windows has not granted symlink creation to this process')
                raise
            with self.assertRaisesRegex(ValueError,'Symlinks'): audit(path)

    def test_limits_and_changed_resource(self):
        with tempfile.TemporaryDirectory() as temp:
            writer = ChunkWriter(Path(temp)/'out',BUILD,chunk_bytes=8,max_bytes=10,max_files=2)
            writer.add('read:id:1',b'12345')
            with self.assertRaisesRegex(ValueError,'changed'): writer.add('read:id:1',b'54321')
            with self.assertRaisesRegex(ValueError,'budget'): writer.add('read:id:2',b'123456')
            writer.add('read:id:2',b'12345')
            with self.assertRaisesRegex(ValueError,'budget'): writer.add('read:id:3',b'')

    def test_required_source_failure_has_no_manifest(self):
        spec = importlib.util.spec_from_file_location('prepare_hosted_fixture',Path(__file__).with_name('prepare-hosted-assets.py'))
        producer = importlib.util.module_from_spec(spec); spec.loader.exec_module(producer)
        catalogs = {kind:{'source':BUILD} for kind in ('spells','creatures','items','characters','world')}
        catalogs['creatures']['characterModelPaths'] = {}
        snapshot = {'manifest':{'status':'complete'},'catalogs':catalogs}
        class Storage:
            def read(self,name):
                if name=='fonts/frizqt__.ttf': raise producer.assets.AssetError('Missing required font')
                return b'fixture table'
        class Appearance:
            def __init__(self,*args):
                self.tables = {'ChrCustomizationMaterial':{},'TextureFileData':{}}
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp)/'out'
            with patch.object(producer.catalog_tools,'snapshot_catalogs',return_value=snapshot), patch.object(producer.catalog_tools,'prefix_reader',return_value=None), patch.object(producer.pack_dependencies,'inventory',return_value={77:[]}), patch.object(producer.pack_dependencies,'appearance_dependencies',return_value={}), patch.object(producer.pack_dependencies,'excluded_model_consumers',return_value=[]), patch.object(producer,'lighting_catalog',return_value={'source':BUILD}), patch.object(producer,'talent_catalog',return_value={'source':BUILD}), patch.object(producer,'Characters',Appearance), patch.object(producer,'named_table',return_value=({},'')):
                with self.assertRaisesRegex(producer.assets.AssetError,'Missing required'):
                    producer.prepare(Storage(),BUILD,path,[])
            self.assertFalse((path/'manifest.json').exists())
            self.assertEqual(json.loads(Path(str(path)+'.failure.json').read_bytes())['status'],'failed')
            self.assertEqual(set(json.loads(Path(str(path)+'.checkpoint.json').read_bytes())['manifest']),{'schema','build','chunks','files'})
            # The same build can resume after the required local input becomes
            # available; globally missing optional models remain explicit.
            class RepairedStorage:
                def read(self,name):
                    if name=='id:77': raise producer.assets.AssetError('Missing optional model')
                    return b'fixture table'
            with patch.object(producer.catalog_tools,'snapshot_catalogs',return_value=snapshot), patch.object(producer.catalog_tools,'prefix_reader',return_value=None), patch.object(producer.pack_dependencies,'inventory',return_value={77:['creature:fixture']}), patch.object(producer.pack_dependencies,'appearance_dependencies',return_value={}), patch.object(producer.pack_dependencies,'excluded_model_consumers',return_value=[]), patch.object(producer,'lighting_catalog',return_value={'source':BUILD}), patch.object(producer,'talent_catalog',return_value={'source':BUILD}), patch.object(producer,'Characters',Appearance), patch.object(producer,'named_table',return_value=({},'')):
                manifest, report = producer.prepare(RepairedStorage(),BUILD,path,[],resume=True)
            self.assertEqual(manifest['status'],'ready')
            self.assertEqual(manifest['unsupported']['id:77']['references'],['creature:fixture'])
            self.assertNotIn('model:id:77',manifest['files'])
            self.assertTrue(Path(str(path)+'.report.json').is_file())
            self.assertEqual(report['status'],'verified')
            self.assertEqual(audit(path)['status'],'verified')

    def test_finish_audit_and_report_failures_resume_from_clean_prefinalization_checkpoint(self):
        spec=importlib.util.spec_from_file_location('prepare_finalization_fixture',Path(__file__).with_name('prepare-hosted-assets.py'))
        producer=importlib.util.module_from_spec(spec);spec.loader.exec_module(producer)
        catalogs={kind:{'source':BUILD} for kind in ('spells','creatures','items','characters','world')}
        catalogs['creatures']['characterModelPaths']={}
        snapshot={'manifest':{'status':'complete'},'catalogs':catalogs}
        class Storage:
            def read(self,name):return b'fixture table'
        class Appearance:
            def __init__(self,*args):self.tables={'ChrCustomizationMaterial':{},'TextureFileData':{}}
        for phase in ('finish','audit','report'):
            with self.subTest(phase=phase),tempfile.TemporaryDirectory() as temp,ExitStack() as mocks:
                path=Path(temp)/'prepared';checkpoint=Path(str(path)+'.checkpoint.json')
                for target,attribute,value in (
                    (producer.catalog_tools,'snapshot_catalogs',snapshot),
                    (producer.catalog_tools,'prefix_reader',None),
                    (producer.pack_dependencies,'inventory',{}),
                    (producer.pack_dependencies,'appearance_dependencies',{}),
                    (producer.pack_dependencies,'excluded_model_consumers',[]),
                    (producer,'lighting_catalog',{'source':BUILD}),
                    (producer,'talent_catalog',{'source':BUILD}),
                    (producer,'named_table',({},'')),
                ):mocks.enter_context(patch.object(target,attribute,return_value=value))
                mocks.enter_context(patch.object(producer,'Characters',Appearance))
                original_finish=producer.ChunkWriter.finish
                original_write=Path.write_bytes
                checkpoint_before=[]
                failure=OSError('Injected '+phase+' finalization failure')
                def finish(writer,**metadata):
                    checkpoint_before.append(checkpoint.read_bytes())
                    return original_finish(writer,**metadata)
                def write(target,data):
                    if phase=='report' and target==Path(str(path)+'.failure.json'):
                        raise OSError('Injected failure-evidence write failure')
                    if ((phase=='finish' and target==path/'manifest.json')
                            or (phase=='report' and target==Path(str(path)+'.report.json'))):
                        original_write(target,b'partial final output')
                        raise failure
                    return original_write(target,data)
                with ExitStack() as faults:
                    faults.enter_context(patch.object(producer.ChunkWriter,'finish',finish))
                    faults.enter_context(patch.object(Path,'write_bytes',write))
                    if phase=='audit':faults.enter_context(patch.object(producer,'audit',side_effect=failure))
                    with self.assertRaises(OSError) as caught:producer.prepare(Storage(),BUILD,path,[])
                self.assertIs(caught.exception,failure)
                self.assertEqual(len(checkpoint_before),1)
                self.assertEqual(checkpoint.read_bytes(),checkpoint_before[0])
                self.assertEqual(set(json.loads(checkpoint.read_bytes())['manifest']),{'schema','build','chunks','files'})
                self.assertFalse((path/'manifest.json').exists())
                manifest,report=producer.prepare(Storage(),BUILD,path,[],resume=True)
                self.assertEqual(manifest['status'],'ready')
                self.assertEqual(report['status'],'verified')
                self.assertEqual(audit(path)['status'],'verified')

    def test_prepared_output_removes_unsupported_only_chunks_and_preserves_shared_slices(self):
        spec = importlib.util.spec_from_file_location('prepare_pruning_fixture',Path(__file__).with_name('prepare-hosted-assets.py'))
        producer = importlib.util.module_from_spec(spec); spec.loader.exec_module(producer)
        for shared_pending in (False,True):
            with self.subTest(shared_pending=shared_pending), tempfile.TemporaryDirectory() as temp:
                path = Path(temp)/'prepared'
                writer = ChunkWriter(path,BUILD,chunk_bytes=4)
                writer.add('model:unsupported',b'DROP')
                exclusive = writer.manifest['files']['model:unsupported']['parts'][0]['chunk']
                writer.add('model:unsupported-shared',b'KEEP')
                writer.add('model:supported-shared',b'KEEP')
                shared = writer.manifest['files']['model:supported-shared']['parts'][0]['chunk']
                writer.add('read:supported',b'GOOD')
                writer.add('model:unsupported-mixed',b'BAD')
                writer.add('read:supported-mixed',b'g')
                mixed = writer.manifest['files']['read:supported-mixed']['parts'][0]['chunk']
                writer.add('model:unsupported-pending',b'xx')
                if shared_pending: writer.add('read:supported-pending',b'xx')
                # A resumed producer may have written a chunk after its last
                # checkpoint; it is also unreferenced fresh output, not history.
                orphan = gzip.compress(b'authored checkpoint orphan',mtime=0)
                orphan_sha = digest(orphan)
                (path/'chunks'/(orphan_sha+'.bin.gz')).write_bytes(orphan)
                for key in ('model:unsupported','model:unsupported-shared','model:unsupported-mixed','model:unsupported-pending'):
                    writer.manifest['files'].pop(key)
                producer.prune_prepared_chunks(writer)
                manifest = writer.finish(appearanceInputs=[])
                reachable = {part['chunk'] for entry in manifest['files'].values() for part in entry['parts']}
                physical = {p.name[:-7] for p in (path/'chunks').iterdir()}
                self.assertEqual(physical,reachable)
                self.assertEqual(set(manifest['chunks']),reachable)
                self.assertNotIn(exclusive,physical)
                self.assertNotIn(orphan_sha,physical)
                self.assertIn(shared,physical)
                self.assertIn(mixed,physical)
                self.assertEqual(len(physical),4 if shared_pending else 3)
                self.assertEqual(audit(path)['status'],'verified')
                producer.prune_prepared_chunks(writer)  # Safe to resume/repeat.
                self.assertEqual({p.name[:-7] for p in (path/'chunks').iterdir()},reachable)

    def test_checkpoint_orders_chunk_and_checkpoint_persistence(self):
        spec = importlib.util.spec_from_file_location('prepare_sync_fixture',Path(__file__).with_name('prepare-hosted-assets.py'))
        producer = importlib.util.module_from_spec(spec);spec.loader.exec_module(producer)
        with tempfile.TemporaryDirectory() as temp:
            path=Path(temp)/'pack'; checkpoint=Path(temp)/'pack.checkpoint.json'
            writer=ChunkWriter(path,BUILD,chunk_bytes=8)
            writer.add('read:pending',b'fixture')
            events=[]
            original_file,original_dir,original_replace=hosted.sync_file,hosted.sync_directory,hosted.replace_file
            def file_sync(fd): events.append(('file',None));return original_file(fd)
            def directory_sync(directory): events.append(('directory',Path(directory)));return original_dir(directory)
            def replace(source,destination): events.append(('replace',Path(destination)));return original_replace(source,destination)
            with patch.object(hosted,'sync_file',side_effect=file_sync),patch.object(hosted,'sync_directory',side_effect=directory_sync),patch.object(hosted,'replace_file',side_effect=replace):
                producer.write_checkpoint(writer,checkpoint,{'manifest':writer.manifest})
            chunk=next(iter(writer.manifest['chunks']))
            chunk_replace=events.index(('replace',path/'chunks'/(chunk+'.bin.gz')))
            chunk_directory=events.index(('directory',path/'chunks'))
            checkpoint_replace=events.index(('replace',checkpoint))
            checkpoint_directory=next(i for i,event in enumerate(events) if i>checkpoint_replace and event==('directory',checkpoint.parent))
            files=[i for i,event in enumerate(events) if event[0]=='file']
            self.assertLess(files[0],chunk_replace)
            self.assertLess(chunk_replace,chunk_directory)
            self.assertLess(chunk_directory,files[1])
            self.assertLess(files[1],checkpoint_replace)
            self.assertLess(checkpoint_replace,checkpoint_directory)
            saved=json.loads(checkpoint.read_bytes())
            self.assertEqual(saved['manifest']['files']['read:pending']['parts'][0]['chunk'],chunk)
            self.assertEqual(gzip.decompress((path/'chunks'/(chunk+'.bin.gz')).read_bytes()),b'fixture')
            self.assertEqual(list(Path(temp).glob('.hosted-write-*')),[])

    def test_checkpoint_sync_and_replace_faults_preserve_a_valid_old_or_new_record(self):
        spec = importlib.util.spec_from_file_location('prepare_sync_fault_fixture',Path(__file__).with_name('prepare-hosted-assets.py'))
        producer = importlib.util.module_from_spec(spec);spec.loader.exec_module(producer)
        for phase in ('chunk_file','chunk_directory','checkpoint_file','checkpoint_replace','checkpoint_directory'):
            with self.subTest(phase=phase),tempfile.TemporaryDirectory() as temp:
                path=Path(temp)/'pack';checkpoint=Path(temp)/'pack.checkpoint.json'
                writer=ChunkWriter(path,BUILD,chunk_bytes=8)
                producer.write_checkpoint(writer,checkpoint,{'phase':'old','manifest':writer.manifest})
                writer.add('read:pending',b'fixture')
                original_file,original_dir,original_replace=hosted.sync_file,hosted.sync_directory,hosted.replace_file
                file_calls=0;checkpoint_renamed=False
                def file_sync(fd):
                    nonlocal file_calls
                    file_calls+=1
                    if (phase=='chunk_file' and file_calls==1) or (phase=='checkpoint_file' and file_calls==2):raise OSError('Injected file sync fault')
                    return original_file(fd)
                def directory_sync(directory):
                    if (phase=='chunk_directory' and Path(directory)==path/'chunks') or (phase=='checkpoint_directory' and checkpoint_renamed):raise OSError('Injected directory sync fault')
                    return original_dir(directory)
                def replace(source,destination):
                    nonlocal checkpoint_renamed
                    if Path(destination)==checkpoint:
                        if phase=='checkpoint_replace':raise OSError('Injected checkpoint rename fault')
                        checkpoint_renamed=True
                    return original_replace(source,destination)
                with patch.object(hosted,'sync_file',side_effect=file_sync),patch.object(hosted,'sync_directory',side_effect=directory_sync),patch.object(hosted,'replace_file',side_effect=replace):
                    with self.assertRaises(OSError):producer.write_checkpoint(writer,checkpoint,{'phase':'new','manifest':writer.manifest})
                record=json.loads(checkpoint.read_bytes())
                if phase!='checkpoint_directory':self.assertEqual(record['phase'],'old')
                for entry in record['manifest']['files'].values():
                    data=b''.join(gzip.decompress((path/'chunks'/(part['chunk']+'.bin.gz')).read_bytes())[part['offset']:part['offset']+part['length']] for part in entry['parts'])
                    self.assertEqual(digest(data),entry['sha256'])
                self.assertEqual(list(Path(temp).glob('.hosted-write-*')),[])
                producer.write_checkpoint(writer,checkpoint,{'phase':'new','manifest':writer.manifest})
                self.assertEqual(json.loads(checkpoint.read_bytes())['phase'],'new')

    def test_unexpected_public_files(self):
        with tempfile.TemporaryDirectory() as temp:
            path=Path(temp)/'out'; self.make(path)
            (path/'report.json').write_text('{}')
            with self.assertRaisesRegex(ValueError,'public'): audit(path)

    def test_header_template(self):
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp)/'out'; self.make(path)
            template = Path(__file__).resolve().parent.parent/'cloudflare/game-asset-headers'
            (path/'_headers').write_bytes(template.read_bytes())
            self.assertEqual(audit(path)['status'],'verified')
            (path/'_headers').write_text('unsafe')
            with self.assertRaisesRegex(ValueError,'headers'): audit(path)

    def test_retained_chunks(self):
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp)/'out'; self.make(path)
            extra = gzip.compress(b'previous generation',mtime=0)
            file = path/'chunks'/(digest(extra)+'.bin.gz'); file.write_bytes(extra)
            self.assertEqual(audit(path)['status'],'verified')
            file.write_bytes(b'corrupt')
            with self.assertRaisesRegex(ValueError,'Retained'): audit(path)

if __name__=='__main__': unittest.main()
