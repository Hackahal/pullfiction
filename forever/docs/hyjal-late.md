## Hyjal Summit, encounters 9–12

The counts below come from the four kills in the Vexillum [report](https://vanilla.warcraftlogs.com/reports/GxCpwQB94D8jnatZ). Times are seconds from pull start. Video links use the same fixed offset as [reference-clocks.ts](../tools/reference-clocks.ts). A scheduled effect establishes timing and inputs. It does not prove that the rendered frame matches the recording.

### Elder Minderel · pull 48 · [video](https://www.youtube.com/watch?v=x1_Rr0X6v10&t=7470s)

The [Progress guide](https://mobalytics.gg/wow-forever/raids/elder-minderel-boss-guide) distinguishes the two Huntresses’ ground hazards from the Elder’s returning Cyclone. Check the first two Lucent Beams at 17.095 and 17.497 seconds. The four releases of `1288490` have no primary target in this kill. [Ground placement](../src/hyjal-late.ts) estimates each center from the issuing Huntress’s opening `1300821` contacts, then holds it for the client’s 20 seconds. Lunar Rage `1306794` starts on the caster at 29.583 and 49.398 seconds. Its self-aura lasts 15 seconds. The procedural area effect still needs verification.

Eight Cyclones `1289916` have caster effects. The only Cyclonic Winds hit `1289941` occurs at 190.185 seconds. That hit cannot establish the moving trigger’s route or return point.

### Tracker Stillwind · pull 52 · [video](https://www.youtube.com/watch?v=x1_Rr0X6v10&t=7942s)

The [encounter guide](https://mobalytics.gg/wow-forever/raids/tracker-stillwind-boss-guide) separates arrow impacts, trap arming and the ice left after activation. Six Freezing Arrow releases `1288850` produced 25 damage records `1288847`. [The replay](../src/hyjal-ground.ts) estimates 12 splash locations. These are not a trap count. The impact at 55.822 seconds and the trap caster at 115.164 share the same recorded coordinates. Verify the trap’s persistence and activation separately. The four Howling Wind casts `1285990` each have a corresponding Gusting Wind `1335354` release. The latter is missing from this build’s spell catalog.

### Council of Thorns · pull 62 · [video](https://www.youtube.com/watch?v=x1_Rr0X6v10&t=11276s)

The [Council guide](https://mobalytics.gg/wow-forever/raids/council-of-thorns-boss-guide) identifies Hurricane, Treant waves and Baelin’s form swaps as positioning checks. All nine Hurricanes `1289129` have estimated centers from early `1289130` hits. Exclude player Hurricane `1278759`. Ten Force of Nature casts `1281765` coincide with a fight containing 60 Treant instances, only 33 with positions. The [appearance resolver](../src/appearance.ts) follows five Dire Cat `1289136` and five Dire Bear `1289137` applications. All 15 Tranquility `1280634` starts were interrupted.

### Nythus the Dreambound · pull 66 · [video](https://www.youtube.com/watch?v=x1_Rr0X6v10&t=13093s)

The [Progress guide](https://mobalytics.gg/wow-forever/raids/nythus-the-dreambound-boss-guide) describes the roots, lightning chains and dream transition. Use the actual aura boundaries. Unstable Dream `1270643` runs from 56.402 to 86.417 seconds, then Dreamless Waking `1270648` ends at 96.433. [Breath of Decay](https://talentsforever.com/raids/hyjal-summit/nythus-the-dreambound) `1315237` completes at 119.913 seconds.

The log records 25 Crushing Brambles `1271000` debuffs and 20 bramble actors with no position samples. The debuff identifies a victim, but cannot independently place each bramble. Emerald Lightning `1270262` has 17 releases and 31 hits. Target impact effects alone do not establish which targets a chain linked.
