import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import { readParticles } from "../src/particles.ts";

// Two sequence ranges, with either the adapter's bind defaults or an
// explicit copy of the static values in the flight slot.
function spray(rate: number, side: number, latitude: number, options: {
  repeat?: boolean; gate?: number; flightRate?: number; flightSpeed?: number;
  width?: number; local?: boolean; burst?: boolean; interpolate?: boolean; delay?: boolean;
  zSource?: number; global?: boolean; single?: boolean;
} = {}) {
  const b = Buffer.alloc(4096);
  b.write("MD20");
  b.writeUInt32LE(256, 4);
  b.write("PFM1", 0x144);
  b.writeUInt32LE(1, 0x148);
  let end = 0x14c;
  function table(p: number, n: number, stride: number) {
    b.writeUInt32LE(n, p);
    b.writeUInt32LE(end, p + 4);
    end += n * stride;
    return end - n * stride;
  }
  if (options.global) b.writeUInt32LE(600, table(0x14, 1, 4));
  const clips = table(0x1c, 2, 68);
  b.writeUInt32LE(167, clips + 8);
  b.writeUInt16LE(144, clips + 68);
  b.writeUInt32LE(168, clips + 72);
  b.writeUInt32LE(334, clips + 76);
  b.writeInt16LE(-1, table(0x34, 1, 108) + 8);
  const texture = table(0x5c, 1, 16), path = "__classic/10.blp\0";
  b.write(path, table(texture + 8, path.length, 1));
  const p = table(0x13c, 1, 504);
  b.writeUInt32LE(options.local ? 0x10 : options.burst ? 0x8000 : 1, p + 4);
  b.writeUInt16LE(4, p + 40);
  b.writeUInt16LE(1, p + 42);
  b.writeFloatLE(1, p + 388);
  function track(offset: number, first: number, second: number) {
    const at = p + offset, gate = offset === 476;
    if (offset === 220 && options.interpolate) b.writeUInt16LE(1, at);
    const global = options.global && offset === 80;
    b.writeInt16LE(global ? 0 : -1, at + 2);
    const ranges = table(at + 4, global ? 1 : 2, 8), times = table(at + 12, 2, 4), keys = table(at + 20, 2, gate ? 1 : 4);
    if (global) b.writeUInt32LE(1, ranges + 4);
    else {
      b.writeUInt32LE(1, ranges + 8);
      b.writeUInt32LE(1, ranges + 12);
    }
    b.writeUInt32LE(offset === 220 && options.delay ? 169 : 168, times + 4);
    if (gate) b.set([first, second], keys);
    else {
      b.writeFloatLE(first, keys);
      b.writeFloatLE(second, keys + 4);
    }
  }
  const physical = [1.1, .5, latitude, 2 * Math.PI, 0, .4, rate, side, options.width ?? side, 255];
  physical.forEach((value, i) => {
    const offset = 52 + i*28;
    const keyed = offset === 52 ? options.flightSpeed : offset === 220 ? options.flightRate : undefined;
    track(offset, value, keyed ?? (options.repeat ? value : offset === 192 ? 1 : 0));
  });
  if (options.gate !== undefined) track(476, 1, options.gate);
  const extension = end;
  b.writeUInt32LE(options.single ? 0 : 0x70820001, extension + 76);
  b.writeFloatLE(1, extension + 132);
  b.writeFloatLE(1, extension + 136);
  b.writeFloatLE(options.zSource ?? 0, extension + 148);
  b.writeUInt32LE(1, extension + 156); // EXP2 overrides legacy Z.
  end += 248;
  b.write("PFP6", end);
  b.writeUInt32LE(extension, end + 4);
  b.writeUInt32LE(1, end + 8);
  return readParticles(b.subarray(0, end + 12));
}

function travel(def: ReturnType<typeof spray>) {
  const cloud = def.spawn(() => new T.Texture());
  const path = (now: number) => new T.Matrix4().makeTranslation((now - 3000) * .04, 0, 0);
  return (ms: number, clip = 144) => {
    const current = path(3000 + Math.min(ms, 465));
    if (!cloud.sample(ms, 3000 + ms, 42, 465, clip, undefined,
      { current, inverse: current.clone().invert(), at: path, flight: path })) return [];
    const { geometry } = cloud.mesh.children[0] as T.Mesh<T.InstancedBufferGeometry>;
    const center = geometry.getAttribute("center") as T.InterleavedBufferAttribute;
    return Array.from({ length: geometry.instanceCount }, (_, i) =>
      [center.getX(i), center.getY(i), center.getZ(i)]);
  };
}

test("static area sprays preserve authored rates, flight spacing, lifetime and random seeks", () => {
  for (const [rate, side, angle] of [[150, 1/36, 0], [250, 1/9, .061]]) {
    const model = spray(rate, side, angle);
    assert.deepEqual(model.indices(144), [0]);
    const sample = travel(model), control = travel(spray(rate, side, angle, {repeat:true}));
    const frame = sample(293);
    // Eighteen 60 Hz samples through 293 ms, including the opening tick.
    const count = rate * 18 / 60;
    assert.equal(frame.length, count);
    // After the opening tick the path is sampled at individual crossings.
    assert.ok(frame[0][0] < -11 && frame.at(-1)![0] > -1);
    const opening = Math.ceil(rate / 60);
    assert.ok(frame.slice(opening).every(([x], i) => x > frame[i + opening - 1][0]));
    for (const ms of [0, 93, 193, 293, 393, 465, 543, 843, 866, 293])
      assert.deepEqual(sample(ms), control(ms));
    assert.deepEqual(sample(293), frame);
    assert.deepEqual(sample(866), []);
    assert.deepEqual(sample(293, 0), control(293, 0));
  }
});

test("do not revive disabled, authored or unrelated area emitters", () => {
  for (const options of [{gate:0}, {gate:1}, {repeat:true, flightRate:0}, {flightSpeed:1},
    {local:true}, {burst:true}, {single:true}, {interpolate:true}, {global:true}, {delay:true},
    {zSource:1}, {width:0}, {width:.2}]) {
    assert.equal(spray(150, .1, 0, options).supports(144), false, JSON.stringify(options));
  }
  assert.equal(spray(150, .1, 0, {repeat:true, gate:0}).supports(144), false);
  assert.equal(spray(35, .1, .087).supports(144), false);
  assert.equal(spray(150, .1, Math.PI).supports(144), false);
  assert.equal(spray(150, 0, 0).supports(144), false);
});
