import assert from "node:assert/strict";
import test from "node:test";
import { Texture, type Mesh, type InstancedBufferGeometry, type InterleavedBufferAttribute } from "three";
import { readParticles } from "../src/particles.ts";
import { particleMode, type ParticleMode } from "../src/particle-sprites.ts";

// One burst, so changing time samples the very same births. The default
// matches the empty head track and 4x4 sheet on the transformation smoke.
function sheet({ flags = 0x30023, rows = 4, columns = 4, style = 0, head = [] as number[], tail = [] as number[] } = {}) {
  const b = Buffer.alloc(2048);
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
  table(0x4c, 1, 44);
  const texture = table(0x5c, 1, 16);
  const path = "__classic/10.blp\0";
  b.write(path, table(texture + 8, path.length, 1));
  const p = table(0x13c, 1, 504);
  b.writeUInt32LE(0x8000, p + 4);
  b.writeUInt16LE(2, p + 40);
  b.writeUInt16LE(1, p + 42);
  b[p + 44] = style;
  b.writeUInt16LE(rows, p + 48);
  b.writeUInt16LE(columns, p + 50);
  b.writeFloatLE(1, p + 388);
  const rate = p + 220;
  b.writeInt16LE(-1, rate + 2);
  table(rate + 4, 1, 8);
  table(rate + 12, 1, 4);
  b.writeFloatLE(128, table(rate + 20, 1, 4));
  const extra = end + 8 * (head.length + tail.length);
  for (const [at, cells] of [[8, head], [16, tail]] as const) {
    const keys = table(extra + at, cells.length, 8);
    cells.forEach((v, i) => {
      b.writeFloatLE(i, keys + 8 * i);
      b.writeFloatLE(v, keys + 8 * i + 4);
    });
  }
  b.writeUInt32LE(flags, extra + 76);
  b.writeFloatLE(1, extra + 132);
  b.writeFloatLE(1, extra + 136);
  b.write("PFP6", extra + 248);
  b.writeUInt32LE(extra, extra + 252);
  b.writeUInt32LE(1, extra + 256);
  return b.subarray(0, extra + 260);
}

function sampler(bytes: Buffer, mode: ParticleMode = "cpu") {
  const previous = particleMode();
  try {
    particleMode(mode);
    const fx = readParticles(bytes).spawn(() => new Texture());
    const draw = fx.mesh.children[0] as Mesh<InstancedBufferGeometry>;
    const attr = draw.geometry.getAttribute("cell") as InterleavedBufferAttribute;
    const curves = draw.userData.curves as Float32Array | undefined;
    return (ms: number, seed = 42) => {
      fx.sample(ms, 5000 + ms, seed);
      const n = draw.geometry.instanceCount;
      return {
        cells: Array.from({ length: n }, (_, i) => attr.getX(i)),
        rows: Array.from(attr.data.array.slice(0, n * attr.data.stride)),
        curves,
      };
    };
  } finally {
    particleMode(previous);
  }
}

test("unkeyed heads choose one bounded cell per birth across ages, seeds and seeks", () => {
  for (const [rows, columns] of [[4, 4], [2, 2], [1, 2], [4, 1]]) {
    const sample = sampler(sheet({ rows, columns }));
    const first = sample(120);
    assert.equal(first.cells.length, 128);
    assert.deepEqual(new Set(first.cells), new Set(Array.from({ length: rows * columns }, (_, i) => i)));
    assert.deepEqual(sample(990).cells, first.cells);
    assert.deepEqual(sample(120), first);
    assert.notDeepEqual(sample(120, 43).cells, first.cells);
    sample(3200);
    assert.deepEqual(sample(120), first);
  }
});

test("CPU, compute and comparison supply the same random heads and preserve independent tails", () => {
  const bytes = sheet({ style: 2, flags: 0x70021, tail: [2, 6] });
  const cpu = sampler(bytes), gpu = sampler(bytes, "compute"), both = sampler(bytes, "compare");
  for (const t of [250, 750, 250]) {
    const a = cpu(t), b = gpu(t), c = both(t);
    assert.equal(a.cells.length, 256);
    assert.deepEqual(c.cells, a.cells);
    assert.deepEqual(b.curves, c.curves);
    assert.equal(b.curves![4], 0); // Keep the supplied head in compute.
    assert.ok(b.curves![5] > 0); // Still evaluate the tail curve.
    for (let i = 0; i < a.cells.length; i += 2) {
      assert.equal(b.cells[i], a.cells[i]);
      assert.equal(a.cells[i + 1], t === 250 ? 3 : 5);
    }
  }
});

test("explicit keys take precedence and ineligible sprites retain their old cell path", () => {
  for (const options of [{ head: [0] }, { head: [0, 0] }, { flags: 0x20023 }, { flags: 0x230023 },
    { flags: 0x10030023 }, { flags: 0x130023 }, { rows: 1, columns: 1 }, { columns: 0 }]) {
    assert.deepEqual(sampler(sheet(options))(250).cells, Array(128).fill(0));
    assert.ok(sampler(sheet(options), "compute")(250).curves![4] > 0);
  }
  assert.deepEqual(sampler(sheet({ head: [7] }))(250).cells, Array(128).fill(7));
  assert.deepEqual(sampler(sheet({ head: [2, 6] }))(750).cells, Array(128).fill(5));
  assert.deepEqual(sampler(sheet({ style: 1, flags: 0x50021, tail: [3] }))(250).cells, Array(128).fill(3));
  const control = sampler(sheet({ flags: 0x20023 }))(250);
  const other = (rows: number[]) => rows.filter((_, i) => i % 19 !== 18);
  assert.deepEqual(other(sampler(sheet())(250).rows), other(control.rows));
});
