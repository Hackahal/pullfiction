import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import { particleMode } from "../src/particle-sprites.ts";
import { readParticles } from "../src/particles.ts";

// Three inclusive sequence bands. The reference explicitly repeats the
// physical keys instead of padding them with the adapter's bind values.
type Options = {
  repeat?: boolean; glow?: boolean; stationary?: boolean; end?: number; gate?: number;
  rate?: number; stop?: number; stepRate?: boolean; speed?: number; width?: number;
  delay?: boolean; interpolate?: boolean; global?: boolean; local?: boolean; burst?: boolean;
  single?: boolean; exp2?: boolean; angle?: number; life?: number; rateVar?: number;
};
function fixture(o: Options = {}) {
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
  if (o.global) b.writeUInt32LE(500, table(0x14, 1, 4));
  const clips = table(0x1c, 3, 68), starts = [0,301,1302];
  for (const [i,id] of [0,158,o.end ?? 159].entries()) {
    b.writeUInt16LE(id, clips + 68*i);
    b.writeUInt32LE(starts[i], clips + 68*i + 4);
    b.writeUInt32LE(starts[i] + [300,1000,266][i], clips + 68*i + 8);
  }
  b.writeInt16LE(-1, table(0x34, 1, 108) + 8);
  const texture = table(0x5c, 1, 16), path = "__classic/10.blp\0";
  b.write(path, table(texture + 8, path.length, 1));
  const p = table(0x13c, 1, 504);
  b.writeUInt32LE(o.burst ? 0x8000 : o.glow || o.local ? 0x10 : 0, p + 4);
  b.writeUInt16LE(o.glow ? 4 : 7, p + 40);
  b.writeUInt16LE(o.glow ? 1 : 2, p + 42);
  b.writeFloatLE(1, p + 388);
  function track(offset: number, values: number[]) {
    const at = p + offset, gate = offset === 476, global = offset === 80 && o.global;
    if (offset === 220 ? !o.stepRate : offset === 108 && o.interpolate) b.writeUInt16LE(1, at);
    b.writeInt16LE(global ? 0 : -1, at + 2);
    const ranges = table(at + 4, global ? 1 : 3, 8);
    const times = table(at + 12, 3, 4), keys = table(at + 20, 3, gate ? 1 : 4);
    if (global) b.writeUInt32LE(2, ranges + 4);
    values.forEach((v, i) => {
      if (!global) {
        b.writeUInt32LE(i, ranges + 8*i);
        b.writeUInt32LE(i, ranges + 8*i + 4);
      }
      b.writeUInt32LE(starts[i] + (i === 1 && offset === 52 && o.delay ? 1 : 0), times + 4*i);
      if (gate) b[keys + i] = v;
      else b.writeFloatLE(v, keys + 4*i);
    });
  }
  const values = o.glow ? [0,1,Math.PI/6,2*Math.PI,0,.2,20,.05,.05,0] :
    [o.stationary ? 0 : .55,.02,Math.PI/2,o.angle ?? Math.PI/2,0,o.life ?? (o.stationary ? .4 : .5),
      o.stationary ? 20 : 10,0,.28,0];
  values.forEach((v, i) => {
    const offset = 52 + i*28, bind = offset === 192 ? 1 : 0;
    const keyed = offset === 52 ? o.speed : offset === 276 ? o.width : undefined;
    track(offset, offset === 220 ? [v, o.rate ?? v, o.stop ?? 0] : [v, keyed ?? (o.repeat ? v : bind), bind]);
  });
  if (o.gate !== undefined) track(476, [1,o.gate,0]);
  const extension = end;
  b.writeFloatLE(o.glow ? 0 : o.stationary ? .1 : .06, extension);
  b.writeFloatLE(o.rateVar ?? 0, extension + 4);
  b.writeUInt32LE(o.glow || o.single ? 0 : 0x10000000, extension + 76);
  b.writeFloatLE(1, extension + 132);
  b.writeFloatLE(1, extension + 136);
  if (o.exp2) b.writeUInt32LE(1, extension + 156);
  end += 248;
  b.write("PFP6", end);
  b.writeUInt32LE(extension, end + 4);
  b.writeUInt32LE(1, end + 8);
  return readParticles(b.subarray(0, end + 12));
}

function sample(def: ReturnType<typeof fixture>) {
  const cloud = def.spawn(() => new T.Texture());
  const path = (t: number) => new T.Matrix4().makeTranslation((t - 3000) * .015, 0, 0);
  return (ms: number, clip = 158) => {
    const current = path(3000 + Math.min(ms, 1700));
    if (!cloud.sample(ms, 3000 + ms, 42, 1700, clip, undefined,
      { current, inverse: current.clone().invert(), at: path })) return [];
    const { geometry } = cloud.mesh.children[0] as T.Mesh<T.InstancedBufferGeometry>;
    const center = geometry.getAttribute("center") as T.InterleavedBufferAttribute;
    return Array.from(center.data.array.slice(0, geometry.instanceCount * center.data.stride));
  };
}

test("hold wakes and glow match explicit physical keys across motion, decay and seeks", () => {
  const previous = particleMode();
  try {
    for (const mode of ["cpu","compute","compare"] as const) {
      particleMode(mode);
      for (const options of [{}, {stationary:true}, {glow:true}]) {
        const def = fixture(options), control = fixture({...options, repeat:true});
        assert.deepEqual(def.keys, control.keys);
        assert.equal(def.tailMs, control.tailMs);
        assert.ok(def.tailMs < 600);
        const actual = sample(def), expected = sample(control);
        const frame = actual(1550);
        assert.ok(frame.length);
        for (const ms of [125, 800, 1550, 1700, 1800, 2300, 400]) assert.deepEqual(actual(ms), expected(ms));
        assert.deepEqual(actual(1550), frame);
        assert.deepEqual(actual(250, 0), expected(250, 0));
        assert.deepEqual(actual(250, 159), []);
        assert.deepEqual(actual(2300), []);
      }
    }
  } finally {
    particleMode(previous);
  }
});

test("retain authored stops, motion and nonmatching hold layouts", () => {
  for (const options of [{rate:0}, {gate:0}]) assert.equal(fixture(options).supports(158), false);
  for (const options of [{end:144}, {rate:5}, {stop:2}, {stepRate:true}, {gate:1}, {delay:true},
    {interpolate:true}, {global:true}, {speed:1}, {width:.1}, {local:true}, {burst:true}, {single:true},
    {exp2:true}, {angle:1}, {life:1}, {rateVar:.1}, {glow:true, width:.1}]) {
    assert.ok(fixture(options).tailMs >= 1000, JSON.stringify(options));
  }
  // An authored zero amid explicitly repeated hold keys must stay stationary.
  const previous = particleMode();
  try {
    particleMode("compute");
    const still = sample(fixture({repeat:true, speed:0}))(900);
    assert.ok(still.length);
    for (let i = 0; i < still.length; i += 25)
      assert.ok(still.slice(i+3, i+6).every(v => v === 0));
    const moving = sample(fixture({repeat:true}))(900);
    assert.ok(moving.some((v,i) => i%25 >= 3 && i%25 < 6 && v !== 0));
  } finally {
    particleMode(previous);
  }
});
