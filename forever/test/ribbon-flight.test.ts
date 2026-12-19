import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import { readRibbons } from "../src/ribbons.ts";

// Synthetic PFM1 with the two flight layouts and a quarter-turn bone.
// Local Y lies along the missile path, so width alone cannot give area.
function fixture(companion = false) {
  const b = Buffer.alloc(4096);
  b.write("MD20");
  b.writeUInt32LE(256, 4);
  b.write("PFM1", 0x144);
  b.writeUInt32LE(1, 0x148);
  let cursor = 0x14c;
  function table(p: number, n: number, stride: number) {
    b.writeUInt32LE(n, p);
    b.writeUInt32LE(cursor, p + 4);
    cursor += n * stride;
    return cursor - n * stride;
  }
  const ids = companion ? [0, 144] : [0, 144, 191, 191, 198];
  const clips = table(0x1c, ids.length, 68);
  const starts = [0, 168, 335, 1336, 2337];
  ids.forEach((id, i) => {
    const at = clips + 68 * i;
    b.writeUInt16LE(id, at);
    b.writeUInt16LE(i === 3 ? 1 : 0, at + 2);
    b.writeUInt32LE(starts[i], at + 4);
    b.writeUInt32LE(starts[i] + [167, 166, 1000, 1000, 400][i], at + 8);
  });
  const bone = table(0x34, 1, 108);
  b.writeInt16LE(-1, bone + 8);
  const tex = table(0x5c, 1, 16), path = "__classic/10.blp";
  b.write(path, table(tex + 8, path.length, 1));
  b.writeUInt16LE(4, table(0x84, 1, 4) + 2);
  const p = table(0x134, 1, 220);
  table(p + 20, 1, 2);
  table(p + 28, 1, 2);
  b.writeFloatLE(50, p + 148);
  b.writeFloatLE(0.2, p + 152);

  function track(at: number, stride: number, keys: number[][], linear = false) {
    b.writeUInt16LE(+linear, at);
    b.writeInt16LE(-1, at + 2);
    const ranges = table(at + 4, ids.length, 8);
    const times = table(at + 12, keys.length, 4);
    const values = table(at + 20, keys.length, stride);
    keys.forEach((key, i) => {
      const slot = Math.min(i, ids.length - 1);
      if (i === slot) b.writeUInt32LE(i, ranges + 8 * slot);
      b.writeUInt32LE(i, ranges + 8 * slot + 4);
      b.writeUInt32LE(starts[slot] + 100 * (i - slot), times + 4 * i);
      if (stride === 1) b[values + i] = key[0];
      else if (stride === 2) b.writeUInt16LE(key[0], values + 2 * i);
      else key.forEach((v, j) => b.writeFloatLE(v, values + i * stride + 4 * j));
    });
    return { values, times };
  }
  track(bone + 40, 16, ids.map(() => [0, 0, Math.SQRT1_2, Math.SQRT1_2]));
  track(p + 36, 12, ids.map((_, i) => i ? [1, 1, 1] : [0.5, 0.75, 1]));
  const alpha = track(p + 64, 2, companion ? [[32767], [6482]] : ids.map((_, i) => [i ? 32767 : 8192]), companion);
  const widths = ids.map((_, i) => [i ? 0 : 1 / 18]);
  const above = track(p + 92, 4, widths);
  const below = track(p + 120, 4, widths);
  const gate = track(p + 192, 1, ids.map(id => [+(id === 144 || id === 198)]));
  return { b, p, clips, track, above, below, alpha, gate };
}

function play({ b }: ReturnType<typeof fixture>) {
  const def = readRibbons(b);
  const fx = def.spawn(() => new T.Texture(), 0.6);
  const draw = fx.mesh.children[0] as T.Mesh<T.BufferGeometry, T.ShaderMaterial>;
  const sample = (ms: number, clip = 144) => fx.sample(ms, 1000 + ms, 465, clip, (at, out) => {
    out.makeTranslation((at - 1000 - ms) * 0.04, 0, 0);
    return true;
  });
  const point = (i: number) => new T.Vector3().fromBufferAttribute(draw.geometry.getAttribute("position"), i);
  const width = () => point(0).distanceTo(point(1));
  return { def, draw, sample, point, width };
}

test("a gated static strip has transverse area, original tint, bounded tail and seek-stable edges", () => {
  const { def, sample, draw, point, width } = play(fixture());
  assert.deepEqual(def.indices(0), []);
  assert.deepEqual(def.indices(191), []);
  assert.ok(!sample(125, 0));
  assert.ok(!sample(125, 191));
  assert.ok(sample(125));
  assert.ok(Math.abs(width() - 1 / 9) < 1e-6);
  assert.ok(new T.Triangle(point(0), point(1), point(2)).getArea() > 0.01);
  assert.deepEqual(draw.material.uniforms.tint.value.toArray(), [0.5, 0.75, 1, 8192 / 32767]);
  assert.equal(draw.material.uniforms.effectAlpha.value, 0.6);
  const edges = () => Array.from({ length: 2 + draw.geometry.drawRange.count / 3 }, (_, i) => point(i));
  const expected = edges();
  assert.ok(sample(530));
  assert.ok(!sample(715));
  assert.ok(sample(125, 198));
  assert.equal(width(), 0);
  assert.ok(sample(125));
  assert.deepEqual(edges(), expected);
});

test("a companion strip keeps its own flight opacity", () => {
  const { sample, draw, width } = play(fixture(true));
  assert.ok(sample(125));
  assert.ok(width() > 0);
  assert.equal(draw.material.uniforms.tint.value.w, 6482 / 32767);
});

test("explicit off gates and zero alpha remain hidden", () => {
  for (const channel of ["gate", "alpha"] as const) {
    const f = fixture();
    if (channel === "gate") f.b.writeUInt8(0, f.gate.values + 1);
    else f.b.writeUInt16LE(0, f.alpha.values + 2);
    const { def, sample } = play(f);
    assert.ok(!def.supports(144));
    assert.ok(!sample(125));
  }
});

test("missing gates, other layouts, delayed zero and asymmetric widths do not opt in", () => {
  for (const change of [
    ({ b, p }) => { b.writeUInt32LE(0, p + 204); b.writeUInt32LE(0, p + 212); },
    ({ b, clips }) => b.writeUInt32LE(500, clips + 76),
    ({ b, above }) => b.writeUInt32LE(179, above.times + 4),
    ({ b, below }) => b.writeFloatLE(0.3, below.values),
    ({ b, gate }) => b.writeUInt8(1, gate.values),
  ] satisfies ((f: ReturnType<typeof fixture>) => void)[]) {
    const f = fixture();
    change(f);
    const { sample, width, draw } = play(f);
    assert.ok(sample(125));
    assert.equal(width(), 0);
    assert.equal(draw.material.uniforms.tint.value.w, 1);
  }
});

test("animated width and opacity keep their authored zeroes and interpolation", () => {
  const f = fixture(true);
  f.track(f.p + 92, 4, [[1], [0], [0.5]], true);
  f.track(f.p + 64, 2, [[32767], [20000], [0]], true);
  const { sample, width, draw } = play(f);
  assert.ok(sample(50));
  assert.ok(Math.abs(width() - 0.25) < 1e-6);
  assert.equal(draw.material.uniforms.tint.value.w, 10000 / 32767);
  assert.ok(!sample(100));
});

test("an explicit zero paired with a keyed flight width stays one-sided", () => {
  const f = fixture();
  f.b.writeFloatLE(0.25, f.below.values + 4);
  const { sample, width, point, draw } = play(f);
  assert.ok(sample(125));
  assert.equal(point(0).length(), 0);
  assert.ok(Math.abs(width() - 0.25) < 1e-6);
  assert.equal(draw.material.uniforms.tint.value.w, 1);
});
