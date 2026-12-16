# Hyjal Summit encounter audit

The comparisons use [the Vexillum raid](https://vanilla.warcraftlogs.com/reports/GxCpwQB94D8jnatZ) and local Forever build 1.60.1.71346. The linked notes distinguish log observations, client recipes, estimates and missing evidence for each kill.

| Kill | Encounter | Ground and positioning checks |
|---|---|---|
| 1 | [Bandalar](hyjal-early.md) | 21 estimated treant landings and six Wrath detonations |
| 5 | [Ancient of Decay](hyjal-early.md) | 68 of 77 Mycosis placements. Check the [overlapping fields at 1:31](http://127.0.0.1:8098/?fight=5&ms=91500). |
| 10 | [Time-Lost Battalion](hyjal-early.md) | Eight Chaos Brand drops, four Bloom triggers and Prismatic Aegis. Boulder trajectories remain uncertain. |
| 15 | [Sylvestris](hyjal-early.md) | Seven estimated Rain of Arrows zones. Exposure times only constrain placement. |
| 19 | [Old Gloomlurker](hyjal-middle.md) | Three Horror summons. No logged fog contacts for a boundary. |
| 24 | [Gharalis](hyjal-middle.md) | Four of nine Rotting Spit locations inferred |
| 33 | [Kathris](hyjal-middle.md) | 23 Shadow Vent estimates from Soul Rip. Despawns and ghost paths remain uncertain. |
| 41 | [Anara](hyjal-middle.md) | Starfall marker and landing for the recorded hit. Avoided stars have no recorded destinations. |
| 48 | [Elder Minderel](hyjal-late.md) | Four Lucent Beams and two Lunar Rage releases. Returning Cyclone paths unresolved. |
| 52 | [Tracker Stillwind](hyjal-late.md) | 12 Freezing Arrow impact estimates. Trap timing remains unverified. |
| 62 | [Council of Thorns](hyjal-late.md) | Nine Hurricane estimates. Some summoned treants lack positions. |
| 66 | [Nythus](hyjal-late.md) | Crushing Brambles attaches to victims. Standalone bramble positions and lightning jumps remain uncertain. |
| 72 | [The Wild King](http://127.0.0.1:8098/?fight=72&ms=236000) | 19 inferred waves of three Assimilation fields |

## The Wild King

The [Progress guide](https://mobalytics.gg/wow-forever/raids/wild-king-boss-guide) describes three pools during Wild Form. The report records form changes, Savage Slam hits and the Assimilation aura. The server's random pool coordinates are absent. The installed SpellEffect chain links aura 1269048 to 1269526 every ten seconds. Each tick requests 1269525 three times. SpellVisual 173418 supplies area kit 250824 and model 1503052. Each field lasts 20 seconds, with a start clip, hold and decay. The fight truncates the last two waves.

The guide gives a 50-yard placement range. This build's SpellRadius row 471 gives 30 yards for the random destination selector. The preview uses the installed value. It places estimated fields on supported floor near the caster, favouring clearance from recorded traffic and using a recorded exposure when available. The kill contains only one such entry. The preview cannot establish who stood in an unrecorded pool. Strict mode checks the wave count, locations, model and animation boundaries independently, and reports the missing coordinates.

## Reading the checks

The ground audit checks model identity, placement, authored scale and lifetime. The component probe samples CPU submissions for mesh batches, emitters and ribbons. A submitted component can still be hidden, clipped or shaded incorrectly. Neither a guide nor a successful draw proves pixel equality.
