"""Extract item uses, base cooldowns and localized race names from the installed Forever build.

The FileDataID and layout are from the pinned WoWDBDefs revision documented
in third_party/wowdbdefs/SOURCE.md. These times are never proof of readiness.
"""
import argparse
from pathlib import Path
import json
import runpy
import struct
import sys

SCRIPTS = Path(__file__).resolve().parents[2] / "scripts"
sys.path.insert(0, str(SCRIPTS))
from classic_db2 import decode
from classic_table_strings import named_table


def table_rows(storage, file_id, name, hashes):
    # CascStorage returns a verified complete read, including keyed sections.
    data = bytearray(storage.read_raw(f"id:{file_id}"))
    if data[:4] != b"WDC5" or struct.unpack_from("<II", data, 152) != hashes:
        raise ValueError(f"Unexpected {name} layout")
    for section in range(struct.unpack_from("<I", data, 200)[0]):
        struct.pack_into("<Q", data, 204 + 40 * section, 0)
    _, rows = decode(data, relationships=True)
    return rows


def spell_rows(storage, file_id, name, hashes):
    return table_rows(storage, file_id, name, hashes).values()


def item_uses(storage):
    items = table_rows(storage, 841626, "Item", (0x50238EC2, 0x9A2A4834))
    effects = table_rows(storage, 969941, "ItemEffect", (0x4002A5B1, 0x4CA77678))
    links = table_rows(storage, 3177687, "ItemXItemEffect", (0x00CB674F, 0x96F083AD))
    result = {}
    unresolved = []
    for effect_id, item_id in links.values():
        if item_id not in items or effect_id not in effects:
            unresolved.append((item_id, effect_id))
            continue
        item = items[item_id]
        _, trigger, charges, _, _, _, spell, *_ = effects[effect_id]
        # Charges is signed 16-bit. Exclude equip procs, recipe learning and
        # reusable gear. Some runes and Juju are trade goods or quest items.
        if trigger or not (charges & 0x8000) or spell <= 0 or item[0] not in (0, 7, 12):
            continue
        result.setdefault(spell, {})[item_id] = [item_id, item[0], item[1]]
    if unresolved:
        print(f"Skipped {len(unresolved)} unresolved (item, effect) links", unresolved, file=sys.stderr)
    return {spell: sorted(group.values()) for spell, group in result.items()}


def talent_layout(storage):
    # Forever assignments reference TraitNode, not the older Talent grid.
    nodes = table_rows(storage, 4420297, "TraitNode", (0xE1432D63, 0xA01A518A))
    edges = table_rows(storage, 4420308, "TraitEdge", (0x94D0AF81, 0x907C9B77))
    layout = {key: {"x": row[2], "y": row[3], "links": []} for key, row in nodes.items()}
    for _, style, left, right, kind, *_ in edges.values():
        if style and left in layout and right in layout:
            layout[left]["links"].append({"to": right, "type": kind})
    return layout


def spell_text(storage):
    """Spell E3D134FB is sparse. Offsets point to inline UTF-8 fields."""
    data = storage.read_raw("id:1140089")
    if data[:4] != b"WDC5" or struct.unpack_from("<II", data, 152) != (0xE111669E, 0xE3D134FB):
        raise ValueError("Unexpected Spell layout")
    result, aliases = {}, []
    for i in range(struct.unpack_from("<I", data, 200)[0]):
        _, start, count, _, end, ids, rel, offsets, copies = struct.unpack_from("<Q8I", data, 204 + i * 40)
        if not count:
            continue
        base = end + ids + 8 * copies
        for j in range(offsets):
            x, length = struct.unpack_from("<IH", data, base + 6 * j)
            key, = struct.unpack_from("<I", data, base + 6 * offsets + rel + 4 * j)
            if not length:
                continue
            if x < start or x + length > end:
                raise ValueError(f"Invalid spell text extent {key}")
            fields = data[x:x+length].split(b"\0", 3)
            if len(fields) < 4:
                raise ValueError(f"Invalid spell text fields {key}")
            text = (fields[1] or fields[2]).decode("utf-8").strip()
            if text:
                result[key] = text
        for j in range(copies):
            aliases.append(struct.unpack_from("<II", data, end + ids + j * 8))
    for dest, source in aliases:
        if source in result:
            result[dest] = result[source]
    return result


def tooltip_data(storage):
    descriptions = spell_text(storage)
    points = {}
    effects = table_rows(storage, 1140088, "SpellEffect", (0xF04238A5, 0x5362E3D4))
    for row in effects.values():
        if row[1] or row[-1] not in descriptions:
            continue
        value = struct.unpack("<f", struct.pack("<I", row[22]))[0]
        if value and abs(value) < 1000000:
            points.setdefault(row[-1], {})[row[2]+1] = abs(round(value, 4))

    raw = storage.read_raw("id:1343609")
    sets = table_rows(storage, 1343609, "ItemSet", (0x8E741A98, 0xF79068A4))
    if struct.unpack_from("<I", raw, 200)[0] != 1 or struct.unpack_from("<I", raw, 144)[0] != 8:
        raise ValueError("Unexpected ItemSet section or record width")
    _, start, count, size = struct.unpack_from("<Q3I", raw, 204)
    result = {}
    for i, (key, row) in enumerate(sets.items()):
        offset = start + i * 8 + row[0]
        if not start + count * 8 <= offset < start + count * 8 + size:
            raise ValueError("Invalid ItemSet name")
        name = raw[offset:raw.index(b"\0", offset)].decode("utf-8")
        result[key] = {"name": name, "items": [k for k in row[4] if k], "effects": []}
    for spec, spell, tree, threshold, key in table_rows(
            storage, 1314689, "ItemSetSpell", (0x8645BB79, 0x2666A73F)).values():
        if key in result and not (spec & 65535 or tree & 65535):
            result[key]["effects"].append([threshold & 255, spell])
    item_effects = table_rows(storage, 969941, "ItemEffect", (0x4002A5B1, 0x4CA77678))
    actions = {}
    for effect, item in table_rows(storage, 3177687, "ItemXItemEffect", (0x00CB674F, 0x96F083AD)).values():
        row = item_effects.get(effect)
        if row and row[1] in (0, 1, 2) and row[6] in descriptions:
            actions.setdefault(item, []).append([row[1], row[6]])
    return {"descriptions": descriptions, "points": points, "sets": result, "actions": actions}


def extract(storage, build):
    if build["product"] != "wowf":
        raise ValueError("Expected a Forever client")
    races, layout = named_table(storage.read("dbfilesclient/chrraces.db2"), "ChrRaces")
    if layout != "4f44c796":
        raise ValueError("Unexpected ChrRaces layout")
    categories, dispels = {}, {}
    for difficulty, category, _defense, _diminish, dispel, _mechanic, _prevention, _start, charge, spell in spell_rows(
            storage, 1139939, "SpellCategories", (0xDBE7F829, 0x679EF94C)):
        if difficulty or spell <= 0:
            continue
        if categories.setdefault(spell, (category, charge)) != (category, charge):
            raise ValueError(f"Ambiguous base category for {spell}")
        if dispel in (1, 2, 3, 4) and dispels.setdefault(spell, dispel) != dispel:
            raise ValueError(f"Ambiguous base dispel type for {spell}")
    cooldowns = {}
    for difficulty, duration, recovery, _global, aura, spell in spell_rows(
            storage, 1139924, "SpellCooldowns", (0xF9F37C57, 0xDC945B8C)):
        if difficulty or spell <= 0 or max(duration, recovery) <= 0:
            continue
        category, charge = categories.get(spell, (0, 0))
        entry = {"categoryMs": duration, "recoveryMs": recovery}
        if category > 0:
            entry["category"] = category
        if charge > 0:
            entry["chargeCategory"] = charge
        if aura:
            entry["auraSpellID"] = aura
        if cooldowns.setdefault(spell, entry) != entry:
            raise ValueError(f"Ambiguous base cooldown for {spell}")
    return {**build, "races": {key: row["Name_lang"] for key, row in races.items()},
            "cooldowns": cooldowns, "dispelTypes": dispels, "itemUses": item_uses(storage), "talentLayout": talent_layout(storage),
            "tooltips": tooltip_data(storage)}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("install", "library", "wow-definitions", "output"):
        parser.add_argument("--" + name, type=Path, required=True)
    args = parser.parse_args()
    assets = runpy.run_path(str(SCRIPTS / "classic-assets.py"))
    build = assets["client_build"](args.install, "wowf")
    with assets["CascStorage"](args.install, args.library, "wowf", definitions=args.wow_definitions) as storage:
        result = extract(storage, build)
    if build != assets["client_build"](args.install, "wowf"):
        raise ValueError("Client build changed during extraction")
    args.output.parent.mkdir(exist_ok=True, parents=True)
    args.output.write_text(json.dumps(result, sort_keys=True, separators=(",", ":")) + "\n", encoding="utf-8")
    print(build["version"], len(result["cooldowns"]), "base cooldowns,", len(result["itemUses"]), "item spells")
