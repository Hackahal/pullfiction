import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import { readParticles } from "../src/particles.ts";

// A single synthetic PFP6 emitter. Compare the legacy padded shape with
// the same constants explicitly repeated in each sequence.
function fixture(options: {
  repeat?: boolean; animatedRadius?: boolean; disabled?: boolean; zeroRate?: boolean;
  shape?: number; hold?: number; longitude?: number[]; delayed?: boolean; interpolated?: boolean;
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
  const clips = table(0x1c, 3, 68);
  for (const [i, id] of [0, options.hold ?? 158, 159].entries()) {
    b.writeUInt16LE(id, clips + 68*i);
    b.writeUInt32LE(1001*i, clips + 68*i + 4);
    b.writeUInt32LE(1001*i + 1000, clips + 68*i + 8);
  }
  b.writeInt16LE(-1, table(0x34, 1, 108) + 8);
  const texture = table(0x5c, 1, 16), path = "__classic/10.blp\0";
  b.write(path, table(texture + 8, path.length, 1));
  const p = table(0x13c, 1, 504);
  b.writeUInt16LE(2, p + 40);
  b.writeUInt16LE(options.shape ?? 2, p + 42);
  b.writeFloatLE(1, p + 388);
  function track(offset: number, values: number[]) {
    const at = p + offset, gate = offset === 476;
    if (offset === 136 && options.interpolated) b.writeUInt16LE(1, at);
    b.writeInt16LE(-1, at + 2);
    const ranges = table(at + 4, 3, 8), times = table(at + 12, 3, 4), keys = table(at + 20, 3, gate ? 1 : 4);
    values.forEach((v, i) => {
      b.writeUInt32LE(i, ranges + 8*i);
      b.writeUInt32LE(i, ranges + 8*i + 4);
      b.writeUInt32LE(1001*i + (i === 1 && offset === 136 && options.delayed ? 1 : 0), times + 4*i);
      if (gate) b[keys + i] = v;
      else b.writeFloatLE(v, keys + 4*i);
    });
  }
  const constant = (v: number, bind = 0) => options.repeat ? [v,v,v] : [v,bind,bind];
  track(52, [4,0,0]); // Deliberately stationary during hold.
  track(108, constant(.2));
  track(136, options.longitude ?? constant(Math.PI));
  track(164, constant(1));
  track(192, constant(2, 1));
  track(220, [60, options.zeroRate ? 0 : 60, 0]);
  track(248, options.animatedRadius ? [2,3,0] : constant(2));
  track(276, options.animatedRadius ? [2,3,0] : constant(2));
  track(476, [1, options.disabled ? 0 : 1, 0]);
  const extension = end;
  b.writeFloatLE(1, extension + 132);
  b.writeFloatLE(1, extension + 136);
  end += 248;
  b.write("PFP6", end);
  b.writeUInt32LE(extension, end + 4);
  b.writeUInt32LE(1, end + 8);
  const def = readParticles(b.subarray(0, end + 12));
  const cloud = def.spawn(() => new T.Texture());
  return (t: number, clip = options.hold ?? 158) => {
    if (!cloud.sample(t, t + 3000, 42, 2500, clip)) return [];
    const { geometry } = cloud.mesh.children[0] as T.Mesh<T.InstancedBufferGeometry>;
    const a = geometry.getAttribute("center");
    return Array.from({ length: geometry.instanceCount }, (_, i) => [a.getX(i), a.getY(i), a.getZ(i)]);
  };
}

test("spherical hold restores the constant sweep, gravity and lifetime across seeks", () => {
  for (const animatedRadius of [false, true]) {
    const sample = fixture({animatedRadius}), reference = fixture({animatedRadius, repeat:true});
    const frame = sample(1600);
    assert.ok(frame.length > 90);
    for (const sign of [-1, 1]) assert.ok(frame.some(([x]) => sign*x > (animatedRadius ? 2.8 : 1.8)));
    assert.ok(frame.every(([x,y]) => Math.hypot(x,y) <= (animatedRadius ? 3 : 2) + 1e-5));
    for (const t of [100, 1600, 3100, 200]) assert.deepEqual(sample(t), reference(t));
    assert.deepEqual(sample(1600), frame);
    assert.deepEqual(sample(250, 0), reference(250, 0));
    assert.deepEqual(sample(250, 159), []);
  }
});

test("phase-specific gates and rate keys still stop births", () => {
  assert.deepEqual(fixture({disabled:true})(500), []);
  assert.deepEqual(fixture({zeroRate:true})(500), []);
});

test("leave other shapes, clips, partial sweeps and explicitly keyed tracks alone", () => {
  for (const options of [{shape:1}, {hold:144}, {longitude:[1,0,0]}, {longitude:[Math.PI,0,1]},
    {delayed:true}, {interpolated:true}]) {
    const points = fixture(options)(1600);
    assert.equal(points.length, 60);
    assert.ok(points.every(([x,y,z]) => x === 0 && y === 0 && z === 0));
  }
});
