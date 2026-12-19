import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import { readParticles } from "../src/particles.ts";

// Synthetic PFP6 records. Single-texture conversion repeats the primary
// index in all three extension slots, even for a nonzero texture index.
function fixture(selector: number, zoom = 0, withNeighbors = false) {
  const b = Buffer.alloc(4096);
  b.write("MD20");
  b.writeUInt32LE(256, 4);
  b.write("PFM1", 0x144);
  b.writeUInt32LE(1, 0x148);
  let end = 0x14c;
  function table(p: number, count: number, stride: number) {
    b.writeUInt32LE(count, p);
    b.writeUInt32LE(end, p + 4);
    end += count * stride;
    return end - count * stride;
  }
  b.writeUInt32LE(1000, table(0x1c, 1, 68) + 8);
  b.writeInt16LE(-1, table(0x34, 1, 108) + 8);
  const textures = table(0x5c, 3, 16);
  for (let i = 0; i < 3; i++) {
    const name = "__classic/" + (10 + i) + ".blp\0";
    b.write(name, table(textures + i * 16 + 8, name.length, 1));
  }
  const count = withNeighbors ? 3 : 1;
  const p = table(0x13c, count, 504);
  b.writeUInt32LE(0x8001, p + 4); // Burst with two heads.
  b.writeUInt16LE(1, p + 22);
  b.writeUInt16LE(2, p + 40);
  b.writeUInt16LE(1, p + 42);
  b.writeUInt16LE(2, p + 48);
  b.writeUInt16LE(2, p + 50);
  b.writeFloatLE(1, p + 388);
  b.writeInt16LE(-1, p + 222);
  table(p + 224, 1, 8);
  table(p + 232, 1, 4);
  b.writeFloatLE(2, table(p + 240, 1, 4));
  const t = end + 8;
  b.writeFloatLE(3, table(t + 8, 1, 8) + 4);
  b.writeFloatLE(1, t + 60); // Vary the starting angle by birth seed.
  b.writeUInt32LE(0x668b0220, t + 76);
  for (const o of [80, 84, 88]) b.writeUInt32LE(1, t + o);
  for (const o of [92, 96]) b.writeFloatLE(zoom, t + o);
  for (const o of [132, 136]) b.writeFloatLE(1, t + o);
  b.writeUInt32LE(selector, t + 152);
  if (withNeighbors) {
    for (let i = 1; i < count; i++) {
      b.copy(b, p + i * 504, p, p + 504);
      b.copy(b, t + i * 248, t, t + 248);
    }
    b.writeUInt16LE(2, p + 504 + 42);
    const combined = t + 2 * 248;
    b.writeUInt32LE(0x70000000, combined + 76);
    b.writeUInt32LE(0, combined + 84);
    b.writeUInt32LE(2, combined + 88);
    b.writeUInt32LE(0x101, combined + 152);
  }
  const footer = t + count * 248;
  b.write("PFP6", footer);
  b.writeUInt32LE(t, footer + 4);
  b.writeUInt32LE(count, footer + 8);
  return { bytes: b.subarray(0, footer + 12), p, t, textures };
}

test("chapter manifests gate only the restored TXAC layers, not import or ordinary draws", () => {
  for (const mode of [0x101, 0x303]) {
    const { bytes } = fixture(mode);
    const imported = readParticles(bytes);
    assert.deepEqual(imported.keys, ["read:id:11"]);
    const old = readParticles(bytes, new Set(["read:id:10"]));
    assert.deepEqual(old.keys, []);
    assert.equal(old.count, 0);
    assert.equal(old.tailMs, 0);
    assert.equal(old.spawn(() => assert.fail("not in chapter")).mesh.children.length, 0);
    const fresh = readParticles(bytes, new Set(imported.keys));
    assert.ok(fresh.spawn(() => new T.Texture()).sample(200, 3200, 3, 1000));
    assert.throws(() => fresh.spawn(() => { throw Error("broken BLP"); }), /broken BLP/);
  }
  const ordinary = readParticles(fixture(0).bytes, new Set());
  assert.throws(() => ordinary.spawn(() => { throw Error("missing legacy asset"); }), /missing legacy asset/);
});

test("a missing single texture keeps the other emitters and their seed streams", () => {
  const { bytes, p, t } = fixture(0x303, 0, true);
  // Two restored layers use 11. The ordinary combined neighbour uses only 10 and 12.
  bytes.writeUInt32LE(0, t + 2 * 248 + 80);
  bytes.writeUInt16LE(0, p + 2 * 504 + 22);
  const read = (keys: string[]) => readParticles(bytes, new Set(keys)).spawn(key => {
    assert.ok(keys.includes(key));
    return new T.Texture();
  });
  const prior = read(["read:id:10", "read:id:12"]);
  const current = read(["read:id:10", "read:id:11", "read:id:12"]);
  assert.equal(prior.mesh.children.length, 1);
  assert.equal(current.mesh.children.length, 2);
  for (const t of [200, 800, 200]) {
    const emitted: number[] = [];
    assert.ok(prior.sample(t, t, 3, 1000, 0, undefined, undefined, i => emitted.push(i)));
    assert.deepEqual(emitted, [2]);
    assert.ok(current.sample(t, t, 3, 1000));
    assert.deepEqual(snapshot(prior.mesh.children[0] as Draw), snapshot(current.mesh.children[1] as Draw));
  }
});

type Draw = T.Mesh<T.InstancedBufferGeometry, T.ShaderMaterial>;
function snapshot(draw: Draw) {
  const { data } = draw.geometry.getAttribute("center") as T.InterleavedBufferAttribute;
  return Array.from(data.array.slice(0, draw.geometry.instanceCount * data.stride));
}

test("single sprites retain primary atlas coordinates for the observed dormant TXAC pairs", () => {
  for (const [mode, zoom] of [[0x303, 0], [0x101, 0], [0x101, 1]]) {
    const def = readParticles(fixture(mode, zoom).bytes);
    assert.deepEqual(def.keys, ["read:id:11"]);
    const fx = def.spawn(() => new T.Texture());
    assert.ok(fx.sample(200, 3200, 3, 1000));
    const draw = fx.mesh.children[0] as Draw;
    assert.equal(draw.material.defines.MULTI, false);
    assert.equal(draw.material.defines.TXAC, false);
    assert.deepEqual(draw.material.uniforms.grid.value, [2, 2]);
    assert.equal(draw.geometry.getAttribute("cell").getX(0), 3);
    assert.deepEqual(snapshot(draw).slice(14, 18), [0, 0, 0, 0]);
  }
});

test("reject unknown pairs, conflicting slots, active UV data and unsupported sprite bindings", () => {
  for (const mode of [1, 3, 0x100, 0x103, 0x301, 0x202, 0x401, 0x10101, 0x10303])
    assert.equal(readParticles(fixture(mode).bytes).count, 0);
  for (const [mode, zoom] of [[0x303, 1], [0x101, 2], [0x101, -1]])
    assert.equal(readParticles(fixture(mode, zoom).bytes).count, 0);
  for (let offset = 80; offset < 132; offset += 4) {
    const { bytes, t } = fixture(0x101);
    if (offset < 92) bytes.writeUInt32LE(2, t + offset);
    else bytes.writeFloatLE(1, t + offset);
    assert.equal(readParticles(bytes).count, 0, "extension offset " + offset);
  }
  for (const offset of [24, 32, 45]) {
    const { bytes, p } = fixture(0x303);
    bytes[p + offset] = 12;
    assert.equal(readParticles(bytes).count, 0);
  }
  const wrong = fixture(0x303);
  wrong.bytes.writeUInt16LE(0, wrong.p + 22); // All three extension slots agree with each other only.
  assert.equal(readParticles(wrong.bytes).count, 0);
  const dynamic = fixture(0x101);
  dynamic.bytes.writeUInt32LE(1, dynamic.textures + 16);
  assert.equal(readParticles(dynamic.bytes).count, 0);
});

test("the multi-texture flag decides whether repeated indices represent three layers", () => {
  const { bytes, t } = fixture(0x303);
  bytes.writeUInt32LE(0x70000000, t + 76);
  bytes.writeFloatLE(0.25, t + 100);
  const fx = readParticles(bytes).spawn(() => new T.Texture());
  const draw = fx.mesh.children[0] as Draw;
  assert.equal(draw.material.defines.MULTI, true);
  assert.equal(draw.material.defines.SECOND_MODE, 3);
  assert.equal(draw.material.defines.THIRD_MODE, 3);
  bytes.writeUInt32LE(0x203, t + 152);
  assert.equal(readParticles(bytes).count, 0);
  bytes.writeUInt32LE(0, t + 76);
  bytes.writeUInt32LE(0, t + 152);
  assert.equal(readParticles(bytes).count, 1); // Ordinary sprites ignore auxiliary fields.
});

test("restoring earlier sprites preserves the combined emitter's pass and random stream across seeks", () => {
  const setup = (mode: number) => readParticles(fixture(mode, 0, true).bytes).spawn(() => new T.Texture());
  const before = setup(0x202), after = setup(0x303);
  const [single, combined] = after.mesh.children as Draw[];
  assert.equal(after.mesh.children.length, 2);
  assert.equal(combined.material.defines.MULTI, true);
  assert.equal(combined.material.defines.SECOND_MODE, 1);
  assert.equal(combined.material.defines.THIRD_MODE, 1);
  const frame = (ms: number) => {
    const sources: number[] = [];
    assert.ok(before.sample(ms, 3000 + ms, 42, 1000));
    assert.ok(after.sample(ms, 3000 + ms, 42, 1000, 0, undefined, undefined, i => sources.push(i)));
    assert.deepEqual(sources, [0, 1, 2]);
    assert.equal(single.geometry.instanceCount, 4);
    assert.deepEqual(snapshot(combined), snapshot(before.mesh.children[0] as Draw));
    return snapshot(single);
  };
  const initial = frame(200);
  frame(800);
  assert.deepEqual(frame(200), initial);
});
