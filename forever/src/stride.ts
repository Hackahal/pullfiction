import { Matrix4, Vector3 } from "three";
import { readTimeline } from "./animation.ts";

function skeleton(bytes: Uint8Array, withHead: boolean) {
  const { table, u, h, signed, f } = readTimeline(bytes);
  const bones = table(0x34, 108), count = u(0x34), keys = table(0x3c, 2);
  function key(id: number) {
    if (id >= u(0x3c)) return -1;
    const index = h(keys + 2*id);
    return index < count && u(bones + 108*index) === id ? index : -1;
  }
  const spine = key(4), head = withHead ? key(6) : -1;
  if (spine < 0 || (withHead && head < 0)) return;
  const parent = (p: number) => signed(bones + 108*p + 8);

  // Every bone inherits root yaw. SpineLow and Head counter-rotate their
  // respective subtrees, so hand and helmet sockets follow the same joints.
  const branch = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
    let turns = 0;
    for (let p = i; p !== -1; p = parent(p)) {
      if (p < 0 || p >= count || ++turns > count) return;
      if (p === spine || p === head) branch[i]++;
    }
  }
  if (withHead && branch[head] !== 2) return;
  function pivot(j: number) {
    const p = bones + 108*j + 96;
    return new Vector3(f(p), f(p+4), f(p+8));
  }
  return { count, branch, spine, head, pivot, waist: parent(spine) };
}

/** Reparent the sampled SpineLow subtree to the gait's animated waist.
 * The two poses must be separate buffers from the same model. Apply before stride. */
export function upperBody(bytes: Uint8Array) {
  const rig = skeleton(bytes, false);
  if (!rig || rig.waist < 0) return () => false;
  const { count, branch, waist } = rig;
  const align = new Matrix4();
  return (pose: Matrix4[], overlay: Matrix4[]) => {
    if (pose === overlay || pose.length !== count || overlay.length !== count) return false;
    if (!overlay[waist].determinant()) return false;
    align.copy(overlay[waist]).invert().premultiply(pose[waist]);
    for (let i = 0; i < count; i++) {
      if (branch[i]) pose[i].multiplyMatrices(align, overlay[i]);
    }
    return true;
  };
}

/** Match Benilla's unmounted strafe twist while the mesh keeps its aim yaw.
 * The body offset is in radians. Apply once to a fresh model-space pose. */
export function stride(bytes: Uint8Array) {
  const rig = skeleton(bytes, true);
  if (!rig) return () => false;
  const { count, branch, spine, head } = rig;
  const joints = [spine, head], pivots = joints.map(rig.pivot);
  const transforms = [new Matrix4(), new Matrix4(), new Matrix4()];
  const center = new Vector3(), turn = new Matrix4();
  const cap = (angle: number) => Math.max(-Math.PI/4, Math.min(Math.PI/4, angle));
  return (pose: Matrix4[], angle: number) => {
    if (!angle || !Number.isFinite(angle) || pose.length !== count) return false;
    transforms[0].makeRotationZ(angle);
    const gap = Math.atan2(-Math.sin(angle), Math.cos(angle));
    const share = cap(gap/2);
    for (let i = 0; i < joints.length; i++) {
      // Compose in the original pose's coordinates before mutating any bone.
      center.copy(pivots[i]).applyMatrix4(pose[joints[i]]);
      turn.makeRotationZ(i ? cap(gap - share) : share);
      const { x, y } = center;
      center.applyMatrix4(turn);
      turn.setPosition(x - center.x, y - center.y, 0);
      transforms[i+1].multiplyMatrices(transforms[i], turn);
    }
    for (let i = 0; i < count; i++) pose[i].premultiply(transforms[branch[i]]);
    return true;
  };
}
