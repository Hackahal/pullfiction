# Forever combat replay

This is the independent playback path described in the [raid rewrite](../docs/FOREVER-RAID-REWRITE.md). Node 24 prepares combat chapters from a local Forever report and a matching verified pack. The browser reads numeric tracks and selected local assets over loopback. Keep reports, character data, CASC files and generated textures outside source control.

## Local development

From the repository root in the existing development workspace, use PowerShell. The environment script sets the toolchain and the local fixture directory. The private exports and client pack are prerequisites.

```powershell
. .agent/work/dev/env.ps1
Push-Location forever
npm.cmd ci
npm.cmd run check
npm.cmd test

$pack = "$dev/casc-native/summit-20261213113036"
$log = "$dev/vexillum-run.json"
$motion = "$dev/roster/motion-areas.json"
$extra = "$dev/spell-proof/supplement-71346-mptx"
$common = @(
  "--pack", $pack, "--log", $log, "--supplement", $extra,
  "--references", "src/forever-npcs.json",
  "--observations", "$dev/templates-106.json",
  "--transforms", "$dev/npc-proof/transforms-summons-71346.json",
  "--details", "$dev/npc-proof/details.json",
  "--races", "$dev/roster/races.json",
  "--bodies", "$dev/roster/body-recipes.json",
  "--motion", $motion, "--shapeshift", "$dev/roster/shapeshift.json"
)
$args72 = $common + @("--fight", "72")
node tools/replay.ts @common --raid --fight 1 --dev --port 8099
```

[Development](http://127.0.0.1:8099/) runs strict checks at chapter load. A failed check rejects the scene, stops playback and prints diagnostics. An expected failure on an incomplete build is useful. Restart the process after changing assets, scene preparation or validation code. Browser code rebuilds on refresh.

For a separate visual comparison, run `node tools/replay.ts @common --raid --fight 5 --port 8098`. [The preview](http://127.0.0.1:8098/) allows incomplete scenes, estimates and diagnostic markers. It opens on Ancient of Decay. Change the initial fight to 1 to begin the run at its first fight. Omit `--raid` for one combat segment. The chapter menu retains skipped fragments. The upper seek strip uses combat time with downtime removed. The lower slider uses time within the selected chapter. Right drag orbits, left drag pans and the wheel zooms.

The lighting menu defaults to **Classic + AO**. It uses resolved scene depth to soften contacts in screen space, so objects beyond the screen cannot cast ambient occlusion. **Classic lighting** keeps the terrain and unit shadows without the extra pass. **Fullbright** disables both. The viewer remembers this choice. Reference captures continue to use Classic lighting.

In the 3D editor, choose **Settings → Render distance** to set the viewing range from 200 to 1,200 yards. The browser remembers this setting across replays and planning rooms. Scenery fades into the zone's fog over the last 100 yards (140 to 240 yards by default). Zooming out extends the range as needed to keep 60 clear yards behind the orbit pivot. Free flight uses the selected range. Terrain tiles, structures and nearby groups of props are filtered before drawing. A padded frustum lets small camera movements reuse these lists. The overhead map keeps its full range. Terrain and vegetation use local coordinates to preserve precision. The planted Mycosis cloud samples a 17×17 surface at each location, so the mesh follows sloped terrain.

### Raid browser and Warcraft Logs

When serving a recording with `--hud`, open the base URL for the library. Existing `/?fight=56&ms=93490` and `/?plan=3347` links still open the editor directly. The library uses the served report, spell icons and the current origin's saved strategies. Keep the same host and port to keep accessing the same browser storage.

Set the public browser client ID and registered redirect URI in [`.env.local`](.env.example). Keep client secrets out of the browser. Run the callback in a separate terminal from `forever/` with the same report path and the ports of your local replay servers.

```powershell
npm.cmd run callback -- $log 8099 8098
```

Connect WCL opens the authorization window. Local development keeps tokens in the library tab's memory. The [hosted site](STATIC.md#warcraft-logs-sessions) remembers the connection for up to 30 days in this browser. Select your account name to disconnect. Online history, character results and rankings use the Forever user API. The All reports view requests 20 reports per page for the chosen zone and date range. Boss, class, duration and outcome filters apply to individual fights on that page.

The served report includes aggregate player totals and all prepared chapters. For other WCL reports, select a fight to fetch combat events. Prepare replay sends the selected pull to the local worker. One import runs at a time, with a 64 MiB input limit. The server keeps up to six imported scenes in memory for two hours, subject to a combined 192 MiB budget. No WCL tokens are sent to the replay worker. Browser plans and exported files are independent of this cache.

### Editor and standalone plans

Before starting the replay HUD, bake the client font once per installation or font update. The glyph sheet in `forever/private` is local and ignored by Git. Run these commands from `forever` with the development environment loaded.

```powershell
python -m pip install -r ../requirements-dev.txt
python -B tools/unit-font.py --install "C:/Program Files (x86)/World of Warcraft" --library "$dev/casc-native/build/libCascLib.dll" --wow-definitions "$dev/casc-native/WoW.txt"
```

In 3D, player names use Benilla's animated PlayerName attachment and world scale. Both lines use the same Friz Quadrata glyph size. Terrain occludes the text, and tightly stacked players can overlap. The replay treats group members as unflagged when drawing names. Targeting a player replaces both lines with a class-colored boss plate, even when Shift+V has hidden other player names.

The viewer keeps positioned players on screen from pull start to finish. It uses the keyboard driver for plausible short gaps up to six seconds and holds a supported position for longer or uncertain intervals. Death and resurrection windows take precedence. Locate identifies estimates, and evidence queries keep the original gaps. Ordinary mobs fade in over the 650 ms before their first recorded activity. Explicit summons start at the summon event. Unobserved roster members get no invented position.

Run `node tools/check-continuity.ts http://127.0.0.1:18150/` against a running replay server. It samples playable chapters every 250 ms and at pull end, checks player positions, life states and display definitions, and lists missing roster tracks and unresolved active NPCs. It checks scene data before GPU rendering.

**V** toggles enemy plates. **Shift+V** toggles floating player names and guilds. **Ctrl+V** toggles both in Review. Raid markers have independent visibility. Open **Plan → Raid markers** to toggle the logged markers, expand their tracks, or jump to their first observed times. **Copy** makes an editable layer with fixed timing and player or creature anchors. The original layer belongs to the pull and stays out of saved strategies. Ambiguous creature spawns and missing positions are reported when copying.

Player guilds come from the report or a matched character profile. The replay server can also read a local roster snapshot next to the log. For `run.json`, use `run.json.guilds.json` containing an array of records with `region`, `server`, `name` (full name), `subType` (class), and `guild`. A current roster may differ from membership at the time of the pull. A guild owning the report does not imply membership.

Use the same PowerShell variables as above. The editor uses `--hud`. The optional catalog stores arena geometry, an initial camera position and mechanic choices for each available encounter. Keep it with the matching private client assets.

```powershell
$inspection = "$dev/roster/inspection.json"
node tools/replay.ts @common --raid --watch --hud --inspection $inspection --fight 72 --port 18146 --save-arenas "$dev/summit-arenas.json"
```

Open [the recording](http://127.0.0.1:18146/?fight=72&ms=30000) or [a plan without playback](http://127.0.0.1:18146/?plan=3349). Both use the same local draft for this map and encounter. In Plan, choose **Plan file → Open without replay** to return to the same pull and time later.

Open **Tools → Inspect** or Shift-click a player in the scene or raid frames to inspect them without changing your target. Drag the character to rotate it. Pin a sheet to keep it on that player, or use **+** to compare two players. Gear and talents follow the latest available snapshot at the playhead. Consumable uses cover the full pull.

The character idles independently of playback. Hover or keyboard-focus an item or spell to see the local record immediately. After 160 ms the browser requests the Forever reference from Wowhead using the numeric item or spell ID, game version and locale. It omits credentials, referrer and report data. Successful lookups stay in memory for up to an hour. If offline, the local tooltip remains available. Wowhead describes the current base spell or item. Replay data supplies ranks, enchants, timing and stacks. A set bonus is highlighted only when the equipment catalog confirms enough pieces.

Generate the optional inspection catalog using the client commands below. Regenerate older catalogs and restart the replay server for talent positions, links, descriptions and item effects. Omit `--inspection` when unavailable. The base cooldown estimates and localized race names then remain unavailable. In a separate shell with the same variables, run `node tools/check-inspection.ts $log 18146 $inspection` and `node tools/check-review-evidence.ts $log 18146` to reconcile the served recording with the original export.

After the catalog has been prepared, the following process runs independently of the recording. It serves the arena and local assets without the replay, combat statistics or report routes.

```powershell
npm.cmd run plan -- --pack $pack --supplement $extra --arenas "$dev/summit-arenas.json" --encounter 3349 --watch --port 18148
```

Browser storage is specific to the origin, including its port. Use **Plan file → Save a copy** and **Open plan** to transfer an encounter plan. See [the editor guide](docs/editor-direction.md#use-the-local-preview) for the controls. With the reference recording running, `node tools/check-plan-evidence.ts "$dev/vexillum-run.json" 18146` checks the Wild King form timings against raw events.

### Build-matched local catalogs

The reference run uses the installed 1.60.1.71346 client. These offline readers use the workspace CASC and DB2 tools. The NPC references, cached observations and spell-to-template mappings are separate inputs for the corresponding build. Omit unavailable optional inputs to inspect gaps. Regenerate the matching data when the client changes.

```powershell
$client = @("--install", "C:/Program Files (x86)/World of Warcraft",
  "--library", "$dev/casc-native/build/libCascLib.dll",
  "--wow-definitions", "$dev/casc-native/WoW.txt")
python -B tools/races.py @client --output "$dev/roster/races.json"
python -B tools/inspection.py @client --output "$dev/roster/inspection.json"
python -B tools/body-recipes.py @client --pack $pack --output "$dev/roster/body-recipes.json"
python -B tools/motion-events.py @client --output $motion
python -B tools/plan-areas.py @client
python -B tools/summon-templates.py @client --output "$dev/npc-proof/transforms-summons-71346.json"
node tools/check-spells.ts --pack $pack --log $log --motion $motion --map 2981 --output "$dev/spell-proof/flight-base.json"
python -B tools/spell-supplement.py @client --pack $pack --audit "$dev/spell-proof/flight-base.json" --output $extra
python -B tools/shapeshift.py @client --output "$dev/roster/shapeshift.json"
python -B tools/npc-details.py @client --pack $pack --extra 161568 --output "$dev/npc-proof/details.json"
```

Generate these catalogs in fresh output paths. The supplement includes spell and scenery models, projectile and beam textures, material corrections and the client shadow texture. The build and parent revision must match the installed pack.

To cover multiple combat reports, run `check-spells.ts` for each one against the same base pack, without `--supplement`. Include the original audit as well as the new ones. For example, with `$barrowLog` pointing to a second report, replace the single-audit build above with the following commands.

```powershell
node tools/check-spells.ts --pack $pack --log $barrowLog --motion $motion --output "$dev/spell-proof/barrow-base.json"
python -B tools/spell-supplement.py @client --pack $pack --audit "$dev/spell-proof/flight-base.json" `
  --audit "$dev/spell-proof/barrow-base.json" --output $extra
```

Each `--audit` must match the pack's client version. The builder converts each missing model once. Use a fresh `$extra` directory and import the affected chapters again with the rebuilt supplement. Existing chapter resources stay unchanged.

The plan area generator writes `private/plan-areas.json` for the local browser bundle. Regenerate it after installing a different client build or receiving hotfixes, then refresh the editor. Only matching builds supply new marker dimensions. The index combines fixed spell radii, cone angles, supported trigger shapes and reviewed impact references. Unsupported shapes, unknown trigger sizes and ambiguous selectors remain manually sized. A marker shows the horizontal extent at its planned location. It does not predict which units will be hit or enforce line of sight. Teal striped effects and dashed outlines belong to the plan. The sparkle button toggles the previews independently of recorded effects.

The supplement also reads GroundEffectTexture and GroundEffectDoodad. Ground clutter uses deterministic 8×8 placement masks and weighted model variants. MPTX supplies the high bits of layer indices for mixed terrain. The viewer skips holes and suppressed cells. The world report lists unresolved effect IDs. For older packs the generator verifies legacy nibble expansion against the installed split ADTs before restoring full-size masks. Terrain layers share an absolute weight budget of 255 per texel.

The [Hyjal encounter audit](docs/hyjal.md) covers all 13 boss kills. Ground visuals use the kit's multiplier at a world anchor. Only actor attachments inherit the model scale limits. Affected spells carry an estimated label when the destination is reconstructed. Preview markers for unresolved actors are opt-in. Death freezes the last reliable position, plays the fall once and holds the corpse until a return to life or the end of combat.

## Strict tests and replay evidence

```powershell
node --max-old-space-size=6144 tools/replay.ts @common --raid --field-test "$dev/Hyjal-fields.json"
$fieldExit = $LASTEXITCODE
node tools/field-report.ts "$dev/Hyjal-fields.json" "$dev/Hyjal-fields.html"
node tools/replay.ts @common --raid --spell-test "$dev/strict-report.json"
$coverageExit = $LASTEXITCODE
node tools/strict-report.ts "$dev/strict-report.json" "$dev/Hyjal-coverage.html"
node tools/replay.ts @common --fight 5 --spell 1315449 --spell-test "$dev/fungus.json"
node tools/check-flight-predictions.ts --pack $pack --log $log --motion $motion --output "$dev/flight-predictions.json"
```

* Run the field audit separately so that the test code cannot count itself as a reader. The JSON includes every non-null event field, report metadata, loaded catalogs, the selected map, and supplied sidecar inputs. Arrays use `[]` and numeric catalog keys use `{}`. Compare `present` (all occurrences), `reached` (within numeric records accessed by this workload) and `read` (accessed at least once). Values of zero and false count. The audit fails on untouched or partially read paths in scope. It includes metadata, validation reads and copies, so triage unused fields before interpreting them as defects.
* Use `--raid` for the whole report. When testing a single chapter, the denominator still includes all events in the source report because cross-chapter roster reconstruction and indexing can read them. A gap on that run can mean that the selected chapter never used the field.
* The model pass counts reads through the production PFM1 decoders at setup. It walks nested skin profiles, draw calls, vertex influences, sequences, bones, events, attachments, materials, lights, cameras, ribbons, emitter settings and PFP6 particle extensions. A record or named range is touched when the decoder reads a scalar in it. For a curve this measures access to its descriptor. Individual sampled values, GPU shaders, data discarded before conversion and uninstrumented buffer slices remain outside this check. Unused legacy copies, collision data, portrait cameras and lookup tables can be intentional.
* The strict batch run collects problems before exiting nonzero. Use its saved exit code as the gate. The optional spell filter narrows the gate to that spell and still rejects empty selections or skipped chapters. A full raid pass also requires all events assigned exactly once, supported actors, animations, resources and continuous player tracks.
* The event ledger counts each raw record and identifies its role. The independent inventory starts from observed triggers and the client tables. Compare each kit part with scheduled intervals, then exercise the actual rigs, meshes, attachment points, beams, ribbon strips and particle emitters. Intervals that overlap share sample frames. Unconfirmed components get early and late retries. The scheduler can merge or replace identical attachments and split one aura into multiple clips. Recipe counts and interval counts have different denominators.
* A missing emitter and an emitter that never contributed geometry in a sampled window both block the gate. The latter can be a short burst, an authored hidden phase or a sampling miss. The probes check CPU geometry, without claiming final colour, camera visibility or visual fidelity.
* The flight benchmark hides the hit timestamp from the prediction, retains observed positions and scores isolated casts against recorded results. The error includes server batching. Multiple simultaneous hits, exact paths, turns and unrecorded user input need separate evidence.
* Timing checks compare the scheduled timeline with unambiguous aura applications, refreshes and removals, and individually matched projectile results. Verify the number of missile parts, model, speed, motion and sockets. Stationary summons must respect the summoning spell’s duration, including after the release animation, with draw probes on both sides of spawn and expiry. The burst and its remaining particles have their own clocks.
* The aura check also compares opacity and single-segment attachment animation settings with the client tables. The animation offset and signed speed affect model poses, birth gates and local tracks. Emission history, host positions and particle lifetimes retain the combat clock. Strict checks flag uncertain segment flags and nonstandard clocks even if the corresponding geometry renders. Conditional or layered kits are still unresolved.
* Open [Replay evidence](http://127.0.0.1:8098/reference) for the Vexillum fixture. For one fight use [the Ancient of Decay review](http://127.0.0.1:8098/reference?fight=5). Hand-read [recording anchors](../docs/HYJAL-REPLAY-AUDIT.md) use a shared clock. At each anchor the viewer renders a 960 × 540 frame, hides the subject's material, renders again and restores it for a control. At least eight pixels must differ by more than three RGB levels, with no control drift above that threshold. Three additional mushroom probes use log and client times. A fourth checks the post-burst cap seen in the recording at 13:11. A visible contribution can still be the wrong texture, scale, timing or pose. The source and replay links open the corresponding moments for visual comparison.
* Keep the reference readings independent. Change them only with source evidence. Tests inject missing kit siblings, absent actors, incorrect transformations, omitted cast cues, unstable controls and zero pixel differences.
* Four log-based probes isolate the specific kit attached to a particular host for Ignite, Death Mark (early and late) and Bloodthirst. Bloodthirst also has an opacity check. The viewer verifies each visible shader receives the client value, temporarily sets it to full strength, renders another frame, then restores it. A changed pixel counts only when the original and restored images agree within the three-level tolerance and both differ from the altered image. Unstable controls remain failures. Recording links on these probes are for visual review.

## Other checks

```powershell
node tools/replay.ts @args72 --raid --audit
node tools/replay.ts @args72 --raid --check
node tools/measure.ts --motion $motion --pack $pack $log
node tools/check-ankles.ts --pack $pack --log $log --fight 72 --races "$dev/roster/races.json" --bodies "$dev/roster/body-recipes.json" --motion $motion
node tools/check-billboards.ts --pack $pack --log $log
node tools/check-spells.ts --pack $pack --log $log --motion $motion --supplement $extra --output "$dev/spell-audit.json"
Pop-Location
```

* `--audit` prepares chapters and reports missing assets, unsupported batches and scheduled effects. `--check` exercises the rigs at 50 ms intervals for a single fight and 1 s intervals across the raid. It compares joint, geometry and material hashes in forward and reverse order at regular checkpoints, form boundaries and the first occurrence of each distinct model, clip, animation kit and opacity combination with a non-default clock or opacity. Use the browser to check GPU output and the Stats control for frame times.
* `measure.ts` withholds each eligible observation once in three folds and compares both models on exactly the same times. Gaps, deaths and conflicts are reported separately. `check-ankles.ts` isolates body motion at 60 Hz on flat ground. It excludes gear, shapes and spell meshes. One-frame ankle displacement is a discontinuity diagnostic, not a measurement of planted-foot slip.
* `check-billboards.ts` checks the projected geometry of shields and other flat effects with four camera orientations. `check-spells.ts` audits visual stages and asset readiness. It cannot establish the presence of a valid attachment or a correctly placed visible particle at every timestamp.

## Evidence and limits

Use the installed client and report first. Movement, upper-body steering, caster stages, faction mapping and terrain layers were informed by the original Benilla implementation. The [CMaNGOS defaults](https://github.com/cmangos/mangos-classic/blob/master/src/game/Entities/Unit.cpp#L58-L66) are a reference for nominal ground speeds. Server movement modifiers and actual keypresses are unobserved. Keep inferred controls separate from the authoritative position samples.

The same report can contain racial casts outside the chosen pull. If those are missing, the preview picks the first available compatible race by numeric ID using the client's faction and class tables. Race remains unknown in the observed roster. The log lacks face, body and cosmetic choices. A trash segment with no outfit snapshot can reuse the last known outfit with its original timestamp. Shapeshift display variants are estimates. The preview uses classic models and defaults to the map’s clear afternoon light with projected contact shadows. Time of day and weather are estimates.

Overlapping surfaces, unsupported spell stages, omitted launch information, unavailable display variants and absent attachment slots need independent verification. A complete asset lookup does not prove a visual match. This preview does not yet include all editor workflows.
