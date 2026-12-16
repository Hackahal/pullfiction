# Forever replay measurements

## Interactive frame profiler

Start a threaded raid in the foreground with `?fight=61&ms=94129&profile=1&orbit=1`. The profiler plays for eight seconds and opens a local report. Set `bench=6` for six seconds, add `repeat=1` for a second pass, or omit `orbit=1` and move the camera manually. Use a URL without `profile` and `bench` for normal playback. The profiler is disabled by default.

From `forever`, generate a standalone report that opens on the slowest recording. Chrome uses a separate temporary profile. The first command measures the live server and the second reopens previously exported data without loading a raid. For imported reports keep the original `run` parameter in the URL or set `REPLAY_URL` when rebuilding an export.

```powershell
node tools/profile.mjs "http://127.0.0.1:18168/?orbit=1" raid-frames.html 5,52,61,62,72 6 3008x1304
node tools/profile.mjs replay-frames-61.json review.html
```

- Sort by average time to find repeated costs. Sort by P99 or peak to investigate stalls. Click any stage or material group to select its peak. Drag across the chart to restrict the analysis, then use the arrow keys to step through adjacent frames. Selecting 60 or 120 FPS recalculates the late-frame subset. Open moment links to replay time with the default camera.
- The chart covers actual intervals between renderer callback entries. The benchmark's separate cadence summary uses animation-frame timestamps, so the two can differ. The final callback has no subsequent interval and is excluded. The gap after the draw includes notifications and scheduling. A long gap alone cannot identify the cause.
- Render time excludes waiting for the combat packet. The simulation and HUD timings use their own clocks aligned by time origin, and can overlap the render thread. A HUD notification can be skipped entirely. A snapshot handler measures JS, excluding subsequent layout and compositing. Export trace produces a Chrome trace of the selected range. The GPU elapsed query has no common start timestamp so its duration is attached to the render event.
- Material times measure CPU wall time in Three's `renderBufferDirect` after batching, already included in the chart. They include driver waits and have limited precision. They do not measure each material's GPU cost. GPU queries cover the scene and the remaining post-processing where supported. Pending or disjoint results stay blank. Use `pace=1` in a separate run to assess changes without instrumentation.
- In ten six-second camera sweeps on five Hyjal pulls the profiler attributed all draw calls across 3,036 intervals, with GPU timing for 3,028. Scene submission led render costs in all ten passes. Council 61's repeat averaged 8.16 ms in submission, with 281 particle and ribbon calls taking 2.06 ms inside Three per frame. Tracker 52's repeat averaged 297 scenery calls at 2.27 ms. These are measurements from one machine and camera path.

## Repeatable raid sweep

Use the editor's local replay server with the real assets and HUD. These commands start a separate, temporary Chrome profile. The window size includes the browser frame. Check the actual viewport and GPU in the JSON lines. On this Windows machine, a 3008 × 1304 window produced a 2992 × 1209 WebGL drawing buffer on the RTX 3070.

```powershell
node tools/benchmark.mjs "http://127.0.0.1:18163/?buildLocal&trace=1&repeat=1" all 3 3008x1304 > raid.jsonl
node tools/benchmark-report.mjs raid.jsonl 60 > frames.csv
```

- `buildLocal` compiles the current checkout's editor and combat worker bundles, useful when the development process predates a change to the bundler. Omit it to test the server's own bundle. After changing build plugins, restart the development server before relying on its browser results. In-memory imports expire when it stops.
- Use `pace=1` in place of `trace=1` for a frame pacing check. This leaves Stats hidden, avoids per-frame timing queries and reports the count of intervals longer than 1000/60 ms. Blank stage timings mean profiling was off. The sweep records the expected number of chapters and passes so truncated runs fail the report check.
- Add `interactive` to the URL to print a temporary local benchmark link instead of starting Chrome. Open it in the foreground to test the host browser and its normal frame pacing. It closes the temporary server on completion.
- Replace `all` with `kills` or comma-separated chapter IDs to isolate slow fights. Pass `run` in the URL to measure an imported run. Add `ms=55000` to choose a specific time or `orbit=1` for camera movement.
- By default the test starts 40% into each playable chapter, moving earlier if necessary to fit the sample. It uses the real seek control, the normal next-pull prefetch, lighting, AO, animated portraits and HUD. It tests short playback windows, excluding the time spent loading and seeking. It cannot certify unmeasured moments or a particular display's presentation cadence.
- First and repeat are consecutive passes at 1× in the same editor. The first is a first visit in this session. Later chapters can share warmed resources. The repeat rewinds to the exact start of the sample. Very short chapters can have too few frames for useful percentiles.
- FPS comes from advancing animation-frame timestamps. P99 is a frame interval, lower is better. CPU phase averages are per draw, including redraws. GPU time is asynchronous and overlaps CPU work. Adding those two times double counts overlapping work.
- With a numeric target the reporting command returns a failure code if **any** pass misses either the FPS target or its P99 frame budget. Omit the target for report-only mode. With metrics rounded to tenths, 16.7 ms is conservatively flagged against the 16.667 ms budget. Verify the expected number of chapters and the benchmark process exit status before accepting a run.

## December 15 independent renderer

On a HUD-enabled raid, the page owns input, portraits and the DOM. A worker owns the replay clock, the Three scene and the transferred canvas. A nested worker prepares the next combat pose and spell streams. The render loop queues its next animation frame before submitting WebGL work. It may wait for a combat packet but never waits for a HUD acknowledgment. The HUD has at most one outstanding notification. When the page catches up it receives the latest sample. Seek and chapter identifiers reject old messages. The page still handles loading and switching pulls, so the independence guarantee is within a loaded encounter.

The worker enables GPU batching and visibility by default on drivers with `WEBGL_multi_draw`. Use `gpu=0` to disable them. Use `threaded=0` to put Three on the page. Specify the same `gpu` value for both variants to isolate scheduling. Reference captures, standalone planning, readback checks, the anonymous viewer and browsers without the worker path keep the original rendering loop.

```powershell
$base = "http://127.0.0.1:18168/"
node tools/benchmark.mjs "$($base)?pace=1&stallUI=550" 5,61,62 3 3008x1304
node tools/benchmark.mjs "$($base)?pace=1&repeat=1" 5,52,61,62,72 5 3008x1304
node tools/benchmark.mjs "$($base)?trace=1&repeat=1&orbit=1" 5,61 5 3008x1304
```

The first command deliberately blocks the main thread once per chapter. The test fails if the renderer submits no frames during that interval. Cross-thread timestamps use each context’s time origin. Counts include only submissions inside the stall. They cannot establish how many frames the compositor displayed. The three pulls submitted 50, 26 and 43 frames during the respective 550 ms stalls.

[Fixed-camera samples](renderer-worker-pace.csv) used Chrome, RTX 3070, 2992 × 1209, AO, blur and the full HUD. First averages ranged from 60.3 to 102.1 FPS and repeats from 63.2 to 99.5. Four of five encounters exceeded 16.67 ms P99 on both passes. Background load varies. Another paired run with GPU batching in both versions measured 53.5 → 54.8 FPS for Tracker, 44.9 → 63.2 for Council 61 and 54.2 → 73.5 for Council 62 on repeat. The inline Council 61 run included a 130.6 ms P99 outlier. These samples do not establish a consistent gain or a 60 FPS floor.

[Full camera turns](renderer-worker-orbit.csv) over five seconds were harder. Ancient of Decay averaged 51.7 FPS on repeat and Council 61 averaged 40.5. Council spent 5.4 ms on actors, 6.1 ms on map preparation and 10.6 ms on draw submission. The 11.82 ms combat job, 15.8 ms GPU execution and 1.0 ms HUD update ran in parallel with other work. Average wait for combat was 0.25 ms. The HUD timing covers the page's snapshot handler, excluding browser layout and paint. Render worker CPU percentiles exclude the parallel HUD.

First-frame WebGL comparisons with GPU batching enabled on both paths found 0, 0, 9, 7 and 0 pixels differing by more than three levels in any RGB channel on chapters 5, 52, 61, 62 and 72 respectively. Those checks cover one shot each. Separate interaction tests exercised selecting and clearing a player, live casts, health bars, 2D and 3D transitions, seeking, raid fit and boss follow.

## December 15 GPU prototype

The earlier comparisons below used the page renderer. Use `?fight=61&ms=94129&threaded=0&gpu=1` for that configuration and `gpu=0` to restore standard rendering. Choose individual flags for isolation.

- `gpuActors` stores character and equipment geometry in resident banks. The shader indexes a draw table with `gl_DrawID` and uses the existing bone palette. This stage requires `WEBGL_multi_draw`. Unsupported surfaces retain their standard path. Three r187 supplies the WebGL submission internals used here. Recheck them when upgrading Three.
- `gpuEffects` batches adjacent transparent sprites and ribbon strips into a GPU command texture after sorting. Blend changes, intervening surfaces and sampler limits split batches. The worker now transmits ribbon tint and opacity on both rendering paths.
- `gpuVisibility` tests opaque terrain and buildings against a stable camera's static depth buffer. Pending results always draw. Changes in view, viewport, geometry ranges, transforms or render target invalidate results. The camera must settle again before any draws can be omitted.

### Five-second playback windows

Chrome on an RTX 3070 at 2992 × 1209 with the full HUD, lighting and AO. The following measurements use `pace=1` with Stats hidden. The CSV files contain individual passes, including late-frame counts. Loading, switching encounters and seeking are outside the measured windows.

| Encounter | First FPS, standard → GPU | Repeat FPS, standard → GPU | Repeat P99 ms, standard → GPU |
| --- | ---: | ---: | ---: |
| Tracker Stillwind kill 52 | 54.9 → 57.8 | 56.6 → 61.0 | 37.1 → 36.2 |
| Council wipe 61 | 54.3 → 59.9 | 56.2 → 60.3 | 45.7 → 40.9 |
| Council kill 62 | 62.4 → 69.5 | 64.7 → 70.1 | 34.8 → 30.8 |

All six GPU passes missed the 16.67 ms P99 target. Tracker's first P99 increased from 39.7 to 40.6 ms. These are short, separate sessions subject to background load. At this stage the prototype was opt-in.

In separate four-second traces on 61, the repeat's final frame went from 1,000 draws to 584 with actors and effects, then 445 including visibility. Average submission went from 8.0 to 6.2 ms and the GPU query from 12.8 to 9.6 ms. These overlap other work. The FPS gain is much smaller than the draw-count reduction.

### Diagnostics

In a temporary experiment the first pass captured all 243 combat packets and the next pass replayed the same timestamps without running the worker. Throughput rose from 60.4 to 65 FPS. That includes warmup differences and retaining packets in RAM. It gives little reason to move keyframe evaluation or particle simulation onto the GPU for this scene. The worker still handles both. Another isolated run with `hud=0` reached 90.1 FPS on repeat. Freezing HUD updates reached 79 FPS. Removing backdrop filters alone gave no clear gain. The editor keeps live updates and blur.

`checkGPU` redraws the same scene twice with standard submission after each sampled GPU frame. It counts pixels differing from both standard draws above the reference tolerance and reports drift between the two controls separately. Across four samples each on fights 5, 37, 52, 61, 62 and 72, the maximum was 122 pixels for fixed shots and 145 for moving shots out of 3,617,328. Control maxima were 135 and 143 respectively. Twelve additional `checkFrames=1` comparisons against serial evaluation on 52, 61 and 62 passed worker stream checks with at most 29 differing pixels and 72 control pixels. These samples cannot prove identical visuals. Readback tests distort timings, so run them separately.

```powershell
$base = "http://127.0.0.1:18168/"
node tools/benchmark.mjs "${base}?pace=1&repeat=1" 52,61,62 5 3008x1304 > standard.jsonl
node tools/benchmark.mjs "${base}?pace=1&repeat=1&gpu=1" 52,61,62 5 3008x1304 > prototype.jsonl
node tools/benchmark-report.mjs standard.jsonl 60 > standard.csv
node tools/benchmark-report.mjs prototype.jsonl 60 > prototype.csv
node tools/benchmark.mjs "${base}?gpu=1&checkGPU&trace=1&orbit=1" 5,37,52,61,62,72 2 3008x1304
node tools/benchmark.mjs "${base}?gpu=1&checkFrames=1&trace=1" 52,61,62 2 3008x1304
```

## December 15 combat pipeline

The renderer submits one frame to Three.js while a dedicated worker evaluates the next replay sample. Both use the same timeline, pose, particle and ribbon code. The worker sends full-precision joint matrices and just the populated prefixes of WebGL vertex buffers. It never owns a WebGL context. One outstanding job bounds memory and prevents a backlog. The editor keeps its own evaluator for direct seeks, paused edits and reference captures.

The clock uses consecutive animation-frame timestamps. Playback queues one sample ahead, so the displayed replay clock trails the sampling clock by one submission. UI and scene consume the same sample. The camera uses current input. If it turned, the renderer samples camera-dependent rigs again and checks the actual effect socket before reusing a stream. The next chapter can retain the idle worker and unchanged model bytes. Motion, spell and particle histories are chapter-local.

[The worker playback CSV](hyjal-combat-worker.csv) covers the same 65 chapters and offsets as the December 14 samples. Each window runs for up to three seconds twice, at 2992 × 1209 in hardware Chrome with the HUD, lighting and AO enabled. Eight unplayable chapters remain outside the test. The Stats panel was hidden and no GPU queries ran. Neither sweep holds external machine load constant.

| Pass | Median chapter FPS | Average ≥ 60 FPS | Average ≥ 120 FPS | P99 ≤ 16.67 ms | Boss kills ≥ 60 FPS | Late intervals | Over 50 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| First | 78.7 | 58/65 | 12/65 | 7/65 | 10/13 | 1,791 of 18,485 | 0 |
| Repeat | 81.0 | 60/65 | 12/65 | 13/65 | 11/13 | 1,430 of 18,942 | 3 |

The sweep still fails the stable 60 FPS target. The share of late frames fell on both passes compared with December 14, although fewer chapters met the P99 target. Council wipe 61 averaged 48.6 FPS on the first pass and 48.4 FPS on repeat. Tracker Stillwind and Council of Thorns still missed 60 FPS on both kill samples. The benchmark excludes loading and worker initialization.

### Separate five-second traces

These shorter lists compare the worker with `serial=1` on the same checkout and browser. The independent runs used the same offsets and detailed profiling, which can affect pacing. Each cell below shows the first pass followed by the repeat.

| Encounter | Serial FPS | Worker FPS | Serial actor CPU ms | Worker path actor CPU ms | Serial P99 ms | Worker P99 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 52 Tracker kill | 42.6 / 45.6 | 56.3 / 55.2 | 8.3 / 7.2 | 2.8 / 2.7 | 46.3 / 46.3 | 39.8 / 37.2 |
| 61 Council wipe | 38.6 / 41.0 | 52.9 / 55.2 | 10.1 / 9.2 | 3.6 / 3.4 | 48.5 / 45.9 | 41.7 / 40.9 |
| 62 Council kill | 42.6 / 46.2 | 58.2 / 61.4 | 9.0 / 8.1 | 3.5 / 3.3 | 45.9 / 45.9 | 42.5 / 36.0 |

On the repeat of 61, the worker took 9.87 ms on average, concurrent with rendering. Draw submission took 7.9 ms and the GPU query measured 12.5 ms. An experiment queuing an additional sample lowered reported handoff delay from 4.07 to 0.15 ms but averaged 51.7 FPS with a 44.7 ms P99. The implementation retains the shorter queue. The handoff can overlap browser work and cannot be counted as a recoverable saving on its own.

### Reproducing the comparison

Use the same server, chapter IDs, starting offsets, viewport and duration. Run the tests sequentially. Background GPU and browser workloads affect these measurements.

```powershell
node tools/benchmark.mjs "http://127.0.0.1:18168/?serial=1&trace=1&repeat=1" 52,61,62 5 3008x1304 > serial.jsonl
node tools/benchmark.mjs "http://127.0.0.1:18168/?trace=1&repeat=1" 52,61,62 5 3008x1304 > parallel.jsonl
node tools/benchmark.mjs "http://127.0.0.1:18168/?checkFrames=1" 5,37,52,61,62,72 2 3008x1304 > visual.jsonl
```

`Actors` is the CPU cost still on the renderer thread, including consuming the prepared packet. Worker CPU time runs concurrently. `Worker frames` counts used packets over eligible draws. The repeat's initial rewind may draw locally. In trace mode `Simulation` measures the time spent evaluating the worker job. `Handoff` measures the delay from an animation callback that found its job still outstanding until the prepared packet is consumed. It includes zeroes for packets already available. Initial warmup is excluded.

`checkFrames=1` is for correctness only. It samples up to four moments in a chapter, rendering each moment locally, with the packet, then locally again. It reports maximum changed pixels and local control drift using the existing RGB difference threshold. With a fixed camera it also checks transferred joint and stream values against the local evaluation. Add `orbit=1` to exercise moving views. Readbacks and duplicate draws invalidate the FPS in those runs.

The final fixed-camera check sampled 24 moments across those six chapters. Pose and stream value checks passed. The largest worker difference was 11 pixels on Tracker, where the corresponding chapter's control maximum was 5 pixels. The largest control difference across all six was 87 pixels. A separate orbit check sampled 20 moments across chapters 5, 52, 61, 62 and 72, with maxima of 11 changed pixels and 62 control pixels. These checks cover the WebGL framebuffer at sampled instants. They do not prove bit-for-bit identity or measure HTML overlays.

## December 14 playback investigation

The same imported Wild King pull, from 55 to 61 seconds, measured in uncapped hardware Chrome at 2992 × 1209 with the default HUD, lighting and AO. This comparison was taken before the final pass on pooling effects and display buffers.

| Pass | Baseline FPS | Optimized FPS | Baseline P99 | Optimized P99 |
| --- | ---: | ---: | ---: | ---: |
| First | 45.1 | 85.9 | 90.4 ms | 27.5 ms |
| Repeat | 56.9 | 86.9 | 34.0 ms | 28.8 ms |

The host browser at 3012 × 1208 gave different results. Wild King averaged 72.8 FPS on first playback and 79.7 on repeat. Five-second repeat samples on the full Hyjal replay gave 52.4 FPS on Tracker Stillwind, 47.8 on Council wipe 61 and 50.6 on its kill. Keep these foreground checks separate from the automated Chrome numbers.

### Playback after the fade and upload fixes

[The final playback CSV](hyjal-playback.csv) uses `pace=1`. Each of the 65 playable chapters was sampled twice, for up to three seconds starting 40% into the chapter. The other eight entries in this report were unavailable. The measurements cover these windows only. Frame pacing depends on the host browser and other workloads.

| Pass | Average at least 60 FPS | P99 within 16.67 ms | Boss kills averaging 60 FPS | Late intervals | Over 50 ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| First | 54/65 | 12/65 | 10/13 | 2,144 of 18,331 | 6 |
| Repeat | 57/65 | 17/65 | 11/13 | 1,589 of 19,043 | 2 |

The benchmark fails the 60 FPS gate. Council of Thorns wipe 61 averaged 39.8 FPS on the first pass, including a 170.7 ms interval at 94.181 seconds. It averaged 48.6 FPS on repeat. The two kills below 60 on repeat were Tracker Stillwind at 56.6 FPS and Council at 57.6 FPS. The worst first-pass interval on Dryad was 31.9 ms. No quality settings were lowered for this test.

A second five-second trace through chapters 60, 61 and 62 did not reproduce the same hitch. Wipe 61 still averaged only 49.7 FPS on the first pass and 56.7 on repeat. Its largest interval in that trace was 62.3 ms at 98.305 seconds. Sustained CPU work spans multiple systems. On repeat, actors took 7.2 ms, the map 1.1 ms and WebGL submission 5.3 ms, before HUD updates, browser layout and compositing. GPU commands overlapped the CPU for 9.0 ms.

### Full sweep and hitch investigation

[The 65-chapter sweep](hyjal-sweep.csv) contains separate first and repeat results. This diagnostic run used three-second windows, the default camera and the RTX 3070. Each chapter had the same HUD as the editor with Stats open and frame-by-frame GPU queries. A few very short trash segments lasted less than a full window.

| Sample | Average at least 60 FPS | P99 within 16.67 ms | Boss kills averaging 60 FPS | Slowest average |
| --- | ---: | ---: | ---: | ---: |
| First | 51/65 | 11/65 | 9/13 | Council wipe 61 at 42.5 FPS |
| Repeat | 58/65 | 17/65 | 11/13 | Council wipe 61 at 46.8 FPS |

An earlier full sweep before switching matrix storage had 45 first and 38 repeat samples below 60 FPS. The same Council wipe averaged 33.3 and 34.8 FPS then. Results vary between runs. On the slower recent repeat the actor and spell work cost 8.9 ms, map work 1.3 ms, HUD code 0.9 ms and draw submission 6.1 ms per frame, before browser layout and compositing. GPU work overlapped that time.

This CSV predates the final camera fade fix. During the Dryad replay at 3.97 seconds the first fade compiled two scenery shaders and a composite shader. The full sweep recorded a 224.6 ms interval there. On a shorter instrumented reproduction, reusing opaque scenery programs and preparing the composite at startup brought the worst frame from 173.3 to 26.8 ms. The same GL trace found no new programs during the retest on chapters 3, 11, 47 and 52. Switching directly to a distant chapter could still stall the first frame while the previous GPU commands were in flight. Playback now waits for the initial upload while leaving chapter navigation, camera travel and the incoming HUD available.

### What changed

- Portrait capture used to read GPU pixels back to the CPU. The renderer now draws the portrait canvas directly into its destination. Combat shader variants are prepared when loading a pull.
- Chapter changes no longer recreate the multisampled scene and AO textures. An unchanged viewport keeps the same drawing buffer.
- Animation cursors, quaternion interpolation, actor skinning uploads, socket history, sprite generation and material tracks reuse work. The browser build uses double-precision typed storage for Three's matrices. The bundle test checks the installed version and the resulting transforms.
- Terrain rejection needs a continuous opaque surface between the camera and the entire bounds. Camera obstruction checks reuse rays only when the subject and camera match. No distance thresholds were added.
- HUD updates retain text nodes and aura buttons, and narrow the scope of layout and selector invalidation.

The spell transform comparison sampled four camera positions each on Tracker and Council. No changed pixels were attributable to sharing the socket matrix. One 400-yard Council control changed six pixels between successive unmodified renders. These are spot checks, not a visual guarantee for the whole replay.

## Rankings and consumables on Kathris

Use `?fight=29&ms=55000&bench=8&distance=59&shading=occlusion&repeat=1&orbit=1&benchWatch=1&benchRanks=1` on the HUD preview with the item catalog loaded. This checks for populated rows before timing. Recent casts and Buffs & debuffs stay open in both runs. The comparison replaces Rankings and Consumables with Statistics and Pets & summons via `benchTables=1` in place of `benchRanks=1`. Playback used a 1920 × 1080 full orbit at 1× with nameplates, effects, live blur, classic lighting and AO. Rankings used local standings.

| Additional windows | Pass | FPS | P99 ms | Intervals over 50 ms | Longest ms | HUD mean ms |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Rankings and Consumables | Cold | 43.3 | 66.7 | 5 | 87.4 | 1.5 |
| Rankings and Consumables | Repeat | 47.8 | 37.5 | 0 | 45.8 | 1.2 |
| Statistics and Pets | Cold | 43.5 | 50.0 | 3 | 112.4 | 1.3 |
| Statistics and Pets | Repeat | 48.3 | 45.9 | 3 | 954.1 | 0.9 |

All four passes fell below the 60 FPS target. The last pass included an exceptional interval at 57.521 s. The FPS denominator includes every positive frame interval. P99 alone can hide a single stall at this sample size. The cause of the 954.1 ms gap is unknown. These runs differ from earlier measurements under other system load and do not isolate the cost of each panel.

## Statistics and pet windows on Kathris

Use `?fight=29&ms=55000&bench=8&distance=59&shading=occlusion&repeat=1&orbit=1&benchWatch=1&benchTables=1` on the HUD server. This opens Recent casts, Buffs & debuffs, Statistics and Pets & summons and requires populated rows before measurement. The two tables refresh when their filters or interval change. They have no per-frame animation loop. The other windows continue to follow the replay. The full orbit covers 55–63 seconds at 1× with nameplates, effects, live blur, classic lighting and AO.

| Buffer | Pass | FPS | P99 | Frames >50 ms | Worst | Mean HUD CPU |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 1280 × 720 | Cold | 63.3 | 33.4 ms | 3 | 87.5 ms | 0.7 ms |
| 1280 × 720 | Warm | 69.1 | 25.1 ms | 0 | 29.4 ms | 0.6 ms |
| 1920 × 1080 | Cold | 62.9 | 33.4 ms | 2 | 99.9 ms | 0.7 ms |
| 1920 × 1080 | Warm | 66.9 | 25.1 ms | 0 | 29.0 ms | 0.6 ms |

These are local samples after automatic stacking was added. Both cold runs had their longest interval in the first 40 ms of replay time. The 1080p peak measured CPU frame came later at 55.133 s with 37.1 ms in actors and 22.6 ms in submission. That sample cannot attribute the earlier stall. A full raid, panel opening time and interaction latency remain separate checks.

## Combat windows on Kathris

Use `?fight=29&ms=55000&bench=8&distance=59&shading=occlusion&repeat=1&orbit=1&benchWatch=1` with the HUD server. The benchmark opens Recent casts and Buffs & debuffs and checks for populated rows before playback. The same URL without `benchWatch=1` keeps the default HUD. Each pass plays 55–63 seconds at 1× with nameplates, blur, effects, classic lighting and AO. The comparison uses the same full orbit and interval.

| Buffer and windows | Cold FPS | Cold P99 | Cold >50 ms | Warm FPS | Warm P99 | Warm >50 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1280 × 720, default HUD | 79.7 | 25.0 ms | 2 | 84.4 | 20.9 ms | 0 |
| 1280 × 720, casts and debuffs | 68.3 | 33.4 ms | 0 | 75.4 | 25.0 ms | 1 |
| 1920 × 1080, casts and debuffs | 68.1 | 29.2 ms | 2 | 71.7 | 29.0 ms | 0 |

These are individual local runs. Warm HUD CPU time averaged 0.3 ms, 0.5 ms and 0.6 ms respectively. The 720p pass with both tools had a 62.5 ms warm stall. These samples cover the two active windows before the final layout adjustments. They do not establish the cost of every tool combination, larger displays, dense plans or a complete run.

## Character draws and frame pacing

Character and equipment meshes combine adjacent passes that share shader, layers, texture bindings, blend state, tint, transparency and UV animation selectors. Different geoset ranges are copied in draw order once per rig. Spell observers and sky materials keep their own passes. The animation sampler now uses separate vector and quaternion decoders. Particle lifetime curves use contiguous keys.

Run `node tools/profile-actors.ts 33 99500 18146 --digest`, then repeat with `1 38000` and `54 42000` in the first two argument positions. Each of the three runs matched its pre-change hashes across 60 snapshots of transforms, skinning, streamed geometry, ordered sprites and ordered mesh indices with sampled material values. This checks CPU inputs, with placeholder textures. Pixel equivalence and other timestamps are unproven.

| Snapshot series | Visible skin passes before | Visible skin passes after |
| --- | --- | --- |
| Kathris | 339 / 428 / 452 | 212 / 252 / 276 |
| Bandalar | 377 / 346 / 407 | 267 / 243 / 293 |
| Council of Thorns | 343 / 355 / 330 | 242 / 235 / 217 |

Two 10-second full-quality orbits, 1366 × 768, 1×, Classic + AO, smoke, effects, nameplates, minimap, raid, meter, cast history and selected unit. Use the Kathris URL parameters under Area channel review and the Bandalar baseline under the dense plan measurement. These runs exclude the plan overlay. One separate repeat that changed viewport partway through was discarded.

| Segment | FPS first / repeat | P99 ms | Maximum ms | Intervals over 50 ms | Mean submission ms | Mean GPU ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Kathris before | 54.4 / 58.3 | 29.2 / 25.1 | 33.4 / 45.8 | 0 / 0 | 5.2 / 4.7 | 9.1 / 8.7 |
| Kathris after | 59.4 / 61.6 | 29.4 / 25.2 | 37.5 / 54.2 | 0 / 1 | 4.5 / 4.2 | 8.9 / 8.8 |
| Bandalar after | 49.8 / 52.4 | 41.7 / 29.2 | 54.1 / 46.0 | 1 / 0 | 6.1 / 5.6 | 12.9 / 11.6 |

The final Kathris frame went from 846 to 677 draws with 269k triangles in both runs. P99 did not improve. Repeat averages alone do not establish stable 60 FPS.

Add `&trace=1` during a benchmark for GPU queries on every available frame and a CPU and GPU breakdown for the submission at the start of the slowest animation interval. Ordinary stats sample every eighth frame. Missing, disjoint or pending results stay unavailable. CPU and GPU overlap and these timers exclude browser layout and compositing. On a separate Kathris repeat a 50.0 ms interval began at 104.338 s, before the Holy Wrath burst at 104.378 s. CPU work was 15.3 ms and GPU work 8.7 ms. The Bandalar repeat's slowest interval was 54.1 ms at 42.775 s, with 14.6 ms CPU and 11.3 ms GPU. Neither sample proves which activity delayed the next callback. GPU P99 for the two traced repeats was 12.5 and 17.8 ms respectively.

## Adaptive raid frames

Run `node tools/check-raid-frames.ts <export.json> 18146` against the server using that export. Across 65 playable chapters and 1,254 player appearances, the independent reader counted 391,145 health readings, 12,264 positive remaining shield readings and 390,569 primary resource readings. All 718,658 comparisons at pull ends, sample times and the preceding milliseconds passed. The tool checks served series and seek results. It cannot establish the exact state between observations. In the live editor Proppen's 1,011 shield appeared at 01:32.592 in pull 33, disappeared at 01:32.591 and returned on the forward seek. Checked paging with selection at 1024 × 690 and compact and enlarged grids at 1366 × 768.

Same Kathris benchmark and quality as below, using the default grid.

| Run | FPS | P99 ms | Maximum ms | Intervals over 50 ms | Mean HUD ms | Mean actors ms | Mean GPU ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Before skipping unchanged rows | 56.5 | 29.2 | 37.4 | 0 | 0.5 | 8.5 | 9.3 |
| Repeat | 59.7 | 25.0 | 54.1 | 1 | 0.4 | 8.0 | 8.7 |
| With unchanged rows skipped | 54.4 | 29.2 | 33.4 | 0 | 0.4 | 8.9 | 9.1 |
| Repeat | 58.3 | 25.1 | 45.8 | 0 | 0.4 | 8.2 | 8.7 |

No demonstrated FPS improvement. HUD P99 remained 3.9–4.0 ms across all four runs. Actor processing and render submission averaged 8.2–8.9 and 4.7–5.2 ms respectively on the last pair. Stable 60 FPS is still open.

## Area channel review

Two ten-second 1× orbits at 1366 × 768 during the overlapping Hurricane and Volley segment of Kathris. Classic + AO, smoke, effects, nameplates, minimap, raid, boss and selected unit frames, a damage meter, four timeline tracks and cast history were enabled. Use `?fight=33&ms=99500&bench=10&repeat=1&orbit=1&shading=occlusion&distance=100&benchCast=17402`.

| Run | FPS | P99 ms | Maximum ms | Intervals over 50 ms | Mean HUD ms | Mean actors ms | Mean GPU ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| First | 57.6 | 29.3 | 41.6 | 0 | 0.4 | 8.5 | 9.1 |
| Repeat | 61.0 | 25.1 | 50.0 | 0 | 0.4 | 7.9 | 8.7 |

The first run still fell short of 60 FPS. This is a denser segment than the locator measurement below.

## Unit locator and gap seeking

Two consecutive ten-second 1× orbits at 1366 × 768 with Classic + AO, smoke, effects, nameplates, minimap, raid, boss and player frames, Kyn’s locator, the damage meter, Malady history and three timeline tracks. Use `?fight=33&ms=31000&bench=10&repeat=1&orbit=1&shading=occlusion&distance=100&benchLocate=1&benchAura=1270427`.

| Run | FPS | P99 ms | Maximum ms | Intervals over 50 ms | Mean HUD ms | Mean GPU ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| First | 66.4 | 29.2 | 37.3 | 0 | 0.5 | 8.8 |
| Repeat | 68.5 | 25.0 | 45.8 | 0 | 0.4 | 8.5 |

This tests one section of Kathris. It does not isolate the cost of the locator or establish raid-wide performance.

For the seek check, follow Kyn on pull 33, rewind to zero and choose **Jump to position**. The first recorded position is at 00:02.457. The raw cast is 4,557,497 ms into the report and the pull starts at 4,555,040 ms. Earlier resource events with Kyn as source carry their targets’ coordinates. Manual checks also covered an obstructed selection, a free pan off-screen, a pinned focus during a selection change, and restoring a manual view after following in 3D and on the expanded map.

## Named phase with combat review open

Two 10-second 1× orbits at 1366 × 768 with Classic + AO, smoke, effects, nameplates, minimap, raid, boss and selected player frames, a damage meter, Malady history and four timeline rows including the named Burn phase. Load the two-layer Kathris example described in [Planning](planning.md#reuse-a-phase-across-layers), then use `?fight=33&ms=31000&bench=10&repeat=1&orbit=1&shading=occlusion&distance=100&benchPlan=1&benchPhase=Burn&benchAura=1270427`.

| Run | FPS | P99 ms | Maximum ms | Intervals over 50 ms | Mean HUD ms | Mean GPU ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| First | 63.8 | 29.2 | 37.5 | 0 | 0.5 | 8.4 |
| Repeat | 67.3 | 25.2 | 50.1 | 1 | 0.5 | 8.6 |

Both passes crossed the lead cue and the observed 30% threshold. This measures one section of one fight. Slower pulls and frame-time spikes remain open.

## Moving Malady overlay and room lighting

Two consecutive ten-second 1× orbits in the in-app browser at 1366 × 768 with the saved five-yard Malady bearer ring, two timeline tracks, raid and boss frames, nameplates, minimap, smoke, effects and Classic + AO. Use `?fight=33&ms=153000&bench=10&repeat=1&orbit=1&shading=occlusion&distance=100&benchPlan=1` with that local plan visible.

| Room lighting | FPS | P99 ms | Maximum ms | Intervals over 50 ms |
| --- | ---: | ---: | ---: | ---: |
| Before | 55.1 / 60.6 | 29.2 / 24.9 | 104.2 / 45.8 | 3 / 0 |
| Linked room lights | 56.3 / 61.9 | 29.2 / 24.9 | 71.0 / 45.9 | 2 / 0 |

Mean actor time was 8.3 / 7.6 ms and HUD time 0.8 / 0.7 ms after the change. First pass still misses 60 FPS. This is a visual fix and the timing differences do not establish a performance gain. The later row filter was checked separately while paused.

Fifty of 147 local WMO groups contain MNLR references into MNLD. Evaluate the linked point and spot contributions once in local space, with the zone ambient as an approximation for indirect light in interiors. Spot orientation, attenuation and the diffuse response are estimates. This does not simulate shadow maps. Checked floor visibility in pulls 33 and 64 and compared the lighting options on 64.

## Chapter loading and effect rendering

The following 1366 × 768 in-app browser runs used the full 1× orbits and saved plans described below, with lighting, AO, effects, smoke and nameplates. The next playable pull finished buffering in each run. These are consecutive 10-second first and repeat passes on the same path. The track counts were three for Bandalar, four for Council and two for Kathris. These runs precede the dedicated buff and debuff bands. They do not measure an open aura ledger.

| Review | FPS | P99 ms | Maximum ms | Intervals over 50 ms |
| --- | ---: | ---: | ---: | ---: |
| Bandalar dense plan, before | 48.1 / 49.9 | 41.7 / 33.5 | 58.2 / 50.1 | 2 / 1 |
| Bandalar dense plan, after | 48.2 / 52.0 | 41.7 / 37.4 | 49.8 / 58.3 | 0 / 1 |
| Council cast history, after | 58.2 / 61.2 | 29.2 / 25.1 | 37.5 / 50.0 | 0 / 0 |
| Kathris recorded markers, after | 71.4 / 74.7 | 29.2 / 20.9 | 58.3 / 29.2 | 2 / 0 |

Bandalar still misses 60 FPS. The repeat P99 got worse in this comparison. Repeat mean actor CPU was 7.7 ms, submission 5.7 ms, HUD 0.7 ms and GPU 11.6 ms. CPU and GPU overlap. The slowest repeat interval recurs near 42.8 s of this orbit. Its cause is still open. The Council and Kathris repeat means cleared 60, with remaining spikes.

The effect sampler uses only emitter joints and their ancestors, shares identical local and global poses and skips expired birth prefixes until a rewind. Adjacent transparent sprites can share a draw when their shader, textures, blending and UV parameters agree. Run `node tools/profile-actors.ts 1 38000 18146 --digest` and repeat for `54 42000`. Across 60 sampled frames the ordered sprite hashes matched before and after grouping. Three Bandalar snapshots went from 377 / 300 / 429 draws to 307 / 250 / 354 with 4,824 / 3,755 / 5,188 sprites. This CPU check covers ordered attributes, material settings and transforms. It cannot certify GPU pixels or timing.

The next chapter loads in a worker. Run `node tools/check-chapter-batches.ts 18146` against the local recording. All 65 playable chapters matched their source scene data after 6,517 structured-clone batches, including 440,541 visual entries. In the browser, starting pull 1 at 159.000 s advanced to pull 3 across the unavailable entry. Seeking backward from pull 3 also loaded Bandalar at the selected time.

## Kathris with recorded markers and a linked plan

On pull 29, copy the three active markers at 25 s, move the planned Diamond independently, then link that layer to Diamond placement. Use [the 23–33 s full orbit](http://127.0.0.1:18146/?fight=29&ms=23000&bench=10&repeat=1&orbit=1&shading=occlusion&distance=100&benchPlan=1) on an origin with that plan saved. The in-app browser test used an isolated plan at 1366 × 768 with two review tracks, full lighting and AO. The Cross appears at 23.531 s. The cast history panel was closed.

| Pass | FPS | P50 ms | P95 ms | P99 ms | Maximum ms | Frames over 50 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| First | 71.8 | 12.5 | 16.8 | 25.1 | 108.4 | 2 |
| Repeat | 76.5 | 12.5 | 16.7 | 20.9 | 33.4 | 0 |

At 23.067 s the first pass had a 60.8 ms CPU sample, with 48.5 ms in actors and 4.8 ms in HUD work. CPU measurements do not account for the entire 108.4 ms frame interval. Repeat HUD CPU P99 was 2.2 ms.

## Council cast review

The 1366 × 768 rerun after the world marker overlay and timeline changes used the same Council path below. The first pass measured 57.3 FPS, P99 33.2 ms, maximum 45.8 ms. The repeat measured 61.2 FPS, P99 25.1 ms, maximum 45.9 ms. Neither pass had an interval over 50 ms. This pull has no recorded beacons, so this checks the cost on a typical pull. It does not measure active beacon rendering.

[Replay the Council measurement](http://127.0.0.1:18146/?fight=54&ms=42000&bench=10&repeat=1&orbit=1&shading=occlusion&distance=59&benchCast=1280634). The in-app browser played 42–52 s twice at 1× with Classic lighting, AO, effects, smoke, the selected channel caster, raid, map, nameplates, damage meter, cast history and four tracks visible. Both passes include the recorded interruption of Tranquility.

| View | Pass | FPS | P50 ms | P95 ms | P99 ms | Maximum ms | Frames over 50 ms |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1366 × 768 | First | 60.3 | 16.6 | 25.0 | 33.3 | 46.0 | 0 |
| 1366 × 768 | Repeat | 64.0 | 16.6 | 20.9 | 29.1 | 29.2 | 0 |
| 2998 × 1208 | First | 58.4 | 16.7 | 21.1 | 29.2 | 33.4 | 0 |
| 2998 × 1208 | Repeat | 60.4 | 16.7 | 20.9 | 29.2 | 33.5 | 0 |

Repeat-pass HUD CPU P99 measured 1.6 ms and 1.5 ms respectively, excluding browser layout and compositing. Actor P99 measured 9.5 ms and 10.9 ms. The first wide pass fell short of 60 FPS. This is a different encounter and camera from the aura test below. Neither measurement establishes sustained performance over a full raid.

### Council after the responsive boss frame and planning changes

| View | Pass | FPS | P50 ms | P95 ms | P99 ms | Maximum ms | Frames over 50 ms |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1366 × 768 | First | 61.1 | 16.6 | 24.9 | 29.3 | 33.5 | 0 |
| 1366 × 768 | Repeat | 64.8 | 16.6 | 20.9 | 29.1 | 45.8 | 0 |
| 2998 × 1208 | First run, first pass | 56.1 | 16.7 | 25.0 | 33.4 | 37.7 | 0 |
| 2998 × 1208 | Second run, first pass | 59.3 | 16.7 | 24.9 | 33.3 | 37.6 | 0 |
| 2998 × 1208 | Second run, repeat | 61.5 | 16.6 | 20.9 | 29.2 | 45.9 | 0 |

The first wide repeat was interrupted after nine seconds and excluded. Both complete wide first passes fell short of 60 FPS. Repeat CPU P99 for actors was 10.8 and 10.9 ms, compared with 1.7 and 1.6 ms for the HUD. The wide second run’s largest first-pass CPU sample included 19.4 ms of submission work at 44.221 s. The largest repeat sample included 25.5 ms of actor work at 44.396 s. This run measures review with the planning controls closed.

### Council after formation editing and layer isolation

Repeated the Council benchmark above at 1366 × 768 with planning controls closed. The first 10-second pass reached 58.6 FPS (P99 33.3 ms, maximum 45.9 ms), the repeat 61.8 FPS (P99 29.0 ms, maximum 49.8 ms). Neither pass had frames over 50 ms. HUD CPU P99 was 1.7 and 1.6 ms. Actor CPU P99 was 13.0 and 10.4 ms. This measures review only. The Bandalar comparison below covers a dense overlay.

### Council after target history and short-window track sizing

The Council cast review above ran with four tracks at 1366 × 768. First and repeat passes measured 57.0 / 60.5 FPS, P99 33.3 / 29.2 ms, maximum 37.4 / 49.9 ms and no intervals above 50 ms. HUD CPU averaged 0.5 / 0.4 ms. This measures the existing cast benchmark. Melee history and range-filtered markers were tested interactively on Ancient of Decay separately. The first pass missed 60 FPS.

## Bandalar with a dense plan

[Baseline](http://127.0.0.1:18146/?fight=1&ms=38000&bench=10&repeat=1&orbit=1&shading=occlusion&distance=59&benchCast=17402) and [saved plan overlay](http://127.0.0.1:18146/?fight=1&ms=38000&bench=10&repeat=1&orbit=1&shading=occlusion&distance=59&benchCast=17402&benchPlan=1) use the same 38–48 s full orbit at 1×. The overlay link requires a plan saved on that origin. The test plan was built in an isolated browser origin and contains eight drawings on one Always layer and twenty numbered circle slots with six-yard spacing on another. It was not installed into the working editor's plan storage.

The in-app browser used 1366 × 768 with AO, Classic lighting, effects, smoke, the raid, nameplates, minimap, damage meter, Hurricane channel history, caster selection and three tracks. Each row represents two consecutive ten-second passes. Rates, P99 and stalls are listed first pass / repeat.

| Drawing implementation | FPS | P99 ms | Maximum ms | Frames over 50 ms | Mean HUD CPU ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Overlay closed | 52.5 / 54.5 | 33.5 / 29.3 | 62.6 / 50.1 | 1 / 1 | 0.4 / 0.4 |
| SVG paths and DOM slots | 42.3 / 43.7 | 41.8 / 41.6 | 66.6 / 54.3 | 2 / 1 | 1.5 / 1.5 |
| Canvas paths and DOM slots | 43.6 / 46.7 | 41.6 / 41.7 | 58.4 / 50.0 | 2 / 0 | 1.2 / 1.2 |
| Shared projection and cached slot badges | 47.9 / 51.2 | 37.5 / 33.4 | 50.0 / 45.9 | 0 / 0 | 0.7 / 0.7 |
| Final with automatic caption placement | 47.3 / 49.6 | 41.6 / 37.5 | 62.6 / 54.2 | 1 / 1 | 0.7 / 0.8 |

The final repeat measured actor CPU P99 10.8 ms, submission P99 8.1 ms, HUD CPU P99 3.8 ms and mean GPU time 12.5 ms. CPU and GPU stages can overlap. HUD CPU excludes browser compositing. Even the closed run missed 60 FPS. More runs are needed to distinguish the cost of caption placement from run-to-run variation.

### Bandalar actor profile and responsive timeline

Run `node tools/profile-actors.ts 1 38000 18146` from `forever` with the local raid server running. The tool samples the combat scene at 60 Hz for ten seconds, then runs two timed passes and a separate V8 sampling pass. It uses placeholder textures and measures the CPU work to produce actors, effects and shadows. This excludes the map, HUD, shader compilation, uploads, drawing and browser compositing.

On the baseline run, particle sampling accounted for 37% of CPU samples, skeletal posing 26% and ribbon edge generation 11%. These inclusive totals overlap. Three snapshots had 4,824, 3,755 and 5,188 active sprite instances. Restricting emitter poses to their joint chains and stopping at future births preserved the same SHA-256 digest across 60 snapshots of transforms, skinning palettes, instance matrices and streamed geometry. This comparison checks sampled CPU output only. Timings varied between runs and showed no reliable speedup.

Using the same dense plan and orbit as above with responsive tracks, first / repeat measured 46.6 / 49.9 FPS, P99 41.7 / 37.6 ms, maximum 62.5 / 50.0 ms and 2 / 0 intervals exceeding 50 ms. The repeat averaged 8.0 ms for actors, 0.9 ms for the map, 0.8 ms for the HUD, 6.0 ms for submission and 11.9 ms GPU. The 60 FPS target remains open.

### Bandalar after selection and compact boss frames

With the same isolated plan, 1366 × 768, and 38–48 s interval, the full orbit reached 47.4 / 47.7 FPS, P99 37.5 / 37.6 ms, maximum 74.9 / 58.2 ms and 2 / 1 frames above 50 ms. The repeat averaged 8.2 ms for actors, 6.3 ms for submission, 0.9 ms for the HUD and 13.0 ms GPU.

Removing the orbit parameter retained the camera angle and reached 51.0 / 53.3 FPS, P99 33.4 / 29.1 ms, maximum 41.9 / 50.0 ms and 0 / 0 frames above 50 ms. The HUD averaged 0.5 ms on both passes. Review now retains projected plan ink between timing boundaries for an unchanged camera and viewport. The two paths have different scene costs, so the FPS difference cannot be attributed to caching alone. Both miss 60 FPS.

A separate manual check on Council pull 54 showed the linked instruction at 46.067 s in either seek direction, cleared it at 41.067 s and cleared it precisely at the 51.067 s interrupt.

### Bandalar after individual clip editing and assignment conflict checks

The same 1366 × 768 dense overlay and 38–48 s full orbit measured 47.2 / 47.8 FPS. P99 was 41.6 / 41.6 ms, maximum 62.5 / 50.0 ms and 1 / 0 intervals above 50 ms. Mean HUD CPU was 0.8 ms on both passes. Repeat CPU P99 was 11.6 ms for actors, 3.7 ms for the map, 4.3 ms for the HUD and 8.0 ms for submission. These rates remain below target. This checks playback with the plan overlay. It excludes dragging clips and opening object rows.

### Bandalar with teaching tools available

Replayed the same 1366 × 768 dense overlay at 1× with the teaching tool closed. First and repeat passes measured 46.8 / 48.9 FPS, P99 41.7 / 37.5 ms, maximum 66.7 / 66.7 ms and 2 / 1 frames above 50 ms. HUD CPU averaged 0.8 ms on both passes. Repeat CPU P99 was 10.9 ms for actors, 3.6 ms for the map, 4.2 ms for the HUD and 8.4 ms for submission. This run measures full review with the overlay, not the presentation view with the editor hidden. It misses the target.

## Aura review and two passes through the same orbit

Use [the Mycosis review run](http://127.0.0.1:18146/?fight=5&ms=75000&bench=10&repeat=1&orbit=1&shading=occlusion&distance=59&benchAura=1258971) in a visible tab. The benchmark opens the first matching player, the damage meter, one spell track and the affected unit list before playback. The usual raid frames, nameplates, map, effects and blur stay active. The in-app browser played 75–85 s of Ancient of Decay twice at 1×. Both passes used a 59-yard orbit.

| View | Pass | FPS | P50 ms | P95 ms | P99 ms | Maximum ms | Frames over 50 ms |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1366 × 768 Classic | First | 80.4 | 12.5 | 20.7 | 25.0 | 41.5 | 0 |
| 1366 × 768 Classic | Repeat | 83.4 | 12.5 | 16.8 | 20.9 | 25.2 | 0 |
| 2998 × 1208 Classic + AO | First | 75.8 | 12.5 | 20.8 | 25.0 | 37.5 | 0 |
| 2998 × 1208 Classic + AO | Repeat | 78.1 | 12.5 | 20.8 | 21.0 | 29.2 | 0 |

Warm P99 JavaScript HUD update time was 1.4 ms at 1366 × 768 and 1.6 ms at 2998 × 1208. This timer excludes subsequent layout, paint and compositing. Before retaining visible labels by actor and adjusting the timing breakdown, the laptop run measured 85.9 FPS warm and 20.9 ms P99. The corresponding `hud=0` reference without `benchAura` measured 111.8 FPS warm and 12.7 ms P99. This does not demonstrate a speedup or identify a single bottleneck. Raid-wide performance, transitions and dense editing remain to be tested.

## Earlier orbit runs

Local in-app browser, 2998 × 1208, full raid loaded, Classic + AO, 1× playback. Each pass orbits for eight seconds. First pass starts after scene preparation. Repeated passes replay the same interval. Timing includes browser frame cadence. It excludes the loading screen. These short observations don't establish a whole-raid frame rate.

| Interface | Fight and distance | Pass | FPS | P50 ms | P95 ms | P99 ms | Maximum ms |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: |
| Nameplates and separate lifetime and health tracks | Ancient of Decay 400 yd | First | 58.5 | 16.6 | 25.1 | 41.7 | 83.3 |
| Nameplates and separate lifetime and health tracks | Ancient of Decay 400 yd | Repeat | 63.8 | 16.6 | 21.0 | 25.0 | 29.3 |
| Nameplates and separate lifetime and health tracks | Ancient of Decay 59 yd | First | 78.6 | 12.5 | 16.8 | 25.1 | 54.4 |
| Nameplates and separate lifetime and health tracks | Ancient of Decay 59 yd | Repeat | 87.1 | 12.5 | 16.7 | 16.9 | 33.4 |
| Floating timeline | Ancient of Decay 400 yd | First | 57.4 | 16.7 | 25.1 | 41.8 | 70.7 |
| Floating timeline | Ancient of Decay 400 yd | Repeat | 57.8 | 16.7 | 25.1 | 33.2 | 33.5 |
| Fixed timeline with enemy intervals | Ancient of Decay 400 yd | First | 43.8 | 20.9 | 37.5 | 50.1 | 75.0 |
| Fixed timeline with enemy intervals | Ancient of Decay 400 yd | Repeat | 48.2 | 20.8 | 29.1 | 37.5 | 50.0 |
| Development viewer during fixed timeline test | Ancient of Decay 400 yd | First | 51.9 | 16.7 | 29.1 | 41.6 | 70.9 |
| Development viewer during fixed timeline test | Ancient of Decay 400 yd | Repeat | 52.9 | 16.7 | 25.0 | 29.2 | 29.2 |
| Flat HUD with boss strip | Ancient of Decay 400 yd | First | 61.3 | 16.6 | 25.0 | 33.4 | 54.2 |
| Flat HUD with boss strip | Ancient of Decay 400 yd | Repeat | 64.4 | 16.6 | 20.9 | 25.0 | 25.2 |
| Review | Ancient of Decay 59 yd | First | 89.8 | 12.4 | 16.6 | 20.8 | 25.0 |
| Review | Ancient of Decay 400 yd | First | 68.5 | 12.6 | 20.9 | 29.4 | 37.5 |
| Review | Ancient of Decay 400 yd | Repeat | 73.1 | 12.6 | 20.7 | 20.9 | 25.0 |
| Development viewer | Ancient of Decay 400 yd | First | 67.4 | 12.7 | 20.9 | 29.0 | 37.5 |
| Development viewer | Ancient of Decay 400 yd | Repeat | 62.9 | 16.6 | 24.9 | 29.1 | 37.5 |
| Development viewer | Wild King 59 yd | First | 81.0 | 12.5 | 16.7 | 20.9 | 25.1 |
| Development viewer | Wild King 59 yd | Repeat | 86.1 | 12.5 | 12.7 | 16.8 | 16.8 |

The floating timeline draws just the visible rows. Its first orbit had two frame intervals over 50 ms and its repeat had none. Both runs fell short of 60 FPS. Load varied across sessions, so these measurements cannot isolate the effect of the timeline changes.

The nameplate run began at 91.5 s with the raid frames, boss frame, minimap, blur and timeline visible. Four intervals exceeded 50 ms on the first 400-yard pass and two on the first 59-yard pass. Neither repeat exceeded 50 ms. The first wide orbit fell below 60 FPS and the repeat's P99 still exceeded 16.7 ms. This sample excludes a dense plan, active scrubbing and pull changes.

The flat interface with the initial boss strip exceeded 50 ms on one frame. Review denotes the first prototype with its original ruler. The repeat at 59 yards in Review registered a manual camera change, three frames above 50 ms and a 116.6 ms maximum. It no longer followed the benchmark path. Keep manual camera movement in the test plan. The results are separate runs with normal variation and give no causal estimate of UI cost. P99 remains above the 16.7 ms goal in both maximum-distance Review passes.

Run the local replay tool with the usual pack, log and supplement arguments and add `--raid --watch --hud` for the prototype. The HUD flag enables a loopback data route including player names. Omitting it keeps the anonymous viewer. The URL flag `hud=0` hides the concept for a comparison on an enabled server, leaving that route available.

- Ancient of Decay uses `?fight=5&ms=91500&bench=8&distance=400&shading=occlusion&repeat=1&orbit=1`. Change distance to 59 for the close orbit.
- Wild King uses `?fight=72&ms=236000&bench=8&distance=59&shading=occlusion&repeat=1&orbit=1`.

## Rendering checks before the UI prototype

The `aoCheck=1` sloped-plane test gave 272,401 falsely shaded pixels at 1280 × 720 and 198,828 at 2998 × 1208 before aligning sample positions to depth texels. After alignment both returned zero and 1279 × 719 remained at zero. Contact shading remained visible across all three sizes. This synthetic check covers the sampling grid defect.

With `coverCheck=1`, the Ancient of Decay scene at 91.5 s showed no changed pixels above three color levels across four angles at 59, 400, 90 and 250 yards. Triangle counts for the first two samples went from about 1.08 M to 189 k and 1.96 M to 1.04 M. At the Wild King at 236 s the first two comparisons had one and zero changed pixels with baseline drift of five and six pixels, respectively. The other two comparisons were clean. These samples cover particular views and cannot guarantee identical output for every camera path.
