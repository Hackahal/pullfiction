"""Export direct shapeshift auras and default displays from the same Forever build."""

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

# wowdev/WoWDBDefs manifest.json and definitions/SpellShapeshiftForm.dbd.
# EE25A6A2 has a non-inline ID, Name_lang and one CreatureDisplayID.
FORM_TABLE_ID = 1280618
FORM_TABLE_HASH = 0xF952B945
FORM_LAYOUT = "ee25a6a2"


def extract(storage):
    reader = runpy.run_path(str(SCRIPTS / "forever-transforms.py"))
    effects, layout, coverage = reader["load_effects"](storage)
    if layout != reader["SPELL_EFFECT_LAYOUT"] or not coverage["complete"]:
        raise ValueError("Unsupported or incomplete SpellEffect table")
    data = storage.read_raw(f"id:{FORM_TABLE_ID}")
    form_layout, rows = decode(data)
    if (struct.unpack_from("<I", data, 152)[0] != FORM_TABLE_HASH or form_layout != FORM_LAYOUT
            or any(len(row) != 10 or not isinstance(row[1], int) for row in rows.values())):
        raise ValueError("Unsupported SpellShapeshiftForm table")
    # Stances, Stealth and other rows without a display do not change the body.
    forms = {key: row[1] for key, row in rows.items() if key > 0 and row[1] > 0}
    choices, defaults = defaultdict(set), set()
    for row in effects:
        if row["Effect"] == 6 and row["EffectAura"] == 36 and row["SpellID"] > 0:
            choices[row["SpellID"]].add(row["EffectMiscValue"][0])
            if row["DifficultyID"] == 0:
                defaults.add(row["SpellID"])
    spells = {}
    for spell in sorted(defaults):
        if len(choices[spell]) == 1:
            form = next(iter(choices[spell]))
            if form in forms:
                spells[spell] = form
    if not spells:
        raise ValueError("Missing visual shapeshift auras")
    return {"layouts": {"SpellEffect": layout, "SpellShapeshiftForm": form_layout},
            "spells": spells, "forms": forms}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--install", type=Path, required=True)
    parser.add_argument("--library", type=Path, required=True)
    parser.add_argument("--wow-definitions", type=Path)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    assets = runpy.run_path(str(SCRIPTS / "classic-assets.py"))
    build = assets["client_build"](args.install, "wowf")
    with assets["CascStorage"](args.install, args.library, "wowf", definitions=args.wow_definitions) as storage:
        catalog = {**build, **extract(storage)}
    args.output.parent.mkdir(exist_ok=True, parents=True)
    args.output.write_text(json.dumps(catalog, indent=2) + "\n", encoding="utf-8")
    print(f'{build["version"]}: {len(catalog["spells"])} spells, {len(catalog["forms"])} visual forms')


if __name__ == "__main__":
    main()
