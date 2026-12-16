"""Stage PullFictionDisplays locally, optionally adding NPCs from Forever replay exports."""
import argparse
import json
from pathlib import Path
import shutil


ROOT = Path(__file__).resolve().parents[1]
NAME = "PullFictionDisplays"
SOURCE = ROOT / "addons" / NAME
FILES = (NAME + ".toc", "Collect.lua", "Targets.lua")


def npc_entries(replay):
    if not isinstance(replay, dict) or replay.get("gameVersion") != "forever":
        raise ValueError("Expected a WoW Forever replay export")
    if not isinstance(replay.get("actors"), list):
        raise ValueError("Missing replay actors")
    entries = set()
    for actor in replay["actors"]:
        if not isinstance(actor, dict) or actor.get("type") != "NPC":
            continue
        entry = actor.get("gameID")
        if type(entry) is int and 0 < entry < 1_000_000:
            entries.add(entry)
    return entries


def stage(exports, output, queues=()):
    entries = set()
    for path in queues:
        with path.open(encoding="utf-8-sig") as src:
            ids = json.load(src)
        if (not isinstance(ids, list) or len(ids) > 10_000 or
                any(type(entry) is not int or not 0 < entry < 1_000_000 for entry in ids)):
            raise ValueError("Expected a JSON array of numeric Forever NPC IDs")
        entries.update(ids)
    for path in exports:
        with path.open(encoding="utf-8-sig") as src:
            entries.update(npc_entries(json.load(src)))
    target = output / NAME
    if target.resolve() == SOURCE.resolve():
        raise ValueError("Choose a staging folder outside the addon's source directory")
    target.mkdir(parents=True, exist_ok=True)
    for filename in FILES:
        shutil.copyfile(SOURCE / filename, target / filename)
    # Never serialize the raw replay, actor names, player IDs or report metadata.
    ordered = sorted(entries)
    rows = ["local _, addon = ...", "addon.extra = {"]
    for start in range(0, len(ordered), 8):
        rows.append("    " + ", ".join(map(str, ordered[start:start + 8])) + ",")
    (target / "Extra.lua").write_text("\n".join(rows + ["}", ""]), encoding="ascii")
    return target, len(entries)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("exports", type=Path, nargs="*", help="Local replay JSON files")
    parser.add_argument("--queue", type=Path, action="append", default=[],
                        help="Numeric query list from forever-missing.mts (repeatable)")
    parser.add_argument("--output", type=Path, default=ROOT / ".agent" / "work" / "addons",
                        help="Directory for the staged addon folder")
    args = parser.parse_args()
    try:
        folder, count = stage(args.exports, args.output, args.queue)
    except (OSError, ValueError) as error:
        parser.error(str(error))
    print(f"Staged {folder} with the raid list and {count} priority NPC entries")
