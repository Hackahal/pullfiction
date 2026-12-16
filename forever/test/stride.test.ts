import assert from "node:assert/strict";
import test from "node:test";
import { Matrix4, Vector3 } from "three";
import { stride, upperBody } from "../src/stride.ts";

// Deliberately shuffled bone indices. Head, hand, spine, waist, foot, hat, pelvis.
const ids = [6, -1, 4, 26, -1, -1, 51];
const parents = [2, 2, 3, -1, 6, 0, 3];
const keys = 0x14c + 108*ids.length;
function model() {
  const b = Buffer.alloc(keys + 2*52);
  b.write("MD20");
  b.writeUInt32LE(256, 4);
  b.write("PFM1", 0x144);
  b.writeUInt32LE(1, 0x148);
  b.writeUInt32LE(ids.length, 0x34);
  b.writeUInt32LE(0x14c, 0x38);
  b.writeUInt32LE(52, 0x3c);
  b.writeUInt32LE(keys, 0x40);
  b.fill(255, keys);
  ids.forEach((id, i) => {
    const p = 0x14c + 108*i;
    b.writeInt32LE(id, p);
    b.writeInt16LE(parents[i], p+8);
    if (id >= 0) b.writeUInt16LE(i, keys+2*id);
    if (id === 4 || id === 6) b.writeFloatLE(1, p+96);
    if (id === 6) b.writeFloatLE(2, p+100);
  });
  return b;
}

const pose = () => ids.map(() => new Matrix4().makeTranslation(1, 0, 0));
function near(actual: Vector3, x: number, y: number) {
  assert.ok(actual.distanceTo(new Vector3(x, y, 0)) < 1e-10);
}
const facing = (m: Matrix4) => new Vector3(1, 0, 0).transformDirection(m);

test("strafe turns the feet, counter-turns the torso halfway and keeps the helmet aimed", () => {
  const m = pose();
  const steer = stride(model());
  assert.ok(steer(m, Math.PI/2));
  near(facing(m[4]), 0, 1);
  near(facing(m[1]), Math.SQRT1_2, Math.SQRT1_2);
  near(facing(m[5]), 1, 0);
  // Both animated pivots retain their positions relative to the parent joint.
  near(new Vector3(1, 0, 0).applyMatrix4(m[2]), 0, 2);
  near(new Vector3(1, 2, 0).applyMatrix4(m[0]), -Math.SQRT2, 2 + Math.SQRT2);
  assert.ok(m[5].equals(m[0]));
});

test("backpedal diagonals mirror the turn and both counter-rotations cap at 45 degrees", () => {
  const steer = stride(model()), right = pose(), far = pose();
  assert.ok(steer(right, -Math.PI/4));
  near(facing(right[4]), Math.SQRT1_2, -Math.SQRT1_2);
  near(facing(right[1]), Math.cos(Math.PI/8), -Math.sin(Math.PI/8));
  near(facing(right[0]), 1, 0);
  assert.ok(steer(far, 2*Math.PI/3));
  near(facing(far[0]), Math.cos(Math.PI/6), 0.5);
});

test("a cast keeps its hand transform relative to the moving waist, leaving gait and source intact", () => {
  const overlay = upperBody(model()), m = pose(), cast = pose();
  const waist = new Matrix4().makeRotationZ(Math.PI/2).setPosition(5, 6, 0);
  m[3].copy(waist);
  cast[3].makeTranslation(11, 0, 0);
  cast[1].makeTranslation(14, 0, 0);
  const source = cast.map(v => v.clone());
  assert.ok(overlay(m, cast));
  near(new Vector3().applyMatrix4(m[1]), 5, 9);
  near(facing(m[5]), 0, 1);
  assert.ok(m[3].equals(waist));
  assert.ok(m[4].equals(pose()[4]));
  assert.deepEqual(cast, source);
});

test("a missing head only disables steering, invalid hierarchies and poses do not partially apply", () => {
  const b = model(), m = pose();
  b.writeUInt16LE(0xffff, keys+2*6);
  assert.equal(stride(b)(m, 1), false);
  assert.ok(upperBody(b)(m, pose()));
  b.writeInt16LE(2, 0x14c + 108*2 + 8);
  assert.equal(upperBody(b)(m, pose()), false);
  assert.equal(stride(model())(m, NaN), false);
  assert.equal(upperBody(model())(m, m), false);
  assert.deepEqual(m, pose());
});
