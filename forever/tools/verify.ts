import { createHash } from "node:crypto";
import * as T from "three";
import { actors } from "../src/actors.ts";
import { prepareFrame } from "../src/frame.ts";
import type { Scene, Reader } from "../src/scene.ts";

// Exercise the same rig and material code as playback. There is no GPU here.
// Verify texture references without substituting a screenshot for this test.
export function verify(scene: Scene, read: Reader, intervalMs = 50) {
  const stage = new T.Scene();
  const camera = new T.PerspectiveCamera();
  camera.up.set(0,0,1);
  camera.position.set(-32,0,36);
  camera.lookAt(0,0,0);
  const texture = new T.Texture();
  const at = prepareFrame(scene);
  const cast = actors(stage, scene, read, key => {
    if (!Object.hasOwn(scene.atlases, key)) read(key);
    return texture;
  }, at.motionAt, at.positionAt);
  let visible = 0, count = 0, modelTimes = 0, bossTimes = 0, bossGaps = 0;
  const absent: Record<string, number> = {};
  const appeared = new Set<string>();
  const times = new Set<number>();
  for (const a of scene.appearances) for (const {start, end} of a.forms) {
    for (const t of [start-1, start, start+1, end-1, end, end+1])
      if (t >= 0 && t <= scene.duration) times.add(t);
  }
  // Exercise entry, exit and reuse of each non-default clock and opacity,
  // including short bursts entirely between the regular checkpoints.
  const styles=new Set<string>();
  for (const v of scene.visuals) {
    if (!v.clock && v.alpha===undefined) continue;
    const key=[v.fileDataID,v.clock?.kit,v.alpha,v.animation].join("/");
    if (styles.has(key)) continue;
    styles.add(key);
    for (const t of [v.start-1,v.start,(v.start+v.end)/2,v.end-1,v.end,v.end+1])
      if (t>=0 && t<=scene.duration) times.add(t);
  }
  for (let t = 0; t <= scene.duration; t += 10000) times.add(t);
  const checkpoints = new Map<number, string>();
  let particles=0, ribbons=0, beamBatches=0;
  function frame(t: number, measure: boolean) {
    cast.begin();
    for (const { unit, pose } of at(t)) {
      const shown = pose.kind === "unknown" ? undefined : cast.show(unit, pose, camera);
      if (!measure) continue;
      if (shown) appeared.add([unit.id, unit.instance, shown.displayID].join("/"));
      if (unit.role === "Boss") { bossTimes++; if (!shown) bossGaps++; }
      if (unit.type !== "Player") continue;
      count++;
      if (pose.kind === "unknown") absent[pose.reason] = (absent[pose.reason] ?? 0) + 1;
      else visible++;
      if (shown) modelTimes++;
    }
    cast.finish(t,camera);
    if (measure) return;
    stage.updateMatrixWorld(true);
    const hash = createHash("sha256");
    function add(numbers: number[]) {
      if (!numbers.every(Number.isFinite)) throw Error("Nonfinite pose at " + t);
      hash.update(new Float64Array(numbers));
    }
    stage.traverseVisible(node => {
      if (!(node instanceof T.Mesh)) return;
      for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
        const uniforms=material.uniforms;
        if (uniforms?.effectAlpha) add([uniforms.effectAlpha.value]);
        if (uniforms?.tint) add(uniforms.tint.value.toArray());
      }
      if (!(node instanceof T.SkinnedMesh)) {
        const geo=node.geometry, sprites=geo instanceof T.InstancedBufferGeometry;
        const stream=geo.getAttribute(sprites ? "center" : "position");
        if (!(stream instanceof T.InterleavedBufferAttribute)) return;
        const beam=geo.name==="channel-beams";
        const n=sprites ? geo.instanceCount : beam ? 4*geo.drawRange.count/6 : 2*(1+geo.drawRange.count/6);
        const values=stream.data.array.subarray(0,n*stream.data.stride);
        if (!values.every(Number.isFinite)) throw Error("Nonfinite spell geometry at "+t);
        add([...node.matrixWorld.elements,n]);
        hash.update(values);
        if (!checkpoints.has(t)) {
          if (sprites) particles+=n;
          else if (beam) beamBatches++;
          else ribbons++;
        }
        return;
      }
      add(node.matrixWorld.elements);
      for (const bone of node.skeleton.bones) add(bone.matrixWorld.elements);
      for (const material of node.material) {
        const {opacity,glowWeight} = material.uniforms;
        add([Number(material.visible), opacity.value,...(glowWeight ? [glowWeight.value] : [])]);
      }
    });
    const signature = hash.digest("hex");
    if (checkpoints.has(t) && checkpoints.get(t) !== signature)
      throw Error("Rig or material changed after seeking to " + t + "ms");
    checkpoints.set(t, signature);
  }
  // Sample the whole timeline to exercise sparse actors and fast transient effects.
  for (let t = 0; t <= scene.duration; t += intervalMs) frame(t, true);
  const ordered = [...times].sort((a,b) => a-b);
  for (const t of ordered) frame(t, false);
  for (const t of ordered.reverse()) frame(t, false);
  return { intervalMs, playerTimes: count, positioned: visible, modeled: modelTimes,
    absent, bossTimes, bossGaps, actorDisplays: appeared.size, effectStyles:styles.size, identicalRigChecks: checkpoints.size,
    checkpointParticles:particles, checkpointRibbons:ribbons, checkpointBeamBatches:beamBatches };
}
