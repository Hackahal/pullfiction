# Hyjal Summit · first four kills

These are pull IDs in the local Vexillum report, checked against Forever 1.60.1.71346. Counts describe combat records or scheduled effects. They do not establish that every pixel matches a recording. The links describe encounter mechanics. The spell IDs and timing come from the report and local client tables.

## 1 · Bandalar, Summit Guardian

[The encounter guide](https://mobalytics.gg/wow-forever/raids/bandalar-boss-guide) describes the tank frontal, treants, roots on five players and three marks exploding after six seconds within ten yards.

- Wild Slash `1250494` has eight releases and eight hits. Entangling Roots `1250381` has two releases and ten applications. A cast effect alone cannot confirm each root attachment or the frontal outline.
- Force of Nature `1250316` has three casts. [The ground resolver](../src/hyjal-ground.ts) pairs 21 launches of `1250320` with 21 summons of `1250350`. All landing points are estimates from flight time and the first treant track.
- Heaven’s Wrath `1250387` marks six players. Seven `1250396` damage records resolve to six mark expirations in two batches. Extra victims do not create extra detonations.

## 5 · Ancient of Decay

[The guide](https://mobalytics.gg/wow-forever/raids/ancient-of-decay-boss-guide) distinguishes persistent Mycosis fields from the growing, explosive mushrooms during Putrefaction.

- Mycosis `1258747` has 17 casts. Of 77 Spore-Scarred `1258753` applications or stack gains, 68 can be placed at a matching `1258971` removal. [The scheduler](../src/spell-visuals.ts) uses the linked `1258772` area kit at 19 observed and 49 interpolated positions. Nine remain unresolved.
- Putrefaction `1258974` has five starts. The log shows 204 `1315449` summons and 204 Spore Explosion `1315458` windups, 192 releases and 22 damage records. [Stationary summon placement](../src/stationary.ts) depends on a timed observation. An interrupted or unfinished windup does not prove a detonation.
- Rotting Breath `1258572` has 12 releases and 18 damage records. The hit list cannot prove the full cone geometry.

## 10 · Time-Lost Battalion

[The three stages](https://mobalytics.gg/wow-forever/raids/time-lost-battalion-boss-guide) include a moving fire trail, a rolling boulder and a persistent arcane pool.

- Chaos Brand `1290793` has two casts but only one applied aura. [The early resolver](../src/hyjal-early.ts) places eight `1290792` fire patches on periodic ticks, seven at observed positions and one interpolated. The client gives each patch 40 seconds. The 12 Fel Fire `1313148` casts describe exposure. Fel Kindling `1290729` and Chaotic Attack `1294592` are separate abilities.
- Boulder Toss `1291080` and `1291084` each summon four units. Four `1291088` damage records do not establish continuous rolling paths. Avalanche Wave `1291107` hits 33 times across two releases. Vertical displacement remains unverified.
- Four Arcane Bloom `1313330` applications lead to four `1291144` helper summons. Their `1291145` casts anchor four pools and `1291143` impacts. Only three pool removals are recorded. Prismatic Aegis `1291149` has three buffs and 566 absorb events. The scheduler produces shield effects, but their appearance still needs visual comparison. Phasic Rend `1291147` stacks precede raid damage `1294938`.

## 15 · Sylvestris Dusksong and Stormwraith

[The guide](https://mobalytics.gg/wow-forever/raids/sylvestris-dusksong-stormwraith-boss-guide) describes alternating bosses, then a combined phase with Lightning Aura. [Warcraft Tavern](https://www.warcrafttavern.com/forever/guides/sylvestris-dusksong/) describes a stationary Rain of Arrows area with recurring damage.

- Rain of Arrows `1272606` has 23 applications and 25 damage ticks. The log omits the `1272591` → `1272594` destination. [The early resolver](../src/hyjal-early.ts) estimates seven footprints from the contacts, the client’s 25-second lifetime and the first volley’s five-second delay. Start times, centers and the number of unoccupied patches are unknown.
- Ricochet `1272758` has 17 releases and 89 hits. Charged Shot `1272771` has 11 releases. Projectile paths and the exact bounce order need visual comparison.
- Storm Leap `1272959` has 12 launches and `1272962` has 12 landings with 39 damage records. The airborne path is unverified. Ruination `1272973` has 72 applications in nine casts. Rupture `1272982` and Lightning Aura `1307008` record 136 and 403 damage events respectively. These counts do not imply separate ground effects.
