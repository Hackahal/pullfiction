import { Box3, Matrix4, Quaternion, Vector3 } from "three";
import type { Model } from "./model.ts";
import { modelView } from "./field-view.ts";

// M2 X points at the viewer, Y goes right and Z goes up. Three's local
// camera axes for those directions are +Z, +X and +Y respectively.
const screen = new Quaternion(-0.5, -0.5, -0.5, 0.5);

/** Compile once per parsed skin. Apply to a fresh effect socket before
 * multiplying by the spell's scale. Spherical bones already face the camera
 * in readAnimation. Ground decals and volumetric effects keep their frames. */
export function spellBillboard(bytes: Uint8Array, model: Model) {
  const data = modelView(bytes);
  const count = data.getUint32(0x34, true), offset = data.getUint32(0x38, true);
  if (!count || offset + count * 108 > bytes.length || !model.indices.length) return;
  // Only a single Z-locked root (0x40) carrying the entire effect. Do not
  // rotate unrelated geometry because one of its joints is a billboard.
  let root = false;
  for (let i = 0; i < count; i++) {
    const p = offset + i * 108;
    const kind = data.getUint32(p + 4, true) & 0x78;
    if (data.getInt16(p + 8, true) < 0) {
      if (root || kind !== 0x40) return;
      root = true;
    } else if (kind) return;
  }
  if (!root) return;
  const bounds = new Box3(), point = new Vector3();
  for (const index of model.indices) bounds.expandByPoint(point.fromArray(model.positions, index * 3));
  const { x, y, z } = bounds.getSize(point);
  if (Math.min(y, z) <= 0 || x > 0.0001 * Math.min(y, z)) return;

  // A vertical bind pose can become a ground decal through one fixed joint
  // key. Only rotations around the card normal keep it a screen-space sheet.
  for (let i = 0; i < count; i++) {
    const track = offset + i * 108 + 40;
    const keys = data.getUint32(track + 20, true), start = data.getUint32(track + 24, true);
    if (keys && start + keys * 16 > bytes.length) return;
    for (let k = 0; k < keys; k++) {
      const p = start + k * 16;
      if (Math.hypot(data.getFloat32(p + 4, true), data.getFloat32(p + 8, true)) > 0.0001) return;
    }
  }

  // A cylindrical sheet disappears edge-on in a top-down raid view. Allow
  // pitch on these flat sheets only, tilting around the visual center so a
  // feet-attached shield stays centered on the actor at every camera angle.
  const center = bounds.getCenter(new Vector3());
  const scale = new Vector3(), anchor = new Vector3(), rotation = new Quaternion();
  return (local: Matrix4, cameraInHost: Quaternion, effectScale = 1) => {
    point.copy(center).multiplyScalar(effectScale);
    anchor.copy(point).applyMatrix4(local);
    scale.setFromMatrixScale(local);
    rotation.multiplyQuaternions(cameraInHost, screen);
    anchor.sub(point.multiply(scale).applyQuaternion(rotation));
    local.compose(anchor, rotation, scale);
  };
}
