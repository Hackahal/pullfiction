# Forever NPC appearances

The local preview can use creature appearances from the installed WoW
Forever cache. The optional **PullFictionDisplays** addon asks the installed WoW Forever
client for the default display of each creature in a local list. The list
includes bosses, adds and trash from Hyjal Summit, The Barrow Deeps and
Onyxia’s Lair. The addon sends no data to other players or websites.

## Local preview

Pass the installation root containing `.build.info` when starting the
[local Forever server](../docs/FOREVER-CLIENT.md). For example, from the
repo root use a verified private pack under `.agent`.

```powershell
python scripts/hosted-preview.py .agent/forever-assets/wowf --install "C:/Program Files (x86)/World of Warcraft"
```

The preview serves `/wowf/creature-templates.json` only to its configured
loopback editor origin. It checks the active wowf version and build key
against the pack. With no installation or a mismatched build, this route
returns 404 and the pack remains usable. Each request reads the current
matching-build `_forever_/Cache/WDB/<locale>/creaturecache.wdb` and any
matching-build SavedVariables files for this addon. Other addons and account
files are outside the lookup. No files are added to the hosted asset pack.

The response contains the build key and a table keyed by numeric NPC entry.
Each value has a display ID, source and variant count. A WDB record adds
its raw scale multiplier, which must be combined with the client model and
display scale exactly once. Conflicting sources and multi-display records
are omitted. The reader accepts the observed 1.60.1 binary layout after
checking record lengths, UTF-8 name boundaries, scale and display weights.
It ignores malformed files and never runs SavedVariables as Lua.

## Optional addon

1. Copy the `PullFictionDisplays` folder into the Forever installation’s
   `Interface/AddOns` folder. Check that the TOC sits directly inside
   `Interface/AddOns/PullFictionDisplays`.
2. Launch WoW Forever and enable the addon. Log in and stay out of combat
   for about two minutes. The first pass usually takes about 35 seconds.
   The addon retries unresolved entries twice, then stops.
3. Use `/reload` or log out to write
   `WTF/Account/<account>/SavedVariables/PullFictionDisplays.lua`. Only
   numeric creature entries and display IDs appear in `PullFictionDisplaysDB`.
   A separate number, `PullFictionDisplaysBuild`, identifies the build.
   Keep this file local.

The addon uses the [Forever character model API](https://wowaddons.gg/forever-api/FrameAPICharacterModelBase).
It runs only on interface 16001. Valid cached responses persist across
logins until the build changes. Entries with no result stay unresolved. The default display alone
cannot establish size, phase changes, scripted transformations or equipment.

## Extend the list from local replay exports

Run this optional command from the repo root before copying the folder.

```sh
python scripts/forever_display_addon.py "pull-one.json" "pull-two.json"
```

Copy the resulting `.agent/work/addons/PullFictionDisplays` folder in place
of the default folder. Use all desired files together each time. The
packager recreates the extra list and leaves the built-in targets intact.
It reads only positive numeric NPC game IDs into the list, ignoring player
data, report codes and actor IDs. A single pull’s roster may also include
NPCs from other pulls in the report. With no arguments the packager stages
only the default set. It never writes to the game installation by default.

## Test

```sh
python -m pip install lupa==2.6
python scripts/forever-display-addon-test.py -v
python scripts/forever-templates-test.py -v
```

The Lua 5.1 tests use a mock model frame and timers. Without `lupa`, the
Python tests still run. A live client login is required to validate the
returned display IDs.
