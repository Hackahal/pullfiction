// node tools/check-billboards.ts --pack DIRECTORY [--log FOREVER_EXPORT.json]
// No GPU or uploaded assets. Sample the production skin and its weighted vertices.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { Box3, Euler, Matrix4, PerspectiveCamera, Quaternion, Texture, Vector3 } from "three";
import { readTimeline } from "../src/animation.ts";
import { readPull } from "../src/log.ts";
import { readModel } from "../src/model.ts";
import { modelDraws } from "../src/model-assets.ts";
import { readSkin, supportsBatch } from "../src/skin.ts";
import { readVisuals } from "../src/spell-visuals.ts";
import { openPack } from "./pack.ts";

const { values } = parseArgs({options: {pack: {type: "string"}, log: {type: "string"}}});
if (!values.pack) throw Error("Supply --pack DIRECTORY [--log FOREVER_EXPORT.json]");
const pack = openPack(values.pack);
const shields = [166342, 165961], prayer = 166656;
const required = [...shields, prayer];
const candidates = new Map<number, number>();
if (values.log) {
  const input = JSON.parse(readFileSync(values.log, "utf8").replace(/^\uFEFF/, ""));
  const raw = input.replay ?? input;
  const spells = JSON.parse(pack.read("catalog:spells").toString("utf8"));
  assert.equal(spells.source.buildKey, pack.build.buildKey);
  const items = JSON.parse(pack.read("catalog:items").toString("utf8"));
  for (const effect of readVisuals(raw, readPull(raw, 72), spells, (id, animation=0) => {
    const key = "model:id:" + id;
    if (pack.has(key)) return readTimeline(pack.read(key)).sequences.find(s => s.id===animation && !s.variation)?.duration;
  }, {items})) candidates.set(effect.fileDataID, effect.scale);
} else for (const id of required) candidates.set(id, 1);

const cameras = [new Euler(), new Euler(Math.PI / 2, 0, 0), new Euler(1, -2, 0.6), new Euler(-0.2, 0.7, -1.5)];
const projection = new PerspectiveCamera(42, 1, 0.2, 200).projectionMatrix;
const texture = new Texture();
const checked = new Set<number>();
const unsupported: number[] = [];
let meshes = 0, spherical = 0, fixed = 0, cylindrical=0, projected = 0, minDot = 1;
for (const [id, scale] of candidates) {
  const key = "model:id:" + id;
  if (!pack.has(key)) continue;
  const bytes = pack.read(key);
  const model = readModel(bytes);
  const draws = modelDraws(model, {});
  if (!draws.length || draws.length !== model.batches.length ||
      draws.some(d=>d.keys.some(k=>!pack.has(k)))) continue;
  if (!draws.every(d=>supportsBatch(d.batch))) { unsupported.push(id); continue; }
  meshes++;
  const bounds = new Box3(), point = new Vector3();
  for (const i of model.indices) bounds.expandByPoint(point.fromArray(model.positions, 3 * i));
  const [depth, width] = bounds.getSize(point).toArray().sort((a, b) => a - b);
  if (!width || depth > 0.02 * width) continue;
  const rig = readSkin(bytes).spawn({scale}, () => texture);
  assert.ok(rig, "No drawable skin for " + id);
  checked.add(id);
  const barrier = shields.includes(id);
  assert.equal(!!rig.billboard, barrier, "Unexpected whole-mesh rotation on " + id);
  const bones = bytes.readUInt32LE(0x38);
  // An unrelated particle emitter may billboard while the mesh stays fixed.
  const facesCamera = barrier || model.indices.some(index => {
    for (let k=4*index; k<4*index+4; k++) {
      if (!model.boneWeights[k]) continue;
      for (let bone=model.boneIndices[k]; bone>=0; bone=bytes.readInt16LE(bones+108*bone+8))
        if (bytes.readUInt32LE(bones+108*bone+4)&8) return true;
    }
    return false;
  });
  // An upright parent can animate a child flat against the floor. The
  // authored root tracks camera azimuth, while pitch must never tilt it.
  const upright=!facesCamera && bytes.readInt16LE(bones+8)===-1 && (bytes.readUInt32LE(bones+4)&0x78)===0x40;
  if (id === prayer) assert.ok(upright, "Prayer of Healing must retain its Z-locked root");
  if (upright) cylindrical++;
  else if (!facesCamera) fixed++;
  else if (!barrier) spherical++;
  const reference: Vector3[] = [];
  for (const [index, angle] of cameras.entries()) {
    const camera = new Quaternion().setFromEuler(angle);
    const host = new Quaternion().setFromEuler(new Euler(0, 0, 1.3));
    const relative = host.invert().multiply(camera);
    const local = new Matrix4().makeRotationFromEuler(new Euler(0.1, 0.3, 1));
    rig.billboard?.(local, relative, scale);
    const inModel = new Quaternion().setFromRotationMatrix(local).invert().multiply(relative);
    const viewer=new Vector3(0,0,1).applyQuaternion(inModel);
    const undoYaw=new Matrix4().makeRotationZ(-Math.atan2(viewer.y,viewer.x));
    const view = new Matrix4().makeTranslation(0, 0, -24)
      .multiply(new Matrix4().makeRotationFromQuaternion(relative.clone().invert())).multiply(local).scale(rig.mesh.scale);
    let triangles = 0, cursor = 0;
    for (const t of [50, 200, 500, 1300]) {
      assert.ok(rig.animate(0, t, t, inModel), "No pose for " + id);
      const vertices = Array.from(model.indices, i =>
        rig.mesh.applyBoneTransform(i, new Vector3().fromArray(model.positions, 3 * i)));
      for (let k = 0; k < vertices.length; k += 3) {
        const [a, b, c] = vertices.slice(k, k + 3);
        if (!facesCamera) {
          for (const v of [a, b, c]) {
            if (upright) v.applyMatrix4(undoYaw);
            if (!index) reference.push(v);
            else assert.ok(v.distanceTo(reference[cursor++]) < 1e-6, "Decal rotated with camera " + id);
          }
          const normal = b.clone().sub(a).cross(c.clone().sub(a));
          if (normal.lengthSq() < 1e-12) continue;
          if (id === prayer) assert.ok(normal.normalize().z > 0.9, "Prayer no longer faces up");
          triangles++;
          continue;
        }
        a.applyMatrix4(view); b.applyMatrix4(view); c.applyMatrix4(view);
        const normal = b.clone().sub(a).cross(c.clone().sub(a));
        if (normal.lengthSq() < 1e-12) continue; // collapsed frame of a scale pulse
        const dot = normal.normalize().z;
        assert.ok(dot > 0.999, "Off-axis card " + id + " at " + t + "ms, view " + index);
        minDot = Math.min(minDot, dot);
        a.applyMatrix4(projection); b.applyMatrix4(projection); c.applyMatrix4(projection);
        assert.ok(b.sub(a).cross(c.sub(a)).z > 0, "Back-facing projected triangle " + id);
        triangles++;
      }
    }
    assert.ok(triangles, "No nondegenerate triangles for " + id);
    if (facesCamera) projected += triangles;
  }
}
for (const id of required) assert.ok(checked.has(id), "Missing required effect " + id);
console.log({ build: pack.build.version, meshes, planar: checked.size, shields, spherical, cylindrical, fixed, unsupported,
  cameraAngles: cameras.length, projected, minDot });
