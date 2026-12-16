# Pull Fiction · Forever raid replay

## Product goal

Open a supported WoW Forever combat log, select a fight, and see the recorded
raid play back in its own world. Given another raid using supported formats
and resolvable IDs, the same code should load it without editing a raid list,
placing actors by hand, or writing new boss logic. When information is missing,
the editor should explain what is missing and still show the supported combat.

This replaces the multi-version roadmap. The active
product targets the Forever client and logged raid combat. Retire Era and SoD
from the active workflow. Keep existing project files intact. Exclude synthetic
travel, wisp gap smoothing, guessed patrols, and new log-free planning features.
Keep real summons, including Wild Spirit, when supported by the evidence.
Logged boss pulls, wipes and trash fights all count. Idle time between fights
can be skipped while preserving the original report clock.

## Current milestone · Spells and continuous raid playback

Use the full Hyjal export as the first end-to-end raid. Preserve the order
and report times of every kill, wipe and trash fight. Give the user a way to
choose a chapter and continue through the rest of the raid. Skip empty report
fragments and time between fights without inventing combat or travel. Verify
manual jumps, automatic transitions and repeated seeks across different rooms
and outdoor terrain. Report any segment that lacks scene or log coverage.

For each spell, trace the client visual and its conditions from the recorded
event to the appropriate caster, target, projectile, attachment or ground
location. Verify preparation, release, travel, impact, channel, aura refresh,
removal and interruption where applicable. Check meshes, particles, ribbons,
textures and blending against the client. Keep an audit by spell and phase
that separates intentionally absent effects, missing data, unsupported
behavior and actual rendered coverage. A cast animation alone cannot confirm
that the target effect or missile was drawn.

## Visual target

Match the installed Forever client at raid scale and up close. The intentional
exception is **fullbright lighting** for readability. Use the classic model
and texture variants where the client supplies them. A character should wear
the recorded equipment on an animated body, with the correct silhouette,
face, hair, proportions, attachment positions and weapon state wherever
evidence permits. Preserve texture and vertex colors, masked surfaces,
animated opacity, reflections, additive glow, ribbons, particles, projectile
paths and spell timing. Dynamic world illumination and the day-night cycle
are outside the acceptance criteria. Keep fullbright fixed when measuring FPS.

When race evidence is missing, use a playable race for the recorded faction
and class from this build. Keep the recorded equipment and label the choice
as a display estimate. Use a stronger observation whenever one is available.
Flat barrier effects should remain readable from the camera, including the
overhead view. Preserve ground decals and the volume of 3D spells.

Compare against footage at corresponding times. Separately report differences
due to fullbright, differences due to missing observations, and renderer
defects. An inferred body, the default face, a position marker, a cast label
or a mesh without its emitters cannot establish a full visual match.

## First delivery

Reopen [Vexillum's Hyjal run](https://forever.warcraftlogs.com/reports/GxCpwQB94D8jnatZ)
on the matching Forever build, select pull 72, and play and scrub the Wild King.
Use the [timed record](FOREVER-ENCOUNTERS.md#the-wild-king) and the
[two recording references](HYJAL-REPLAY-AUDIT.md). Keep a private local
fixture containing the input revision, coverage, client build, renderer
revision, timestamps and camera. Store only non-sensitive checks in the repo.

1. Keep the existing editor available as a reference. Use the independent
   [Forever project](../forever/README.md) to exercise the actual client
   reader, recorded event stream, scene preparation, animation and GPU.
   Preserve ordinary gameplay in the capture path and isolate asset tests.
2. Compare the arena empty, then with Valdrus, then with the raid. Inspect
   root placement, materials, fullbright colors, silhouette, gear and effects
   separately so a failure can be traced to a specific asset or decision.
3. Check all five form applications across four forms, the four documented
   removals, and the final form without inventing a removal. Sample just
   before and after each boundary. Check actor identity, health, position,
   facing, size, casts, form and active effects. Inspect Silken Tomb and
   Wild Spirit separately from the boss. Verify invisible helpers produce
   neither a body nor a missing-model marker.
4. Compare uninterrupted playback with direct seek, rewind, reopening the
   project and loading the same pull from the complete run. The same report
   time and loaded input must produce the same combat and presentation state.
   Record missing samples, unknowns, estimates and unsupported visuals.
5. Use repeatable frozen captures for regression detection. Compare to the
   game at matched viewpoints where available. With a different camera, cite
   specific visible evidence and leave obscured details unverified. A stable
   screenshot or an NPC resolving to a display ID cannot establish fidelity.

## Player movement in the first delivery

Build a small movement solver shared by playback and seeking. Prepare each
player's movement segments from the original timestamps and query them at any
report time. Keep every observed position and facing intact. Facing and travel
direction are separate so a player can strafe while facing the boss.

Use the local Benilla implementation as a reference for ordinary controls,
normalized diagonal motion, strafing, turning, backpedaling and animation.
Test plausible key holds, releases, turns and rests between observations.
Keep spell displacement separate. Mark unobserved inputs as estimates. The
same movement plan drives position, foot cadence and upper-body aim. An
interrupted transition resumes from the pose reached at the interruption.

Between compatible samples, use the simplest path and timing consistent with
verified Forever rules, nearby observations, combat events and walkable
geometry. Account for stops, turns, backward movement, speed changes, roots,
stuns and casting restrictions when supported. Distinguish ordinary movement
from evidenced jumps, charges, knockbacks and teleports. Never invent a route
to reconcile impossible observations. Retain the endpoints and flag the gap.
Supply position, facing, velocity, movement mode and uncertainty to the shared
frame state so animation, 3D and map playback agree.

Test exact agreement at observed times and identical poses after seeking.
Hide intermediate samples before preparing tracks, reconstruct them using
only the remaining evidence and compare to straight-line interpolation on
the same intervals. Report median and 95th percentile position error in yards,
facing error in degrees, wrong floors, collision violations and the share of
samples reconstructed. Break results down by gap length and movement type.
Report skipped intervals separately and repeat on pulls held out of development.

## Rules for uncertainty

- **Combat.** Use explicit observations first. Interpolate only between
  nearby compatible positions within one loaded combat interval and one life.
  Never bridge a death, teleport, floor discontinuity, missing page or pull
  boundary. Distinguish buffering from absent evidence. A logged cast can
  remain in the analysis when the caster has no reliable world position.
- **Height.** Intersect the actual walkable surfaces at the logged coordinates.
  Check adjacent samples, connected surfaces and nearby observed actors where
  several floors overlap. Mark a derived floor as inferred. Use existing
  Hyjal floor anchors as regression cases while replacing their runtime use.
- **Appearance.** Prefer build-matched client records and server data cached
  by the client. A model file alone cannot prove which NPC wore it. Record
  corroborated external links separately, validate the full dependency chain,
  and distinguish a template's valid skins from the skin of one spawn. Apply
  model, display and instance scale once. Keep user overrides separate.
- **Visual gaps.** Distinguish intentionally invisible effects, missing data,
  unsupported formats and conflicting evidence. Preserve reported events.
  Keep any necessary approximation isolated, sourced and automatically
  superseded when authoritative data arrives. Never count it as verified.

## Rollout and acceptance

1. After pull 72, test Council of Thorns for simultaneous identities and
   shared health, Gharalis for size and floor selection, and Nythus for glow
   and materials. Verify every available Hyjal kill, wipe and trash segment.
2. Freeze the implementation and run The Barrow Deeps and Onyxia's Lair
   as transfer tests. Include a terrain map and a building-only map. Disable
   raid-specific calibration in the test. Resolve the map from the report
   and client records, allowing an explicit mapping when the IDs differ.
   An ambiguous identity should be reported. Never silently select another map.
3. Withhold a pull or future raid from development. Produce a dependency and
   coverage report on first import. Fix unsupported format rules at their
   source and rerun earlier captures. Track required per-raid exceptions.
4. Publish separate results per encounter for logged event agreement,
   position coverage during combat, visible actors and unresolved skins,
   unsupported resources and effects, seek determinism, visual comparison
   and frame times. Include exclusions and unobserved segments. Track the
   60 FPS target throughout, using full-quality release playback at 1× with
   live blur and effects. Report cold load separately from steady playback.

The long-term acceptance test is a new raid that requires no encounter code
when its assets, relationships and combat observations are available.
Server-only choices and absent log samples remain explicit limits.
