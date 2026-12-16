# A path to 120 FPS in the replay editor

15 December 2026 · [Pass data](renderer-120.csv) · [Profiler and benchmark instructions](renderer-measurements.md)

**The live renderer remains below 120 FPS.** The 110–129 FPS experiment used prepared commands. The live results below include camera movement, combat and scene preparation.

## Live implementation and validation

The live editor now uses three changes. See [the four-fight comparison](renderer-live.csv). The command playback experiments below remain separate from this implementation.

- The renderer builds a conservative 48 × 28 visibility grid from opaque building triangles around the current camera after fades. A tile touching an exposed edge remains open. Depth is the farthest accepted vertex of the covering material group plus a guard. It can reject terrain, building groups and prop clusters before submission. It tests the actual particle and streak bounds before uploading, after simulation. With sparse coverage it backs off and draws normally. `roomCover=0` disables the new grid.
- On devices reporting six or more logical CPUs the next combat timestamp is divided between two workers. Attached effects travel with the actor. World effects use a stable seed. Each worker keeps its own histories, asset copies and reusable transfer buffers. The renderer waits for both packets before presenting the exact pose. This costs extra memory and a slow lane can still stall playback. `lanes=1` uses one worker. `lanes=3` is available for profiling.
- Large scenery batches keep transforms in GPU textures. Their visibility lists use four bytes per placement instead of 64. Vegetation rebases when the camera travels more than 128 yards. Actor draws share a command texture across batches. Particle and ribbon records use 16 floats instead of 24. Changing poses and particles still require uploads. The prototype combined blend shader was discarded after a pixel comparison found a regression.

### Reproducing the live check

From `forever`, use the same local Hyjal pack and server as the profiler. Keep Chrome and GPU settings fixed. Each chapter starts at 40% of its duration, then repeats the same five-second camera orbit. Trace and readback passes have different costs. Use the latter only to check images.

```powershell
node tools/benchmark.mjs "http://127.0.0.1:18168/?buildLocal&trace=1&orbit=1&repeat=1" 61,52,5,72 5 3008x1304 > orbit.jsonl
node tools/benchmark-report.mjs orbit.jsonl 120
node tools/benchmark.mjs "http://127.0.0.1:18168/?buildLocal&gpu=1&checkFrames=1&orbit=1" 61,52,5,72 3 3008x1304
```

`checkFrames=1` validates the worker packet against local evaluation and samples the framebuffer. `checkFrames=room` turns room filtering off in the control draws. `checkGPU=1` compares the fast scene pass against ordinary draws on the same poses. These checks cover sampled times and angles. No claim of pixel identity or complete raid coverage follows from them.

### Measured results on the RTX 3070

| Five-second repeat | Simulation ms before → after | FPS before → after | P99 ms before → after |
| --- | ---: | ---: | ---: |
| Ancient of Decay | 6.79 → 4.47 | 53.4 → 53.1 | 56.7 → 43.7 |
| Tracker Stillwind | 7.71 → 5.21 | 46.4 → 44.9 | 44.3 → 45.3 |
| Council of Thorns | 12.08 → 7.38 | 38.0 → 39.6 | 53.4 → 36.2 |
| The Wild King | 6.70 → 4.82 | 87.2 → 83.7 | 16.1 → 16.6 |

These are separate runs and include normal machine-load variation. All four simulation means fell below 8.33 ms, yet none of the overall frame intervals met the target at P99. First-visit P99 worsened on all four, most visibly on Ancient of Decay (109.2 → 188.4 ms). The CSV records all first and repeat passes. Further profiling should separate shader setup, worker startup, transfer costs and scene submission.

On Council the reported triangle count fell from 1.179 M to 538 k and submission averaged 9.1 ms instead of 11.2 ms. Actor and world preparation still averaged 6.5 and 7.8 ms respectively on the render thread. GPU time averaged 15.1 ms and overlaps CPU work. More simulation workers cannot resolve that bottleneck.

The final worker check sampled four frames per fight at 2992 × 1209. Peak changed pixel counts were 3, 6, 11 and 14 in table order. Re-rendering the controls also showed drift (20, 86, 106 and 5). Those counts provide a limited regression check. The last fight exceeded its control drift.

## Original isolation experiments

## What limits live playback

Council of Thorns, Hyjal pull 61, starting at 94.129 s. Windows, RTX 3070, Chrome headless, ANGLE D3D11, 2992 × 1209 drawing buffer, uncapped. The first experiment used four-second orbits with the HUD and timing queries active. Compare passes within a run. Changes in camera path, capture settings and load make comparisons across runs approximate.

| Diagnostic in `lab120a` | FPS | What still ran |
| --- | ---: | --- |
| Full orbit | 36.1–39.5 | All stages |
| Quarter pixel count | 38.1 | Same scene at half width and height |
| Skip direct draws | 55.4–58.0 | Scene traversal and preparation |
| Skip scene submission | 73.5–73.8 | World and actor preparation, combat simulation |
| World alone | 84.3–87.2 | Scenery |
| Combat alone | 61.6–61.9 | Actors and effects |

Even skipping scene submission left about 13.6 ms per frame. In full passes, the combat worker separately averaged 11.3–12.6 ms and the GPU averaged 16.4–17.1 ms. These times overlap. Adding workers alone cannot fix the issue. Both the preparation cost and the rendering cost must fall.

## How much work could we eliminate?

In a demanding fixed view, the renderer issued 1,586 draws for about 1.27 million triangles. Testing visibility against **completed opaque depth** found visible samples for 30 of 503 structure draws, 3 of 238 opaque props, zero of 255 terrain draws and zero of 12 grass draws. Terrain passed many earlier depth tests because the surfaces covering it were drawn later. The result is specific to this view.

With precomputed visibility, transparent draw tests and an experimental combined particle blend shader, the fixed view needed 383 draws and about 123,000 triangles. Replaying those commands with repeated uploads reached 82.6 FPS. Reusing the data on the GPU reached 119.1 and 123.5 FPS. Computing the visibility answers was excluded. Per-object queries followed by a blocking readback would defeat the purpose in the editor.

## Moving camera and actors

The test sampled distinct poses every 8.33 ms and rotated the camera half a degree per pose. It captured commands at full resolution, then looped short sequences. The 40-frame sequence covers a third of a second of unique movement. It took five seconds to measure each pass with Stats hidden. A separate 32-frame test used four-second passes to label uploads by source.

| Prepared commands | 40 frames, FPS | 32 frames, FPS |
| --- | ---: | ---: |
| Repeat all uploads | 86.5, 88.1 | 83.1, 84.8 |
| Skip only unused vertex and index buffer updates | — | 92.2, 99.6 |
| Keep float textures on GPU | 112.4 | — |
| Combine both changes | 110.0, 111.3, 128.9 | 109.5, 115.2, 117.5 |

In the 32-frame clip, 110,176,740 of 117,299,420 bytes of buffer updates targeted buffers absent from every retained draw's vertex array. The breakdown was **73,387,648 bytes of prop placements** and **36,789,092 bytes of particle sprites**. Float textures are separate and averaged about 1.94 MB per frame. The unused share applies to these filtered commands only. It is not a measurement of waste across a whole live raid.

The timed loops exclude combat simulation, scene construction, visibility queries, command capture and initial uploads. The HUD ran independently. The experiment used the actor and effect batching paths with its own visibility filter. It cannot respond to arbitrary camera input. In the 40-frame clip, eight sampled poses differed from the unfiltered experimental shader reference by 9–66 pixels with RGB error above three levels in the combined path. This is not a parity check against production. Investigate these differences before enabling any new rendering path.

## Original design and remaining work

1. **Cull before packing.** In `src/doodads.ts` and `src/visibility.ts`, test spatial cells against opaque room walls and floors before rebuilding placement lists or sampling emitters. Reuse static instance transforms by ID. Start with conservative occluders and a current-camera depth test. Keep anything uncertain, including crossing particles, animated bounds, openings and fading blockers. Never use stale visibility after a seek or camera change.
2. **Prepare the replay ahead.** Split camera-independent animation and spell evaluation into bounded time chunks on workers. Keep pose data and particle records in reusable GPU buffers. Resolve camera-facing geometry, sorting, fades and selection at draw time. Retain the current and adjacent chunks and invalidate on seek. Baking a whole raid at 1.94 MB per frame would require roughly 233 MB per second for textures alone.
3. **Batch the remaining draws.** Preserve transparent order and verify blending against the current renderer. Measure live command submission before considering a different graphics backend. Keep the Three.js camera, editor, HUD and asset pipeline.
4. **Gate the rewrite on live results.** Compare identical camera paths, frame intervals, simulation backlog, bytes uploaded, memory and readbacks. Include moving through doors, rapid reversals, teleports, manual seeks and a wide view outdoors. Require no missing effects or visible popping. A stable 120 FPS requires P99 at or below 8.33 ms as well as mean throughput. Repeat across all pulls with the normal UI, lighting and resolution, then confirm pacing in the foreground.

### Repeating the live control

Run from `forever` against the local Hyjal server. Use `trace=1` instead of `pace=1` in a separate run for attribution.

```powershell
node tools/benchmark.mjs "http://127.0.0.1:18168/?buildLocal&ms=94129&orbit=1&pace=1&repeat=1" 61 6 3008x1304 > council-live.jsonl
node tools/benchmark-report.mjs council-live.jsonl 120
```

The CSV includes diagnostic passes. `lab120a` isolates stages. `raw120a` replays captured commands. `occ120a` checks depth as each draw executes, `oracle120a` checks final opaque depth and `ext120a` adds transparent tests and batching. `back` means the reversed camera. `state` omits drawing. `moving120a–d` loop 20, 20, 40 and 32 poses respectively. `direct` repeats uploads, `resident` caches float textures, `liveBuffers` skips unused buffer updates and `culled` does both in the moving tests. Blank fields are unmeasured. The normal benchmark command runs live playback only.
