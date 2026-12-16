import importlib.util
from io import BytesIO
import json
from pathlib import Path
import struct
import tempfile
import unittest
from unittest.mock import Mock, patch

from forever_templates import addon_entries, creature_templates, hotfix_entries, wdb_entries


BUILD = {'version': '1.60.1.71346', 'buildKey': 'c' * 32, 'product': 'wowf'}
HEADER = b'BOMW' + struct.pack('<I', 71346) + b'SUne' + bytes(12)
END = bytes(8)
CACHE = struct.pack('<4sII32x', b'XFTH', 9, 71346)


def hotfix(key, entry, display, scale=1, weight=1, order=0, unknown=0, status=1, table=0x23CBE682):
    row = struct.pack('<IffBHI', display, weight, scale, order, unknown, entry) if status == 1 else b''
    return struct.pack('<4s7I', b'XFTH', 93, 1, 2, table, key, len(row), status) + row


def display_patch(key, *, display=None, model=7369, scale=0.75, extra=165185, particle=0, texture=123):
    row = bytearray(90)
    struct.pack_into('<IHHbfBBiHH', row, 0, key if display is None else display, model, 0, -1,
                     scale, 0, 0, extra, 59, particle)
    struct.pack_into('<iffb', row, 39, 0, 0, 1, -1)
    struct.pack_into('<4i', row, 74, texture, 0, 456, 0)
    return struct.pack('<4s7I', b'XFTH', 93, 1, 2, 0xBFDAF9F1, key, len(row), 1) + row


def record(entry, *values, total=None):
    name = 'Test éclair'.encode() + b'\0'
    header = bytes(4) + bytes([len(name)]) + bytes(10) + name + bytes(26)
    if total is None:
        total = sum(v[2] for v in values)
    body = header + struct.pack('<If', len(values), total)
    body += b''.join(struct.pack('<Iff', *v) for v in values) + bytes(48)
    return struct.pack('<II', entry, len(body)) + body


def saved(pairs):
    return ('\ufeffPullFictionDisplaysDB = {\r\n' + pairs +
            '\r\n}\r\nPullFictionDisplaysBuild = 71346\r\n').encode()


class TemplateTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        (self.root / '.build.info').write_text(
            'Product!STRING:0|Active!DEC:1|Build Key!HEX:16|Version!STRING:0\n'
            f'wowf|1|{BUILD["buildKey"]}|1.60.1.71346\n')
        self.wdb = self.root / '_forever_/Cache/WDB/enUS/creaturecache.wdb'
        self.wdb.parent.mkdir(parents=True)
        self.adb = self.root / '_forever_/Cache/ADB/enUS/DBCache.bin'
        self.adb.parent.mkdir(parents=True)
        self.accounts = self.root / '_forever_/WTF/Account'
        self.save = self.accounts / 'accountA/SavedVariables/PullFictionDisplays.lua'
        self.save.parent.mkdir(parents=True)

    def test_numeric_only_merged_build_scoped_and_updated_on_next_read(self):
        self.wdb.write_bytes(HEADER + record(883, (347, 1.5, 0)) + END)
        self.save.write_bytes(saved('[883] = 347,\n[250079] = 136172,'))
        self.save.with_name('OtherAddon.lua').write_bytes(saved('[10] = 10,'))
        data = creature_templates(self.root, BUILD)
        self.assertEqual(data, {'buildKey': BUILD['buildKey'], 'templates': {
            '883': {'displayID': 347, 'scale': 1.5, 'source': 'wdb', 'variants': 1},
            '250079': {'displayID': 136172, 'source': 'addon', 'variants': 1},
        }})
        self.save.write_bytes(saved('[250079] = 999,'))
        self.assertEqual(creature_templates(self.root, BUILD)['templates']['250079']['displayID'], 999)
        self.assertIsNone(creature_templates(None, BUILD))
        for mismatch in [{'buildKey': 'a' * 32}, {'product': 'wow_classic_era'}, {'version': '1.60.1.71345'}]:
            self.assertIsNone(creature_templates(self.root, {**BUILD, **mismatch}))

    def test_conflicts_and_multiple_variants_are_not_guessed(self):
        self.wdb.write_bytes(HEADER + record(5, (200, 1, 0), (201, 1, 1)) +
                             record(6, (300, 1, 1)) + END)
        self.save.write_bytes(saved('[5] = 201, [6] = 310, [7] = 123, [8] = 456,'))
        other = self.accounts / 'accountB/SavedVariables/PullFictionDisplays.lua'
        other.parent.mkdir(parents=True)
        other.write_bytes(saved('[7] = 124, [8] = 456,'))
        self.assertEqual(creature_templates(self.root, BUILD)['templates'],
                         {'8': {'displayID': 456, 'source': 'addon', 'variants': 1}})

    def test_hotfix_entry_join_and_agreement_across_sources(self):
        self.adb.write_bytes(CACHE + hotfix(1, 50, 500, 2) + hotfix(2, 60, 600, 1.5) +
                             hotfix(3, 70, 700) + hotfix(4, 80, 800) + hotfix(5, 90, 900) +
                             hotfix(6, 90, 901, order=1) + hotfix(7, 100, 1000, weight=0))
        self.wdb.write_bytes(HEADER + record(50, (500, 2, 1)) + record(70, (700, 2, 1)) + END)
        self.save.write_bytes(saved('[60] = 600, [80] = 801, [90] = 900,'))
        self.assertEqual(creature_templates(self.root, BUILD)['templates'], {
            '50': {'displayID': 500, 'scale': 2, 'source': 'wdb', 'variants': 1},
            '60': {'displayID': 600, 'scale': 1.5, 'source': 'hotfix', 'variants': 1},
            '100': {'displayID': 1000, 'scale': 1, 'source': 'hotfix', 'variants': 1},
        })

    def test_hotfix_requires_complete_build_matched_v9_cache(self):
        good = CACHE + hotfix(1, 50, 500)
        self.assertFalse(hotfix_entries(good, 71345))
        for bad in [good[:-1], good + b'x', good[:4] + bytes(4) + good[8:],
                    good[:44] + bytes(4) + good[48:], good[:48] + bytes(4) + good[52:],
                    good[:68] + bytes(4) + good[72:], good + hotfix(1, 51, 501, status=2),
                    good + hotfix(2, 51, 501, status=5)]:
            self.assertFalse(hotfix_entries(bad, 71346))
        rows = hotfix_entries(good + hotfix(2, 51, 501, table=42) + hotfix(3, 52, 502, status=2) +
                              hotfix(4, 53, 503, order=1) + hotfix(5, 54, 504, unknown=1) +
                              hotfix(6, 55, 505, scale=float('nan')) + hotfix(7, 56, 506, weight=-1), 71346)
        self.assertEqual([k for k, row in rows.items() if row], [50])

    def test_hotfix_display_patch_keeps_authored_values_and_only_referenced_displays(self):
        self.adb.write_bytes(CACHE + display_patch(500) + display_patch(501) + hotfix(1, 50, 500, scale=2))
        document = creature_templates(self.root, BUILD)
        self.assertEqual(document['templates']['50']['scale'], 2)
        self.assertEqual(document['displayPatches'], {'500': {
            'modelID': 7369, 'scale': 0.75, 'textures': [123, 0, 456, 0], 'extraDisplayID': 165185,
            'portraitFileDataID': 0, 'particleColorID': 0, 'alpha': 0, 'sizeClass': -1, 'bloodID': 0,
            'soundID': 0, 'flags': 0, 'playerOverrideScale': 0, 'petInstanceScale': 1,
            'mountMaxBankingAngle': 0, 'creatureModelMinLod': 0, 'unarmedWeaponType': -1,
            'gender': 0, 'npcSoundID': 59}})
        self.save.write_bytes(saved('[50] = 700,'))
        self.assertNotIn('displayPatches', creature_templates(self.root, BUILD))

    def test_conflicting_invalid_or_incomplete_patches_are_never_published(self):
        self.wdb.write_bytes(HEADER + record(50, (500, 2, 1)) + END)
        for bad in [display_patch(500, display=501), display_patch(500, model=0),
                    display_patch(500, scale=float('nan')), display_patch(500, particle=1),
                    display_patch(500, extra=-1), display_patch(500, texture=-1),
                    display_patch(500) + display_patch(500), display_patch(500) + b'x']:
            self.adb.write_bytes(CACHE + bad)
            self.assertNotIn('displayPatches', creature_templates(self.root, BUILD))
        self.adb.write_bytes(CACHE + display_patch(500))
        other = self.adb.parent.parent / 'deDE/DBCache.bin'
        other.parent.mkdir(parents=True)
        other.write_bytes(CACHE + display_patch(500, model=10))
        self.assertNotIn('displayPatches', creature_templates(self.root, BUILD))

    def test_bad_cache_lengths_build_weights_and_nonfinite_values(self):
        good = HEADER + record(3, (20, 1.25, 1)) + END
        self.assertEqual(wdb_entries(good, 71346)[3]['scale'], 1.25)
        self.assertFalse(wdb_entries(good, 71345))
        for bad in [b'BAD!' + good[4:], good[:-1], good[:-60], good + b'junk',
                    good[:28] + b'\xff' * 4 + good[32:],
                    HEADER + record(3, (20, 1.25, 1), total=2) + END,
                    HEADER + record(3, (20, float('nan'), 1)) + END,
                    HEADER + record(3, (20, 0, 1)) + END,
                    HEADER + record(3, (0, 1, 1)) + END]:
            self.assertFalse(wdb_entries(bad, 71346))

    def test_only_anchored_numeric_saved_variables_are_read(self):
        good = saved('[123] = 456,')
        self.assertFalse(addon_entries(good, 71345))
        for bad in [good + b'print(1)', saved('[1] = 1, [1] = 2,'), saved('[3] = 4+5,'),
                    saved('[8] = -3,'), saved('[8] = "123",'), saved('[1] = 0,'),
                    b'PullFictionDisplaysDB = {[123] = 456,}']:
            self.assertFalse(addon_entries(bad, 71346))
        reversed_order = b'PullFictionDisplaysBuild = 71346\nPullFictionDisplaysDB = {[123]=456,}'
        self.assertEqual(addon_entries(reversed_order, 71346), addon_entries(good, 71346))

    def test_local_route_reuses_host_origin_and_no_store(self):
        spec = importlib.util.spec_from_file_location('preview', Path(__file__).with_name('hosted-preview.py'))
        preview = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(preview)
        manifest = {'status': 'ready', 'revision': 'ok', 'build': BUILD}
        pack = Mock()
        pack.resolve.return_value = pack
        pack.is_relative_to.return_value = True
        pack.__truediv__ = Mock(return_value=Mock(read_bytes=lambda: json.dumps(manifest)))
        with patch.object(preview, 'audit', return_value={'files': 0, 'revision': 'ok'}), \
                patch.object(preview, 'ThreadingHTTPServer') as server:
            preview.preview(pack, 8001, 8002, self.root)
        address, cls = server.call_args.args
        self.assertEqual(address, ('127.0.0.1', 8001))
        request = Mock(path='/wowf/creature-templates.json', wfile=BytesIO())
        request.send_resource = lambda *args: cls.send_resource(request, *args)
        for host, origin in [('bad', 'http://127.0.0.1:8002'), ('127.0.0.1:8001', 'bad')]:
            request.headers = {'Host': host, 'Origin': origin}
            cls.do_GET(request)
            request.send_error.assert_called_with(403)
        request.headers = {'Host': '127.0.0.1:8001', 'Origin': 'http://127.0.0.1:8002'}
        cls.do_GET(request)
        request.send_header.assert_any_call('Cache-Control', 'private, no-store')
        self.assertEqual(json.loads(request.wfile.getvalue()), {'buildKey': BUILD['buildKey'], 'templates': {}})


if __name__ == '__main__':
    unittest.main()
