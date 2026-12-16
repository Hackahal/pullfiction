# WebGPU replay renderer

The threaded raid editor chooses WebGPU when the worker adapter supports BC textures and indirect first instances. Use [Council of Thorns on the local server](http://127.0.0.1:18167/?fight=61&ms=94129) to try it. To force a renderer, add `webgpu=0` for WebGL or `webgpu=1` for WebGPU. The switch is per load. The viewer, controls, recorded positions, effects and timing still come from the Three.js replay.

## Camera and HUD

The render worker integrates 3D flight using wall time during both playback and pause. Right-drag deltas, key transitions and zoom bypass the HUD refresh. The HUD projects overlays from the latest submitted camera pose. Only explicit camera edits replace that pose. Browser input events still arrive on the main thread. A synchronous stall can delay new events, including key releases.

During right-drag the threaded camera takes raw pointer events where available and suppresses duplicate mouse moves. Other browsers keep the mouse path. At a fixed paused time, camera-only frames reuse the actor poses and refresh projected overlays and the minimap. Seeking, selecting and editing still refresh the full HUD.

For a reproducible test run `node tools/benchmark.mjs "http://127.0.0.1:18167/?webgpu=1&trace=1&stallUI=550&testCamera=1" 1 3`. Use `testCamera=paused` to check that the camera moves during the stall with the combat clock stopped. The benchmark counts only distinct moving camera submissions within the stall interval.

To exercise a busy HUD run `node tools/benchmark.mjs "http://127.0.0.1:18167/?timeline=raid&webgpu=1&testDrag=play&benchCast=18807&benchWatch=1" 72 6` with the local Hyjal report. Use `testDrag=pause` to stop combat or `testDrag=full` for a paused comparison with full HUD updates. The script dispatches a synthetic right-drag every 8 ms. The input gap statistics measure timer scheduling. Synthetic events start inside JavaScript and cannot reproduce hardware latency or browser event queuing.

## Frame timings

Open **Settings → Frame timings** to see the last six seconds of wall time. Mint shows intervals between scene submissions, blue shows browser animation frames and amber dots show camera changes to scene submission. GPU completion and display latency are outside this measurement. The horizontal guides mark 120, 60 and 30 FPS. Each time column retains its slowest frame. Red marks spikes above 40 ms.

The chart continues while paused. A stationary scene can go idle. Moving the camera produces fresh scene samples without advancing playback. FPS uses the most recent second of samples. The p99 and peak use the whole visible window, switching to UI when no scene intervals remain. CPU shows mean time spent preparing and submitting the scene. Expand **Playback details** for the session summary and camera latency. Browser delay measures event timestamp to forwarding on the UI thread for threaded controls. Input to submission starts at the earliest forwarded input for each rendered frame. The two p99 values sample different populations and should not be subtracted.

## Inspect visibility

In a 3D replay open **Settings → Inspect visibility** or press F8. Playback pauses. The observer starts to the side of the original camera. The lines show its field of view with reference slices along the view direction. The outer rays end at the radial draw limit. The detached observer can move farther away and see the captured geometry without fog.

- Use right drag, WASD, Space/C, Shift and the mouse wheel to fly.
- **Align** returns to the captured viewpoint. **Side view** moves outside it again. **Overview** pulls back for a wider view. **Frustum** or G toggles the guides.
- Hold R or toggle **Compare** to recalculate visibility at the observer. Returning from Compare rebuilds the original camera's draw list at the paused time. **Return** or Esc restores the editor and its prior playback state.

WebGPU reuses indirect arguments, compacted geometry, poses and visible instances. Counters only include candidates that reached each filter. Large foreground models go directly to the renderer. The observer still has its own rasterization, depth test and screen effects. WebGL inspection uses unbatched scene items so view-dependent transforms can be updated. It does not expose GPU counters.

## Where the work runs

- WebGPU evaluates skinning matrices for single clips, gear, scenery, sky and spell meshes. Its vertex shaders deform all skinned geometry. Compute workgroups sample authored animation keys and global sequences, compose joints in parent order and orient billboards.
- Particle compute evaluates motion, drag, gravity, streaks, curves and sprite frames. Indirect draws consume the emitter visibility result. The selection pass reuses the result for attached emitters.
- Graphics memory holds terrain and water indices, placement tables, animation keys, particle curves, floor triangles and receiver bins. Large opaque prop and vegetation batches compact visible instances in compute. The CPU still rejects coarse tiles and materials. Compute tests terrain cells and building sections against the camera and packs surviving triangles in authored order. Water is compacted in order too. Groups split by a camera fade keep their explicit ranges. Nearby opaque sections supply conservative 8×8 and 64×64 depth tiles for distant terrain, buildings, water, smaller models, scenery and particles. All four MSAA samples participate. The 90-yard terrain and 180-yard structure boundaries only choose which pass draws geometry. The separate radial cutoff defaults to 240 yards. The CPU rejects distant tiles, building groups and prop cells before submission. A small margin allows reusing visibility lists. WebGPU filters the remaining sections, instances and particles. Both renderers clip fragments at the exact limit and use the zone's fog colour over the last 100 yards. This leaves the combat clock and shared simulation intact, including attachments that can affect visible actors. Use `fog=0` for an unlimited comparison, or `pitch=8&orbit=1` in a benchmark to test a low-angle sweep. WebGPU projects unit shadows onto intersecting floors.
- The GPU constructs view and normal transforms, generates mip levels for uncompressed images, renders 4× MSAA and handles ambient occlusion, camera fades and selection outlines.
- CPU workers reconstruct the combat state, sample movement and exact attachment chains, handle blends, steering and upper-body poses, preserve particle births across seeks, and select fade targets. Sorting transparent draws and submitting commands stay on the renderer worker. The HUD stays independent.

The WebGPU path disables the speculative CPU room mask by default. It can submit extra geometry behind walls. Use `roomCover=1` to test that mask. The WebGPU path requires a worker canvas, WebGL 2 for the shared editor resources, BC texture compression and indirect first-instance support. Unavailable capabilities and shader errors are reported explicitly. GPU timestamp queries are optional.

## Reproducing the comparison

Run from `forever` against the local Vexillum raid server. For a server without file watching add `&buildLocal` to each URL.

```powershell
$replay = 'http://127.0.0.1:18168/?orbit=1&trace=1&repeat=1'
node tools/benchmark.mjs "$replay&webgpu=0" 5,61,72 5 3008x1304 > webgl.jsonl
node tools/benchmark.mjs "$replay&webgpu=1&visibility=0" 5,61,72 5 3008x1304 > unfiltered.jsonl
node tools/benchmark.mjs "$replay&webgpu=1&compareVisibility=1&visibilityStats=1" 5,61,72 5 3008x1304 > visibility.jsonl
node tools/benchmark.mjs 'http://127.0.0.1:18167/?testInspector=1' 1
node tools/benchmark.mjs "$replay&webgpu=1" 5,61,72 5 3008x1304 > webgpu.jsonl
node tools/benchmark.mjs "$replay&webgpu=1&compareWebGPU=1" 5,61,72 5 3008x1304 > pixels.jsonl
node tools/benchmark.mjs "$replay&webgpu=1" kills 3 3008x1304 > kills.jsonl
node tools/benchmark-report.mjs webgpu.jsonl 60
node tools/profile.mjs "$replay&webgpu=1" webgpu.html 61 5 3008x1304
```

`visibility=0` bypasses the new GPU filters while keeping the existing coarse scene selection and placement frustum. `visibility=1` omits the depth pass. `compareVisibility=1` reads back paired WebGPU frames, using the same camera and combat state. `visibilityStats=1` reports early mesh exclusions and opaque prefix size, then candidate/rejected pairs for small model draws, placements, particles, emitters, terrain cells, terrain indices, combined building/water sections and their indices.

The optional minimum in `benchmark-report.mjs` causes a failing exit status for a missed average or P99 frame budget. Profiling and pixel readback are separate runs and incur overhead.

## Earlier renderer comparison on December 15, 2026

Chrome with an RTX 3070, 2992 × 1209 drawing buffer, HUD, Classic + AO, orbit camera, five seconds starting 40% into each pull. The table shows repeat passes. [WebGL CSV](renderer-webgl.csv) and [WebGPU CSV](renderer-webgpu.csv) include first passes. Windows are short, with one run per backend. They measure renderer callback cadence. Monitor presentation and whole-fight minimums are unmeasured.

| Pull | WebGL FPS | WebGPU FPS | WebGL P99 ms | WebGPU P99 ms |
| --- | ---: | ---: | ---: | ---: |
| 5 · Ancient of Decay | 48.9 | 64.3 | 47.7 | 28.1 |
| 61 · Council of Thorns wipe | 41.5 | 52.1 | 34.7 | 32.1 |
| 72 · The Wild King | 99.8 | 100.5 | 13.2 | 14.7 |

The Council repeat spent 5.5 ms preparing actors, 4.9 ms updating the world and 6.9 ms submitting the scene. The GPU measured 3.3 ms from the first compute pass to the final composite. Uploads and browser presentation sit outside this GPU interval. The WebGL timer has different boundaries. CPU and GPU intervals can overlap. WebGPU triangle counts include candidates before indirect culling.

A [separate sweep of all 13 boss kills](renderer-kills.csv) sampled three seconds per pass, again starting at 40% of each fight. Repeat averages ranged from 54.3 to 103.6 FPS. Seven met 60 FPS on average. Only Gharalis and The Wild King also met the 16.67 ms P99 frame budget. No fight met the 120 FPS target.

## Image checks

`compareWebGPU=1` during a benchmark draws the same scene and camera through a second, unbatched WebGL renderer. It keeps CPU reference poses, particle samples, shadows and visibility data. The check compares RGB channels after normalizing row pitch, origin and channel order. The HUD is external. Both draws share replay inputs and some visibility decisions, so the comparison cannot catch an incorrect source pose or a shared omission.

| Pull | Sampled frames | Max pixels differing by >3 | Max pixels differing by >24 | Worst RGB mean absolute error |
| --- | ---: | ---: | ---: | ---: |
| 5 | 4 | 70,478 | 5,738 | 0.287 |
| 61 | 4 | 41,168 | 5,720 | 0.179 |
| 72 | 4 | 19,365 | 2,487 | 0.081 |

Each frame contains 3,617,328 pixels. Thresholds apply to the largest absolute channel difference in each pixel on a 0–255 scale. Maxima may come from different frames. These samples show measurable differences and cannot establish pixel parity or fidelity to the original client.
