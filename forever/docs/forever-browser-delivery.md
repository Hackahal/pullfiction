# Forever browser implementation

This follows the [Forever walkthrough](warcraft-logs-forever-audit.md). Browser checks used the saved Hyjal report and an isolated development build with controlled service responses. The controlled records are outside the application. No live leaderboard row counts or ranks are certified by this pass.

## Paths into the editor

| Start | Action | Result |
| --- | --- | --- |
| Raid home | Play a recent attempt | Open the specific pull, including a wipe |
| Rankings | Play a result or expand a guild | Open the backing pull, a member of its lineup, or a full run for a complete-raid record |
| Statistics | Choose a percentile, then play the row | Open the closest replayable observation in that spec and boss sample |
| Guild | Compare nights, then select an attempt | See that point in progression in the editor |
| Character | Expand History | Inspect the gear on a dated parse or follow the player in replay |
| Report | Choose a player, ability and event | Open Review, the 2D map or Plan with a 1.5 second lead |
| Deaths | Open a death or its surrounding events | Replay five seconds before the death or narrow the analysis to ten seconds before and five seconds after |
| Compare | Select a player in either column | Replay that side at the start of the matched interval |

The launch carries the fight, time, requested player, spell and selected time range. A name match must be unique. A cast or aura can be pinned when it is present in the selected player's combat history. A damage event alone does not establish a cast. The originating report tab keeps its filters and its connection. Multiple subscribers can share a pull read or import. The last cancellation stops outstanding work.

## What the numbers mean

- The progress grid counts distinct observed boss kills. A live race uses a separate request. A complete run has its own leaderboard.
- Statistics use the loaded leaderboard pages for each boss. Percentiles use linear interpolation. The play action picks an actual observation. Daily bins use UTC. Kill rates use uploaded attempts, with conservative duplicate detection by guild, roster, encounter, outcome and timestamps.
- Character history keeps the published comparison fields separate. Full-pull rank and threat requests are explicit and independent of the filtered combat meter.
- Event breakdowns reuse meter credit. A pet can contribute to its owner's total while retaining its own source in Events. Resource charts show recorded samples. Aura uptime merges overlapping intervals and labels unresolved endings.
- Comparisons use the shared duration after the selected anchor. Cast counts show recorded differences. A missing cast is not proof of a missed opportunity. The mechanics view reports observed damage and debuffs without assigning blame.
- Find next match checks up to five additional pages per request and stops at the first page with a match.

## Checks and boundaries

The saved Bandalar pull produced 66 Fire Nova contributions for Rune Tjaman, totaling 35,824 damage. The first hit occurred at 8.548 seconds. The editor showed a playhead of 7.048 seconds and followed Rune. Reloading the filtered report restored the spell and the total.

Controlled browser checks covered the guild tabs, character parse history, a guild lineup, online roster and damage totals, filter propagation and statistics pagination. The test suites cover response shapes, timing, credit conservation, duplicate uploads, missing values, ambiguous names and cancellation.

Live authenticated verification remains open for leaderboard pagination and scoring, membership visibility, gear, phase availability, published threat and both parse populations. Verify them against the same report, date and partition. Avoid assuming that a supported query returns data for every Forever encounter.

Remaining differences from the audit include full-population distributions, a global All Stars board, arbitrary expressions and reusable query components, definitive avoidable-damage classifications, widget publishing and stream discovery. The browser does not fabricate those results.
