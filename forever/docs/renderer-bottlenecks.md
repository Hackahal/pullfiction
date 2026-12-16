# Which work limits live raid playback?

15 December 2026 · [Individual passes](renderer-bottlenecks.csv) · [Earlier live and command replay results](renderer-120.md)

## Two different workloads

I alternated full replay with two diagnostic builds in the same warmed editor. The camera, playback clock, HUD and worker pipeline kept running. One switch skipped combat spell visuals in both simulation and rendering. The other stopped updating and drawing instanced props and ground clutter together, including their emitters. Both intentionally produce an incomplete picture. The differences measure headroom, including interactions between stages. They cannot be added or promised as speedups.

| Hyjal chapter | Full FPS | Without spells | Without props and clutter | Spell gap | Scenery gap |
| --- | ---: | ---: | ---: | ---: | ---: |
| 5 · Ancient of Decay | 53.7 | 72.1 | 85.3 | 4.7 ms | 6.9 ms |
| 61 · Council of Thorns | 41.7 | 64.5 | 49.3 | 8.5 ms | 3.7 ms |
| 72 · The Wild King | 77.2 | 128.6 | 86.3 | 5.2 ms | 1.4 ms |

Run `skip15b` used three full passes with each diagnostic run twice, in reversed order around the middle control. FPS and frame time are medians across passes, using 1000 / FPS per pass. The first warmup is excluded throughout. The three-second clips start 40% into each pull. This is a sample of three scenes. A kill-wide or raid-wide average would require a longer sweep.

On Council, removing spells took the median CPU submit time from 9.0 to 4.0 ms and GPU time from 14.7 to 6.7 ms. Only a small fraction of triangles went away. Render-worker actor preparation fell from 5.7 to 3.8 ms. Simulation ran in parallel and the normal mean handoff wait was under 0.3 ms. CPU and GPU timings overlap. Improving a parallel stage in isolation can leave playback speed nearly unchanged.

Even without spells, Council's median P99 was 24.9 ms per frame. Stable 60 needs 16.67 ms and 120 needs 8.33 ms. The full Council scene would need to save about 15.6 ms per frame on average to reach 120.

## Where to start on Council

Run `split15` repeated the orbit with narrower changes. These categories overlap because a spell on a character can contain meshes, particles and ribbons together.

| Four-second test | FPS across passes | Median frame time saved |
| --- | ---: | ---: |
| Full playback | 40.8, 43.3, 43.3 | — |
| Skip effects attached to actors | 58.4, 64.5 | 6.8 ms |
| Skip spell particle clouds and ribbons | 55.3, 57.6 | 5.4 ms |
| Skip spell mesh animation and rendering | 47.8, 48.0 | 2.2 ms |

The first engineering target is the path from an actor socket to a particle draw. In `src/effects.ts`, `show` looks up active attachments, resolves their transforms and calls `draw`. The renderer consumes worker streams, maintains scene objects and presents them to Three.js. `src/game-graphics.ts` visits the combat scene. `src/gpu-effects.ts` sorts and packs supported effects for submission. A separate render-worker CPU profile sampled about 42% under submission, 25% in world updates and 21% in actor display. The submission figure includes traversal and WebGL calls. It does not isolate GPU execution.

Test a direct path from worker particle records into ordered draw batches. Start with attached sprites whose socket transforms are independent of the final camera. Keep camera-facing bones, bounds, transparency sorting, texture animation, selection and plan previews correct. Instrument bytes copied per frame, emitters processed twice, and draw calls by blend mode. For Ancient of Decay, separately profile prop visibility lists, ambient emitters and vegetation updates during camera movement.

## What a prototype actually gained

Two experiments kept all effect categories enabled. Both changed only temporary benchmark bundles.

- `jointsA` tested updating camera-dependent bones and their descendants on eligible poses, plus binding only the texture slots in use. The median rose from 41.5 to 44.7 FPS together. Median P99 worsened from 36.8 to 42.2 ms.
- `multiA` added batching for scrolling three-texture effects. The modified shader was present in the control too. Median FPS rose from 38.7 to 42.5 with all three changes. Median P99 went from 38.7 to 38.5 ms. Batching alone gave 41.0 and 42.0 FPS. These short tests show no dependable improvement to slow frames.

A separate check compared the second prototype against standard local rendering on four frames per fight. Maximum changed pixels after excluding unstable controls were 4, 38 and 5 for chapters 5, 61 and 72. Maximum control drift was 17, 96 and 4 respectively. The threshold was a difference over three levels in any RGB channel. The check sampled twelve frames and still found differences. Neither prototype was enabled in the editor.

## How to interpret the pass data

Windows, NVIDIA RTX 3070, Chrome headless, ANGLE D3D11, uncapped, 2992 × 1209 framebuffer. Each timed pass restarted the same full orbit and replay clock. Different frame rates sample slightly different poses. Compare within each run. Each row represents one pass. Draw counts are final-frame snapshots. Blank fields mean the corresponding instrumentation was off.

- `causalA` and `general15` isolated scene submission, HUD work and preparation. `noActors` hides the entire combat scene. `noWorld` hides the world stage. `noHUD` skips HUD updates and hides its root. `freezeActors` and `freezeWorld` retain stale geometry or visibility while workers and camera continue. `drawOnly` freezes both. None of these are viable replay modes.
- `causalB` and `general15` hid used spell groups after preparation (`noSpells`), leaving separately rendered beams. Other tests hid skinned surfaces, suppressed sprite streams, bypassed ambient particle sampling or reused stale camera-dependent poses. `causalC` bypassed selected direct draws or packed batches later in the pipeline.
- `skip15b` and `split15` removed preparation too. The worker and renderer received the same variant so the ordered pose and effect streams stayed aligned. All diagnostic switches were confined to temporary builds.

For a real change, run the [live benchmark and image checks](renderer-120.md#reproducing-the-live-check) against the original build and candidate in alternating order. Test moving and stationary cameras, then repeat across longer sections and the full raid. Compare first-visit and warm P99 separately. The acceptance criteria are faster complete replay, stable slow frames and verified visual fidelity.
