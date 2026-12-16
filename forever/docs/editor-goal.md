# Editor delivery goal

Implement and verify every original editor capability and every feature discussed for WoW Forever. For each one, decide whether it needs a focused panel of its own. Build the interaction that best serves its job, give it a direct way in, and verify it in use alongside the other tools. Preserve the capabilities of the original editor while designing each interaction afresh. Review and Plan carry equal weight. Prioritize missing workflows and tools that displace each other before further polish.

This file records the editor feature inventory. Start with what the player needs to see. Casts, events and graphs show the raid by default and follow the current target. The full-log timeline is for plan layers, boss and trash lifetimes and optional deaths. Keep explicit comparisons in their own window.

## How to decide

For each old command, widget, workflow and newly discussed feature, record the job, the best place to do it, and how to verify it. Use [the complete feature brief](editor-features.md), [review questions](fight-review.md), [plan workflows](planning.md), the original editor and subsequent user requests as the inventory. Add missing items here as they surface. A menu entry or an automated test alone does not count as delivery. Check the smallest useful action individually, even when it appears under a broader feature below. If a capability stays inside another tool, explain why it works better there and verify that the user can still perform the other tasks they need alongside it.

- Give a task its own focused window when people want to keep it visible through playback, compare it beside another tool, pin a subject, or use it without disturbing another investigation. Give it a direct entry point. Preserve the user's place when opening supporting evidence.
- Keep spatial information with the unit or world, time navigation on the timeline and short actions beside their subject. Provide a focused window for deeper work when both uses matter.
- Make windows movable, resizable, independently closable and easy to recover. Show useful data immediately, reveal detail with space and put uncommon choices in context. Keep the initial layout quiet. Use flat smoked surfaces, legible type, verified game icons and smooth casts. Avoid a wall of preferences.
- Share the clock, evidence, identities and deliberate time selections. Keep filters, pinned subjects, scroll and size independent. Hidden tools should release subscriptions and stop rendering. Measure the cost of combinations people will actually use.

## Original editor cross-check

Use the [feature inventory](editor-features.md) to check simultaneous use as well as individual commands. If an old tool had three jobs, decide on a home for each. If two old tools shared a layout, still verify that both jobs can be done at once.

| Original surface | Decision and interaction to preserve |
| --- | --- |
| Scene | Keep the 3D world or expanded 2D map as the canvas. Check movement, selection, overlays, focus, camera and the minimized map with tools open. |
| Focus | Keep target, focus, live casts and unit state at the unit. Open an independent inspector for persistent details. |
| Statistics | Give exploration of totals, spell and target breakdowns a dedicated surface. Check that opening raw events preserves the breakdown and filters. |
| Damage graph and healing graph | Provide two independent graphs with separate metrics, series, scales and placement. Align the hover time and selected range. |
| Cast timeline | Align the raid on one time scale, narrow to the selected unit and allow search. Preserve manually pinned tracks separately. |
| Resources | Keep one player's resource history open beside a cast trace, even while selecting someone else. |
| Combat events | Give the full event list a stable home. Preserve search results, selection and scroll when opening record details. |
| Run timeline and speedrun timer | Keep navigation and individual enemy lifetimes on the full-log timeline. Keep elapsed time visible and expose splits separately. |
| Playbook | Separate the canvas, palette, formation, assignment, properties, timing, steps, notes and plan review jobs. Demonstrate a complete standalone plan and the same plan over a recording. |

## Feature decisions

These are intended homes and acceptance checks. Track what actually works and remaining gaps in [preview coverage](editor-direction.md#preview-coverage). Revisit a decision if a realistic workflow needs two views kept open.

| Feature | Home and reason | Demonstrate it |
| --- | --- | --- |
| 01–02 Library, import and encounter discovery | Separate browser, deferred by request | Keep discovery out of the editor |
| 03 Commands | Quiet header and Tools menu for opening and recovering windows | Reach each tool from a clean layout |
| 04 Raid | Dedicated roster for live group state | Find an injured player and inspect without losing the group |
| 05–06 Target, focus, bosses | Independent frames so several subjects remain visible | Change target and preserve focus and boss casts |
| 07–08 Nameplates, live casts and effects | Unit and world overlays for spatial context | Scrub through a cast, dispel and death in both views |
| 09 Cast timeline | Show every player’s casts with an optional search. A target isolates one unit | Switch targets, clear the target and confirm no row changed on the main timeline |
| 09 Raid cooldowns | Dedicated availability view for coordinating uses | Distinguish observed use from estimated readiness after a seek |
| 10 Timeline | Floating full-log editor for layers, bosses, trash and optional deaths | Combine lifetimes, edit layers and verify that player selection leaves the timeline alone |
| 10 Pinned tracks | Compare explicitly chosen evidence independently of the current target | Pin an aura and a cast together, switch target and keep both visible |
| 11 Playback | Transport and contextual time controls | Seek, step, loop and replay the selected interval |
| 12 Camera and selection | Direct world controls, locator and unit actions | Orbit, follow and locate without losing a selection |
| 13 Map and range | Movable minimap expands into the 2D canvas. Separate range list for names and distances | Check spacing while keeping a 3D view, identify unknown positions |
| 14 Bookmarks | Dedicated notebook for returning to a moment | Restore time, framing and optional selection across pulls |
| 15 Deaths | Independent ordered list with a linked recap for the selected life | Replay lethal events and distinguish a second death after resurrection |
| 16 Damage, healing, taken, absorbs, overheal and utility | Independent meters with shared metric rules. Open a focused breakdown alongside | Compare periods and reconcile each total to spells, pets, targets and records |
| 17 Events, search, queries and pins | Dedicated evidence log with contextual record detail | Filter and inspect without clearing the originating tool |
| 18 Casts, interrupts and dispels | Focused cast history and response analysis | Trace windup, outcome, responder, delay and unmatched records |
| 18 Buffs and debuffs | Aura history separate from live icons and cast history | Trace source, stacks, refreshes, uptime and removals during one life |
| 18 Mechanics | Dedicated mechanic analysis for repeated intervals | Check who was affected, who responded and where they stood |
| 18 Threat and tank swaps | Focused target history for comparing attacks and taunts | Identify observed swaps and disclose unavailable threat values |
| 18 Comparisons | Dedicated comparison for aligned players, pulls or runs | Use matching periods and denominators, retain both sides |
| 19 Graphs | Independent graph windows for different metrics. Link time so simultaneous spikes can be checked | Compare damage and healing at one second, select a range and reconcile both totals to their records |
| 19 Statistics | Focused table for sorting and pivoting exact numbers while graphs stay visible | Compare contributions by player, spell and target and restore the same view after opening a record |
| 20 Resources | Pinned resource trace and ledger | Inspect a cost, a gain and waste without changing the pinned player |
| 21 Inspect player | Independent inspector for a pinned player. Gear, talents and identity share a subject and snapshot time | Keep a loadout visible while examining combat evidence and rewind to a previous snapshot |
| 21 Inspect NPC | Contextual instance details for an enemy, with a direct route to persistent melee history | Distinguish two enemies of the same type and check the correct instance's lifetime, summons, forms and abilities |
| 21 Pets and summons | Show owned units beside the owner and expose contributions in statistics for comparisons | Trace an individual summon to its owner and reconcile damage and healing without double counting |
| 21 Consumables | Give raid preparation its own comparison when checking multiple players. Show individual evidence with the player | Separate observed use and active effects from missing evidence |
| 22 Rankings | Focused player result with encounter context | Separate recorded, projected and unavailable results |
| 22 Speedrun | Dedicated run splits accessible from report time | Reconcile combat, downtime, wipes, gaps and kill splits, jump to a kill |
| 23 Plan | Standalone encounter canvas. Use a recording as an optional reference | Create without a log, overlay the plan on two pulls and detach without losing instructions |
| 23 Roster and formations | Independent roster and spatial formation controls for placing groups | Move a group, preserve relative positions and compare with recorded positions |
| 23 Assignments | Dedicated list for who does what, linked to slots in the arena | Substitute a player, check unmatched slots and preserve reusable role assignments |
| 24 Drawing, raid markers, world beacons and spell stamps | Dedicated palette beside direct canvas placement | Stamp, draw and edit in 2D and 3D, distinguish recorded markers |
| 25 Find plan objects | Give Objects its own searchable window so a user can resolve overlaps without expanding layers or interrupting playback to hunt for a label | Filter by type, assignment and layer. Select a range without changing locked or hidden objects |
| 25–26 Style | Keep precision controls with the selection. Let Objects remain open alongside Properties so users can try several selections | Change one shared property without overwriting mixed values, undo once and verify styles in a shared copy |
| 25–26 Selection, transforms, annotations and properties | Direct handles and contextual properties for precision | Move, rotate, group, attach, undo and redo with readable labels |
| 27 Layers and clips | Organize visibility, order and clip extents on the timeline, with an object list for finding nested edits | Reorder, hide and trim a clip while retaining its timing rules |
| 27 Timing and phases | Dedicated timing editor for dynamic start and end conditions | Reuse a health, phase, cast or aura rule on another pull and explain unmatched conditions |
| 28 Teaching steps | Dedicated step list beside the arena so the order can change during rehearsal | Reorder and navigate steps without a recording |
| 28 Notes | Private writing area so presenter notes stay separate from shared instructions | Reopen a draft and verify that private notes stay out of recipient exports |
| 28 Presentation | Clean canvas with contextual playback and step controls | Present with or without a recording and return to the same editing state |
| 28a Plan comparison | Focused assignment review with optional world overlay | Compare intended and recorded placements at the resolved time |
| 29 Projects and compatibility | File commands in the header, with a migration preview for older work | Save, duplicate, reopen and relink original and new projects without modifying a recording |
| 29 Recovery | Dedicated comparison when there are conflicting drafts or a pending replacement | Restore earlier work and cancel a replacement safely |
| 29 Sharing | Dedicated recipient preview for deliberate inclusion and redaction | Verify export scope and private fields, check revocation for hosted links |
| 30 Workspace | Direct manipulation plus a small reset and display menu | Move, resize, close, reopen and reset at laptop and wide sizes |

## Delivery checks

For each remaining capability, record the missing action, panel decision, interaction with related tools, evidence used, result and remaining limitation in the linked coverage notes. Start with the unimplemented jobs or the ones that force users to abandon another view. Build, run and verify a usable workflow before moving on. An item stays open if it only has a proposed home, placeholder, test fixture or inaccessible UI.

## Finish criteria

Verify each workflow in the running editor on real recordings or standalone plans, including concurrent use, seeking and rewinding. Reconcile answers independently against evidence and the Warcraft Logs Forever questions. Record unsupported inputs clearly. Test project round trips and privacy. Measure full-quality 1× playback with effects, blur, nameplates and several active windows, targeting at least 60 FPS. Report P99 frame time and stalls. Keep the goal open until the workflows, evidence checks and performance checks are complete.
