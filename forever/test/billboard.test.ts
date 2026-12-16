import assert from "node:assert/strict";
import test from "node:test";
import { Euler, Matrix4, Quaternion, Vector3 } from "three";
import { spellBillboard } from "../src/billboard.ts";
import type { Model } from "../src/model.ts";

function joints(root = 0x40, child = 0) {
  const b = Buffer.alloc(0x14c + 216 + 7).subarray(7);
  b.writeUInt32LE(2, 0x34);
  b.writeUInt32LE(0x14c, 0x38);
  b.writeUInt32LE(root, 0x14c + 4);
  b.writeInt16LE(-1, 0x14c + 8);
  b.writeUInt32LE(child, 0x14c + 108 + 4);
  return b;
}

function sheet(): Model {
  return {
    positions: Float32Array.of(0.25, -1, -1, 0.25, 1, -1, 0.25, 1, 3, 0.25, -1, 3),
    indices: Uint16Array.of(0, 1, 2, 2, 3, 0), normals: new Float32Array(12), batches: [],
    uvs: [new Float32Array(), new Float32Array()], boneIndices: new Uint8Array(), boneWeights: new Uint8Array(),
  };
}

test("the barrier stays centered and front-facing through actor turns, camera roll and overhead views", () => {
  const mesh = sheet();
  const apply = spellBillboard(joints(), mesh);
  assert.ok(apply);
  const host = new Quaternion().setFromEuler(new Euler(0, 0, 2.3));
  const socket = new Matrix4().compose(new Vector3(1, 3, 5),
    new Quaternion().setFromEuler(new Euler(0.1, 0.4, -1)), new Vector3(2, 3, 4));
  const center = new Vector3(0.25, 0, 1).multiplyScalar(1.5).applyMatrix4(socket);
  for (const angles of [new Euler(), new Euler(Math.PI / 2, 0, 0), new Euler(-1, 0.4, 2.1)]) {
    const camera = new Quaternion().setFromEuler(angles);
    const local = socket.clone();
    apply(local, host.clone().invert().multiply(camera), 1.5);
    const at = (i: number) => new Vector3().fromArray(mesh.positions, 3 * i).multiplyScalar(1.5).applyMatrix4(local);
    assert.ok(at(0).lerp(at(2), 0.5).distanceTo(center) < 1e-10);
    const inView = (n: number) => at(n).sub(at(0)).applyQuaternion(host).applyQuaternion(camera.clone().invert());
    const right = inView(1), up = inView(3);
    assert.ok(right.distanceTo(new Vector3(9, 0, 0)) < 1e-10);
    assert.ok(up.distanceTo(new Vector3(0, 24, 0)) < 1e-10);
    assert.ok(right.cross(up).normalize().z > 0.99999);
  }
});

test("world decals, volumetric models and independent billboard joints retain their own orientation", () => {
  for (const flags of [0, 8, 16, 32]) assert.equal(spellBillboard(joints(flags), sheet()), undefined);
  assert.equal(spellBillboard(joints(0x40, 8), sheet()), undefined);
  const decal = sheet();
  decal.positions.set([1, 1, 0, -1, 1, 0, -1, -1, 0, 1, -1, 0]);
  assert.equal(spellBillboard(joints(), decal), undefined);
  const volume = sheet();
  volume.positions[0] += 0.2;
  assert.equal(spellBillboard(joints(), volume), undefined);
});

test("a child joint tilting the card to the ground takes precedence over its upright bind pose", () => {
  const b = Buffer.concat([joints(), Buffer.alloc(16)]);
  const rotation = 0x14c + 108 + 40, key = b.length - 16;
  b.writeUInt32LE(1, rotation + 20);
  b.writeUInt32LE(key, rotation + 24);
  b.writeFloatLE(Math.sin(40 * Math.PI / 180), key + 4);
  b.writeFloatLE(Math.cos(40 * Math.PI / 180), key + 12);
  assert.equal(spellBillboard(b, sheet()), undefined);
  b.writeFloatLE(b.readFloatLE(key + 4), key);
  b.writeFloatLE(0, key + 4);
  assert.ok(spellBillboard(b, sheet()));
});
