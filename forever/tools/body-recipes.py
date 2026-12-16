"""Export numeric Forever body layers and any BLPs absent from the local pack.

The combat log has no customization choices. Select the first ordered choice
on each independent dial, retaining its ID so the estimate can be audited.
"""
import argparse
from collections import defaultdict
import json
from pathlib import Path
import runpy
import sys

SCRIPTS = Path(__file__).resolve().parents[2] / "scripts"
sys.path.insert(0, str(SCRIPTS))
from classic_bodies import standard_links
from classic_db2 import decode
from classic_table_strings import named_table


def extract(storage, build):
    def table(name, layout):
        data, actual = named_table(storage.read(f"dbfilesclient/{name.lower()}.db2"), name)
        if actual != layout:
            raise ValueError(f"Unknown {name} layout {actual}")
        return data

    layout, classes = decode(storage.read_raw("id:1343386"))
    if layout != "fec46fb7" or not classes:
        raise ValueError("Invalid CharBaseInfo table")
    playable = {row[0] for row in classes.values()}
    links = table("ChrRaceXChrModel", "a203bc29")
    models = table("ChrModel", "03fab755")
    links = standard_links({"ChrModel": models, "ChrRaceXChrModel": links})
    displays = table("CreatureDisplayInfo", "7275f5f6")
    geometry = table("CreatureModelData", "0f5449f8")
    options = table("ChrCustomizationOption", "dcc2a86e")
    choices, elements, files = defaultdict(list), defaultdict(list), defaultdict(list)
    for choice in table("ChrCustomizationChoice", "9559c358").values():
        choices[choice["ChrCustomizationOptionID"]].append(choice)
    for element in table("ChrCustomizationElement", "6483c37e").values():
        elements[element["ChrCustomizationChoiceID"]].append(element)
    for item in table("TextureFileData", "bd7c74c2").values():
        if item["UsageType"] == 0:
            files[item["MaterialResourcesID"]].append(item["FileDataID"])
    profiles = table("ComponentTextureFileData", "b32b030a")
    materials = table("ChrCustomizationMaterial", "be9767e9")
    geosets = table("ChrCustomizationGeoset", "bf55f2fb")
    atlas = {(r["CharComponentTextureLayoutsID"], r["TextureType"]): r
             for r in table("ChrModelMaterial", "22469480").values()}
    layers = {(r["CharComponentTextureLayoutsID"], r["ChrModelTextureTargetID"][0]): r
              for r in table("ChrModelTextureLayer", "d0583fb4").values()}
    regions = table("CharComponentTextureSections", "2173ba71")

    def texture(material, race, sex):
        candidates = defaultdict(set)
        for file in files[material["MaterialResourcesID"]]:
            profile = profiles.get(file, {})
            r, s = profile.get("RaceID", 0), profile.get("GenderIndex", -1)
            if not profile.get("ClassID") and r in (0, race) and s in (-1, 2, 3, sex):
                candidates[r == race, s == sex].add(file)
        best = candidates[max(candidates)] if candidates else set()
        if len(best) != 1:
            raise ValueError(f"Unresolved material {material['ID']} for {race}:{sex}")
        return best.pop()

    bodies = {}
    for link in links.values():
        race, sex = link["ChrRacesID"], link["Sex"]
        if race not in playable:
            continue
        key = f"{race}:{sex}"
        model = models[link["ChrModelID"]]
        if key in bodies or model["Sex"] != sex:
            raise ValueError(f"Ambiguous body {key}")
        layout, display = model["CharComponentTextureLayoutID"], model["DisplayID"]
        file = geometry[displays[display]["ModelID"]]["FileDataID"]
        sections = {s["SectionType"]: [s["X"], s["Y"], s["Width"], s["Height"]]
                    for s in regions.values() if s["CharComponentTextureLayoutID"] == layout}
        selected = {}
        for option, row in options.items():
            if row["ChrModelID"] != model["ID"] or (row["Flags"] & 32) or not choices[option]:
                continue
            selected[option] = min(choices[option], key=lambda c: (c["OrderIndex"], c["ID"]))["ID"]
        active = set(selected.values())
        groups, textures, unsupported = defaultdict(set), {}, defaultdict(set)
        for choice in sorted(active):
            for element in elements[choice]:
                related = element["RelatedChrCustomizationChoiceID"]
                if related and related not in active:
                    continue
                for field in ("ChrCustomizationBoneSetID", "ChrCustomizationSkinnedModelID",
                              "ChrCustomizationCondModelID", "ChrCustomizationDisplayInfoID"):
                    if element[field]:
                        unsupported[field].add(element[field])
                if element["ChrCustomizationGeosetID"]:
                    geo = geosets[element["ChrCustomizationGeosetID"]]
                    group = geo["GeosetType"]
                    groups[group].add(100 * group + geo["GeosetID"])
                if not element["ChrCustomizationMaterialID"]:
                    continue
                material = materials[element["ChrCustomizationMaterialID"]]
                target = material["ChrModelTextureTargetID"]
                layer = layers[layout, target]
                slot, mask = layer["TextureType"], layer["TextureSectionTypeBitMask"]
                grid = atlas[layout, slot]
                width, height = grid["Width"], grid["Height"]
                rect = [0, 0, width, height]
                if mask != -1:
                    rect, = [v for k, v in sections.items() if mask & (1 << k)]
                x, y, w, h = rect
                if min(x, y) < 0 or min(w, h) <= 0 or x + w > width or y + h > height:
                    raise ValueError(f"Invalid atlas region for {key}")
                record = textures.setdefault(slot, {"type": slot, "width": width, "height": height, "layers": []})
                record["layers"].append({"fileDataID": texture(material, race, sex), "target": target,
                                         "order": layer["Layer"], "blend": layer["BlendMode"], "rect": rect})
        if 1 not in textures:
            raise ValueError(f"No skin for {key}")
        for record in textures.values():
            record["layers"].sort(key=lambda layer: (layer["order"], layer["target"]))
        bodies[key] = {"race": race, "sex": sex, "displayID": display, "fileDataID": file,
                       "layout": layout, "sections": sections, "choices": selected,
                       "geosets": {k: sorted(v) for k, v in groups.items()},
                       "textures": [textures[k] for k in sorted(textures)],
                       "unsupported": {k: sorted(v) for k, v in unsupported.items()}}
    if set(bodies) != {f"{race}:{sex}" for race in playable for sex in (0, 1)}:
        raise ValueError("Incomplete body table")
    return {**build, "bodies": bodies}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for arg in ("install", "library", "pack", "output"):
        parser.add_argument("--" + arg, required=True, type=Path)
    parser.add_argument("--wow-definitions", type=Path)
    args = parser.parse_args()
    assets = runpy.run_path(str(SCRIPTS / "classic-assets.py"))
    build = assets["client_build"](args.install, "wowf")
    manifest = json.loads((args.pack / "manifest.json").read_bytes())
    if manifest["build"] != build or manifest["status"] != "ready":
        raise ValueError("Expected a matching Forever pack")
    with assets["CascStorage"](args.install, args.library, "wowf", definitions=args.wow_definitions) as storage:
        result = extract(storage, build)
        ids = {layer["fileDataID"] for body in result["bodies"].values()
               for texture in body["textures"] for layer in texture["layers"]}
        missing = {i: storage.read_raw(f"id:{i}") for i in ids if f"read:id:{i}" not in manifest["files"]}
        if any(data[:4] != b"BLP2" for data in missing.values()):
            raise ValueError("Invalid local texture")
    args.output.parent.mkdir(exist_ok=True, parents=True)
    for file, data in missing.items():
        (args.output.parent / f"{file}.blp").write_bytes(data)
    args.output.write_text(json.dumps(result, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"{len(result['bodies'])} bodies, {len(ids)} textures, {len(missing)} supplemental BLPs")


if __name__ == "__main__":
    main()
