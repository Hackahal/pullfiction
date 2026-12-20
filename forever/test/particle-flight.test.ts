import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import { readParticles } from "../src/particles.ts";

// Synthetic PFM1 with the two inclusive ranges emitted by the adapter.
// The control repeats physical constants explicitly in the flight band.
function fixture(options: {
  global?: boolean; burst?: boolean; zSource?: number; rateVar?: number;
  repeat?: boolean; rate?: number; life?: number; gate?: number; clip?: number;
  single?: boolean; local?: boolean; delay?: boolean; interpolate?: boolean;
  latitude?: number; width?: number; flightSpeed?: number; flightRate?: number;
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
  b.writeUInt16LE(options.clip ?? 144, clips + 68);
  b.writeUInt32LE(168, clips + 72);
  b.writeUInt32LE(334, clips + 76);
  b.writeInt16LE(-1, table(0x34, 1, 108) + 8);
  const texture = table(0x5c, 1, 16), path = "__classic/10.blp\0";
  b.write(path, table(texture + 8, path.length, 1));
  const p = table(0x13c, 1, 504);
  b.writeUInt32LE(options.local ? 0x10 : options.burst ? 0x8000 : 0, p + 4);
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
  const physical = [2, .35, options.latitude ?? Math.PI, 2*Math.PI, 0, options.life ?? .75,
    options.rate ?? 20, 0, options.width ?? 0, 255];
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
  b.writeFloatLE(options.rateVar ?? 0, extension + 4);
  b.writeFloatLE(options.zSource ?? 0, extension + 148);
  b.writeUInt32LE(1, extension + 156); // EXP2 overrides legacy Z.
  end += 248;
  b.write("PFP6", end);
  b.writeUInt32LE(extension, end + 4);
  b.writeUInt32LE(1, end + 8);
  return readParticles(b.subarray(0, end + 12));
}

function travel(def: ReturnType<typeof fixture>) {
  const cloud = def.spawn(() => new T.Texture());
  const path = (now: number) => new T.Matrix4().makeTranslation((now - 3000) * .04, 0, 0);
  return (ms: number, clip = 144) => {
    const current = path(3000 + Math.min(ms, 465));
    if (!cloud.sample(ms, 3000 + ms, 42, 465, clip, undefined,
      { current, inverse: current.clone().invert(), at: path })) return [];
    const { geometry } = cloud.mesh.children[0] as T.Mesh<T.InstancedBufferGeometry>;
    const center = geometry.getAttribute("center") as T.InterleavedBufferAttribute;
    return Array.from(center.data.array.slice(0, geometry.instanceCount * center.data.stride));
  };
}

test("static point sparks follow birth positions and decay like explicitly keyed flight", () => {
  for (const profile of [{ rate: 20, life: 1.1 }, { rate: 6.7, life: .75 }]) {
    const sample = travel(fixture(profile)), control = travel(fixture({...profile, repeat:true}));
    const frame = sample(400);
    assert.ok(frame.length > 0 && frame[0] < -5);
    for (const ms of [90, 400, 465, 730, 1170, 1600, 220]) assert.deepEqual(sample(ms), control(ms));
    assert.deepEqual(sample(400), frame);
    assert.deepEqual(sample(400, 0), control(400, 0));
    assert.deepEqual(sample(1600), []);
  }
});

test("do not infer flight from a zero rate alone or override visibility and authored motion", () => {
  for (const options of [{gate:0}, {gate:1}, {delay:true}, {interpolate:true}, {local:true},
    {single:true}, {width:.1}, {latitude:.1}, {flightSpeed:1}, {life:1}, {rate:0}, {rate:150}, {burst:true},
    {zSource:1}, {global:true}]) {
    assert.equal(fixture(options).supports(144), false, JSON.stringify(options));
  }
  for (const clip of [158, 159]) assert.equal(fixture({clip}).supports(clip), false);
  assert.equal(fixture({repeat:true, gate:0}).supports(144), false);
  assert.equal(fixture({repeat:true, flightRate:0}).supports(144), false);
  // Rate variation can itself permit an occasional birth at zero base rate.
  assert.deepEqual(travel(fixture({rateVar:1}))(400), travel(fixture({rateVar:1, rate:0}))(400));
  const stopped = travel(fixture({repeat:true, flightSpeed:0}))(400);
  assert.ok(stopped.length && stopped[1] === 0 && stopped[2] === 0);
});
