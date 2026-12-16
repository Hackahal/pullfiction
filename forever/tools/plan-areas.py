"""Build the private, version-matched planning footprint index from Forever DB2s."""
import argparse
from collections import defaultdict
import json
from pathlib import Path
import runpy
import struct
import sys

SCRIPTS = Path(__file__).resolve().parents[2] / "scripts"
sys.path.insert(0, str(SCRIPTS))
from classic_db2 import f32
from classic_sections import readable_table
from classic_spells import read_tables

# Pinned WoWDBDefs manifest. Hotfix field offsets below are layout-specific.
TABLES = {
    "SpellRadius": (1134584, "f9a913ee", 0xAB7E4841),
    "SpellTargetRestrictions": (1139993, "1eab753e", 0xE064A75C),
    "AreaTriggerCreateProperties": (1937227, "aedfd657", 0xD4E75AA2),
    "AreaTriggerSphere": (1315630, "b851ebf6", 0x93073B25),
    "AreaTriggerCylinder": (1121943, "c54f3688", 0xAC92E4AD),
}


def patches(cache, build):
    if not cache.is_file():
        return {}
    data = cache.read_bytes()
    if struct.unpack_from("<4sII", data) != (b"XFTH", 9, build):
        return {}
    names = {code: name for name, (_, _, code) in TABLES.items()}
    names[0xF04238A5] = "SpellEffect"
    pos, out = 44, {}
    while pos < len(data):
        tag, product, _, _, code, key, size, state = struct.unpack_from("<4s7I", data, pos)
        pos += 32
        if tag != b"XFTH" or product != 93 or pos + size > len(data):
            raise ValueError("Invalid local hotfix cache")
        if code in names:
            ref = names[code], key
            row = patch(names[code], data[pos:pos+size]) if state == 1 else None
            # Compare the geometry fields only. An ambiguous hotfix must
            # never introduce a range or angle that the client may not use.
            if ref in out and out[ref] != row:
                row = None
            out[ref] = row
        pos += size
    return out


def patch(name, b):
    if name == "SpellEffect" and len(b) == 136:
        aura, difficulty, index, effect = struct.unpack_from("<HHII", b)
        a, c, spell = struct.unpack_from("<HHI", b, 128)
        return dict(SpellID=spell, DifficultyID=difficulty, EffectIndex=index, Effect=effect,
                    EffectAura=aura, EffectChainTargets=struct.unpack_from("<I", b, 32)[0],
                    EffectMiscValue=struct.unpack_from("<ii", b, 96),
                    EffectRadiusIndex=struct.unpack_from("<II", b, 104), ImplicitTarget=(a, c))
    if name == "SpellTargetRestrictions" and len(b) == 25:
        d, angle, cap, _, _, _, width, spell = struct.unpack("<HIBIHIII", b)
        return dict(SpellID=spell, DifficultyID=d, ConeDegrees=angle, MaxTargets=cap, Width=width)
    fields, fmt = {
        "SpellRadius": ("Radius RadiusPerLevel RadiusMin RadiusMax", "<4I"),
        "AreaTriggerCreateProperties": ("ShapeType StartShapeID SoundKitID", "<BHI"),
        "AreaTriggerSphere": ("MaxRadius", "<I"),
        "AreaTriggerCylinder": ("Radius Height ZOffset", "<3I")
    }[name]
    return dict(zip(fields.split(), struct.unpack(fmt, b), strict=True))


def collect(tables):
    caps = defaultdict(set)
    for r in tables["SpellTargetRestrictions"].values():
        caps[r["SpellID"]].add((f32(r["ConeDegrees"]), r["MaxTargets"], f32(r["Width"])))
    choices, defaults = defaultdict(set), set()
    for r in tables["SpellEffect"].values():
        spell = r["SpellID"]
        if spell <= 0:
            continue
        key = spell, r["EffectIndex"]
        if not r["DifficultyID"]:
            defaults.add(key)
        variants = caps.get(spell, {(0, 0, 0)})
        if len(variants) != 1:
            continue
        angle, cap, width = next(iter(variants))
        a, b = r["ImplicitTarget"]
        effect = r["Effect"]
        radius = cone = 0
        # A trigger's selector may describe its random spawn distance.
        # Its extent must come from the shape instead.
        if effect == 179 or (effect == 6 and r["EffectAura"] == 395):
            prop = tables["AreaTriggerCreateProperties"].get(r["EffectMiscValue"][0], {})
            shape = prop.get("StartShapeID")
            if prop.get("ShapeType") == 0:
                radius = f32(tables["AreaTriggerSphere"].get(shape, {}).get("MaxRadius", 0))
            elif prop.get("ShapeType") == 4:
                radius = f32(tables["AreaTriggerCylinder"].get(shape, {}).get("Radius", 0))
        elif effect in (2, 6, 10, 27, 35, 38, 68, 98, 128, 144) and not r["EffectChainTargets"] and not width:
            # Only known area selectors. Never use chain range, cast range,
            # destination scatter or a model's visual scale as a hit radius.
            for target, index in zip((a, b), r["EffectRadiusIndex"]):
                if target not in (7, 8, 15, 16, 20, 24, 30, 31, 33, 34, 54, 59, 104):
                    continue
                row = tables["SpellRadius"].get(index)
                if not row or row["RadiusPerLevel"] or row["RadiusMin"]:
                    continue
                value = f32(row["Radius"])
                if value != f32(row["RadiusMax"]) or (cap and value >= 100):
                    continue
                if target in (24, 54, 59, 104):
                    if not 5 <= angle <= 355:
                        continue
                    cone = angle
                radius = value
        # Large raid-wide search radii (including the 50,000 sentinel)
        # do not provide a useful localized footprint.
        choices[key].add((radius, cone) if 0 < radius < 200 else None)

    shapes = defaultdict(set)
    for key in defaults:
        if len(choices[key]) == 1 and None not in choices[key]:
            shapes[key[0]].update(choices[key])
    result = {}
    for spell, values in sorted(shapes.items()):
        angles = {angle for _, angle in values}
        if len(angles) == 1:
            result[spell] = dict(radii=sorted({r for r, _ in values}, reverse=True), angle=angles.pop())
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--install", type=Path, required=True)
    parser.add_argument("--library", type=Path, required=True)
    parser.add_argument("--wow-definitions", type=Path)
    parser.add_argument("--output", type=Path, default=Path(__file__).resolve().parents[1]/"private/plan-areas.json")
    args = parser.parse_args()
    assets = runpy.run_path(str(SCRIPTS/"classic-assets.py"))
    reader = runpy.run_path(str(SCRIPTS/"forever-transforms.py"))
    version = assets["client_build"](args.install, "wowf")["version"]
    with assets["CascStorage"](args.install, args.library, "wowf", definitions=args.wow_definitions) as storage:
        rows, layout, coverage = reader["load_effects"](storage)
        if layout != reader["SPELL_EFFECT_LAYOUT"] or not coverage["complete"]:
            raise ValueError("Unsupported SpellEffect table")
        tables = {"SpellEffect": {r["ID"]: r for r in rows}}
        for name, (file_id, expected, code) in TABLES.items():
            raw = storage.read("id:"+str(file_id))
            if struct.unpack_from("<I", raw, 152)[0] != code:
                raise ValueError("Unexpected table for "+name)
            if name == "SpellTargetRestrictions":
                raw, coverage = readable_table(lambda at, n: raw[at:at+n], name)
                if not coverage["complete"]:
                    raise ValueError("Incomplete target restrictions")
            part, layouts = read_tables(lambda _: raw, [name])
            if layouts[name] != expected:
                raise ValueError("Unsupported layout for "+name)
            tables.update(part)
    cache = args.install/"_forever_/Cache/ADB/enUS/DBCache.bin"
    for (name, key), data in patches(cache, int(version.split(".")[-1])).items():
        if data is None:
            tables[name].pop(key, None)
        else:
            tables[name][key] = data
    areas = collect(tables)
    # This build's Spell.db2 descriptions label literal distances or
    # reference a child effect's radius. Do not equate spells by name.
    if version == "1.60.1.71346":
        areas[1269868] = dict(radii=[15], angle=0, source="Impact")
        for spell, child, phase in [(1270650, 1270830, "On expiration"), (1270651, 1270830, "On expiration"),
                                    (1286114, 1294728, "Per impact"), (1288388, 1294848, "Per impact")]:
            if child in areas:
                areas[spell] = dict(areas[child], source=phase)
    args.output.parent.mkdir(exist_ok=True, parents=True)
    args.output.write_text(json.dumps(dict(version=version, areas=areas), separators=(",", ":"), allow_nan=False), encoding="utf-8")
    print(version, len(areas), "spell footprints")


if __name__ == "__main__":
    main()
