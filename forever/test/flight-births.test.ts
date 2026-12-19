import assert from "node:assert/strict";
import test from "node:test";
import { Camera, Matrix4, Mesh, Scene, Texture, Vector3, type InstancedBufferGeometry, type InterleavedBufferAttribute } from "three";
import { spells } from "../src/effects.ts";
import type { Scene as Replay } from "../src/scene.ts";
import { readParticles, type ParticleHistory, type ParticleSpace } from "../src/particles.ts";
import { particleMode, type ParticleMode } from "../src/particle-sprites.ts";

// One synthetic PFP6 plane, +Z velocity, a half-second life and an optional gate.
function plane(rate: number, flags = 1, gated = false) {
  const b = Buffer.alloc(2048);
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
  table(0x4c, 1, 44);
  b.writeUInt32LE(1000, table(0x1c, 1, 68) + 8);
  b.writeInt16LE(-1, table(0x34, 1, 108) + 8);
  const texture = "__classic/10.blp\0";
  b.write(texture, table(table(0x5c, 1, 16) + 8, texture.length, 1));
  const p = table(0x13c, 1, 504);
  b.writeUInt32LE(flags, p + 4);
  b.writeUInt16LE(4, p + 40);
  b.writeUInt16LE(1, p + 42);
  b.writeFloatLE(1, p + 388);
  function track(offset: number, values: number[], gate = false) {
    const at = p + offset;
    b.writeInt16LE(-1, at + 2);
    b.writeUInt32LE(values.length - 1, table(at + 4, 1, 8) + 4);
    const times = table(at + 12, values.length, 4);
    const keys = table(at + 20, values.length, gate ? 1 : 4);
    values.forEach((value, i) => {
      b.writeUInt32LE(i * 50, times + 4 * i);
      if (gate) b[keys + i] = value;
      else b.writeFloatLE(value, keys + 4 * i);
    });
  }
  track(52, [2]);
  track(192, [.5]);
  track(220, [rate]);
  if (gated) track(476, [1, 0, 1], true);
  const footer = end + 248;
  for (const offset of [92, 96, 132, 136]) b.writeFloatLE(1, end + offset);
  b.write("PFP6", footer);
  b.writeUInt32LE(end, footer + 4);
  b.writeUInt32LE(1, footer + 8);
  return b.subarray(0, footer + 12);
}

const epoch = 83000;
const path = (t: number) => new Matrix4().makeTranslation((t - epoch) ** 2 / 1000, 0, 0);
function run(rate: number, options: Partial<ParticleSpace> = {}, flags = 1, gate = false, mode: ParticleMode = "cpu") {
  const previous = particleMode();
  function spawn() {
    particleMode(mode);
    try {
      return readParticles(plane(rate, flags, gate)).spawn(() => new Texture());
    } finally {
      particleMode(previous);
    }
  }
  const cloud = spawn();
  const history: ParticleHistory = [];
  const draw = cloud.mesh.children[0] as Mesh<InstancedBufferGeometry>;
  const { data } = draw.geometry.getAttribute("center") as InterleavedBufferAttribute;
  return (ms: number, duration = Infinity) => {
    const current = path(epoch + ms);
    const visible = cloud.sample(ms, epoch + ms, 42, duration, 0, history,
      { current, inverse: current.clone().invert(), at: path, flight: path, ...options });
    const particles = [...history[0].blocks.values()].flatMap(b => b.particles);
    const rows = visible ? Array.from({ length: draw.geometry.instanceCount }, (_, i) =>
      Array.from(data.array.slice(i * data.stride, (i + 1) * data.stride))) : [];
    return { particles, rows };
  };
}

test("continuous missiles use actual rate crossings and path poses without changing counts or seeds", () => {
  for (const rate of [140, 400]) {
    const { particles } = run(rate)(250);
    const before = run(rate, { flight: undefined })(250).particles;
    assert.deepEqual(particles.map(p => p.seed), before.map(p => p.seed));
    assert.deepEqual(particles.map(p => p.tickTime), before.map(p => p.time));
    assert.deepEqual(particles.filter(p => !p.tickTime), before.filter(p => !p.time));
    const trail = particles.filter(p => p.tickTime);
    for (const [i, p] of trail.entries()) {
      assert.ok(p.time <= p.tickTime && p.time > p.tickTime - 1000 / 60);
      assert.ok(Math.abs(p.x - p.time ** 2 / 1000) < 1e-8);
      if (i) assert.ok(Math.abs(p.time - trail[i - 1].time - 1000 / rate) < 1e-9);
    }
  }
});

test("CPU centers and GPU motion and curve ages agree at the fractional birth clock", () => {
  const { rows, particles } = run(250)(200);
  const gpu = run(250, {}, 1, false, "compute")(200).rows;
  assert.equal(rows.length, particles.length);
  assert.equal(gpu.length, rows.length);
  assert.ok(rows.length > 40);
  for (const [i, p] of particles.entries()) {
    const age = Math.fround((200 - p.time) / 1000);
    assert.equal(gpu[i][22], age);
    assert.equal(gpu[i][13], age);
    assert.equal(gpu[i][10], age / .5);
    assert.equal(gpu[i][0], rows[i][0]);
    assert.equal(gpu[i][2] + gpu[i][5] * age, rows[i][2]);
  }
});

test("no flight interpolation for bursts, local, slow, stationary, missing or discontinuous socket samples", () => {
  const fail = (): never => assert.fail("unexpected flight sample");
  for (const sample of [
    run(400, { flight: fail }, 0x8001), run(400, { flight: fail }, 0x11),
    run(60, { flight: fail }), run(400, { at: () => new Matrix4(), flight: fail }),
    run(400, { at: t => t === epoch ? undefined : path(t), flight: fail }),
    run(400, { at: t => new Matrix4().makeTranslation(t === epoch ? 0 : 500, 0, 0), flight: undefined }),
  ]) {
    const { particles } = sample(17);
    assert.ok(particles.length);
    assert.ok(particles.every(p => p.time === p.tickTime));
  }
  const gated = run(400, {}, 1, true)(130).particles;
  assert.ok(gated.some(p => p.time === 100));
  assert.ok(gated.every(p => p.time < 50 || p.time >= 100));
});

test("rewind, expiry and duration cutoffs use the same batches as a cold seek across second boundaries", () => {
  const warm = run(400);
  for (const t of [1650, 1500, 1499, 1000, 999, 993, 1017, 500, 499, 21, 0, 1499]) {
    assert.deepEqual(warm(t).rows, run(400)(t).rows);
  }
  assert.deepEqual(warm(1050, 1000).rows, run(400)(1050, 1000).rows);
  assert.equal(warm(1499, 1000).rows.length, 0);
});

test("the missile renderer samples the resolved path without re-querying actor sockets per birth", () => {
  const stage = new Scene(), camera = new Camera(), bytes = plane(400);
  const data = {
    particleModels: [5], ribbonModels: [], effectMeshes: [],
    visuals: [{ id: 1, instance: 1, kit: 3, spell: 4, fileDataID: 5, attachment: -1,
      start: epoch, end: epoch + 500, scale: 1, loop: true,
      missile: { id: 2, instance: 1, attachment: -1, speed: 40 } }],
  } as unknown as Replay;
  const calls: number[] = [];
  const fx = spells(stage, data, () => bytes, () => new Texture(),
    () => { throw Error("No mesh"); }, (_, _slot, t, out) => {
      calls.push(t);
      out.makeTranslation((t - epoch) * .04, 0, 0);
      return true;
    });
  fx.begin();
  fx.finish(epoch + 100, camera);
  stage.updateMatrixWorld(true);
  const centers: number[] = [];
  stage.traverseVisible(node => {
    if (!(node instanceof Mesh)) return;
    const attr = node.geometry.getAttribute("center");
    for (let i = 0; i < node.geometry.instanceCount; i++)
      centers.push(new Vector3().fromBufferAttribute(attr, i).applyMatrix4(node.matrixWorld).x);
  });
  assert.deepEqual(calls, [epoch, epoch + 500]);
  const trail = centers.filter(x => x > 0);
  assert.equal(trail.length, 40);
  for (let i = 1; i < trail.length; i++) assert.ok(Math.abs(trail[i] - trail[i - 1] - .1) < 1e-5);
});
