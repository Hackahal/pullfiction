"""Export appearance evidence for selected CreatureDisplayInfoExtra IDs from a local wowf install.

python -B tools/npc-details.py --install WOW --library CASCLIB --wow-definitions WOW_TXT \
    --extra 161568 --pack PACK --output details.json
"""
import argparse
from collections import defaultdict
import json
from pathlib import Path
import runpy
import struct
import sys

SCRIPTS = Path(__file__).resolve().parents[2] / "scripts"
sys.path.insert(0, str(SCRIPTS))
from classic_bodies import DISPLAYS
from classic_db2 import decode
from classic_spells import read_tables
from classic_table_strings import named_table


def relations(storage, file_id, table_hash, layout):
    # Complete, strictly verified CASC reads only. The numeric WDC5 rows are
    # already plaintext, including the sections whose source had a key tag.
    data = bytearray(storage.read_raw(f"id:{file_id}"))
    if data[:4] != b"WDC5" or struct.unpack_from("<II", data, 152) != (table_hash, layout):
        raise ValueError(f"Unknown table or layout for {file_id}")
    for i in range(struct.unpack_from("<I", data, 200)[0]):
        struct.pack_into("<Q", data, 204 + 40*i, 0)
    _, rows = decode(data, relationships=True)
    return rows.values()


def extract(storage, build, extra_ids):
    result = {k: {"items": {}, "choices": {}} for k in extra_ids}
    # WoWDBDefs 12ce70d5: NPCModelItemSlotDisplayInfo and CreatureDisplayInfoOption
    # both carry a non-inline parent pointing to CreatureDisplayInfoExtra.
    for field, records in [
        ("items", relations(storage, 1340661, 0x76C04C97, 0xC2057F5B)),
        ("choices", relations(storage, 3692043, 0x88C61AE6, 0x2F331C33)),
    ]:
        for a, b, parent in records:
            if parent not in result:
                continue
            key, value = (b, a) if field == "items" else (a, b)
            if result[parent][field].setdefault(key, value) != value:
                raise ValueError(f"Conflicting {field} for extra {parent} key {key}")

    tables, _ = read_tables(storage.read, [
        "CreatureDisplayInfoExtra", "CreatureDisplayInfo", "CreatureModelData", "ChrModel",
        "ItemDisplayInfo", "ModelFileData", "ComponentModelFileData", "TextureFileData",
        "ComponentTextureFileData", "ChrCustomizationElement", "ChrCustomizationMaterial",
        "ChrCustomizationGeoset",
    ])
    def named(name):
        return named_table(storage.read("dbfilesclient/" + name.lower() + ".db2"), name)[0]

    options = named("ChrCustomizationOption")
    choices = named("ChrCustomizationChoice")
    counterparts = defaultdict(list)
    for key, choice in choices.items():
        option = options[choice["ChrCustomizationOptionID"]]
        counterparts[option["ChrModelID"], option["Name_lang"], choice["OrderIndex"]].append(key)
    elements = defaultdict(list)
    for element in tables["ChrCustomizationElement"].values():
        elements[element["ChrCustomizationChoiceID"]].append(element)
    files = defaultdict(list)
    for kind, resource in [("Texture", "MaterialResourcesID"), ("Model", "ModelResourcesID")]:
        for key, row in tables[kind + "FileData"].items():
            if row[resource] and not row.get("UsageType"):
                profile = tables["Component" + kind + "FileData"].get(key, {})
                files[kind, row[resource]].append((key, profile))

    for extra, out in result.items():
        raw = tables["CreatureDisplayInfoExtra"][extra]
        race, sex, cls = (raw["Display" + field + "ID"] for field in ("Race", "Sex", "Class"))
        out.update(race=race, sex=sex, classID=cls)

        def resolve(resource, kind="Texture", position=None):
            ranked = defaultdict(set)
            for file, profile in files[kind, resource]:
                r, s = profile.get("RaceID", 0), profile.get("GenderIndex", -1)
                c, p = profile.get("ClassID", 0), profile.get("PositionIndex", -1)
                wildcard = 2 if kind == "Model" else 3
                if r not in (0, race) or s not in (-1, sex, wildcard) or c not in (0, cls):
                    continue
                if position is None or p in (-1, position):
                    ranked[r == race, s == sex, c != 0, p == position].add(file)
            winners = ranked[max(ranked)] if ranked else set()
            return next(iter(winners)) if len(winners) == 1 else 0

        def appearance(selected):
            geosets, hair = {}, set()
            for choice in selected.values():
                for e in elements[choice]:
                    related = e["RelatedChrCustomizationChoiceID"]
                    if related and related not in selected.values():
                        continue
                    geo = tables["ChrCustomizationGeoset"].get(e["ChrCustomizationGeosetID"])
                    if geo and geosets.setdefault(geo["GeosetType"], geo["GeosetID"]) != geo["GeosetID"]:
                        raise ValueError(f"Conflicting customization geosets on extra {extra}")
                    mat = tables["ChrCustomizationMaterial"].get(e["ChrCustomizationMaterialID"])
                    if mat and mat["ChrModelTextureTargetID"] == 10:
                        hair.add(resolve(mat["MaterialResourcesID"]))
            return {"geosets": geosets, "hairFileDataID": next(iter(hair)) if len(hair) == 1 else 0}

        out.update(bake=resolve(raw["BakeMaterialResourcesID"]), hdBake=resolve(raw["HDBakeMaterialResourcesID"]),
                   attachments=[], **appearance(out["choices"]))
        for slot, display in sorted(out["items"].items()):
            item = tables["ItemDisplayInfo"][display]
            for i, resource in enumerate(item["ModelResourcesID"]):
                if resource:
                    out["attachments"].append({
                        "slot": slot, "displayID": display, "index": i,
                        "fileDataID": resolve(resource, "Model", i if slot == 1 else None),
                        "textureFileDataID": resolve(item["ModelMaterialResourcesID"][i]),
                    })

        # Classic rigs have independent option IDs. A matching name and order
        # is an estimate; retain the actual NPC choices above and omit unmatched ones.
        if race not in DISPLAYS or sex not in (0, 1) or not out["bake"]:
            continue
        display = DISPLAYS[race][sex]
        model, = [k for k, m in tables["ChrModel"].items() if m["DisplayID"] == display and
                  m["Sex"] == sex and m["CharComponentTextureLayoutID"] == 203]
        body = tables["CreatureDisplayInfo"][display]["ModelID"]
        translated = {}
        for option, key in out["choices"].items():
            src = choices[key]
            if src["ChrCustomizationOptionID"] != option:
                raise ValueError(f"Wrong option for choice {key}")
            matches = counterparts[model, options[option]["Name_lang"], src["OrderIndex"]]
            if len(matches) == 1:
                target = choices[matches[0]]
                if not src["Name_lang"] or src["Name_lang"] == target["Name_lang"]:
                    translated[target["ChrCustomizationOptionID"]] = matches[0]
        out["classic"] = {
            "estimated": True, "modelID": model, "displayID": display,
            "fileDataID": tables["CreatureModelData"][body]["FileDataID"],
            "choices": translated, **appearance(translated),
        }
    return {"schema": 1, **build, "extras": result}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for option in ("install", "library", "output"):
        parser.add_argument("--" + option, type=Path, required=True)
    parser.add_argument("--extra", type=int, nargs="+", required=True)
    parser.add_argument("--wow-definitions", type=Path)
    parser.add_argument("--pack", type=Path)
    args = parser.parse_args()
    assets = runpy.run_path(str(SCRIPTS / "classic-assets.py"))
    build = assets["client_build"](args.install, "wowf")
    if args.pack:
        packed = json.loads((args.pack / "manifest.json").read_text(encoding="utf-8"))["build"]
        if any(packed.get(k) != v for k, v in build.items()):
            raise ValueError("Installed client and pack do not match")
    with assets["CascStorage"](args.install, args.library, "wowf", definitions=args.wow_definitions) as storage:
        data = extract(storage, build, args.extra)
    args.output.parent.mkdir(exist_ok=True, parents=True)
    args.output.write_text(json.dumps(data, sort_keys=True, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
