import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import { CombatFrame } from "../src/combat-frame.ts";
import { readParticles, type ParticleHistory } from "../src/particles.ts";
import { particleMode } from "../src/particle-sprites.ts";

// One burst per emitter. X and the curve multiplier identify the source
// independently of the order of the meshes or their instance buffers.
function model(layers: [blend: number, plane: number][]) {
  const b = Buffer.alloc(1024 + layers.length * (504 + 248)).subarray(1);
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
  b.writeUInt32LE(1000, table(0x1c, 1, 68) + 8);
  b.writeInt16LE(-1, table(0x34, 1, 108) + 8);
  const path = "__classic/10.blp\0";
  b.write(path, table(table(0x5c, 1, 16) + 8, path.length, 1));
  const emitters = table(0x13c, layers.length, 504);
  const rate = emitters + 220;
  b.writeInt16LE(-1, rate + 2);
  table(rate + 4, 1, 8);
  table(rate + 12, 1, 4);
  b.writeFloatLE(1, table(rate + 20, 1, 4));
  for (const [i, [blend, plane]] of layers.entries()) {
    const p = emitters + i * 504, t = end + i * 248;
    b.writeUInt32LE(0x8000, p + 4);
    b.writeFloatLE(i, p + 8);
    b.writeUInt16LE(blend, p + 40);
    b.writeUInt16LE(1, p + 42);
    b.writeInt16LE(plane, p + 46);
    b.writeFloatLE(1, p + 388);
    if (i) b.copy(b, p + 220, rate, rate + 28);
    b.writeFloatLE(1, t + 60); // Random initial angle
    b.writeFloatLE(i + 1, t + 132);
    b.writeFloatLE(1, t + 136);
  }
  const footer = end + layers.length * 248;
  b.write("PFP6", footer);
  b.writeUInt32LE(end, footer + 4);
  b.writeUInt32LE(layers.length, footer + 8);
  return readParticles(b.subarray(0, footer + 12));
}

type Draw = T.Mesh<T.InstancedBufferGeometry, T.ShaderMaterial>;
const texture = new T.Texture();
function order(mesh: T.Group) {
  const draws = mesh.children as Draw[];
  assert.ok(draws.every((d,i) => d.renderOrder === 0 && (!i || d.id > draws[i-1].id)));
  return draws.map(({geometry:g, userData}) => {
    const buffer = (g.attributes.center as T.InterleavedBufferAttribute).data;
    return Array.from({length: g.instanceCount}, (_,i) => {
      const at = i * buffer.stride, x = buffer.array[at];
      if (userData.curves) {
        const offset = buffer.array[at + (buffer.stride === 25 ? 11 : 36)];
        assert.equal(userData.curves[offset + 6], x + 1);
      }
      return x;
    });
  });
}

test("draw flash, glow and smoke by plane without reordering births or worker histories", () => {
  const previous = particleMode();
  try {
    for (const mode of ["cpu", "compute", "compare"] as const) {
      particleMode(mode);
      const def = model([[2,2], [2,2], [4,1], [4,0]]);
      const fx = def.spawn(() => texture), target = def.spawn(() => texture);
      const control = model([[2,0], [2,0], [4,0], [4,0]]).spawn(() => texture);
      const history: ParticleHistory = [], baseline: ParticleHistory = [];
      for (const t of [300, 1200, 100, 300]) {
        const sources: number[] = [];
        fx.sample(t, t+1000, 42, 500, 0, history, undefined, i => sources.push(i));
        control.sample(t, t+1000, 42, 500, 0, baseline);
        assert.deepEqual(history.map(h => h.seed), baseline.map(h => h.seed));
        assert.deepEqual(history.map(h => h.blocks), baseline.map(h => h.blocks));
        assert.deepEqual(sources, t < 1000 ? [0,1,2,3] : []);
        assert.equal(fx.mesh.visible, t < 1000);
        const packet = new CombatFrame(true);
        packet.stream(1, fx.mesh);
        packet.end();
        const reader = new CombatFrame(false, packet.buffer);
        reader.stream(1, target.mesh);
        reader.end();
        assert.equal(target.mesh.visible, fx.mesh.visible);
        if (fx.mesh.visible) {
          assert.deepEqual(order(control.mesh), [[0,1],[2,3]]);
          assert.deepEqual(order(fx.mesh), [[3],[2],[0,1]]);
          assert.deepEqual(order(target.mesh), order(fx.mesh));
        }
      }
    }
  } finally { particleMode(previous); }
});

test("signed planes keep equal-plane order, opaque slots and higher additive layers", () => {
  const fx = model([[4,32767], [1,-1], [2,0], [4,0], [2,-32768], [2,-1]]).spawn(() => texture);
  assert.ok(fx.sample(100, 100));
  assert.deepEqual(order(fx.mesh), [[4],[1],[5],[2],[3],[0]]);
});

test("Death Mark keeps the high glow over its mask and the negative plane behind it", () => {
  // Blend and plane pairs from 165894. Only the adjacent plane-six glows batch.
  const fx = model([
    [2,0], [4,8], [2,3], [2,6], [4,4], [2,-2], [4,6], [4,6], [4,2], [2,1],
  ]).spawn(() => texture);
  assert.ok(fx.sample(100, 100));
  assert.deepEqual(order(fx.mesh), [[5],[0],[9],[8],[2],[4],[3],[6,7],[1]]);
});
