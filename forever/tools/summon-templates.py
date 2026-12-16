#!/usr/bin/env python3
"""Export the client's direct transformations and persistent pet summons for --transforms."""
import argparse
import json
from pathlib import Path
import runpy
import sys

scripts = Path(__file__).resolve().parents[2] / "scripts"
sys.path.insert(0, str(scripts))
assets = runpy.run_path(str(scripts / "classic-assets.py"))
transforms = runpy.run_path(str(scripts / "forever-transforms.py"))


def pet_templates(rows):
    """Keep only unambiguous default Summon Pet (56) effects, never Call Pet or temporary guardians."""
    candidates, defaults = {}, set()
    for row in rows:
        if row["Effect"] != 56 or row["SpellID"] <= 0:
            continue
        spell = row["SpellID"]
        candidates.setdefault(spell, set()).add(row["EffectMiscValue"][0])
        if row["DifficultyID"] == 0:
            defaults.add(spell)
    return {spell: min(candidates[spell]) for spell in sorted(defaults)
            if len(candidates[spell]) == 1 and min(candidates[spell]) > 0}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--install", type=Path, required=True)
    parser.add_argument("--library", type=Path, required=True)
    parser.add_argument("--wow-definitions", type=Path)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    build = assets["client_build"](args.install, "wowf")
    with assets["CascStorage"](args.install, args.library, "wowf", definitions=args.wow_definitions) as storage:
        rows, layout, coverage = transforms["load_effects"](storage)
    templates = transforms["checked_templates"](rows, layout)
    pets = pet_templates(rows)
    data = {"buildKey": build["buildKey"], "templates": templates, "petTemplates": pets,
            "source": {"fileDataID": 1140088, "layout": layout, "readable": coverage["includedRecords"],
                       "total": coverage["sourceRecords"]}}
    with args.output.open("x", encoding="utf-8") as out:
        json.dump(data, out, sort_keys=True)
    print(f'{build["version"]}: {len(templates)} transformations, {len(pets)} pet spells')


if __name__ == "__main__":
    main()
