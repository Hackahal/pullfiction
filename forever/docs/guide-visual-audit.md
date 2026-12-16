# Walkthrough visual audit

The 15 newer walkthroughs contain 83 cards. I opened the cards in the editor and checked the selected replay windows against their event data. I also paused on individual problem cases, including both ranged Upheaval hits. A working loop alone says nothing about whether an effect is visible.

| Guide | Pull | What to look for |
|---|---|---|
| Anara Chillwind | Vexillum 41 and 39 | Rim positions, Lunar Mark paths, Lunar Fire swap, Cascade landing and Umbral Mark. The kill skips Singularity. Selecting that card opens wipe 39 at the recorded cast. |
| Elder Minderel | Vexillum 48 | Separated huntresses, incoming Claw, Cyclone, Affliction and the final add hold. The positioning drawings are instructions. |
| Tracker Stillwind | BAZOOKA 50 | Multi-Shot facing, Freezing Arrow flight and trap, gust direction, tank clearance. Wind uses the logged emitter and heading. The pack lacks its original model. |
| Council of Thorns | Vexillum 62 | Four bosses, Starsong range, the Tranquility interrupter, treants, Hurricane and Tiger’s Fury. |
| Nythus | Exorsus 33 | Flank setup, Breath facing and affected players, Brambles, Unstable Dream and Dreamless Waking. |
| The Wild King | bipolar 63 | Positioning, Spider Form through the cocoons, Lizard spacing, Slam, Fixate paths, Laceration and Wild Form spirits. Other logs may skip the cocoon wave. |
| Well of Sorrow | cartel 27 | Tank area, Power stacks through Flood, summoned Tears and Press recipient. Open-ended stacks have no reliable expiry. |
| Amethrax | Numen 29 | Room layout, Geode Pulse, Attunement, Crystal Breaker wind-up and hits, Expulsion. Crystal drops use the caster position. |
| Ravus and Darlissa | II High 37 | Two bosses, tank positions during Ravish, both bomb paths and the charmed pair. Bomb sites use positions at natural expiry. |
| Elder Tangleclaw | Rename 9 | Chain Lightning spacing, Wind, Rumblers, Crushing Waters and four separate elemental totems at Resurgence. |
| Del’lynar Songwood | Revoked Access 50 | Soak teams, orb travel to the interceptor, Vulnerability, rune paths, image pulses and Time Stop. |
| Khalith | GUBBARNA 8 | Both spider models, the Fixate target and kite path, Blight bearers. |
| Sonya Darkhallow | unemployed 26 | Edge setup, kick at the foot, knives, shadow group, pools, Avatar and switch back. Shadow pools use recorded landing positions. |
| Chillhowl | Numen 24 | Wall setup, wave 3 of Upheaval at 31.321 s with hits at 34.041 and 34.396 s, Snowlder, Squall and Smash. Only the first toss has a recorded impact. |
| Onyxia | bipolar 1 | Tank and shoulder positions, whelps, Fireball, guards, Deep Breath lane, landing and roar. Threat resets and suggested defensive cooldowns are strategy advice. |

## Repeating the checks

Run `npm run check:guides` from `forever` with the full local showcase loaded. For an imported kill, use `node tools/check-hyjal-guides.ts <server>/run/<id>/ <pack-directory> <supplement-directory>` while its temporary scene is available. The same command with the server root checks the full local report. Supplying the pack activates the actor and effect renderer probes.

The checks cover the guide triggers, projected marks, active NPCs and named effect kits in the example window. Of 61 distinct spell triggers, 54 have explicit kit expectations. Howling Wind uses the wind renderer. Summon Tears and Totemic Resurgence use add models. Fiery Armaments, Ravish, Arcane Vulnerability and Assimilate rely on tracked actors and plan indicators.

The renderer check samples draw callbacks. It cannot certify final pixels, occlusion, legibility, every particle, every secondary mechanic mentioned in the instructions, or the exact location of an unlogged ground target. A looping emitter may go silent during shutdown. Its live attachment must draw and the shutdown asset must still be bound.
