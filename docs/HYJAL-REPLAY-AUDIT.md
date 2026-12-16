# Hyjal Summit replay comparison

The [Vexillum report](https://forever.warcraftlogs.com/reports/GxCpwQB94D8jnatZ)
and [Dyse's uncut recording](https://www.youtube.com/watch?v=x1_Rr0X6v10)
follow the same pulls, wipes and kill order. Subtract about 4m32s from
Dyse's video clock for the editor's full-run clock. Use a two-second
tolerance for cast bars, rounded timestamps and health updates.
[Milli's healer recording](https://www.youtube.com/watch?v=toDkH_WfUes)
cuts between kills. Its links are independent views of the fights.

## Forever renderer evidence

The [independent viewer](../forever/README.md) runs its own checks on the full export. Older editor checks below describe a different rendering path. Open [the replay evidence page](http://127.0.0.1:8098/reference) while the preview is running. It links each replay frame to the recording. The extra mushroom checks distinguish the observed cap at 13:11 from timing derived from the log and client.

* The event ledger counts all 1,026,171 assigned records once. It distinguishes 32 event types. There were no unassigned or unhandled records. Only 65 of 73 segments had sufficient player positions for the renderer. Strict mode keeps those eight incomplete segments in the failure report.
* On the first full strict run, 137 spell IDs passed the tested parts, 532 had at least one error or unresolved observation, and 178 only had informational entries. The probes observed every requested component for 356,150 of 443,057 scheduled intervals. Overlapping failures, trigger replacement, missing positions and short emission windows prevent interpreting these counts as a visual accuracy percentage.
* After applying attachment animation clocks and effect opacity, the strict run sampled 105,829 frames across 65 playable chapters. It observed all requested components in 357,734 of 445,180 intervals. The number of spell IDs with issues stayed at 532. The separate timeline comparison across all 73 chapters found 140 aura discrepancies in 11,606 eligible checks, down from 1,923 in 11,643. The strict run skips eight chapters and checks 11,601 aura intervals. The comparison set changes because an active replacement on the same attachment makes the original removal ambiguous. The 140 remaining discrepancies are Hunter’s Mark (82), Walk on Air (50) and Recklessness (8). Each uses attachment flag 0x20, whose behavior remains unresolved.
* On Wild King, 467 of 469 unambiguous aura intervals and all 451 matched projectile intervals passed the timing checks. Both aura discrepancies involve Hunter’s Mark. Death Mark’s kit 38302 specifies animation 0, an offset of 250 and a speed near −0.01. The viewer samples the animation with that signed speed and keeps particle age on combat time. The interpretation of the offset and negative speed remains unverified against the client. The strict report also flags individual meshes and emitters that never contributed in the sampled window.
* Single-pull and full-raid scene JSON for fight 72 matched byte for byte after serialization (21,106 visual intervals and 8,640 cues). Forward and reverse seeking matched at 132 rig, geometry and material checkpoints. The 50 ms sweep found a rendered model at every one of 157,262 positioned player observations. The boss was absent at zero, before its first observed position at +35 ms.
* The [reference review](http://127.0.0.1:8098/reference) now includes isolated aura probes. In a 960 × 540 run, hiding only Ignite on Bandalar changed 415 stable pixels. Death Mark on Wild King changed 29,059 and 28,772 at +5.483 and +9.483 s. Hiding Bloodthirst changed 28 at +12.563 s. Forcing its opacity from 0.15 to 1 changed 58. Four of 26 controls drifted by 2–38 pixels, including the late Death Mark sample. Drift remains a failure and is excluded from contribution counts. These probes establish visible contributions at specific instants. They cannot establish a visual match with the recording.
* [Bandalar at +51 seconds](https://www.youtube.com/watch?v=x1_Rr0X6v10&t=323s) shows Heaven’s Wrath at 73%. At [the later hit sequence](https://www.youtube.com/watch?v=x1_Rr0X6v10&t=327s), identical applications were stacking on one attachment. Respecting slot replacement and authored scale limits reduced simultaneous boss impacts from 14 to 7 at +55 seconds.
* Fight 5 contains 204 Putrefaction summons of Fungus 274411. There are 192 single-position Spore Explosion casts and 12 summons without coordinates near the end. Use the observed point through the supported stationary lifetime. The client supplies Spawn 145, Custom0 153 and a separate burst model. The replay shows [growth at +28.5 seconds](http://127.0.0.1:8098/?fight=5&ms=28500) and [the burst at +31.3 seconds](http://127.0.0.1:8098/?fight=5&ms=31300). Across 192 paired summons, detonation follows spawn by 4,989–5,015 ms. Spell 1315449 has a 10,000 ms summon duration in this build. The mushroom’s 2,934 ms explosion clip ends before the summon does. The first 48 spawn in eight staggered groups. Caps are still visible [at 13:11](https://www.youtube.com/watch?v=x1_Rr0X6v10&t=791s), after the last explosion animation should have finished. The viewer checks persistence at +41.578 s and expiry at +43.578 s. Exact despawn is inferred from client data. The log lacks a matching despawn, and the camera moves. The extrapolated earlier positions and extent of ground residue remain uncertain.
* A timing benchmark hid impact clocks for 10,740 isolated casts. With the recorded position tracks, 10,590 yielded a prediction. Absolute error was 7 ms at the median, 138 ms at the 95th percentile, and 1,844 ms at worst. There were 373 errors above 250 ms, of which 333 targeted Nythus over pulls 64–66. Investigate client travel limits before adjusting any speeds.
* Identical forward and backward seek results at 3,338 checkpoints establish repeatability for the tested transitions. A repeated error can produce identical hashes. The framebuffer control independently checks visibility and identifies drift when restoring a hidden subject.

These checks do not compare source and replay pixels directly. The recording uses a different camera, gear settings, player interface and effects settings. A matching timestamp and visible mesh alone leave shape, hue, opacity, pose, trajectories and individual particle lifetimes unresolved.

## What passed

The two replay exports overlapped by three minutes. All 14,489 overlapping
events matched in order and content. Keeping a single copy gave 1,026,171
events across 73 entries, including 13 kills, 24 wipes and 36 non-boss
entries. The last entry is a damage event and a death at the same timestamp.

On client build 1.60.1.71346, the floor check returned 33,851 live positions
across 67 entries. Every position resolved to a floor. No pair crossed the
jump threshold. The six other entries (2, 6, 20, 42, 53 and 73) each have
one coordinate pair. In each case the target has zero HP at that point,
the XY matches the preceding kill's last position exactly, and a death
follows within 13 ms. These are kill boundaries with no live movement to
check. Video checks cover all kills and selected wipes only.

All 18 timed checks from the uncut recording passed across the 13 kills.
They require a current living pose and a display. For the readable frames
they also check target health within two percentage points, named casts
within two seconds, or the expected transformation. The reference values
were read by hand. This test cannot check pixel accuracy.

The same 13 kills were compared against their full-run chapters every
250 ms and at the final millisecond. Visibility, XY, health, power, auras
and casts agreed over 52,424 live NPC samples. Four casts at the ends of
pulls 10, 15, 19 and 52 continue beyond the single-pull export. The check
accounts for those truncated casts separately.

All 13 kill extracts imported and sought to the end in the offline editor.
Each resolved 20 recorded talent builds. The client catalog identified
956 of 959 positive spell IDs. WCL supplied names for Explosive Trap
(1334709), [DNT] Gusting Wind (1335354) and Arcane Weakness (1335345).
Their exact client visuals are unresolved. The gear check found all item
IDs in the catalog or its unresolved list. This does not verify each
appearance or attachment.

In the release browser, Old Gloomlurker and the mushroom shore remained
visible during playback from +54.9s through +65.6s. Gharalis showed 19%
on the stone platform at +43.98s. At +118.29s, Nythus's green central effect, stone
pattern and columns were visible. The previously black patches on the
columns and floor now show lit stone. The Wild King arena
showed the root lattice and blue runes. These checks do not establish
full lighting, model, mechanic or performance parity.

The browser renderer now adds baked light to daylight on modern exterior
building surfaces. A black vertex there means zero additional light.
From the tested wide angle on pull 24, the backdrop now shows green fog
and cave silhouettes where the surface sky had been visible.

The Gharalis display (138177) measures 9.49 yards nose to tail at unit
scale. The [pre-pull view](https://www.youtube.com/watch?v=toDkH_WfUes&t=1224s)
and [combat view](https://www.youtube.com/watch?v=x1_Rr0X6v10&t=3466s)
show a much larger body. For 247 melee hits with recent positions the
median horizontal distance was 14.9 yards, versus 4.2 for Kathris on this
pull. The client model and display scales remain unchanged. Playback
uses an estimated 4× instance multiplier only for the matching base model
when the server multiplier is unavailable. The unit inspector links to
the recording. A cached template with scale, a changed model or scale,
or a manual display or size choice suppresses the estimate.

Across the 13 kills, 27 distinct NPC entries with position samples had no
display assignment. Live units with recorded health above zero and maximum
health above one use a pickable diamond when their display is missing.
No health, movement or defeat events are synthesized for this marker.

## Kill checkpoints

Each row compares a frame or short sequence with the imported events.
The links open the specific moment in each video. HP is rounded and
refers to the selected target, which can differ from overall encounter HP.

| Pull and target | Dyse | Milli | Comparison and limits |
|---|---|---|---|
| 1 Bandalar | [5:23](https://www.youtube.com/watch?v=x1_Rr0X6v10&t=323s) | [Opening](https://www.youtube.com/watch?v=toDkH_WfUes&t=0s) | 73% at +51s with Heaven's Wrath in progress. Both reach 61% [20s later](https://www.youtube.com/watch?v=x1_Rr0X6v10&t=343s). Treants and totems surround a closed stone dais. Its opening time is unknown. |
| 5 Ancient of Decay | [13:17](https://www.youtube.com/watch?v=x1_Rr0X6v10&t=797s) | [3:59](https://www.youtube.com/watch?v=toDkH_WfUes&t=239s) | Grass and mushrooms. Four visible deaths in Milli's frames match deaths between +32s and +40s. WCL also has a fifth at +38s. The log reads 75% at +47.6s near Mycosis and Rotting Breath. Dyse's small HP label is hard to read. |
| 10 Time-Lost Battalion | [20:48](https://www.youtube.com/watch?v=x1_Rr0X6v10&t=1248s) | [8:26](https://www.youtube.com/watch?v=toDkH_WfUes&t=506s) | A spectral giant and troops stand by a road. Basaltus becomes active around +42s and has 95% at +58.7s. The visible death matches the log at +52.6s. The replay shows a provisional mountain giant. Its spectral tint and troop appearances remain unresolved. |
| 15 Sylvestris Dusksong | [40:33](https://www.youtube.com/watch?v=x1_Rr0X6v10&t=2433s) | [14:05](https://www.youtube.com/watch?v=toDkH_WfUes&t=845s) | Charged Shot and 80% agree at +49.9s by the snow line. Stormwraith and Sylvestris are distinct actors with linked health. Sylvestris has a journal display. Stormwraith and flight altitude remain unresolved. |
| 19 Old Gloomlurker | [48:55](https://www.youtube.com/watch?v=x1_Rr0X6v10&t=2935s) | [18:45](https://www.youtube.com/watch?v=toDkH_WfUes&t=1125s) | About 64% in the video and 64% in the log at +54.4s. The muddy mushroom shore identifies the upper outdoor level. |
| 24 Gharalis the Abyssal | [57:46](https://www.youtube.com/watch?v=x1_Rr0X6v10&t=3466s) | [21:00](https://www.youtube.com/watch?v=toDkH_WfUes&t=1260s) | A large reptile on round grey stone. WCL drops from 20% to 19% within about half a second of the frame. The red and purple effect in Milli's view still needs visual validation. |
| 33 Kathris the Haunted | [1:21:08](https://www.youtube.com/watch?v=x1_Rr0X6v10&t=4868s) | [23:07](https://www.youtube.com/watch?v=toDkH_WfUes&t=1387s) | About 24–25% against 25% at +65.9s. Soul Tether, hostile player bars and concentric rings give additional visual checks. |
| 41 Anara Chillwind | [1:46:09](https://www.youtube.com/watch?v=x1_Rr0X6v10&t=6369s) | [26:04](https://www.youtube.com/watch?v=toDkH_WfUes&t=1564s) | Both show 59% at +60.6s. Anara is near the edge of a circular platform in snow. |
| 48 Elder Minderel | [2:04:30](https://www.youtube.com/watch?v=x1_Rr0X6v10&t=7470s) | [29:12](https://www.youtube.com/watch?v=toDkH_WfUes&t=1752s) | Opening on an icy shore with adds. The log reads 100% and Milli's separate opening view shows 99%. This checks the phase only. |
| 52 Tracker Stillwind | [2:12:22](https://www.youtube.com/watch?v=x1_Rr0X6v10&t=7942s) | [33:41](https://www.youtube.com/watch?v=toDkH_WfUes&t=2021s) | 63% in both at +73.6s near Freezing Arrow. Two blue traps appear in the snow. Tracker now has a journal display. Trap visuals and positions remain unverified. |
| 62 Council of Thorns | [3:07:56](https://www.youtube.com/watch?v=x1_Rr0X6v10&t=11276s) | [38:00](https://www.youtube.com/watch?v=toDkH_WfUes&t=2280s) | Elder Sendariel about 72% against 73% at +93.7s. Treants cluster at the door while Lady Starsong stands apart on a green star-pattern floor. Only Sendariel has a journal display. Three members remain unresolved. |
| 66 Nythus the Dreambound | [3:38:13](https://www.youtube.com/watch?v=x1_Rr0X6v10&t=13093s) | [42:55](https://www.youtube.com/watch?v=toDkH_WfUes&t=2575s) | Both show 57% at +118.1s near Breath of Decay. The raid stands on the Council floor. The boss XY intersects a depression 19 yards below that floor. Its exact height needs checking. |
| 72 The Wild King | [4:23:21](https://www.youtube.com/watch?v=x1_Rr0X6v10&t=15801s) | [48:09](https://www.youtube.com/watch?v=toDkH_WfUes&t=2889s) | Valdrus about 55% through smoke against 55% at +145.9s. Milli shows 57% and Dread Raven Form. The root ring and blue runes are visible in the editor. All four forms switch on their auras. Skins are provisional. |

## What changed in playback

- The replay uses the current aura to select the Wild King's appearance.
  Compare the [spider](https://www.youtube.com/watch?v=x1_Rr0X6v10&t=15687s),
  [thunder lizard](https://www.youtube.com/watch?v=toDkH_WfUes&t=2823s),
  [raven and Wild Spirit](https://www.youtube.com/watch?v=toDkH_WfUes&t=2905s)
  and [last form](https://www.youtube.com/watch?v=toDkH_WfUes&t=2976s).
  The editor showed these four shapes. The [logged form intervals](FOREVER-ENCOUNTERS.md#the-wild-king)
  are independent of the provisional skins.
- Silken Tombs no longer bridge separate appearances with reused IDs.
  Of 27 observed traps across the run, 17 reached zero HP. The other ten
  have a subsequent immunity on the trapped player. The replay infers a
  release only in the absence of a later conflicting observation.

- The log supplies horizontal positions. Where multiple floors intersect,
  nearby encounter actors help select the level. This distinguishes the
  outdoor Ancient, Battalion and Gloomlurker fights from geometry hundreds
  of yards below. [Pull 54](https://www.youtube.com/watch?v=x1_Rr0X6v10&t=8379s)
  also shows the ramp to the Council below Bandalar.
- [Pull 21](https://www.youtube.com/watch?v=x1_Rr0X6v10&t=3195s) shows
  swimming by Gharalis. The client stores water separately from solid
  floors. The surface of the relevant liquid tiles estimates missing Z.
  Diving depth cannot be recovered from XY alone.
- The low-resolution terrain missed 25 positions in pulls 18, 43, 46, 47
  and 52. The editor now uses native height samples in steep chunks on
  tiles 22,41 and 22,42. It reads wet cells from Elder Minderel's upper
  lake at 1333.955 yards separately from the liquid at 1312.007.
- NPC position history is restricted by pull and instance. This removes
  old fungi and scarabs at Gharalis and prevents future troops appearing
  early. Timed summons use spell duration where available.
- The standalone Bandalar export has 29 shaman totem summons. Three have
  tracks. For the other 26, the editor estimates placement using the
  caster pose and [element slots](https://www.warcrafttavern.com/tbc/guides/shaman-totems/).
  Estimates never change the exported combat events.
- [Published portraits](https://wowcalc.net/en/forever/wiki/raids/hyjal-summit)
  give candidate display IDs. The editor checks those against the installed
  Forever catalog. Matching a model file does not establish exact scale,
  equipment, animation, lighting or a phase-specific skin.
