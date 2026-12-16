import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import { readRibbons } from "../src/ribbons.ts";
import { spells } from "../src/effects.ts";
import type { Scene } from "../src/scene.ts";
import type { Visual } from "../src/spell-visuals.ts";

// An unaligned PFM1 model with a single animated, textured trail.
function fixture(first = 0) {
  const b = Buffer.alloc(4096).subarray(3);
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
  const clip = table(0x1c, 2, 68);
  b.writeUInt32LE(1000, clip + 8);
  b.writeUInt16LE(144, clip + 68);
  b.writeUInt32LE(1001, clip + 72);
  b.writeUInt32LE(2001, clip + 76);
  b.writeInt16LE(-1, table(0x34, 1, 108) + 8);
  const tex = table(0x5c, 1, 16),
    path = "__classic/10.blp\0";
  b.write(path, table(tex + 8, path.length, 1));
  b.writeUInt16LE(4, table(0x84, 1, 4) + 2);
  const p = table(0x134, first + 1, 220) + first * 220;
  table(p + 20, 1, 2);
  table(p + 28, 1, 2);
  b.writeFloatLE(20, p + 148);
  b.writeFloatLE(0.2, p + 152);
  b.writeFloatLE(2, p + 156);
  b.writeUInt16LE(2, p + 160);
  b.writeUInt16LE(2, p + 162);
  function track(offset: number, stride: number, values: number[]) {
    const at = p + offset;
    b.writeUInt16LE(stride === 4 ? 1 : 0, at);
    b.writeInt16LE(-1, at + 2);
    const ranges = table(at + 4, 2, 8);
    b.writeUInt32LE(stride === 1 ? 1 : 0, ranges + 8);
    b.writeUInt32LE(values.length - 1, ranges + 12);
    const times = table(at + 12, values.length, 4),
      keys = table(at + 20, values.length, stride);
    values.forEach((v, i) => {
      b.writeUInt32LE(stride === 1 ? i * 1001 : 1001 + i * 500, times + 4 * i);
      if (stride === 1) b[keys + i] = v;
      else if (stride === 2) b.writeUInt16LE(v, keys + 2 * i);
      else b.writeFloatLE(v, keys + 4 * i);
    });
  }
  track(64, 2, [16384]);
  track(92, 4, [1, 3]);
  track(120, 4, [0.5]);
  track(164, 2, [3]);
  track(192, 1, [0, 1]);
  return { bytes: b.subarray(0, end), p };
}

type Draw = T.Mesh<T.BufferGeometry, T.ShaderMaterial>;
function snapshot(draw: Draw) {
  const attr = draw.geometry.getAttribute("position") as T.InterleavedBufferAttribute;
  return Array.from(attr.data.array.slice(0, (draw.geometry.drawRange.count / 6 + 1) * 10));
}
const near = (x: number, y: number) => assert.ok(Math.abs(x - y) < 1e-6, `${x} differs from ${y}`);
const velocity = (now: number) => (t: number, m: T.Matrix4) => {
  m.makeTranslation((t - now) * 0.02, 0, 0);
  return true;
};

test("ribbons use flight gates, per-edge widths, gravity and the animated atlas tile", () => {
  const def = readRibbons(fixture().bytes);
  assert.equal(def.count, 1);
  assert.deepEqual(def.keys, ["read:id:10"]);
  assert.equal(def.tailMs, 250);
  assert.ok(def.supports(144));
  assert.ok(!def.supports(0));
  const fx = def.spawn(() => new T.Texture());
  const draw = fx.mesh.children[0] as Draw;
  assert.equal(fx.sample(125, 1125, 500, 0), false);
  assert.equal(fx.sample(125, 1125, 500, 144, velocity(1125)), true);
  assert.equal(draw.geometry.drawRange.count, 12);
  near(draw.material.uniforms.tint.value.w, 16384 / 32767);
  const points = snapshot(draw);
  assert.deepEqual(points.slice(0, 10), [0, 1.5, 0, 0.5, 0.5, 0, -0.5, 0, 0.5, 1]);
  near(points[10], -0.5);
  near(points[11], 1.4);
  near(points[12], 0.00125);
  near(points[13], 0.55);
  near(points[20], -1.5);
  near(points[22], 0.01125);
  near(points[23], 0.65);
});

test("trails survive release, stop at gaps and seek independently of the previous frame", () => {
  const fx = readRibbons(fixture().bytes).spawn(() => new T.Texture());
  const draw = fx.mesh.children[0] as Draw;
  const sample = (t: number, duration = 200) => fx.sample(t, t + 1000, duration, 144, velocity(t + 1000));
  assert.ok(sample(125));
  const expected = snapshot(draw);
  assert.ok(sample(330));
  assert.equal(draw.geometry.drawRange.count, 6);
  assert.ok(!sample(450));
  assert.ok(!fx.sample(125, 1125, 200, 144, () => false));
  assert.ok(sample(345678, 346000));
  assert.ok(sample(125));
  assert.deepEqual(snapshot(draw), expected);
});

test("ribbon diagnostics use original indices and exclude gated, gapped or expired strips", () => {
  const def = readRibbons(fixture(2).bytes);
  assert.equal(def.skipped, 2);
  assert.deepEqual(def.indices(0), []);
  assert.deepEqual(def.indices(144), [2]);
  assert.deepEqual(def.indices(145), []);
  const fx = def.spawn(() => new T.Texture());
  const drawn: number[] = [];
  const at = (t: number, clip = 144, gap = false) =>
    fx.sample(t, t + 1000, 200, clip, gap ? () => false : velocity(t + 1000), undefined, (i) => drawn.push(i));
  assert.ok(at(125));
  assert.equal(at(125, 0), false);
  assert.equal(at(125, 144, true), false);
  assert.equal(at(450), false);
  assert.deepEqual(drawn, [2]);
  assert.ok(at(330));
  assert.deepEqual(drawn, [2, 2]);
});

test("bad texture slots are skipped and corrupt ribbon ranges are rejected", () => {
  const { bytes, p } = fixture();
  bytes.writeUInt16LE(8, bytes.readUInt32LE(p + 24));
  assert.equal(readRibbons(bytes).skipped, 1);
  bytes.writeUInt32LE(bytes.length - 1, 0x138);
  assert.throws(() => readRibbons(bytes), /table/);
});

function scene(missile: boolean) {
  const stage = new T.Scene(),
    camera = new T.Camera(),
    host = new T.Group();
  host.scale.setScalar(3);
  host.rotation.z = Math.PI / 2;
  stage.add(host);
  const v: Visual = {
    id: 1,
    instance: 1,
    kit: 3,
    spell: 4,
    fileDataID: 5,
    attachment: -1,
    scale: 2,
    loop: false,
    start: 1000,
    end: 1500,
    animation: 144,
  };
  if (missile) v.missile = { id: 2, instance: 1, attachment: -1, speed: 20 };
  const data = { visuals: [v], ribbonModels: [5], particleModels: [], effectMeshes: [] } as unknown as Scene;
  let calls = 0;
  const effects = spells(
    stage,
    data,
    () => fixture().bytes,
    () => new T.Texture(),
    () => {
      throw Error("no mesh");
    },
    (_, slot, at, out) => {
      calls++;
      assert.equal(slot, -1);
      if (missile) out.makeTranslation(0, 0, (at - 1000) * 0.02);
      else
        out
          .makeRotationZ(Math.PI / 2)
          .scale(host.scale)
          .setPosition((at - 1000) * 0.02, 0, 0);
      return true;
    }
  );
  const probe = { mesh: host } as unknown as Parameters<typeof effects.show>[1];
  function sample(t: number) {
    effects.begin();
    host.position.x = (t - 1000) * 0.02;
    effects.show("1:1", probe, t, camera.quaternion, true);
    effects.finish(t, camera);
    stage.updateMatrixWorld(true);
    const points: T.Vector3[] = [];
    stage.traverseVisible((node) => {
      if (!(node instanceof T.Mesh)) return;
      const positions = snapshot(node);
      for (let i = 0; i < positions.length; i += 10)
        points.push(new T.Vector3().fromArray(positions, i).applyMatrix4(node.matrixWorld));
    });
    return { points, calls };
  }
  return sample;
}

test("historical attachment frames preserve host scale and rotation and reuse committed samples", () => {
  const sample = scene(false);
  const { points, calls } = sample(1125);
  assert.equal(calls, 2);
  near(points[0].x, 2.5 - 1.5 * 6);
  near(points[1].x, 2 - 1.4 * 6);
  near(points[1].z, 0.00125);
  assert.equal(sample(1140).calls, 2);
  assert.equal(sample(1180).calls, 3);
  assert.deepEqual(sample(1125).points, points);
});

test("a vertical missile moves along local X, with a world-space trail after impact", () => {
  const sample = scene(true);
  const { points, calls } = sample(1125);
  assert.equal(calls, 2);
  near(points[0].z, 2.5);
  near(points[1].z, 2 + 0.00125);
  near(points[2].z, 1 + 0.01125);
  const drained = sample(1550);
  assert.equal(drained.calls, 2);
  near(drained.points[0].z, 9 + 0.02);
  assert.deepEqual(sample(1125).points, points);
});
