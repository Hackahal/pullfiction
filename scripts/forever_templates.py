"""Read build-matched, local-only Forever NPC display references."""
import importlib.util
from functools import partial
import math
from pathlib import Path
import re
import struct


_spec = importlib.util.spec_from_file_location('classic_assets', Path(__file__).with_name('classic-assets.py'))
_assets = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_assets)


def _displays(payload):
    """Decode the 1.60.1 layout only when its internal lengths and weights agree."""
    if len(payload) < 15 or payload[5:15] != bytes(10):
        return ()
    length = payload[4]
    if length < 2 or len(payload) < 97 + length or payload[14 + length] != 0:
        return ()
    name = payload[15:14 + length]
    if b'\0' in name:
        return ()
    try:
        name.decode('utf-8')
    except UnicodeError:
        return ()
    offset = 15 + length + 26
    count, total = struct.unpack_from('<If', payload, offset)
    if not (1 <= count <= 64 and len(payload) >= 97 + length + 12 * count):
        return ()
    rows = list(struct.iter_unpack('<Iff', payload[offset+8:offset+8+12*count]))
    if not all(0 < display < 1_000_000 and 0 < scale <= 100 and
               math.isfinite(weight) and weight >= 0 for display, scale, weight in rows):
        return ()
    # A sole default appearance can have zero total weight.
    if not math.isclose(sum(row[2] for row in rows), total, rel_tol=1e-5):
        return ()
    return rows


def wdb_entries(data, build):
    if len(data) < 32 or data[:4] != b'BOMW' or struct.unpack_from('<I', data, 4)[0] != build:
        return {}
    offset, result = 24, {}
    while offset + 8 <= len(data):
        entry, length = struct.unpack_from('<II', data, offset)
        offset += 8
        if not entry and not length:
            return result if offset == len(data) else {}
        if not entry or offset + length > len(data):
            return {}
        rows = _displays(data[offset:offset+length])
        offset += length
        if entry >= 1_000_000 or not rows:
            continue
        # A weighted list cannot identify the particular spawn from a replay.
        if len(rows) != 1 or entry in result:
            result[entry] = None
        else:
            display, scale, _ = rows[0]
            result[entry] = {'displayID': display, 'scale': scale, 'source': 'wdb', 'variants': 1}
    return {}  # Incomplete write, no terminating sentinel.


# Forever's v9 DBCache uses a 44-byte header and sequential 32-byte
# envelopes. CreatureXDisplayInfo (layout 2EA19FCF) stores its relationship
# key after the inline fields in a hotfix, unlike its base DB2 table.
_HOTFIX = struct.Struct('<4s7I')
_CREATURE_DISPLAY = 0x23CBE682
_DISPLAY_ROW = struct.Struct('<IffBHI')
_DISPLAY_INFO = 0xBFDAF9F1
_INFO_ROW = struct.Struct('<IHHbfBBiHHiiHHiiffbiibibHfH4i')


def _display_patch(key, data, offset):
    """CreatureDisplayInfo 7275F5F6, in the same units as classic_creatures."""
    (display, model, sound, size_class, scale, alpha, blood, extra, npc_sound, particle, portrait_display,
     portrait, effect, animation, flags, state_kit, player_scale, pet_scale, unarmed, mount_kit, dissolve,
     gender, dissolve_out, lod, conditional, banking, unknown, *textures) = _INFO_ROW.unpack_from(data, offset)
    # Do not replace base data with incomplete palettes, animations or conditional appearances.
    if (display != key or not 0 < display < 1_000_000 or not model or not 0 <= extra < 1_000_000 or
            not 0 < scale <= 100 or not 0 <= player_scale <= 100 or not 0 <= pet_scale <= 100 or
            not math.isfinite(banking) or portrait < 0 or min(textures) < 0 or
            any((particle, portrait_display, effect, animation, state_kit, mount_kit, dissolve,
                 dissolve_out, conditional, unknown))):
        return None
    return {'modelID': model, 'scale': scale, 'textures': textures, 'extraDisplayID': extra,
            'portraitFileDataID': portrait, 'particleColorID': particle, 'alpha': alpha,
            'sizeClass': size_class, 'bloodID': blood, 'soundID': sound, 'flags': flags & 0xffffffff,
            'playerOverrideScale': player_scale, 'petInstanceScale': pet_scale,
            'mountMaxBankingAngle': banking, 'creatureModelMinLod': lod, 'unarmedWeaponType': unarmed,
            'gender': gender, **({'npcSoundID': npc_sound} if npc_sound else {})}


def hotfix_entries(data, build, *, patches=None):
    """Only unambiguous active CreatureXDisplayInfo rows from a complete local cache."""
    if len(data) < 44 or struct.unpack_from('<4sII', data) != (b'XFTH', 9, build):
        return {}
    offset, result, seen, local = 44, {}, set(), {}
    while offset < len(data):
        if offset + _HOTFIX.size > len(data):
            return {}
        magic, product, _, _, table, key, size, status = _HOTFIX.unpack_from(data, offset)
        offset += _HOTFIX.size
        start, offset = offset, offset + size
        if magic != b'XFTH' or product != 93 or offset > len(data):
            return {}
        if table == _DISPLAY_INFO and patches is not None:
            local[key] = (_display_patch(key, data, start)
                          if key not in local and status == 1 and size == _INFO_ROW.size else None)
            continue
        if table != _CREATURE_DISPLAY:
            continue
        # A duplicate key or unknown envelope makes the active revision uncertain.
        if not key or key in seen:
            return {}
        seen.add(key)
        if status in (2, 3, 4) and not size:
            continue
        if status != 1 or size != _DISPLAY_ROW.size:
            return {}
        display, weight, scale, order, unknown, entry = _DISPLAY_ROW.unpack_from(data, start)
        # A sole default can have weight zero. Additional or non-default
        # variants cannot identify which appearance a replay spawn used.
        if (entry in result or order or unknown or not 0 < entry < 1_000_000 or
                not 0 < display < 1_000_000 or not 0 < scale <= 100 or
                not math.isfinite(weight) or weight < 0):
            result[entry] = None
        else:
            result[entry] = {'displayID': display, 'scale': scale, 'source': 'hotfix', 'variants': 1}
    # Publish only after validating the whole envelope stream. Locales must agree.
    if patches is not None:
        for key, patch in local.items():
            patches[key] = patch if patches.get(key, patch) == patch else None
    return result


_VERSION = re.compile(r'PullFictionDisplaysBuild\s*=\s*([0-9]{1,9})')
_TABLE = re.compile(r'PullFictionDisplaysDB\s*=\s*\{([^{}]*)\}')
_PAIR = re.compile(r'\[\s*([1-9][0-9]{0,5})\s*\]\s*=\s*([1-9][0-9]{0,5})')


def addon_entries(data, build):
    """Accept only the addon's numeric assignments. Never evaluate Lua."""
    text = data.decode('utf-8-sig')
    version, table = _VERSION.search(text), _TABLE.search(text)
    if not version or not table or int(version[1]) != build:
        return {}
    first, second = sorted((version, table), key=lambda match: match.start())
    if (first.end() > second.start() or text[:first.start()].strip() or
            text[first.end():second.start()].strip() or text[second.end():].strip()):
        return {}
    result = {}
    for pair in table[1].strip().removesuffix(',').split(','):
        match = _PAIR.fullmatch(pair.strip())
        if not match:
            return {}
        entry, display = map(int, match.groups())
        if entry in result:
            return {}
        result[entry] = {'displayID': display, 'source': 'addon', 'variants': 1}
    return result


def _read(path, limit):
    if path.resolve() != path or not path.is_file():
        return b''
    size = path.stat().st_size
    if size > limit:
        return b''
    with path.open('rb') as stream:
        data = stream.read(size + 1)
    return data if len(data) == size else b''


def creature_templates(install, build):
    """Return no document for a mismatched install. Never expose names or paths."""
    if not install:
        return None
    try:
        root = Path(install).resolve()
        if (root / '.build.info').resolve() != root / '.build.info':
            return None
        current = _assets.client_build(root, 'wowf')
        if any(build.get(k) != v for k, v in current.items()):
            return None
        number = int(current['version'].rsplit('.', 1)[1])
        game = root / '_forever_'
        patches = {}
        sources = (
            ('Cache/WDB/????/creaturecache.wdb', wdb_entries, 64 * 1024**2),
            ('Cache/ADB/????/DBCache.bin', partial(hotfix_entries, patches=patches), 64 * 1024**2),
            ('WTF/Account/*/SavedVariables/PullFictionDisplays.lua', addon_entries, 4 * 1024**2),
        )
        entries = {}
        for pattern, parse, limit in sources:
            for path in game.glob(pattern):
                try:
                    references = parse(_read(path, limit), number)
                except (OSError, UnicodeError, RuntimeError):
                    continue
                for entry, row in references.items():
                    if entry not in entries:
                        entries[entry] = row
                    elif entries[entry]:
                        # WDB, then hotfix, then addon, but only on agreement.
                        # The addon confirms an ID without supplying a scale.
                        current_row = entries[entry]
                        if (not row or row['displayID'] != current_row['displayID'] or
                                ('scale' in row and row['scale'] != current_row.get('scale'))):
                            entries[entry] = None
        templates = {str(key): value for key, value in entries.items() if value}
        referenced = {row['displayID'] for row in templates.values()}
        relevant = {str(k): v for k, v in patches.items() if v and k in referenced}
        return {'buildKey': current['buildKey'], 'templates': templates,
                **({'displayPatches': relevant} if relevant else {})}
    except (_assets.AssetError, OSError, TypeError, ValueError, RuntimeError):
        return None
