# Warcraft Logs Forever · Browser audit

14 December 2026  /  Pull Fiction  /  Raid discovery and analysis

The most useful unit of navigation is a question with a scope. “How fast?” needs a boss or a whole run. “How good?” needs a comparison group and date. “What happened?” needs a specific pull, actor and moment. Preserve those choices through the next click. Put the evidence behind the number.

## What the three Speed results meant
### Three different lists

**Verified** · Captures 07, 110, 112, 123, 124

Hyjal’s complete-run table contained exactly Vexillum 4:28:05, ice bear 12:01:35 and ONSLAUGHT 12:08:08. Guild Speed opened on All Bosses with an All Stars score table and 13 individual boss sections. Bandalar had 50 guilds on page one. Refined started page two at 51, Balkany Crew ended it at 100.

All Bosses now opens each fight’s ten leading results with a full-list link. Complete Raids stays separate. Keep score, elapsed time and kill date in different columns. Never merge them into one ordered list.

### Partial progression

**Changed** · Captures 15, 18, 111

Barrow Deeps showed guilds at 5/8. Its progression table gives each boss a column, with time of last progress. The race page adds a live feed and a separate guild route.

The overview can now use per-boss records before a complete run exists. Confirmed kills open the pull. The matrix counts distinct kills seen on loaded pages and takes the earliest known kill per boss. Its order can change as more pages load. Treat published race standings as a separate source.

### Scoreboards are independent products

**Gap** · Captures 112, 114, 115, 116

Speed All Stars showed Element at 1434.34, execution showed Eternal at 1304.09. Character speed and boss damage had their own scores. These values cannot be recovered by totaling visible DPS or durations.

Verify an official score feed and its partition before adding each board. Keep unsupported scores out of the UI. A guild’s best single run is not an All Stars result.


## Navigation and discovery
### Start from an entity

**Partial** · Captures 01, 02, 118, 04, 119, 06

The header offers player, guild and realm lookup. Raid and dungeon menus open grouped destinations. A raid expands to direct boss links for rankings, reports, progress and statistics. Account shortcuts lead to personal logs, calendar and characters.

Our raid picker links reports, rankings and progress. Search still relies on names plus realm and region for new profiles. Put followed entities and recent results first, distinguish same-name matches by faction, realm and class, and keep the chosen profile in scope.

### A reason to browse without a report

**Partial** · Captures 01, 07, 18

The first two live sections on Forever were the Hyjal and Barrow races. Lower sections cover guilds, damage, tanks, healing and All Stars. The raid state decides what deserves space.

Keep unfinished raids useful. The first screen should answer who advanced, where, and when. Replace the remaining complete-run-only emphasis with the most recent progression, then best kills. Keep saved work separate from public rankings.

### Realm as a destination

**Gap** · Captures 36, 37, 10, 11, 12

Normal EU has its own overview with boards across raids. Selecting its rankings keeps the realm in scope. WCL also distinguishes region, faction and ruleset.

The realm route currently browses guilds. Add realm-scoped rankings using the region and realm slug together. Filtering one global page cannot establish a realm rank. Retain the realm through boss, guild and report navigation.

### Change one thing at a time

**Partial** · Captures 02, 08, 09, 31, 32, 33, 34

WCL puts the active encounter, metric, spec and size beside the result. The menus differ between the character and raid pages.

Keep one scope header. Show non-default filters as removable chips even when advanced controls are closed. Preserve the last compatible scope, then restore it on Back. Give All Bosses and Complete Raids distinct addresses.

### Adjacent services

**Boundary** · Captures 04, 06, 118, 119

The signed-in menu included character claiming, personal calendar and settings. The Guild menu showed the no-guild state. Dungeons are grouped by level. Archon promotes builds and uploading.

Keep raid discovery, profiles and personal reports in the product. Dungeon coverage, uploader distribution, account administration, news, recruiting, payments, moderation and third-party integrations were not tested as raid analysis features. No account data was changed.


## Rankings and statistics
### Lists and pagination

**Changed** · Captures 07, 09, 13, 123, 124

Boss speed uses a ten-row preview and 50-row detail pages. WCL retains the encounter and metric on page two. Its columns also show item level, party mix and date.

The grouped query uses one request per metric. Each boss has its own continuation. Keep the explicit page and selected filters in the full-list URL. Preserve reported positions. Add composition only when the ranked pull supplies it. Do not fetch a report per row.

### Player leaderboards

**Partial** · Captures 55, 56, 57, 58, 59, 60

Bandalar damage showed 100 characters on its first page. Stenhård Xdd was first at 1,463.8 DPS over 2:56, with a 32/16/3 split and trinkets. The player name opened the underlying damage report.

Keep profile and pull links separate. Pull Fiction can open the backing pull and expand a recorded build on demand. Put the talent split and two trinkets directly on the row only when already supplied. Show the data date and an explicit missing-report state.

### Distribution and trends

**Gap** · Captures 46, 47, 48, 49, 50, 51, 52, 53, 54

The zone view combines metric, role, class, encounter, percentile, one day to two weeks of data, current versus historical view, and normalized versus raw amounts. The chart compares distributions.

A list of winners cannot answer how typical a spec is. Require the distribution, population size, date window and unit. Default to the median and an interquartile range. Offer a percentile overlay and link each spec back to the same boss and metric.

### Statistics under changed filters

**Gap** · Captures 117, 120, 121, 122

Opened Bandalar, chose the 95th percentile and the entire tier separately, then inspected guild kill rate. WCL’s kill-rate page described anonymized private data and showed no data for this selection.

For a report sample show observed kills, wipes, pull count and time span. Keep an empty denominator distinct from 0% kills. Never label an estimate from loaded public reports as the global population.

### Race to guild to lineup

**Partial** · Captures 15, 16, 111

Following the leader opened a 5/8 guild page with role groups, an average item level, a guild-only feed option and an expandable lineup. The player rows show spec, equipment and talent splits.

Make the latest kill and closest wipe two independent targets. Show the roster from that exact pull and expose gear through Inspect. Race participants, recent guests and guild members are different sets.


## Guild and player journeys
### Guild progression

**Partial** · Captures 19, 20, 26

The same guild showed 5/8 on Barrow and 11/13 on its default Hyjal progress page. A different default raid changes the meaning of the whole page. Guild rankings also pivot by encounter.

Profile URLs retain the raid and chosen tab. The guild view shows pulls, kills, fastest kill and now best wipe when there is no kill. Add first-kill date, attempts before first kill and the last five outcomes. Keep linked pulls accessible from every statistic.

### Reports, roster and attendance

**Changed** · Captures 21, 22, 24, 25

Calendar puts uploads on dates. Reports show owner, duration and visibility. Characters show level and rank. Attendance preserves a player-by-report history.

Guild pages now support older uploads and a participation matrix linked to reports. Report-local actor IDs are resolved separately and names are qualified by realm. No attendance penalty for missing records. Add calendar grouping in local time and tag filters. A true guild roster needs membership data.

### Multiple nights, streams and widgets

**Gap** · Captures 23, 27, 28

Analyze explains a combined report workflow. Streams exposes class and role filters. The widget preview showed 11/13, a 14.1% best wipe and four pulls on Nythus.

The useful part is cross-night comparison. Let a user select reports, deduplicate overlapping recordings, align by boss and display best wipe, first kill, pulls and signups separately. A compact progression summary belongs on the profile. Stream discovery and widget publishing are separate work.

### Character identity and equipment

**Partial** · Captures 30, 31, 32, 33, 34

Great Olm’s header included race and class, guild, realm and per-raid progress, rank and points. Below it, spec selection, best and median performance, kills, fastest kill, gear and talent trees answer different questions.

Our profile has percentiles and kills. Pull-specific Inspect has gear. Connect them with an explicit “gear on this kill” action. Keep current gear distinct from historical equipment. Surface each raid’s progress without repeatedly switching a selector.

### One parse, two comparison dates

**Gap** · Captures 35, 113

Great Olm’s Bandalar kill showed 512.1 DPS in 3:14 at item level 62. Historical percentile 49 used 3,177 parses. Today’s 48 used 7,546. A different boss showed an empty history.

The chart needs a dated series per boss and spec, including both comparison populations. Label a single point with the kill date, sample size and guild. Clicking the point should open that actor in that pull. Never derive today’s percentile from a small leaderboard sample.


## Reports and combat analysis
### Find a useful upload

**Changed** · Captures 39, 40, 41, 42, 43, 44, 61

WCL has zone, boss, class or spec, kill or wipe and minimum pull length. The listing emphasizes uploader, date, duration and visibility. Report navigation adds the last pull, chronological sorting, all encounters and trash.

Pull Fiction already surfaces per-boss outcomes and full replay. More reports now append into the same filtered list. Search and sort use loaded reports. Keep a count of the loaded denominator and a route to older uploads. The remaining gap is searching beyond loaded pages without manual paging.

### One number to its cause

**Partial** · Captures 62, 65, 66, 67, 68

A click on Stenhård Xdd’s 1,463.8 DPS opened a source-filtered breakdown. Arcane Explosion contributed 49.25%, 127.5k across 35 casts and 255 hits. The same source carried into casts, buffs and resources.

Our meter drills into spells and exposes a recorded build. Add casts, hits, average per cast, crit, miss and uptime when supported. Distinguish a cast from a hit and periodic ticks. Select one ability to highlight its channel, impacts and targets in the replay.

### Scope every calculation

**Partial** · Captures 69, 70, 71, 72, 73

Phase, source, enemy, ability and death cutoffs sit above the result. A pet can have its own source. A source change persists when switching analysis tabs.

Store pull, time interval, phase, hostility, actor, targets, spell, pet attribution and cutoff together. Show active restrictions beside the total. Changing a mode must retain the same interval and source. Reset one scope without losing the rest.

### Summary, damage, taken, healing and threat

**Partial** · Captures 86, 87, 88, 89, 90

These are independent views. The raid table combines parse percentile, contribution, total, active percentage and rate. Actor detail changes to ability-level columns.

Summary, damage, healing, taken, shields and overheal already exist. Preserve a clear distinction between active time and encounter time. Add a target pivot. Threat needs a reliable source and must stay unknown when unavailable.

### Buffs, debuffs, resources and casts

**Partial** · Captures 91, 92, 96, 97

WCL separates aura types and exposes table, timeline and event modes. Casts include count, activity and casts per minute. Resource graphs explain gaps that raw damage hides.

Connect existing editor timelines to the same selection. Add aura applications, stack changes, refreshes, uptime and the caster. Count sampled resource values separately from explicit gain and waste events. Use one-click jumps to the first gap, cap or missed cast.

### Deaths, interrupts and dispels

**Partial** · Captures 93, 94, 95

Utility has independent tables. A zero needs context about whether the event could be handled.

Keep our first-loss link, last hits and unresolved dispel jumps. Pair an interrupt with its original cast and an aura with the matching removal. Unknown removal cause must remain distinct from expiry. Add a backward and forward replay window around each death.

### Timelines, events, queries and components

**Gap** · Captures 98, 99, 100, 101, 102, 103

WCL lets users change how the same fight is read. Event queries and reusable components support deeper questions than a fixed metric. The enemy switch reverses the perspective.

Add a time-sorted event view behind any row. Preserve event IDs, source, target, type and ability. Start with include, exclude and pin actions. A pinned interval must shade the chart and open the same moment in replay. Advanced expressions and components need separate design.

### Compare, mechanics and report ranks

**Gap** · Captures 105, 106, 107

Compare offers a report URL, bookmarked reports and two players in the same report. Mechanics has death cutoffs. The rankings view distinguishes today from historical comparisons.

Start with two actors on the same fight. Align two pulls by an explicitly chosen phase or cast. Show matched time, damage, casts lost and death markers. Do not equate reports with different durations or rulesets. Show unknown mechanics where the evidence is incomplete.

### Replay as a destination

**Partial** · Captures 109, 61, 65

The WCL replay lists actors in the same fight. Analysis starts from a report, moves through the table and graph, then into playback.

Preserve the selected player, spell and time when switching to our 2D or 3D editor. Back should restore the report and its selection. Keep the existing full-run route and avoid downloading all events merely to browse a leaderboard.


## Delivery order and release checks
### 1 · Make scope trustworthy

**Next** · Captures 07, 18, 123, 124

Use the same zone, boss, partition, difficulty, size and region on every path. The raid menu now preserves compatible ranking metrics. Verify observed versus published progress separately.

Reconcile the first and last row of two adjacent pages in a live session. Check an empty raid, 5/8 with nonconsecutive kills, a full clear, an inaccessible report, a stale response and a rate limit. Verify enough room for names and that every row has a meaningful destination.

### 2 · Keep people in context

**Next** · Captures 20, 25, 30, 113

A guild raid should open the same raid on its character, report and boss pages. Build the route from durable entity identifiers and the selected raid.

Walk guild to player to parse to ability to replay and back. Repeat for two namesakes on different realms, a guest, an overlapping upload and a hidden profile. Test loading older data without resetting the chosen tab.

### 3 · Establish statistical coverage

**Next** · Captures 46, 112, 120, 121

Check each official scoring feed, aggregation, partition and date window before adding All Stars, Execution or spec distributions. The encounter API returns ranking JSON. Its existence alone does not establish access to WCL’s population statistics.

If only logs are available, label the population precisely and expose the underlying pulls. Test the median, a percentile, the maximum, zero data and a changed time window against the same source. Avoid live request fan-out on hover.

### 4 · Close the analysis loop

**Next** · Captures 65, 97, 99, 105

Every total should lead to its contributing events, and every event to a moment in the replay. Reuse the same evidence for the meter, comparisons and graph.

Check conservation of totals across source, ability and target breakdowns. Verify deaths, pets, absorbed hits, overheal, periodic effects and overlapping pulls. Changing an interval must update every dependent number together.


## Scope of verification
This is a read-only walkthrough of the Forever raid product on the capture date. The screenshots are examples of the observed session. Ranks and statistics change. Screens with advertising, intermediate loads and repeated scopes were captured during navigation. The evidence links select relevant views. The full collection also retains intermediate states.

The review followed all five main site menus, the zone and ranking filters, individual guild tabs, character and realm drilldowns, encounter lists, all twelve combat categories, both actor and group views, and report-level modes. It does not certify every possible filter combination, language, account permission, subscription workflow, export, saved query, or race ordering. No profiles were updated, no reports were uploaded, and no WCL account settings were changed.

Pull Fiction was checked against its implementation and automated tests. The original signed-in Speed view was verified live. The revised views used an isolated build with controlled records. Live API validation of the grouped ranking request remains outstanding. The new guild matrix is derived from individual boss rankings and can change as more pages load. The local screenshot archive includes the signed-in navigation. Keep it private.
