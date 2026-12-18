# Pull Fiction · Editor feature list

**Design proposal · [What the running preview supports](editor-direction.md#use-the-local-preview)**

Open a recording and it should feel like watching the raid through a familiar WoW UI that already fits. Pause on a mechanic and you should be able to explain it. Open an encounter plan on its own to teach the strategy. Overlay it on a recording to see how the raid followed it.

**Current scope.** Work inside the editor with an open recording or plan. The log browser, report discovery and import screens in sections 01–02 are for the next stage.

These are capabilities, not a window count. The defaults and shortcuts below are proposed for discussion. The separate encounter browser, full report clock, individual enemies, movable timeline, independent drawing controls and separate meters are established direction.

[Opening a recording](#opening-a-recording) · [Watching the raid](#watching-the-raid) · [Navigating the replay](#navigating-the-replay) · [Investigating a moment](#investigating-a-moment) · [Planning the next pull](#planning-the-next-pull) · [Projects and workspace](#projects-and-workspace) · [Quality checks](#quality-checks)

## What earns space

| When | Visible by default | Appears on demand |
| --- | --- | --- |
| Open a fight | Game, thin pinned top bar, raid frames, boss frames during boss combat, minimap, floating timeline | Meters, focus, analysis, detailed settings |
| Select someone | One target frame with auras and a cast bar, subtle world highlight | Inspect, follow, cast history, pin as focus |
| Pause | Same layout, frozen countdowns, precise time on the ruler | Hover details, event stepping, range analysis |
| Open a plan | Arena, assignment slots, separate drawing strip, active layer and step | Match a recording, properties, object list, presentation |
| Compare a pull | Actual players, current instructions, matching intervals on the ruler | Assignment checks, timing evidence and unresolved matches |
| Present | Game and chosen annotations | Transport and step titles on interaction |

**The first session should work without opening Settings.** Give every tool a considered default and one clear job. Measure the tool's actual width and height independently. More width can explain a value. More height can show more people, events or history. Keep text readable and hit areas stable. These examples describe automatic behavior. There is no density selector.

| Tool | Always keep | With more width | With more height |
| --- | --- | --- | --- |
| Raid | Stable slots, name, health, death state, priority debuff and stacks | Add missing health, absorb and timer values where they fit | Reveal more slots first, then secondary auras and cast or resource strips |
| Target and boss | Identity, health, active mechanic, cast progress | Add target, cast name and remaining time | Separate buffs and debuffs and show additional effects |
| Meter | Name, bar, primary amount and period | Add rate, share and total labels | Show more ranks while holding the selected row |
| Death recap | Victim, lethal event if known and time | Add source, health change and mitigation | Show earlier events around the same death |
| Timeline | Playback, clock, ruler and current view | Add precise ticks, readable names and actual icons | Show more overlapping instances in the chosen view or more edit layers. Never enable other event types |
| Map | Player, selection, orientation and scale | Reveal names where labels can fit without collision | Show more of the room at the same scale until the user chooses Fit |
| Layers | Name, visibility and timing label | Expand the condition into a sentence | Show more layers or children the user already expanded |

**When space runs out.** Keep the most important state visible. Show a count for overflow and reveal it on click, focus or hover. Keep details reachable by keyboard. Respect the user's scroll position and selection. Avoid jitter near a size boundary. Reserve space for changing digits, icons and stack counts. Never grow the window or steal focus when a spell starts.

**Settings have to earn their place.** First try a better default, a size-aware layout or a direct action. Choosing a metric, tracking a spell and isolating a layer are part of the task. Avoid preference pages for column visibility, aura sorting, per-panel fonts, breakpoints, icon sizes or animation speeds. Remember useful choices quietly. Reserve global preferences for persistent needs such as accessibility, input and rendering. Test every new tool from a clean profile.

**Use real game icons.** Wherever the game supplies an icon for a spell, buff, item, talent, class, marker or other entity, show the matching Forever art. Use the same asset in search, events, tooltips, frames, meters, timeline and plans. Preserve the artwork and put status, stacks and the plan treatment around it. Generic editor actions use simple control glyphs. Report missing art explicitly. Never substitute a similar-looking ability. See the [icon audit and analysis checklist](fight-review.md).

## Opening a recording

Sections 01 and 02 are deferred. The editor header in section 03 remains in scope.

### 01 · Library and import

**Job.** Get back to work or bring in a log. The landing page leads with recent projects, New plan, a report link field and Open local file. A recording shows the raid, date, last edited moment and whether its source is available. A plan shows the encounter, strategy name, revision and last edited step.

**Details.** Accept a pasted report code or fight link. Recognize an existing project and offer Resume or Open a copy. Guild, realm, region, date and rankings searches live here. If WCL needs authorization, keep the pasted link and continue after login. If a local file moved, offer Relink and verify the source before applying edits.

**Make waiting informative.** Show which step is active, such as reading events or preparing the arena. Only show a percentage when the total is known. A failed step keeps the project intact and provides a specific retry. Never leave someone staring at an indefinite loading message.

### 02 · Encounter browser

**Job.** Choose the recording or attempt worth opening. Give this its own screen outside the editor. Group attempts by boss with portrait, result, duration and final recorded health. Let the user switch to chronological order with trash and downtime included.

**Details.** Expand a boss to compare wipes, keep the kill easy to find, and flag missing combat coverage before opening. Preserve search, expansion and scroll on return. A report deep link can skip this screen entirely.

**The handoff.** Opening an attempt frames its interval inside the complete report. Resume restores the saved camera and time. The editor has no encounter dropdown, hidden attempt list or browser drawer.

### 03 · Editor header and commands

**Job.** Know what is open and reach a tool without hunting. Keep the top bar pinned and quiet. Project name and save state on the left, Review and Plan in the center, workspace and settings on the right. The current fight name is read-only context.

**Details.** The project menu owns save, duplicate, export and return to library. A searchable command menu finds actions by familiar words like “debuffs” and “DPS” and shows their shortcuts. Opening a tool that's already visible briefly highlights it. Never spawn a second copy unless the user asks to compare.

## Watching the raid

### 04 · Raid frames

**Job.** Spot trouble across the group in a glance. Stable party positions, class color, missing health, short name and a reserved spot for the most important debuff. A death stays in its slot. A resurrection restores that same slot.

**Details.** Fit party groups to the frame while keeping positions stable during combat. Grow the frame to reveal resources, absorbs, defensives, additional debuffs and cast strips. Keep a distinct count of hidden players and hidden effects. Show incoming healing only if known at that instant. Never preview a future heal from its eventual hit.

**Interaction.** Hover the name to locate that person in the world and on the map. Hover the icon for the spell. Click the health bar to select. Double-click to frame once. Following remains explicit. Clearing a filter restores the previous layout, including party order.

### 05 · Target and focus

**Job.** Read one unit in detail while keeping another in view. The selected unit gets a health and resource frame, buffs above, debuffs below and an attached cast bar. Show its target only when known.

**Details.** Pin the tank as focus, then inspect a healer without losing the tank. The frame stays still while icons change. Pinning more units is deliberate and reversible. Expose exact numbers and observation times on hover. Distinguish dead, last observed and unknown. A missing position should leave the combat information usable.

### 06 · Boss frames

**Job.** Read the encounter's state independently of selection. Show a compact row for each active boss with name, portrait, health, current cast and significant effects. Reserve stable slots for simultaneous bosses and keep transformations on the same actor.

**Details.** On the Wild King, a form icon changes when the aura changes. Show elapsed time and a countdown only where justified. On Council, selecting one boss leaves the others visible. Never add together shared health pools without evidence. Expand the aura list when investigating dispels, stacks or uptime.

### 07 · Buffs, debuffs and casts

**Job.** Give the same ability the same meaning everywhere. Use its client icon, stack count and replay-clock sweep. Reserve predictable positions for effects the user pins. Default priority goes to explicitly tracked mechanics, dangerous debuffs and active defensives. Routine long buffs remain available in the full list.

**Details.** Hover shows name, source, affected unit, stacks, elapsed and remaining time, with an explanation for estimated expiry. A refresh updates the existing icon. Separate effects with different casters remain inspectable. Cast bars show the spell, direction of progress, target and channel ticks where recorded. Give an interrupt a short, readable end state with the interrupter's name. A missing completion cannot prove an interrupt.

**One spell menu.** Offer Track on timeline, Show affected units, Previous or next occurrence, Find events and Pin or hide here. Scope actions to this application, this actor or all sources explicitly. A highlight includes people with no reliable coordinates in the roster. No action silently changes the clock or camera.

### 08 · Nameplates

**Job.** Match a threat to the body producing it. Enemy names, a thin health bar and active cast lead. Friendly names stay quiet. Give selected and focus units distinct shapes. Keep raid marks clear of the cast icon.

**Details.** Hold plate positions steady in a pack. Move overlapping labels the shortest practical distance and show a small leader when the association becomes unclear. Reduce secondary details first at distance. Keep the selected caster readable. Prioritize hostile casts, boss mechanics and the current selection automatically. An off-screen or occluded selection gets a locator on request.

### 09 · Recent casts and raid cooldowns

**Job.** Read a player's recent decisions or check the raid's defensive coverage. The first is a short strip of recent spell icons for a selected unit. The second is an independently pinnable list of chosen abilities by player.

**Details.** Keep repeated casts distinct. Show outcomes on hover and seek to the cast start on click. Grow the strip into aligned cast lanes for comparison. Cooldowns separate observed use, active duration and estimated readiness. Unknown charges, resets or talents must never produce a confident green “ready”. A cooldown becoming available doesn't reorder the raid.

## Navigating the replay

### 10 · Timeline

**Job.** Understand when things happened and control when edits appear. The [timeline](planning.md#one-timeline-for-every-timing-source) has one ruler shared by user-selected tracks and edit layers. Each track has a single subject. Choose tracks from a searchable menu, click a header to isolate it, or drag to reorder. Resizing reveals more of the chosen content. No drawing controls or damage graph.

**Details.** Keep the full report clock including downtime. In Bosses or Trash, give each matching enemy instance its own span from first engagement evidence to death. Use a dotted end for last evidence or reset. In Deaths, show only death markers on the ruler. A dense cluster opens a precise chooser. The overview shows the current window within the report without reintroducing hidden event types.

| Scale | What changes |
| --- | --- |
| Whole raid | Summarize the selected category only. A dense area opens a chooser or zooms to its contents. |
| Pull | In an enemy view, use portraits and names where space permits. Compact overlaps with a count for hidden rows. |
| Mechanic | In an aura view, show application, stack changes and removal. In a cast view, show starts and outcomes. |
| Event | Millisecond labels on demand. Ground a tooltip in exact logged times even when several events share a pixel. |

**Interaction.** Zoom under the pointer. Pan without seeking. Fit pull and Fit raid remember the previous view. A manual pan suspends auto-scroll and offers Return to playhead. Drag the ruler to scrub. Shift-drag marks a range. Attach temporarily previews one source on a temporary track. Finishing restores the previous view. Changing the reference never breaks a layer's timing or affects selection, range or camera.

### 11 · Playback and loops

**Job.** Replay a detail until it makes sense. Keep play, step, clock, speed and loop within easy reach. Offer precise time entry, a five-second replay and previous or next event when paused. Expose whether a time is pull-relative or report-relative.

**Details.** Scrubbing pauses and updates the scene, casts, auras and meters together. Dragging back across a death restores the prior state immediately. Loop a marked range at any speed. Show a clear loop exit. Step by logged event when examining a sequence and by a fixed time increment when inspecting animation. Never imply a recorded video frame exists.

**Gaps.** Preserve downtime on the ruler while playback skips it. Seeking into empty time shows the nearest playable boundary and the skipped duration. Failed loading and absent data need different messages.

### 12 · Camera and selection

**Job.** Watch a person or place without fighting the controls. Click to select, F to frame once, Follow to stay with someone. Right-drag looks around in free camera or orbits the pivot. Middle-drag pans. Wheel changes distance. Keep sensitivity, pitch limits and zoom range in camera settings.

**Details.** Remember the last free camera pose. Leaving Follow returns to a predictable view. When a target disappears, hold the last view and explain why. Never jump to an unrelated unit. Free-camera movement keys work only with scene focus. Escape releases mouse capture first. Dragging a window must never turn the camera.

**Dense stacks.** A repeat click or explicit chooser exposes nearby identities with raid marks and instance numbers. Selecting from a frame or search bypasses overlap. Keep the same subject across map, world and analysis.

### 13 · Minimap and full 2D view

**Job.** Judge spacing quickly and investigate formations precisely. The small map shows orientation, yard scale, party colors, enemies and selection. Expand in place or press M. Keep time, tracked units and plan objects identical in both projections.

**Details.** Full 2D adds pointer-centered zoom, pan, optional grid, class labels, actor filters and distance measurement. Reveal stacked players with a temporary spread of labels while their position dots stay fixed. Preserve the 3D camera when returning. A range ring reports yards. It cannot certify line of sight or safety.

**Ground mechanics.** Distinguish measured footprints, estimated centers and unknown extents. A location with unknown radius is a point. Offer a time-limited trail for a selected actor and break it at missing observations, death or teleport.

### 14 · Bookmarks and viewpoints

**Job.** Return to a moment without rebuilding context. One action drops a bookmark at the playhead with an optional note. A second choice adds the current camera, selection and range.

**Details.** Show a small ruler tick with a title on hover. Jump to time alone by default. Offer Restore view separately. Keep personal review bookmarks distinct from instructions intended for the raid. Moving a marker never changes the log.

## Investigating a moment

**[Fight review acceptance checklist](fight-review.md)** — If Warcraft Logs can answer a question about a recorded fight, the editor needs a way to answer it and show the evidence. Missing data or a missing tool is an open gap.

### 15 · Death recap

**Job.** Reconstruct the last few seconds of one life. Open from a death marker, raid slot or event. Lead with the lethal event when known, a health trace, and the final damage, heals and absorbs in order. Place relevant debuffs, defensives and interrupted casts against that same clock.

**Details.** Hover an incoming hit to see health before and after if observed. Mark overkill separately. Replay the lead-up and stop on the death. Lengthen the window to see the earlier mistake. Let the user switch among simultaneous deaths without changing the time range. A resurrection starts another life.

**Example.** In Ancient of Decay, open the death at 0:32.124 and find both Spore Explosion hits, 2,714 and 2,770. One click should show the player in the arena. The recap must distinguish recorded hits from any estimated mushroom positions. Avoid assigning blame.

### 16 · Meters and spell breakdown

**Job.** Compare contribution and explain a total. A compact, independent meter starts with damage done. Offer healing, damage taken, absorbs, interrupts and dispels where supported. Show class, name, amount and rate with a raid total. A visible period selector offers Live, Full pull and Marked range.

**Details.** Click the name to select the player. Click the amount to break it down by spell, then target, then event. Keep the chosen period and total visible. Show hits, crits, misses and effective versus wasted values when applicable. Keep pet attribution configurable and disclose the rule. Pausing freezes row order under the pointer. Pin a second meter for comparisons.

**Trust.** Define the rate denominator. Separate healing from overheal and absorbed damage. Attribute prevention once. A blank sample, no qualifying events and a measured zero require different displays.

### 17 · Combat log and event search

**Job.** Read the immediate sequence or find one exact occurrence. Start with a compact live tail. Scrolling back stops following without pausing playback. A single control returns to live.

**Details.** Search the same list by actor, source, target, ability, event type and period. Search for any report actor, including NPCs and pets. Select the unit directly or start a filter from any name or spell. Show removable filters, match count and current scope. Keep original event order for tied timestamps. A timestamp seeks. A source selects. An icon opens spell details. Expand a row for raw fields and evidence. Virtualize long results and preserve the reader's scroll anchor.

### 18 · Cast and aura comparisons

**Job.** Answer questions about sequence and overlap. Pin one player or enemy at the top. Add only the actors or abilities being compared. Align cast starts, channels, successes, interrupts, aura applications, stack changes and removals to one playhead.

**Details.** Far out, group dense events by time and open the count to see exact casts. Near in, keep a cast separate from missile impact. Show gaps in observation separately from measured downtime. Calculate uptime as the union of active intervals inside the selected period. Offer both source-specific and combined coverage.

**Example.** Pin the boss's ability and two tank defensives in the comparison tool. Scrub across the hit to check which buff was active at impact. A cast attempt alone cannot count as protection. Pin any of these abilities as separate tracks on the timeline.

### 19 · Graphs and statistics

**Job.** Find a change and identify what drove it. Start with a single metric in a dedicated view. Offer a second series, pinned players and grouping by actor, spell or target. Keep the chosen time interval visible above the result.

**Details.** A cursor shows precise values without seeking until clicked. Drag across a spike to offer Inspect range. That choice opens the contributing events or updates a chosen meter. Preserve unrelated filters. Label smoothing and bin width. Keep narrow peaks visible when downsampling. Use gaps for missing coverage. Different units need labelled scales or separate plots.

### 20 · Resources

**Job.** Explain why a resource changed. Show the selected player's recorded mana, rage, energy or other resource with a trace and a compact ledger of gains, spending and waste.

**Details.** Clicking a change reveals its source and nearby casts. Separate explicit waste from an inferred cap. Mark unobserved segments and changes of resource type during transformations. A player pinned here stays pinned while another is selected in the world. Expose absolute amounts alongside percentages on hover.

### 21 · Inspect unit

**Job.** Check the equipment, talents and state behind a player's actions. Open from the unit frame, roster or meter. Start with the recorded outfit, item icons and slots. Put talents, resources and full aura details one level deeper. For NPCs, show instance, observed lifetime, forms, summons and relevant abilities.

**Details.** Label when an outfit was seen, including a snapshot reused from an earlier pull. Distinguish an estimated body from an observed race. Show unavailable slots explicitly. Keep the inspection open while seeking. An item tooltip never changes the player's appearance. Hide model identifiers and rendering diagnostics behind Details.

### 22 · Parses and run splits

**Job.** Put a result in context. Keep two independent entry points. A player result opens rankings for the relevant encounter. The full-report clock opens the run's splits.

**Rankings.** Separate recorded rank, projected estimate and unavailable data. Show comparison population, date, specialization and difficulty where provided. Never present an estimate as a recorded parse. Missing access offers a clear explanation without blocking local analysis.

**Splits.** Show elapsed report time, active combat, downtime, wipes and kill splits. Clicking a split seeks in this recording. Keep missing intervals visible and show their effect on totals. Comparing two saved runs must use equivalent start and end rules. Choosing another recording belongs in the browser.

## Planning the next pull

**[Planning guide · markers, timing examples and review](planning.md)** — Draw once, reuse across attempts, and check how the strategy played out. A plan can be created, edited, presented and shared with no recording attached.

### 23 · Start a plan and reposition players

**Job.** Show where the raid should stand. Choose an encounter and start with its arena and role tokens, or pause a recording and copy a formation into a new plan. In either case save encounter coordinates, assignments and rules independently of the recording. A later pull supplies its own actors and timing.

**Details.** A faint origin and distance preview explain the change while dragging. Hold Compare to see the recorded formation, then release to return to the plan. Move a group relative to its original spacing. Use named class or role placeholders for substitutions. Keep proposals out of actual damage, range history and combat results.

**Boundary.** A movement arrow communicates intent. Never invent outcomes or player paths. Without a log, navigate named steps and preview individual mechanics with example targets. Keep the same instructions when a recording is attached or removed.

### 24 · Drawing toolbar

**Job.** Pick the next mark. Use a separate movable strip in Plan, with Select, raid markers, text, arrows and range rings immediately available. Group cones, routes, polygons and freehand behind the related tools. The timeline never contains drawing controls.

**Details.** Drag out a preview in either projection. Show radius in yards and direction on the ground. Type a precise value while drawing. Support click–move–click for users who prefer it. Finish a route explicitly. Escape cancels the draft. Return to Select after placing one item unless the tool is pinned. Repeating eight raid marks should require no visits to a settings window.

**Placement.** Preview the actual surface. If a click could mean the bridge or floor below, let the user choose the surface. Break a line where terrain is unknown and show the gap. A selected actor can be an explicit anchor for the next drawing.

**Raid language.** Place familiar target marks, world beacons and ability icons. Combine a symbol, an action and a destination into one instruction. Give drawings a crisp ink outline, saturated flat fill and cutout silhouette so they read clearly over ground effects. See [the marker palette](planning.md#the-marker-palette).

### 25 · Selection and transforms

**Job.** Adjust a drawing or formation directly. Select to reveal only useful grips. A ring has a center and radius. A cone has direction, reach and angle. A route has individual points. Keep hit areas usable at all zoom levels.

**Details.** Marquee, add to selection, rotate, resize, nudge, duplicate, copy and paste. Offer an object list for overlaps and a selection filter for actors or drawings. Locking removes grips. Show a temporary alignment guide before snapping. Keep grid position, relative displacement, dimensions and angles independent. Preserve terrain height. Shift constrains an axis and Alt bypasses snapping.

**Undo.** A drag is one operation. Escape restores the original value. Undoing a layer deletion restores every object and time link. Ordinary camera movement and selection changes stay out of edit history.

### 26 · Properties and annotations

**Job.** Adjust the selected thing or explain what it means. A small contextual control exposes color, label and the most relevant measurement. Expand for coordinates, dimensions, angle, scale, stroke, fill, attachment and exact timing. Multi-selection shows shared properties and identifies mixed values.

**Details.** Choose between a fixed world point and following a named unit. Preview the attachment and specify what happens when the actor disappears. Keep labels readable as the camera turns. Allow a short instruction on the canvas, fuller notes in details and comments with author and time. Distinguish private notes from content meant for presentation. Editing text suspends playback shortcuts.

### 27 · Layers and clips

**Job.** Organize instructions that appear together. Begin with one layer. Add, rename, reorder, lock, hide, solo or delete from its header. Expand a layer to reach overlapping objects. The object list selects content. Use properties to edit it. A layer's timing control reads Always, During, From…until or Fixed time.

**Details.** Drawings inherit the layer's timing. Link a layer directly from an aura, phase, health bar or cast. Each occurrence gets its own span on the current pull. Trim a linked edge to adjust its offset. Fixed clips retain ordinary move, trim, snap and cross-layer dragging. A marked range offers Fixed time explicitly. Hide a layer without removing its clips.

**Routes across pulls.** In a recording with multiple pulls, choose **Route** in the planning toolbar. Draw a path or add markers. Each route layer starts out visible for the whole recording on this map. Zoom out on the timeline and drag either edge, or click the layer timing to enter start and end times measured from the first pull. Gaps count toward elapsed time even though playback skips them. Route layers autosave locally for this recording and map. Choose **Route** again to return to the pull plan. Exporting a boss plan leaves the route out.

**Overlap.** Include a clip's start and exclude its end. At an exact cut only the incoming clip appears. If two active edits place the same player, show the conflict and which layer wins. Preserve the existing later-row priority for imported plans. A locked layer cannot be changed by a group drag.

### 28 · Steps and presentation

**Job.** Walk the raid through a strategy. Save a named step with optional framing, visible layers and a short instruction. Make Previous step and Next step distinct from replay stepping. Steps can preview repeating mechanics without assuming a fixed phase order or duration.

**Details.** Present hides editing grips, diagnostics and private notes. Reveal navigation on interaction. Advance to the next instruction, replay its mechanic, or pause and point something out. Keep a step's camera optional so a presenter can maintain a chosen perspective. Escape returns to the exact editing layout. Preserve existing page order and timing links on reopen.

### 28a · Compare a strategy with a pull

**Job.** Choose a saved plan revision for the open encounter. Confirm roster assignments, show the matching layers and keep recorded movement visible underneath. Hold Compare to hide the plan. Open any matched interval to see what activated it and what ended it.

**Details.** Start with visual comparison. For an explicit instruction such as “Group 2 within 5 yd of Star at cast finish”, offer an optional check with positions, distances and missing evidence. Jump to the moment or review every occurrence. Keep results with the review session. A later strategy edit must never rewrite what the raid was asked to do.

## Projects and workspace

### 29 · Projects, recovery and sharing

**Job.** Protect the work and make it obvious what someone else will receive. Autosave edits locally with readable Saved, Saving or Retry states. Keep an explicit Save a copy, import and export. Verify that reopening restores identities, timing, layer order, attachments, comments and bookmarks.

**Details.** Open older projects non-destructively. Preserve unrecognized data and identify anything that cannot be displayed. When a report or client build is missing, show exactly which part needs relinking. Keep edits accessible. Recover interrupted work without overwriting the last valid save.

**Sharing.** Preview as recipient before publishing. Default to the selected instructions and necessary positions. Offer name redaction. List any included player names, notes, report references or replay data explicitly. Keep raw logs, local paths and game assets out of the default export. Distinguish revocable hosted access from a downloaded copy.

### 30 · Workspace and settings

**Job.** Make the game and tools fit the way someone plays. Move floating tools by their headers and resize from any edge. Use easy-to-hit close controls with a clear hover state. Reopen from the workspace menu. Keep the pinned top bar as the stable way back.

**Details.** Show alignment guides while moving, offer Hide UI and a reversible reset. Remember positions and sizes without requiring a named layout. Bring off-screen windows back after a monitor change. A tool closed in Review shouldn't unexpectedly open when a new pull loads. Keep diagnostic counters in a separate troubleshooting view.

**Feel.** Flat smoked backgrounds with live blur, crisp spell icons, tabular numbers, class colors and restrained selection accents. Animate opening, focus and resizing feedback. Seek results and cast interruptions must update immediately. Support reduced motion, keyboard navigation, visible focus, and shape or text alongside color. Hidden tools release their update work.

## Quality checks

| Test in the actual replay | What should be true |
| --- | --- |
| Wild King form changes | Scrub before and after all five applications. The model, boss frame, aura tooltip and pinned track agree. Rewind from the last form without inventing a removal. |
| Ancient of Decay death | Find both hits from the recap, select the player, inspect active effects and return to the same moment without losing camera or range. |
| Simultaneous bosses and stacked players | Target, focus and plates retain identity as units cross. A missing position leaves the recorded combat accessible. |
| Full raid and heavy trash | Zoom from the whole report to one spawn, inspect its end evidence, then return to the same overview. No permanent empty rows. |
| Compare defensive coverage | Distinguish cast, application, refresh, removal and hit. The same spell menu works on a frame, in a meter and in the event list. |
| Explain the next pull | Mark a range, reposition a group, add an attached ring and two timed instructions, compare, undo, reopen and present. The original combat stays identical. |
| Recovery and privacy | Interrupt a save, reopen with a missing source, relink, export and inspect the recipient view. Check redaction and private notes. |
| Input and performance | Test a laptop and a wide display. Drag, resize, close, type, seek and orbit without input leaking to another tool. Measure average FPS, P99 frame time and stalls at 1× with active effects, blur, nameplates and panels. Keep the 60 FPS target at full quality. |

## Original capability cross-check

The numbers refer to the sections above.

| Prior capability | New home |
| --- | --- |
| Encounter | 02 for discovery, 10 for navigation, 12 for finding units |
| Raid, unit frame, inspect unit | 04–07 and 21 |
| Minimap, camera, playback | 10–13 |
| Meters, spell breakdown, statistics | 16 and 19 |
| Combat log, event search | 17 |
| Cast history, cast browser | 09 and 18 |
| Graphs, resources | 19 and 20 |
| Parses, speedrun | 22 |
| Drawing tools, properties | 23–26 |
| Plan timeline, phase navigation | 27 and 28 |
