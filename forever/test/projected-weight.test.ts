import assert from "node:assert/strict";
import test from "node:test";
import { readEffectData } from "../src/effect-data.ts";

function fixture(first = 22937) {
  const b = Buffer.alloc(1024);
  b.write("MD20");
  b.writeUInt32LE(256, 4);
  b.write("PFM1", 0x144);
  b.writeUInt32LE(1, 0x148);
  let end = 0x14c;
  function table(p: number, stride: number, count = 1) {
    b.writeUInt32LE(count, p);
    b.writeUInt32LE(end, p+4);
    end += stride*count;
    return end - stride*count;
  }
  b.writeUInt32LE(3000, table(0x14, 4));
  const clips = table(0x1c, 68, 3);
  const starts = [100, 1100, 2100];
  starts.forEach((start, i) => {
    const p = clips + 68*i;
    b.writeUInt16LE([0,158,159][i], p);
    b.writeUInt32LE(start, p+4);
    b.writeUInt32LE(start+900, p+8);
    b.writeUInt32LE(0x20, p+16);
  });
  function track(p: number, keys: number[][]) {
    const count = keys.flat().length;
    b.writeInt16LE(-1, p+2);
    const ranges = table(p+4, 8, 3), times = table(p+12, 4, count), values = table(p+20, 2, count);
    let k = 0;
    keys.forEach((row, i) => {
      b.writeUInt32LE(k, ranges+8*i);
      row.forEach((v, j) => {
        b.writeUInt32LE(starts[i]+900*j, times+4*k);
        b.writeInt16LE(v, values+2*k++);
      });
      b.writeUInt32LE(k-1, ranges+8*i+4);
    });
    return { ranges, times, values };
  }
  const alpha = table(0x54, 56)+28;
  track(alpha, [[0,32767],[32767],[32767,0]]);
  b.writeUInt16LE(1, alpha);
  const weight = table(0x64, 28);
  const { ranges, times, values } = track(weight, [[first],[32767],[32767]]);
  table(0xa4, 2);
  const material = table(0x84, 4);
  b.writeUInt16LE(4, material+2);
  const batch = table(table(0x4c, 44)+32, 24, 3);
  b[batch] = 13;
  b.writeUInt16LE(16, batch+2);
  b.writeUInt16LE(1, batch+14);
  b.copy(b, batch+24, batch, batch+24);
  b.copy(b, batch+48, batch, batch+24);
  b[batch+48] &= ~4;
  return { b, clips, weight, ranges, times, values, material, batch };
}

test("projected additive weights survive birth, hold, decay and reverse seeks", () => {
  for (const first of [22937, 9830]) {
    const { b } = fixture(first), original = Buffer.from(b);
    const { sample, sameTracks } = readEffectData(b);
    const w = first / 32767;
    assert.equal(sameTracks(0, 1), true);
    assert.equal(sameTracks(0, 2), false);
    for (const [clip, ms, fade] of [[0,0,0],[0,450,.5],[158,0,1],[158,4500,1],
      [159,450,.5],[0,450,.5],[158,0,1]]) {
      const [a, copy, plain] = sample(clip, ms, 12345)!.batches;
      assert.equal(a.weights[0], w);
      assert.equal(a.opacity, fade*w);
      assert.equal(copy.opacity, a.opacity);
      assert.equal(plain.weights[0], clip === 0 ? w : 1);
    }
    assert.deepEqual(b, original);
  }
});

test("leave other materials, clips and authored keys alone", () => {
  const changes: ((f: ReturnType<typeof fixture>) => void)[] = [
    ({ b, batch }) => b[batch] &= ~4,
    ({ b, batch }) => b.writeUInt16LE(0, batch+2),
    ({ b, batch }) => b.writeUInt16LE(2, batch+14),
    ({ b, material }) => b.writeUInt16LE(2, material+2),
    ({ b, clips }) => b.writeUInt16LE(1, clips+2),
    ({ b, clips }) => b.writeUInt16LE(42, clips+136),
    ({ b, clips }) => b.writeUInt32LE(0, clips+16),
    ({ b, weight }) => b.writeUInt16LE(1, weight),
    ({ b, times }) => b.writeUInt32LE(101, times),
    ({ b, ranges }) => b.writeUInt32LE(1, ranges+4),
    ({ b, values }) => b.writeInt16LE(0, values),
    ({ b, values }) => b.writeInt16LE(17000, values+4),
  ];
  for (const change of changes) {
    const f = fixture();
    change(f);
    assert.equal(readEffectData(f.b).sample(158, 300)!.batches[0].weights[0], 1, String(change));
  }
  const { b, values } = fixture();
  b.writeInt16LE(12345, values+2);
  assert.equal(readEffectData(b).sample(158, 0)!.batches[0].weights[0], 12345/32767);
});

test("global weights keep their own clock and missing bindings stay opaque", () => {
  const { b, weight, ranges, batch } = fixture();
  b.writeInt16LE(0, weight+2);
  b.writeUInt32LE(1, weight+4);
  b.writeUInt32LE(2, ranges+4);
  b.writeUInt16LE(0xffff, batch+20);
  const { sample } = readEffectData(b);
  assert.deepEqual(sample(158, 0, 100)!.batches[0].weights, []);
  assert.equal(sample(158, 0, 100)!.batches[0].opacity, 1);
  assert.equal(sample(158, 0, 100)!.batches[1].weights[0], 22937/32767);
  assert.equal(sample(158, 0, 2100)!.batches[1].weights[0], 1);
});
