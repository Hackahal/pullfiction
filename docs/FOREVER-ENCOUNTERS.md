# Forever encounter verification

These are Warcraft Logs encounter IDs. A listed fight confirms only the report
header. Playback checks cover logged events in Pull Fiction. No row has passed
full scene, mechanics, planning, sharing or performance verification yet.
See [the current replay checks](../forever/README.md#strict-tests-and-replay-evidence) for map and asset verification.

## Hyjal Summit

See the [fight-by-fight video comparison](HYJAL-REPLAY-AUDIT.md) for all
13 kills, timestamps, location checks, fixes and remaining visual gaps.

[Zone 3002](https://forever.warcraftlogs.com/zone/rankings/3002) uses client
map 2981. [Public report](https://forever.warcraftlogs.com/reports/GxCpwQB94D8jnatZ)
lists 13 kills, 24 wipes and 36 other entries, including six kill boundaries.
The first section of the full run played. The individual Bandalar kill
showed 20 players, live damage,
spell breakdowns and combat events. Seeking to 159,142 ms filled the remaining
interval and displayed final events. Pull 59 carried the wrong world zone.

The Projects picker now selects the saved project's game version before
starting the scene. When a different product is already running, the editor
saves the current project and reopens the requested local ID after a page
restart. The UI tests cover clicking a cached Hyjal entry and reopening it
after a switch. The real Bandalar kill reopened in the release browser.
In Follow, the raid, boss, summoned Treants, casts, spell effects, terrain
and minimap appeared. Playback ran from 146,113 ms through the kill at
159,142 ms. The hosted check also reopened all 23,420 events at 79,571 ms.

The [Bandalar model reference](https://wowcalc.net/en/forever/wiki/raids/hyjal-summit/bandalar)
points to display 136071. The local Forever catalog links it to model file
7581813. Treant 249823 uses a provisional red Ent skin, display 136080.
Together these cover 22 of 28 NPC instances in this pull. The four council
members have only distant samples. Two Steelbark Ancients have no recorded
position.

The [client and journal checks](FOREVER-CLIENT.md#npc-displays-and-transformations)
now resolve Tracker Stillwind (136167), Elder Sendariel (136168), Sylvestris
Dusksong (140306) and Valdrus Blackthorne (136172). Sendariel's display
applies only to him. Vaelorian's portrait and Basaltus's mountain giant
appearance remain estimates. Correct actor placement and equipment still
require visual checks.

On build 1.60.1.71346, Rootspire (7385605) lists the trapdoor (7967607,
GameObjectDisplayInfo 127533) without placing it. Its 35 collision vertices
match the ring and half-floor in the tower's local frame. The editor places
the closed model at tower instance 66798487 on 2981_22_41 and keeps the
terrain cutouts. The tactical mesh and fallback for missing models still use
the underlying terrain. The transform is inferred. The platform currently
stays closed across pulls, including after the kill. The log does not supply
an opening timestamp.

The local release browser showed the stone platform, players, Bandalar and
Treants at 154,092 ms. After five zoom-out clicks, Fit scene returned to the
fight and playback reached 159,142 ms. Fit now uses the floor of a player
near the raid center. Entrance remains a separate command. A bounds check
of 281 unique Hyjal MODF placements against the transformed building boxes
found a maximum discrepancy of 0.32 yards. This does not check individual
props, server objects, material brightness or exact actor heights.
The first cold load can take over a minute. Individual FPS readings dropped
into the 20s during the last wave. A sustained benchmark is still required.

The previous midpoint selection placed the camera on tile 29,40 at height
zero. The six authored tiles around that point have no textures or placements,
so waiting for a building with portal data could never finish there.
The viewer now starts directly on the selected map. For a cached run, the
editor locates the floor near a player at the saved time. Without a recorded
position, the local pack check starts on populated tile 27,40. The check
reads the actual terrain file and rejects an empty camera tile. Rendering,
playback and seeking in the browser remain separate acceptance checks.

| ID | Boss | Kill pull | Verified |
| ---: | --- | ---: | --- |
| 3337 | Bandalar, Summit Guardian | 1 | Playback and seek |
| 3344 | Ancient of Decay | 5 | Deaths and outdoor level |
| 3339 | Time-Lost Battalion | 10 | Death and Basaltus activity |
| 3340 | Sylvestris Dusksong | 15 | Charged Shot and HP |
| 3338 | Old Gloomlurker | 19 | HP and shore level |
| 3345 | Gharalis the Abyssal | 24 | 19% at +43.98s on stone dais. Base scale verified, instance multiplier estimated from video |
| 3346 | Kathris the Haunted | 33 | Soul Tether and HP |
| 3341 | Anara Chillwind | 41 | HP and platform |
| 3342 | Elder Minderel | 48 | Opening phase and shore |
| 3343 | Tracker Stillwind | 52 | HP and Freezing Arrow |
| 3347 | Council of Thorns | 62 | Elder Sendariel HP and room |
| 3348 | Nythus the Dreambound | 66 | HP, Breath of Decay, lit stone floor and pillars at +118.29s |
| 3349 | The Wild King | 72 | HP, arena and four logged forms |

### The Wild King

Pull 72 records five form applications to Valdrus (250079). Creature
entries come from the client spell table. The displayed skins are estimates
unless a local template resolves them. Times are seconds after the pull.

| Form | Aura | Creature entry | Fallback display | Logged interval |
| --- | ---: | ---: | ---: | --- |
| Spider | 1268815 | 256411 | 139559 | 23.223–53.230 and 105.711–135.721 |
| Thunder Lizard | 1268826 | 256412 | 139561 | 60.825–90.833 |
| Dread Raven | 1268774 | 256409 | 139553 | 143.374–173.388 |
| Wild | 1269150 | 256466 | 139660 | 203.972 onward, no removal recorded |

Silken Tomb (256746) uses a provisional cocoon display (144107). The
Wild Spirit (256654) uses a provisional wisp (145653) based on the
[blue glow beneath its nameplate](https://www.youtube.com/watch?v=toDkH_WfUes&t=2905s).
Neither skin is confirmed by the installed creature cache.

## The Barrow Deeps

[Zone 3003](https://forever.warcraftlogs.com/zone/rankings/3003) uses client
map 3052. [Report A](https://forever.warcraftlogs.com/reports/qyZxH8hTC1vnXMtB)
mislabels Chillhowl and adjacent trash as Ahn'Qiraj on world map 1.
[Report B](https://forever.warcraftlogs.com/reports/qYLNwj34mf9HGXtx)
identifies the raid directly. Report A pull 2, Fungal Abomination, opened with
an inferred zone. The original zone is preserved in the exported fight.

| ID | Boss | Verified |
| ---: | --- | --- |
| 3489 | Khalith the Dreadspinner | Rankings only |
| 3486 | Elder Tangleclaw | A kill 34 and wipes listed |
| 3491 | Chillhowl | A wipe 4, kill 5, seek to end of each. B kill 13 listed |
| 3483 | Well of Sorrow | Rankings only |
| 3485 | Ravus and Darlissa | Rankings only |
| 3487 | Del'lynar Songwood | Rankings only |
| 3484 | Amethrax | B kill 30 listed |
| 3490 | Sonya Darkhollow | Rankings only |

Chillhowl wipe 4 exported after loading the full interval and reopened offline.
The 190,558 ms replay contains 7,837 events. The importer derived 24 actors,
1,380 casts and 4,659 movement samples. All ten players have recorded trait
ranks totaling 51 each. The Forever trait catalog resolved all 181 learned
entries across seven classes. The hosted check compares all ten three-tree
splits with counts from the client layout. These include three distinct druid
builds (12/0/39, 33/0/18 and 8/33/10). Rogue and mage builds still need
verification against a real replay.

The local hosted-pack check reopened this wipe as map 3052 and prepared
the ten players' equipped Classic appearances. Seeking to the midpoint, end
and start succeeded. A fresh controller starting in Era reopened the cached
wipe at 95,279 ms with all 7,837 events. The journal and map pins agree
on Chillhowl's yeti display (141938). Fungal Abomination uses an estimated
fungal monster display (142421). The journal and map pins disagree on
Sonya's creature ID (278397 and 259912), so display 142071 remains
provisional for both entries. The wipe has 1,730 boss samples.
Two adds have no position and the third has only one distant sample. A
model match does not establish that an add should appear beside the boss.
The release browser also showed Chillhowl, player models and nameplates on
the snow in cached kill 5, with playback from 27,782 to 39,603 ms. A middle
interval of that kill was missing locally and requires Warcraft Logs to refill.

At 2.5-second intervals, 631 fresh player and NPC positions on wipe 4
resolved to heights of 586.53–599.29 yards. The boss at (794.64, 192.39)
resolved to 594.61. For pull 2, all 187 samples resolved to 586.40–602.92.
The title is misleading. Fungal Abomination has just one distant observation.
Two Deepscar Brutes (266598) have 249 and 248 positions near the group,
respectively, and still need appearance references.

All 181 gear entries matched client metadata. 125 have default appearances.
The remaining 56 are necklaces, rings, trinkets and relics. Of 236 distinct
positive spell IDs in events, all 236 matched the updated native client
catalog and 199 had visual references. This includes the 13 IDs missing from
the browser worker's earlier subset, among them Bitter Cold, Rime Slam,
Stalagmite Upheaval and Frigid Squall.
Visual references alone do not verify a rendered effect.

## Onyxia's Lair

[Zone 3001](https://forever.warcraftlogs.com/zone/rankings/3001) uses map 249.
The [mixed report](https://forever.warcraftlogs.com/reports/WZrGa9fc231gnCtJ)
omits the game zone on pulls 1–4. Encounter 251084 identifies the first kill.
The report uses creature 10184. Its [portrait](https://wowcalc.net/en/forever/wiki/raids/onyxias-lair)
references the client’s Classic Onyxia display (8570). The server's choice
of display and scale is unverified.
The full run played with combat events and damage totals. Its chapter picker
included the kill and three inferred cleanup pulls. Stratholme was excluded.
The full-run roster showed 48 entries. Check active membership per pull.
The offline export covers only the first 120 seconds of the 1,411,170 ms
run. It contains 20,504 events. At 2.5-second intervals the floor resolver
placed 1,559 fresh player and NPC positions between −89.34 and −82.99
yards. Onyxia near (16, −209) resolved to −85.67. This test covers the
ground phase only. Flight altitude and later phases need separate checks.
