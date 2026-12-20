# Encounter plans

The [current preview](editor-direction.md#use-the-local-preview) supports standalone teaching steps, raid marks, boss ability stamps, editable encounter layers and optional overlays. The rest of this page describes the intended experience, including controls still in development.

## Plan a fight event

1. Open [Wild King pull 72](http://127.0.0.1:18146/?fight=72&reviewFight=72&workspace=plan&ms=30000). In **Fight events**, find **Savage Slam** and choose **1:14**. You can also pick its icon on the timeline. A numbered icon opens the events grouped at that point.
2. Choose **All 2 casts** for a shared instruction. Each shaded interval shows when the drawing will appear. The gold diamond marks the cast itself.
3. Choose **Arrow** and drag on the arena. The first drawing creates the layer. You can preview other events before drawing without changing your plan.
4. To add a warning for just the second cast, choose **1:25** and **This cast only**. A new drawing gets its own layer and keeps the shared timing offsets. The original drawing still appears on both casts. If the event already has several layers, select the one you want to edit.

Open the [Wild King guide at 1:15](http://127.0.0.1:18146/?fight=72&reviewFight=72&workspace=plan&guide=3349&opening=edit&ms=75000) and select **Now**. Layers 3 and 4 overlap here. Match the numbers on the arena to the layer list and timeline. The arrows move between overlaps. **Solo** isolates one layer temporarily. If you jump beyond that layer, the next overlap is visible again. Use the eye to save a visibility change.

**Layers** lets you search a long plan, expand an item count to pick a drawing, or drag a layer number to reorder. Select drawings and use **Move to…** to put them on another layer. They keep their positions and follow the new layer’s timing.

**Without a recording**, open [the Wild King arena](http://127.0.0.1:18146/?plan=3349), choose **Spider Form** in **Fight events** and place a Star. The arena previews the selected layer. To see the resolved times, open a pull of the same encounter on the same origin and choose **Show plan** in Review.

## Hyjal Summit walkthroughs

Bandalar’s showcase loads [a regular plan exported from the editor](../src/guides/bandalar.forever.json). It opens ONSLAUGHT’s kill (XAdtWzRcnHvx2MmF, pull 4). [Ancient of Decay](../src/guides/ancient-of-decay.forever.json) uses Exorsus (tZCPXrV8cmJY7bfx, pull 7). [Time-Lost Battalion](../src/guides/time-lost-battalion.forever.json) uses Eternal (qAmN9Ltn4xJv2CZy, pull 12). The remaining cards and uninterrupted full raid use Vexillum (GxCpwQB94D8jnatZ). Anara’s kill ends before Singularity, so that link opens **Wipe #39** from the same report. Expired single-pull imports can be loaded again through Warcraft Logs.

For Ancient of Decay, link the two arrow layers to the Putrefaction buff. In **Repeat**, choose **1, 3, 5…** for the outbound route and **2, 4, 6…** for the return. Select both layers on the same step and use the unfiltered Putrefaction layer as the replay cue. The Mycosis layer combines two striped areas with a bearer range check. Its 5-yard buffer is a planning choice. Each countdown ends at the recorded removal.

Build a walkthrough in **Plan → Present**. Save each raid call with its layers, replay cue and optional camera view. Use **Play through** to keep one call active from one event until another ends. Each layer still appears only during its own event. **Example on this pull** saves which occurrence to show when a viewer selects a card. It applies only to that recording and pull. **Play full pull** still follows every occurrence, even on a different log. Select a card to loop it. Use WASD, right drag and the mouse wheel to explore. **Reset camera** restores the saved view.

For Boulder Toss, select an arrow and choose **Replay → Aim at cast release**. The 36-yard arrow indicates direction only. Its origin and heading come from the caster’s recorded position and facing. The walkthrough pairs the second throw with Curse of the Mountain. For each tank swap, **Play through** includes the incoming boss’s pickup layer.

For Wild Slash, choose **Replay → Follow caster’s position and facing** on the cone. The 30-yard drawing exaggerates the client’s 15-yard range for visibility. Its 60° angle turns with Bandalar. **Aim at cast release** instead previews the final strike direction for the entire warning.

For Bandalar, use the Roots cast as the cue and the Heaven’s Wrath debuff as the end. Include Wild Slash, Rooted players and Heaven’s Wrath with the cast layer. The example uses the second wave. On the Roots debuff marker, choose **Follow → Dispel first with Heaven’s Wrath**. Only simultaneous debuffs get priority. On a Wrath marker with a 10-yard radius, choose **Follow → Range check**. Each timer follows the logged aura. The distance check uses living players and reconstructed movement between samples. A missing position leaves the check uncertain.

For opening positions, draw a cone with an inner radius to make an editable arc. Melee use 2–9 yards over 166°, and ranged and healers use 19–27 yards over 188°. **Point arrow at** keeps the arrow tip on the boss as treants arrive.

For future showcase plans, author the steps in the editor and export via **Plan file → Save a copy**. Check the file for private notes and player data before including it. Reopen it as a personal plan, check the selected mechanic and full pull, and verify that **Present → Share** preserves the behavior. Write each call as an action and a reason. Keep interface instructions out of raid calls.

The instructions describe the example raid. On a different pull the events, live markers and routes resolve against that pull. The sketches and commentary stay with the plan. Strategy references provide mechanics context.

To compare stack behavior, run `node tools/compare-guide-kills.ts "first editor URL" "second editor URL"` from the forever directory. Each half-second during the mechanic counts toward the total. Usable samples require at least 16 living players with positions. Split counts two distinct groups of four or more, and stack counts at least 12 in one circle. These counts describe the available samples only.

Choose **Watch live** on any Hyjal boss or **Watch from first boss** in the guide library. On your own recording, choose **Apply plan → All boss guides**. Every jump, wipe and automatic transition loads the matching guide against that pull’s events. Guides stay quiet on trash. **Hide for this boss** skips its attempts and **Turn off raid guides** stops following the raid. These choices last for the current replay session.

Choose **Boss guide** for a single encounter or **My plan** for your own strategy. Switching keeps the editable copies separate. Drag the live call to move it. The arrows jump between recorded mechanics. **Replay mechanic** loops the current or upcoming occurrence. **Return to review** restores your previous position.

**Walkthrough** opens the same editable strategy without a recording. **See in replay** searches the current report for an example, preferring kills and then longer wipes. **Watch live** continues from that example in the editor.

To author your own, pick a mechanic in **Fight events**. Place a role from **Players** or a spell from **Mechanics**. On a raid debuff layer, select a marker and choose **Follow → Follow aura bearer**. Open **Present → ＋ Step** and choose that layer as the replay cue. Save the instruction and optional camera. When calls overlap, the latest cue takes priority. Include both layers in that step if both diagrams should appear. Layers without teaching cues remain independent.

Each step uses a combat event or boss health range. A missing mechanic stays hidden during playback. Debuff markers can follow the recorded carriers. The positioning diagrams, routes and suggested hazard locations illustrate the strategy. They do not predict the direction a boss will face or where a random hazard will land.

The steps draw on [Method's guides](https://www.method.gg/wow-forever/raids) through Tracker Stillwind and Mobalytics for [Council of Thorns](https://mobalytics.gg/wow-forever/raids/council-of-thorns-boss-guide), [Nythus](https://mobalytics.gg/wow-forever/raids/nythus-the-dreambound-boss-guide) and [The Wild King](https://mobalytics.gg/wow-forever/raids/wild-king-boss-guide). Each guide links to its source.

Run `npm run check:guides -- http://127.0.0.1:18167/` against a prepared full Hyjal report. It checks floor coordinates, spell art, the timing picker, encounter palette, plan serialization and the presence of a valid live call and replay window for each step on at least one attempt. A report that skips a mechanic on every pull will flag it as missing.

## Import an original Forever project

Use **Plan file → Open plan…** in the destination encounter. A Forever v1 or v2 plan or an original Pull Fiction project backup opens a page picker. Check the destination, recording match and page warnings. Select only the pages that belong in this encounter. **Import selected** replaces the current plan. **Restore before import** brings back the prior copy. Cancel leaves it untouched. New Forever v3 files continue to open directly.

Each selected page becomes a teaching step. Snapshot positions become a separate formation row. Drawings retain their order, with separate rows where visibility or locking changes. Imported drawings keep the authored hex color and stroke width and sample the loaded floor. Raid symbols retain their numbers. A texture name without a spell ID becomes a labelled point. The importer identifies unsupported paths and missing actor links. When the attachment cannot be verified it uses the authored position. Snapshot facing, model details, page notes and discussions outside the current limits remain in the original plan. Imported comments display **Original editor** because the earlier format has no author.

For a matching report and pull the importer converts times to the pull clock. Full-raid projects require a matching chapter in the embedded recording. Pages outside that pull start unchecked. A missing match leaves selected pages on **Always** until you choose timing. Converted intervals are fixed offsets. Use a mechanic or phase to adapt to a different attempt.

**Save a copy…** is private. It includes the source plan with **all** its pages, even unchecked ones. **Save original plan…** extracts that preserved data. Use **Present → Share…** for a filtered recipient file. The replay, project library and playback state stay in the original project file. The editor accepts project backups up to 150 MB and plan files up to 8 MB. The browser also needs local space for both the current and recovery versions.

Verified using the original exporter and Wild King pull 72. At 30 seconds the 20-player formation, attached five-yard circle and locked Diamond appeared. Seeking past 40 seconds left the Diamond. The saved copy reopened with the same interval and private discussion. In the standalone arena, selecting one page produced just its two rows. Exporting the original plan recovered both pages exactly.

## Teach a plan

1. In Plan or a standalone arena, choose **Present → ＋ Step**. Name one raid call and add a short instruction. Pick the layers to show together. Each step remembers its own selection, even if a layer is hidden while editing. Use **Save current view** for a particular angle or map scale. Otherwise the presenter keeps control of the camera.
2. **Still** shows every chosen drawing together. For a replay cue, choose one timed layer. Its matching intervals come from the open pull. During replay all chosen layers respect their own timing. If there is no matching interval, a notice explains the static preview. An arena without a recording always uses stills.
3. Click a title to start there, or choose **Present from start**. Arrow keys move between instructions. For a repeated mechanic, choose an occurrence. Space plays, pauses or resumes that interval. Click the scene to point briefly. Escape restores the editor, projection, camera and playhead. Reorder steps independently of layers. Undo and redo include step edits.
4. **Share…** previews a downloadable copy. Select steps and expand the layer summaries to review text. All drawings from the included layers travel together. A text-only step can travel on its own. Player assignments become reusable slots by default. Names found in assignments, timing and the open roster are matched as whole names in the text. Review nicknames, shortened names and private content yourself. A rule requiring a named player blocks redaction until you omit the step or explicitly include names.
5. The recipient can use **Plan file → Open plan…** for that encounter. **Restore before import** returns to the previous local draft. **Save a copy…** is a full backup including names and layers outside the presentation. Neither download is revocable.

**Browser check.** Created two steps in the standalone Council arena, with a saved orbit and a tactical map. On pull 54 the channel-to-interrupt cue resolved at 43.988–51.067 s and 73.146–73.775 s. The second stopped at the interrupt. Escape restored 45.000 s. Verified reorder and undo, downloaded the two included layers out of three, reopened that copy with 20 numbered slots, checked both cues again and restored the original draft.

**Evidence check.** The reference export contains 30 matching intervals and two absent pull/form combinations across six Wild King attempts for the four tested forms. The check compares recorded aura rows with each resolved start and end. It does not establish correctness for other encounters or confirm rendered positions. The prepared arena catalog reflects abilities observed during preparation and may omit unseen mechanics.

**Position checks.** On those six attempts, the raw-event verifier found 19,679 distinct player releases with a source position. It compared each horizontal distance to a test point at the scene origin and checked a five-yard radius. All 19,676 measurements matched. It independently confirmed two same-time deaths and one conflicting coordinate pair. Those three rows carry no position verdict. Run `node tools/check-plan-evidence.ts "$dev/vexillum-run.json" 18146` from the Forever directory with the [local editor](../README.md#editor-and-standalone-plans) running.

**Limits.** Between observations, checks use the same reconstructed movement as playback and show ≈ plus the two sample times on hover. The result describes distance, not fault or line of sight. A closed cast and an interrupted cast have different outcomes. A release check stays at the recorded release even with a lead or extension. A missing removal or an end clipped by the pull cannot establish a finish. Role hints cover the entire report and can conflict. Confirm slot membership manually for each pull. Direct names require a unique match. Class slot numbers describe this copied formation only. A saved version preserves plan and roster locally. The editor recomputes results from the loaded recording.

**A plan belongs to an encounter.** Create one from an empty arena, open a saved strategy or borrow a formation from a recording. Removing the recording leaves the plan editable, presentable and shareable. Review a strategy against any compatible pull without rewriting it.

## Drawing on the ground

Open [Bandalar without a recording](http://127.0.0.1:18146/?plan=3337) or choose **Plan** in a replay. Use **Draw** on the floating drawing strip. The active layer controls timing. The timeline stays available for timing and references.

- **Arrow, Ring, Cone** — Drag across terrain or click once for the origin and again for the endpoint. Enter an exact horizontal measurement in yards to keep that distance as you aim. For a cone, enter its total opening angle in degrees or drag the diamond after placement.
- **Route, Area** — Click to add points, then use **Finish** or Enter. Backspace removes the last point. Areas can be concave. Crossing edges and degenerate areas cannot be saved. The tool reports path length in yards or horizontal area in square yards.
- **Freehand** — Drag to sketch. Long strokes are resampled to keep at most 256 points.
- **Edit** — Click a label or stroke to select. Drag either to move the whole drawing. Drag a grip to move one point. Right-click a route or area point to remove it. Select a color or type an instruction. Unlabelled strokes keep their shape names in the layer menu. **Repeat** keeps the current tool and measurements for the next placement. Escape cancels the draft.
- **Review** — A saved layer appears on compatible pulls under **Show plan**. Keep-out hatching and arrowheads show intent. Only explicit destination rings support position checks. Blank stretches in the floor samples break the stroke and suppress its fill. Samples cannot establish walkability, and stacked floors do not yet have a surface picker.

In the Bandalar test, a 12-yard cone at 65°, a four-point route, a concave area, a ring, an arrow and a freehand stroke survived the transition from standalone 3D and 2D to pull 1. Two additional cones used Repeat with a 10-yard length and 40° opening. A crossing area was rejected before placement. The [performance comparison](renderer-measurements.md#bandalar-with-a-dense-plan) includes a 20-slot formation.

## Find and style objects

Open **Objects** on the Plan toolbar. Search by instruction, layer, assignment or attachment. Combine the layer and type filters to narrow the results. Pick a row to select its object. In a recording, choosing an inactive drawing seeks to its interval when one exists. Selection leaves layer timing intact.

Use Ctrl-click or Cmd-click to toggle a row, Shift-click to select a range, or **Select matches** to replace the selection with the editable results. Hidden, locked and isolated layers stay protected. Their rows offer **Show**, **Unlock** or **Exit solo**. **Clear** drops the selection and keeps the filters.

Open **Style** in the drawing window or in **Properties** for a selection. Use a preset, the color picker or a six-digit hex value. Strokes accept 1–8 pixels. Closed shapes offer a tint, stripes or an outline. Mixed properties stay unchanged until you edit that field. A change to a selection takes one undo step. Styles travel with saved plans and handouts.

Verified in the Wild King standalone arena and pull 72. An 8-yard striped ring and a cone kept their different colors through a shared stroke edit, undo and redo. Both appeared in the recording. The ring retained its dimensions, color, width and fill after reloading. At 1024 × 690 the marker filter, Skull icon, range selection and window move and resize worked beside the 2D map.

## Private notes and comments

Use the instruction field for text visible in the raid plan. The speech bubble beside that field opens a separate private note for the selected drawing or formation slot. Notes autosave locally. To record a comment, enter an optional author and choose **Add comment** or press Ctrl+Enter. A blank author displays as **Local editor**. The author is a label, with no identity verification or online synchronization. A comment draft remains in the current editing session until submitted. Only submitted comments are saved.

**Plan file → Private notes…** searches across layers, including hidden and locked drawings. Use **Open** to see just drawings with unresolved comments. Opening a discussion leaves the playhead alone. **Select** locates the drawing and may seek to a matching interval. Resolve and reopen comments individually. Locked drawings allow reading only. A copy or duplicate starts without the original discussion.

**Full plan backups and private pull versions** contain notes, authors and comment timestamps. Anyone with the full backup can read them. Use **Present → Share…** for a raid copy, even when including player names. Private notes and comments stay out of presentations, the Review overlay and recipient files. Any private information typed into ordinary instructions remains visible.

Verified with a five-slot Wild King plan. The downloaded full copy reopened with the note, author and comment timestamp. The downloaded raid copy retained all five slots and their public instruction and had an empty notes list. On pull 72, the same full copy opened at 30.000 s. Typing and submitting a comment left playback paused at that time. The Review overlay showed the planned instruction without its discussion. At 1024 × 690 the default timeline makes room for the notes panel. Moving or closing the panel releases the space.

## Edit a selection

Start with **＋ Position** to place a point. Choose **Select** to drag a box over several positions and drawing vertices in either projection. Ctrl-drag adds a box without switching tools. Ctrl-click a label, path or slot to toggle just that item. **Select all active** includes drawings on currently visible, unlocked layers at this instant, including ones outside the viewport. Escape cancels a drag. Use the layer’s **•••** menu for covered drawings or to lock the layer. The padlock unlocks it. Visibility remains independent.

- Drag one selected item to move the group. Shift-drag moves its entire layer. **Transform** previews turn and spread around the group center. Apply commits a single undo step. Terrain height is resampled at the new positions, including each route point. An unsupported destination cancels the group move.
- **Align as you drag** — A faint line connects the original position to the preview. A dashed guide appears near another visible, stationary drawing’s origin. Gold shows a snap. Hold Alt to release it. Press Shift after picking up a drawing to move only north–south or east–west. Holding Shift before pickup still moves the entire layer. A group aligns by the drawing you picked up and preserves all offsets.
- **Straighten a formation** — Select two or more items and choose **Transform → Row** for east–west or **Column** for north–south. Each preview starts from the original selection. Alignment uses each drawing’s origin. A perpendicular line keeps its existing span and gaps. **Even gaps** distributes the slots across the span, or accepts an exact distance in yards. Fully stacked positions start five yards apart when you ask for even gaps. Choose **Free** to return to the turn and spread preview. Close to discard the preview.
- Arrow keys move a quarter yard relative to the camera. Shift moves one yard, Alt moves 0.05 yard. Hold a key for continuous movement. One undo restores the starting placement.
- **Duplicate** offsets the copies while preserving layer and clip timing. It gives numbered slots new numbers. **Copy** and **Paste into layer** retain slot identities and locations for the next step. Paste uses the destination layer’s timing. For fixed clips it uses the ruler selection or a window around the playhead. The clipboard belongs to the current editor session.
- At a cut between adjacent fixed clips only the incoming clip appears. A clip ending at the pull boundary remains visible on the final frame. A dropped clip cannot modify a locked destination.

In the Wild King standalone arena, five fan slots were aligned into a 7.5-yard column. Undo restored the fan, redo restored the column, and reopening it in 3D retained the spacing. Converting that column to a row kept the 30-yard span. A pointer drag to within three pixels of a second slot's column aligned both on the overhead map. Tested a two-slot drag, a 3D drag checked in 2D and undo after each. Modifier behavior is covered by the alignment logic tests.

## Formations

In the [Wild King arena](http://127.0.0.1:18146/?plan=3349), open **Formation**. Choose a line, semicircular fan or circle with 2–40 slots. The gap is the straight horizontal distance between neighbors, including the closing pair of a circle. The preview reports the full width of a line or the radius of an arc. Every position requires floor support. A valid floor height alone cannot prove a spot is accessible or safe.

1. Click the arena to set the center, or drag from the center to set direction and size. Move the circle handle to reposition. Drag the diamond to turn and spread. Hold Shift to preserve spacing. **Turn** is clockwise from map north for a new formation and relative to the original for a transform.
2. **Place formation** creates one layer of numbered slots, reusing an untouched initial Positions layer. Select a slot to edit its instruction or assignment. A recorded pull supplies the roster separately. **Duplicate layer** preserves slot names so the same people can move to new positions in the next phase.
3. **••• → Transform layer** previews an entire layer, including arrow endpoints, around the mean of its points. Spread scales distances between positions. Check radii stay in yards. **Apply** saves one undo step. Escape cancels. Drag a single exception after placement. The row updates its minimum separation to reflect the closest pair.
4. **••• → Isolate layer** or Alt-click the eye to show just that layer. In a standalone arena use previous and next to inspect one visible layer at a time. **Show all layers** restores the stack with its previous visibility settings. In replay, isolation respects timing. Switching to Review clears isolation.
5. The group follows one mechanic when linked. With **Fixed clips**, formation members with identical start and end times share a clip. Moving or trimming it updates all members. Ordinary drawings and positions with other times keep their own clips.

Verified on a separate local origin with the Wild King standalone arena and pull 72. An eight-position circle persisted across views. A five-slot fan moved from 25–35 s to 67.598–77.598 s, trimmed to end at 110.495 s and appeared together at 89.046 s. Three undos restored Always timing. At 30 s, copying the raid yielded 19 estimated positions and one unavailable position.

## Linked mechanics in the local editor

Start in [Council without a recording](http://127.0.0.1:18146/?plan=3347). Place a position, click **Always → Mechanic**, search for Tranquility and pick Mave’s **channel**. Under **Adjust timing**, set **End on another mechanic…** to Mave’s Tranquility **interrupt**. Open [pull 54](http://127.0.0.1:18146/?fight=54&ms=45000) in the same browser and choose **Show plan**. The two matching spans run from 00:43.988 to 00:51.067 and 01:13.146 to 01:13.775. On [pull 62](http://127.0.0.1:18146/?fight=62&ms=27000), all observed Tranquility interruptions were during the windup. This channel rule has no match.

- A channel starts at the recorded release. Its natural span requires a confirmed end. An interruption during windup never starts a channel. A recorded response can still drive its own layer when the start is unknown. A response or release used alone defaults to five seconds.
- A matching cast or channel ending in an interrupt follows that exact attempt. Choosing the same cast’s release or channel start requires a recorded release or channel. Occurrences are numbered before excluding unmatched cast outcomes.
- **Until dispelled** follows the exact aura from its first observed threshold through a full dispel. A stack reduction alone never closes it. An adjacent 1 ms match is labeled. A **dispel** trigger by itself includes all logged dispels, including partial ones.
- Other pairs run from each start through the first strictly later matching start. Two raid-wide triggers pair on the same player. Overlaps are possible. A missing end leaves an open span through the pull and no end-position verdict. An unrelated player cannot close that span.
- Trimming a linked edge adjusts the offset in tenths of a second. Dragging inward preserves at least 100 ms of the shortest visible occurrence, or leaves a shorter one intact. The numeric editor allows a deliberate larger adjustment. Preview and close do not change the stored strategy.
- **Plan…** in combat review suggests the unit and spell for a layer. Choose the destination before applying. Bosses use their client entry and players require a unique name. The suggestion does not copy an aura source filter, exact cast number or report clock. Rebuild older standalone arena catalogs to include the new response choices.

Run `node tools/check-plan-mechanics.ts <export.json> <port>`. In the Hyjal export the verifier checked eight Council attempts and one Ancient of Decay attempt using rules round-tripped from standalone catalogs. It verified 11 positive-length channel intervals and 66 Tranquility interrupts. There were 57 stopped windups, eight stopped channels with duration and one interrupt exactly at channel start. It checked 237 Sunfire-to-Tranquility pairs including 12 open ends. Of 60 Mycosis dispels, 55 fully removed the aura and three of those had reached two stacks. The timing tests do not establish that a real raid followed any particular strategy.

## One timeline for every timing source

Keep the ruler and playback controls in place. Each row has one job. Add tracks as needed, drag their headers to reorder, and click a header to isolate a row temporarily. Keep edit layers distinct from evidence.

```text
  01:41        ────────────────▼──────────────────────────
  Spider Form ▾     ▰━━━━━━▰          ▰━━━━━━▰
  Stack on Star     ━━━━━━━━          ━━━━━━━━      linked
```

In this example, the first row is the chosen reference. The second is the user's drawing layer. Adding Deaths places a separate track alongside Spider Form. The two Stack on Star intervals stay exactly where they are. Clear the combat tracks to keep just the plan and ruler.

- **Review** opens the current pull with boss or trash intervals and any boss forms. Remember the user's choice. Never change categories on zoom, selection or a death.
- **Plan** shows fight events and layer intervals on the same ruler. Use **Now** to see only the layers scheduled at the playhead. The overview keeps the report range and current window.
- **Choose a reference** from a searchable menu. Bosses, Trash, Deaths and Phases work as direct choices. Casts, buffs and debuffs narrow to an ability. Health asks for a unit and threshold. Show recent choices first. Empty results explain which fight, actor or event is missing.
- **Compare tracks.** Pin multiple spells, units or other references together. Scrubbing, zooming and changing tracks never edit the strategy.

## Expand layers and retime clips

Use the chevron beside a layer to show one row per drawing or formation slot. Click a name to select it. Ctrl-click adds another active object. In a standalone arena, rows show object details. During playback, thin colored bands show the timing inherited from a linked layer. Overlapping linked occurrences share a count. Click it to open the full set of timing matches and jump to a specific occurrence.

Fixed clips get separate drag handles in the expanded rows. A count on the layer opens overlapping clips. Simultaneous formation slots have one shared handle in the layer header. Drag one slot in its own row to separate its timing from the others. Drop a clip on another layer to inherit the destination rule. Trim gestures remain on the original layer. Escape cancels a drag. A locked or full destination rejects the move.

- Drag near the playhead, a range boundary, a displayed combat reference or another clip to snap. A gold guide and time label identify the target. Hold Alt for free movement. Snap distance is six screen pixels up to one second. Fixed clips retain the chosen timestamp across pulls. Choose a mechanic for timing that follows each pull.
- Right-click a fixed clip or choose **Selection actions → Set clip times** to enter precise pull times. Use seconds or minutes and seconds with up to three decimal places. **Now** copies the playhead. **Use range** fills both times. Apply commits the change as one undo step without seeking.
- When active destinations disagree, the later layer has priority in Review. Within a layer the later object wins. Open the warning to inspect both entries. In Plan, choose an unlocked entry to jump to its object row. A destination still used by another player stays visible. Position checks retain the original targets.
- Conflict detection uses unique player names, assigned slots, whole-raid coverage and active player aura occurrences. Unmapped slots compare by slot name. Without a recording, the editor can compare named players, slot identities and repeated whole-raid destinations. It cannot infer individual raid membership or aura bearers. Paths and areas are instructions, so they never override a destination.

## Attach a layer

Each layer has a short timing label. A new layer says **Always**. Change that one label to control all drawings on the layer.

1. In **Layers**, choose *Stack on Star*. Under **Show**, choose **Fight event** and search for *Spider Form*.
2. Select the boss buff and check the matching intervals. Choose **Apply link**. Use **Advanced** for a custom end condition, phase or individual clips.
3. Return to the previous view. Hover the label to see the timing explanation. Click it to edit. Dragging a visible mechanic onto a layer or choosing **Use for layer** on an aura opens the same preview.

Keep the first choice simple. Offer lead time, delay, occurrence and a different end condition under **Adjust timing**. Read the result back in a sentence. Trimming a linked edge changes the offset across occurrences. Show all affected spans before committing. Converting to fixed time is explicit and undoable.

| What the raid leader wants | What the layer follows |
| --- | --- |
| During phase two | Phase start through the next transition. Explain how the phase is identified. |
| From 70% until 40% | First downward crossing of each threshold on the chosen boss. Healing does not restart the layer. |
| While someone has a debuff | One active interval per affected unit. A refresh extends that unit's interval. |
| From three stacks until dispelled | Follow the chosen aura on that target. Require a recorded dispel for a dispel-specific end. |
| During every cast | Begin on cast start and stop at completion or interruption. A successful release is a separate choice. |
| Three seconds before a hit | Preview a lead-in relative to the actual hit. A single event needs an explicit duration or ending. |
| While an add lives | Match each spawn independently, or choose while any matching add remains. |
| After a death until resurrection | Match the same unit's life, bounded by the pull. |
| From a callout until the next mechanic | Pick a start and end from the same menu. Allow a manual cue when a mechanic cannot be observed. |
| At a fixed time | Use pull-relative time explicitly. Never save a report's absolute clock as a portable condition. |

Without a log, show named steps and their conditions in teaching order. Preview a selected step with example assignments. No invented health curve, fake duration or simulated combat. Browse available encounter abilities by icon and name or define a named phase from an observable condition. With a log, resolve intervals from that pull and show them against real time. Changing pulls leaves the saved rule alone.

**Example from [Wild King pull 72](../../docs/FOREVER-ENCOUNTERS.md#the-wild-king).** One Spider Form layer appears at 23.223–53.230 s and 105.711–135.721 s. A different pull can have different lengths and a different number of occurrences. The final Wild form has no recorded removal. Show an open end at the pull boundary and explain why.

## Recorded world markers

**Plan → Markers → Copy from replay** takes a snapshot of all the active, located symbols at the playhead. The new layer defaults to Always. Edit, assign or move the outlined plan labels independently of the unlabelled recorded markers. The copy contains no pull IDs, combat records or source timestamps.

To have a layer follow a symbol, choose **Mechanic** and search its name or right-click a placement on the timeline and choose **Plan while … is down**. Choose the destination layer and preview the matches. Placement starts an interval. A clear or a replacement ends it. With no clear, the preview shows an open end through the pull boundary. You can also use placement as a start or end in a two-mechanic rule. A rule changes when a drawing appears. Its position remains under the author's control.

The independent arena offers all eight symbols. A recording only offers placements observed on that pull. With the same strategy on Kathris 29 and 33, the Diamond rule yielded 00:07.677–00:12.787 and 00:17.126–02:00.393 (open) on 29, then no recorded placement on 33. A missing match leaves the layer inactive.

## Reuse a phase across layers

Open a layer’s timing, choose **Mechanic**, then use **Name phase** and **Save & link**. On a second layer, choose **Use saved phase**. **Adjust timing** gives that layer its own lead and tail. **Edit phase** changes the shared rule in one undoable edit. Locked layers prevent changes to their shared definition. **Unlink** keeps the current timing as a local copy. Only unused definitions can be deleted.

For example, define **Burn** from Kathris reaching 30% health until she reaches 15%. Link a positioning layer with a three-second lead and a second instruction with no lead. In **Tracks → Phases**, select **Burn** to see just the mechanic. Click an interval to seek to its start or right-click to link another layer. Each attempt resolves its own boundaries from the available observations. An open end marks a missing closing observation.

The standalone export was loaded into the Hyjal replay. On pull 33 the positioning cue began at 00:31.983, Burn started at 00:34.983 and both ended at 01:45.528. On pull 29 the first qualifying sample came at 00:40.598 with no observed closing threshold. These times identify recorded samples. The exact health change between samples remains unknown.

Run `node tools/check-plan-phases.ts <raw-export> <replay-port> [example-plan]` to compare the layers and phase row with raw Kathris health observations. The built-in example matches the two-layer setup. Four attempts passed 64 boundary and rewind probes.

## Move a drawing with a unit

Select a drawing and use **Follow** on its toolbar. Choose a player by full name, a boss by creature entry or the current selection. When a layer follows a player buff or debuff, **Follow aura bearer** draws one copy for each affected player. A shared instruction appears once. Roster tokens keep their authored formation positions.

The plan keeps the original example for standalone editing and teaching. Each pull resolves the link again. Paths translate with the center, retain their world direction and sample the ground at their new vertices. They do not rotate with the unit. Fix a single resolved copy at its current position or restore the original example before dragging it. Missing, ambiguous and sparse positions are flagged. An unresolved copy stays off the map. A moving target cannot independently verify its own positioning. Handouts that replace player names cannot include named follow links.

Run `node tools/check-plan-anchors.ts <export.json> <port>` against the local replay. Across 65 playable Hyjal pulls, 491,261 observed centers matched export XY for 1,234 player and 72 boss tracks. There were 156 unavailable samples and 45,311 reverse probes. The Malady check compared bearer identities at 220 change times across four Kathris attempts. At 2:34.001 on pull 33, 19 bearers matched and 18 had usable locations. The check does not validate intervening motion or prove exact terrain height.

## The marker palette

The drawing strip owns what to put in the world. The timeline owns when it appears. Keep **where** independent too. A debuff can activate a fixed Star destination and a ring following its bearer at the same time.

| Tool | First gesture | Extra detail |
| --- | --- | --- |
| Raid marks | Pick Star, Circle, Diamond, Triangle, Moon, Square, Cross or Skull and click a unit or the floor. | Pin the palette to place a sequence. Reassign a unique unit mark with one undoable move. |
| World beacons | Drop a named rally point on the ground. | Move the beacon once to update attached arrows, labels and assignments. |
| Ability stamps | Pick a boss ability by icon or drag it from a cast bar. | Drop onto the arena for a stamp. Drop onto a layer's timing label to propose a link. Placing an icon never silently changes timing. |
| Raid instructions | Choose Stack, Spread, Soak, Face away, Interrupt or Dispel. | Pair a short verb and symbol with a destination, group or target. Keep the text editable. |
| Formation tools | Drag a line, fan or circle and choose the number of slots. | Show spacing in yards. Rotate the formation together or move a single exception. |
| Assignments | Drag Group 2, a tank slot or the current debuff bearer onto a destination. | Filter to My job or one group. Keep shared context like the boss and raid beacons visible. |

**Visual direction.** Make the drawings look like bright, illustrated stickers on the raid. Use a dark outline with a fine light rim, chunky arrowheads and short high-contrast labels. A stack point has inward chevrons. Spread uses outward arrows. A keep-out area uses diagonal hatching. Reserve translucent fills for the interior so a real ground effect is still readable. Keep familiar marker colors and distinguish actions by shape too.

Give an ability stamp a cutout border and a small plan tab so nobody mistakes it for a live debuff. Let the badge face the camera while the footprint stays on the terrain. Use a quick pop on placement and a single traveling accent on a route when demonstrated. No continuous flashing. On seek, show the final state immediately. Use the same silhouettes in 2D and 3D.

## Review against a later pull

### Check a whole formation

1. Open a layer’s **••• → Position checks** with at least two assigned destinations. Choose a start, end or successful release and a distance in yards. Apply once to update the layer. Undo restores every individual setting. Drawn rings and arrows stay as drawn. A single assignment can follow its ring or use an independent tolerance. Existing version 3 plans without an explicit tolerance continue to use their rings.
2. Open **Review → Show plan → Assignments** and choose the layer’s **All assignments** option. **Roster** edits one player per slot. **Suggest** previews unique class and role matches. Amber edges indicate someone covering multiple slots. Choose an individual assignment to assign a group. Confirmed choices apply to that slot across the plan on this pull. Estimates of where a player stood never decide who should have been assigned.
3. The sheet opens at the occurrence closest to the playhead. Changing occurrence leaves the clock still. Click a check time to compare all positions at that moment or click a player to inspect one. Solid mint and coral lines indicate observed positions inside and outside tolerance. Dashes and ≈ indicate a reconstructed position. Hover a row for its coordinates, observation times and the origin of a copied destination. The recorded counts exclude estimates, dead players and missing evidence.
4. Save a version to keep its roster and checks with this recording. The working copy remains editable. The standalone plan retains the checks without the pull’s slot mappings.

### Evidence from Hyjal

On [Council pull 54](http://127.0.0.1:18146/?fight=54&ms=51067), a 20-player layer copied at 00:51.067 was checked against Mave’s Tranquility channel ends. At 01:13.775 the sheet showed one recorded position outside the five-yard tolerance, 17 estimates and two gaps. With the same layer linked to cast windup and checked at release, the 01:36.114 interrupt produced **No release**. The next cast released at 01:58.068 with 16 players dead and four position gaps. The original export confirms the windups, releases and interrupts. Inferred positions between observations cannot establish exact movement.

`node tools/check-plan-evidence.ts <report.json> <port>` also constructs independent formation targets from simultaneous release coordinates in the original Wild King records. It shifts alternate targets by six yards for a five-yard check. The local run covered 1,607 positions at 787 distinct pull times over six pulls. This verifies grouping, slot matching and horizontal inside/outside results on those samples.

### Matching a later pull

Pick a plan revision, match the encounter and arena, and confirm any changed assignments. Save strategy slots such as Tank 1, Group 2 or the debuff bearer independently of report actor IDs. Offer roster suggestions and ask only about ambiguous or missing assignments. Keep each pull's mappings with its review. Never silently project onto an incompatible room.

**Example.** Place Star on the floor, assign Group 2 and add a five-yard ring. Set the layer to appear during a cast. On another attempt the cast begins eight seconds later and is interrupted early. The entire instruction follows the shorter cast. If the check was “within five yards at successful release”, show **No release** for this attempt.

Start with the plan over the actual players. Hold Compare to hide the plan. Offer optional distance or timing checks only for explicit, measurable assignments. A freehand arrow has no pass condition. Show the observation, inferred position or missing coverage behind each result. A role swap or undocumented dispel warrants review, never a guessed failure.

**Trust and performance.** Resolve matches when a pull, rule or assignment changes. Index by actor instance, ability, source and time. Query the same intervals on playback, rewind and seek. Label a threshold between samples as bounded by those samples. Separate an unreached phase on a wipe from missing evidence. Never span a data gap or carry an instruction into another pull. Keep match explanations in the timing popover, away from the default timeline.

## Checks for the design

- Combine Bosses, Trash and Deaths, isolate one row and restore the stack. Time, zoom, range and linked instructions stay put.
- Create a plan with no log, attach two different pulls, then detach both. The strategy and teaching order survive unchanged.
- Rewind through a refresh, an interrupted cast and two targets losing the same debuff at different times. Each illustration follows the correct occurrence.
- Present over bright fire, dark terrain and dense raid effects in both projections. Identify the plan marks, actual effects and assigned destination without relying on color alone.
