"""Source-proven particle defaults and old-pack repair parity."""
from pathlib import Path
import runpy
import struct
import unittest
from unittest.mock import patch

supplement = runpy.run_path(str(Path(__file__).with_name('spell-supplement.py')))
cc = supplement['cc']
correct = supplement['particle_correction']
digest = supplement['digest']


def model(version=274, clips=3):
    md = bytearray(304 + clips*64 + 492)
    struct.pack_into('<4sI', md, 0, b'MD20', version)
    struct.pack_into('<II', md, 0x1c, clips, 304)
    for i in range(clips):
        struct.pack_into('<HHIfI', md, 304+64*i, i, 0, 100+i, 0, 32)
    emitter = 304 + clips*64
    struct.pack_into('<II', md, 0x128, 1, emitter)
    struct.pack_into('<BB', md, emitter+40, 4, 2)
    for offset in (*cc.PARTICLE_SCALARS, 456):
        struct.pack_into('<Hh', md, emitter+offset, 0, -1)

    def append(blob):
        at = len(md)
        md.extend(blob)
        return at

    def track(offset, bands, mode=0, clock=-1, fmt='<f'):
        times, keys = [], []
        for band in bands:
            times.append((len(band), append(b''.join(struct.pack('<I', t) for t, _ in band))))
            keys.append((len(band), append(b''.join(struct.pack(fmt, v) for _, v in band))))
        for j, entries in enumerate((times, keys)):
            at = append(b''.join(struct.pack('<II', *pair) for pair in entries))
            struct.pack_into('<II', md, emitter+offset+4+8*j, len(bands), at)
        struct.pack_into('<Hh', md, emitter+offset, mode, clock)
    track(176, [[(0, 8)], [(0, 6)]] + [[]]*(clips-2), mode=1)
    return md, emitter, track


def convert(md):
    return cc.adapt_model(b'MD21' + struct.pack('<I', len(md)) + md, [])


def values(data, offset, fmt='<f'):
    at = cc.read(data, '<I', 0x140)[0] + offset
    return [struct.unpack(fmt, key)[0] for key in cc.table(data, at+20, struct.calcsize(fmt))]


class ParticleTracks(unittest.TestCase):
    def test_constant_physics_with_independent_rate_and_gate(self):
        for version, slots in ((272, 2), (274, 3)):
            md, emitter, track = model(version, slots)
            track(52, [[(0, 2.5)]])
            track(152, [[(0, .25)]])
            track(456, [[(0, 1)], [(0, 0)]], fmt='<B')
            struct.pack_into('<I', md, emitter+4, 0x800000)
            track(132, [[(0, 32 << 16)]], fmt='<I')
            with patch.object(cc, 'particle_constants', return_value={}):
                old = convert(md)
            fresh = convert(md)
            self.assertEqual(values(fresh, 52), [2.5]*slots)
            self.assertEqual(values(fresh, 192), [.25]*slots)
            self.assertEqual(values(fresh, 164), values(old, 164)[:1]*slots)
            self.assertEqual(values(fresh, 220), [8, 6, 0][:slots])
            self.assertEqual(values(fresh, 476, '<B'), [1, 0, 1][:slots])
            self.assertEqual(len(fresh), len(old))
            repair = correct(old, md)
            self.assertEqual(repair, dict(before=digest(old), after=digest(fresh),
                                          tracks=[(0, 0), (0, 4), (0, 5)]))
            self.assertIsNone(correct(fresh, md))
            track(52, [[(0, 3)]])
            with self.assertRaisesRegex(ValueError, 'differs'):
                correct(old, md)

    def test_explicit_defaults_and_empty_bands_are_indistinguishable_in_old_pack(self):
        md, _, track = model()
        track(52, [[(0, 3)]])
        track(152, [[(0, .5)]])
        with patch.object(cc, 'particle_constants', return_value={}):
            old = convert(md)
        self.assertIsNotNone(correct(old, md))
        for band in ([], [(0, 0)]):
            track(52, [[(0, 3)], band])
            track(152, [[(0, .5)], [(0, 1)]])
            self.assertEqual(convert(md), old)
            self.assertIsNone(correct(old, md))

    def test_nonconstant_and_unproven_layouts_keep_existing_semantics(self):
        for case in ('linear', 'late', 'animated', 'global', 'external', 'alias',
                     'single-rate', 'empty-rate', 'zero-rate', 'global-rate', 'vector'):
            with self.subTest(case=case):
                md, emitter, track = model()
                track(52, [[(0, 3)]])
                if case == 'linear':
                    track(52, [[(0, 3)]], mode=1)
                elif case == 'late':
                    track(52, [[(1, 3)]])
                elif case == 'animated':
                    track(52, [[(0, 3), (40, 5)]])
                elif case == 'global':
                    track(52, [[(0, 3)]], clock=0)
                elif case in ('alias', 'external'):
                    struct.pack_into('<I', md, 304+64+12, 64 if case == 'alias' else 0)
                elif case == 'single-rate':
                    track(176, [[(0, 8)]])
                elif case == 'empty-rate':
                    track(176, [[(0, 8)], [], []])
                elif case == 'zero-rate':
                    track(176, [[(0, 8)], [(0, 0)], []])
                elif case == 'global-rate':
                    track(176, [[(0, 8)]], clock=0)
                elif case == 'vector':
                    track(52, [])
                    struct.pack_into('<I', md, emitter+4, 0x800000)
                    track(132, [[(0, 0x10001)]], fmt='<I')
                with patch.object(cc, 'particle_constants', return_value={}):
                    old = convert(md)
                self.assertEqual(convert(md), old)
                self.assertIsNone(correct(old, md))


if __name__ == '__main__':
    unittest.main()
