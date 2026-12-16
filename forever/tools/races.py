"""Export single-race cast evidence and playable faction/class combinations, offline.

python -B tools/races.py --install WOW --library CASCLIB --wow-definitions WOW_TXT --output races.json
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
from classic_db2 import decode
from classic_table_strings import named_table


def extract(storage, build):
    def named(name, layout):
        rows, actual = named_table(storage.read(f"dbfilesclient/{name.lower()}.db2"), name)
        if actual != layout:
            raise ValueError(f"Unknown {name} layout")
        return rows

    races = named("ChrRaces", "4f44c796")
    classes = named("ChrClasses", "afc9b0c2")
    models = named("ChrModel", "03fab755")
    links = named("ChrRaceXChrModel", "a203bc29")
    layout, pairs = decode(storage.read_raw("id:1343386"))
    if layout != "fec46fb7":
        raise ValueError("Unknown CharBaseInfo layout")
    allowed = defaultdict(set)
    for race, class_id, _ in pairs.values():
        token = classes[class_id]["Filename"]
        if not token or not token.isascii() or not token.isupper():
            raise ValueError("Invalid ChrClasses token")
        allowed[race].add(token)
    playable = sorted(allowed)
    layout, factions = decode(storage.read_raw("id:1361579"))
    if layout != "22b6dc22":
        raise ValueError("Unknown FactionTemplate layout")
    # Benilla race_pvp_team.rs and combatantinfo: Horde 0, Alliance 1.
    # ChrRaces.Alliance uses the opposite convention in this build.
    teams = {}
    for race in playable:
        group = factions[races[race]["FactionID"]][2] & 6
        if group not in (2, 4) or races[race]["Alliance"] != int(group == 4):
            raise ValueError("Ambiguous playable faction")
        teams[race] = 0 if group == 4 else 1
    by_bit = {races[r]["PlayableRaceBit"]: r for r in playable}
    if len(by_bit) != len(playable) or any(not 0 <= bit < 64 for bit in by_bit):
        raise ValueError("Ambiguous playable race bits")
    bodies = {(r["ChrRacesID"], r["Sex"]): models[r["ChrModelID"]]["DisplayID"]
              for r in links.values() if r["ChrRacesID"] in playable}

    # CascStorage requires a complete, verified read, including keyed sections.
    # Mark the already decoded sections as plain for the fixed-record reader.
    data = bytearray(storage.read_raw("id:1266278"))
    if data[:4] != b"WDC5" or struct.unpack_from("<I", data, 156)[0] != 0x224F7EA0:
        raise ValueError("Unknown SkillLineAbility layout")
    sections = struct.unpack_from("<I", data, 200)[0]
    for i in range(sections):
        struct.pack_into("<Q", data, 204 + 40 * i, 0)
    _, abilities = decode(data, relationships=True)
    # WoWDBDefs SkillLineAbility 224F7EA0: Spell=field 4, RaceMasks=field 17.
    masks = defaultdict(set)
    for row in abilities.values():
        low, high = row[17]
        masks[row[4]].add((high << 32) | low)
    signals = {}
    for spell, variants in masks.items():
        if spell <= 0 or len(variants) != 1:
            continue
        mask, = variants
        race = by_bit.get(mask.bit_length() - 1)
        if race and mask.bit_count() == 1:
            signals[spell] = {"race": race, "mask": [mask & 0xffffffff, mask >> 32]}
    return {**build, "abilityRows": len(abilities), "signals": signals,
            "races": {race: {"bit": races[race]["PlayableRaceBit"],
                             "faction": teams[race], "classes": sorted(allowed[race]),
                             "displays": [bodies[race, sex] for sex in (0, 1)]}
                      for race in playable}}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for option in ("install", "library", "wow-definitions", "output"):
        parser.add_argument("--" + option, type=Path, required=True)
    args = parser.parse_args()
    assets = runpy.run_path(str(SCRIPTS / "classic-assets.py"))
    build = assets["client_build"](args.install, "wowf")
    with assets["CascStorage"](args.install, args.library, "wowf", definitions=args.wow_definitions) as storage:
        result = extract(storage, build)
    args.output.parent.mkdir(exist_ok=True, parents=True)
    args.output.write_text(json.dumps(result, sort_keys=True, separators=(",", ":")) + "\n", encoding="utf-8")
    print(build["version"], result["abilityRows"], "skill records,", len(result["signals"]), "signals")


if __name__ == "__main__":
    main()
