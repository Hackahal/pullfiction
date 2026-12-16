"""Extract default, fixed motion effects from a locally installed Forever build."""

import argparse
from collections import defaultdict
import json
import math
from pathlib import Path
import runpy
import sys

SCRIPTS = Path(__file__).resolve().parents[2] / "scripts"
sys.path.insert(0, str(SCRIPTS))
from classic_db2 import f32

# SpellEffect and SpellAura values, not spell IDs. See TrinityCore's SpellEffects.cpp
# and SpellAuraDefines.h. Only on-foot percentages, never mounted or swimming speeds.
CONTROLS = {5: "forced", 7: "forced", 12: "stun", 26: "root", 455: "root"}
SCALING = ("ScalingClass", "EffectPointsPerResource", "EffectRealPointsPerLevel",
           "Coefficient", "Variance", "ResourceCoefficient", "BonusCoefficientFromAP")


def rule(row):
    effect, aura = row["Effect"], row["EffectAura"]
    first, second = row["ImplicitTarget"]
    if effect in (6, 27, 35, 128):  # direct or area aura
        if aura in CONTROLS:
            return "aura", CONTROLS[aura], None
        if any(row[key] for key in SCALING):
            return None
        percent = f32(row["EffectBasePointsF"])
        if aura in (31, 129, 171) and math.isfinite(percent) and percent > 0:
            return "aura", "speed", (100 + percent) / 100
        if aura == 33 and -100 < percent < 0:
            return "aura", "slow", (100 + percent) / 100
    elif effect in (96, 149):  # charge, charge destination
        return "cast", "charge", None
    elif effect == 29 and first == 1:  # LEAP teleports the caster, including Blink
        return "cast", "teleport", None
    elif effect == 43 and first in (6, 25):  # teleport explicitly targeted unit
        return "target", "teleport", None
    elif effect in (41, 42, 138):  # jump, jump destination, leap back
        return "cast", "forced", None
    elif effect in (98, 124, 144, 145):  # knockback or pull
        if 1 in (first, second):
            return "cast", "forced", None
        if first:
            return "impact", "forced", None


def collect(rows):
    # A combat log does not resolve differing difficulty variants of one effect.
    choices, defaults = defaultdict(set), set()
    for row in rows:
        key = row["SpellID"], row["EffectIndex"]
        choices[key].add(rule(row))
        if row["DifficultyID"] == 0 and key[0] > 0:
            defaults.add(key)
    spells = defaultdict(list)
    for key in sorted(defaults):
        if len(choices[key]) != 1 or None in choices[key]:
            continue
        (on, kind, multiplier), = choices[key]
        item = {"on": on, "kind": kind}
        if multiplier is not None:
            item["multiplier"] = multiplier
        if item not in spells[key[0]]:
            spells[key[0]].append(item)
    return spells


def targets(rows):
    # Keep both implicit target selectors. An area around the caster and
    # units hit by an explosion at an unknown ground destination differ.
    choices, defaults = defaultdict(set), set()
    for row in rows:
        key = row["SpellID"], row["EffectIndex"]
        if key[0] <= 0 or not row["Effect"]:
            continue
        a, b = row["ImplicitTarget"]
        period = row["EffectAuraPeriod"] if row["Effect"] == 6 and row["EffectAura"] == 23 else 0
        area = row["EffectMiscValue"][0] if row["Effect"] == 179 or (
            row["Effect"] == 6 and row["EffectAura"] == 395) else 0
        choices[key].add((a, b, row["EffectChainTargets"], row["Effect"], row["EffectTriggerSpell"], period, area))
        if not row["DifficultyID"]:
            defaults.add(key)
    result = defaultdict(list)
    for key in sorted(defaults):
        if len(choices[key]) == 1:
            (a, b, chain, effect, trigger, period, area), = choices[key]
            item = dict(index=key[1], a=a, b=b, chain=chain, effect=effect, trigger=trigger)
            if trigger and period > 0:
                item["periodMs"] = period
            if area > 0:
                item["areaTrigger"] = area
            result[key[0]].append(item)
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--install", type=Path, required=True)
    parser.add_argument("--library", type=Path, required=True)
    parser.add_argument("--wow-definitions", type=Path)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    assets = runpy.run_path(str(SCRIPTS / "classic-assets.py"))
    reader = runpy.run_path(str(SCRIPTS / "forever-transforms.py"))
    build = assets["client_build"](args.install, "wowf")
    with assets["CascStorage"](args.install, args.library, "wowf", definitions=args.wow_definitions) as storage:
        rows, layout, coverage = reader["load_effects"](storage)
    if layout != reader["SPELL_EFFECT_LAYOUT"] or not coverage["complete"]:
        raise ValueError("Unsupported or incomplete SpellEffect table")
    spells = collect(rows)
    catalog = {**build, "layout": layout, "sourceRecords": coverage["sourceRecords"],
               "spells": spells, "targets": targets(rows)}
    args.output.parent.mkdir(exist_ok=True, parents=True)
    args.output.write_text(json.dumps(catalog, separators=(",", ":"), allow_nan=False) + "\n", encoding="utf-8")
    print(f'{build["version"]}: {len(spells)} motion spells from {len(rows)} effects')


if __name__ == "__main__":
    main()
