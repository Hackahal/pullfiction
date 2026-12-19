import assert from "node:assert/strict";
import test from "node:test";
import { sampler, sheet } from "./particle-sheet.ts";

function combined(options: Parameters<typeof sheet>[0] = {}) {
  return sheet({ flags: 0x78830021, rows: 2, columns: 2, layers: true, tail: [3], ...options });
}

test("combined layers keep their UVs and weights while each head keeps one primary cell", () => {
  // Even three slots backed by the same texture use the primary sheet.
  const repeated = sheet({ flags: 0x10030023 });
  assert.deepEqual(sampler(repeated, "cpu")(250).cells, sampler(sheet(), "cpu")(250).cells);
  for (const [flags, third] of [[0x78830021, 1], [0x70830231, 2]]) {
    const bytes = combined({ flags, third });
    const cpu = sampler(bytes, "cpu");
    const first = cpu(100);
    assert.deepEqual(new Set(first.cells), new Set([0, 1, 2, 3]));
    assert.deepEqual(first.textures, ["read:id:10", "read:id:11", "read:id:" + (10 + third)]);
    assert.deepEqual(first.grid, [2, 2]);
    assert.deepEqual(first.zoom, [1, 0.5]);
    assert.notDeepEqual(cpu(100, 43).cells, first.cells);
    for (const mode of ["cpu", "compute", "compare"] as const) {
      const sample = sampler(bytes, mode);
      const control = sampler(combined({ flags: flags & ~0x10000, third }), mode);
      for (const ms of [100, 750, 100]) {
        const { cells, curves, rows, ...rest } = sample(ms);
        const { cells: fixed, curves: fixedCurves, rows: controlRows, ...unchanged } = control(ms);
        assert.deepEqual(cells, first.cells);
        assert.deepEqual(fixed, Array(128).fill(0));
        assert.deepEqual(rest, unchanged);
        const nonCell = (_: number, i: number) => i % rest.stride !== 18;
        assert.deepEqual(rows.filter(nonCell), controlRows.filter(nonCell));
        if (mode !== "cpu") {
          assert.equal(curves![4], 0);
          assert.ok(fixedCurves![4] > 0);
        }
      }
    }
  }
});

test("authored combined cells, tails and special UV modes stay on the curve path", () => {
  for (const opts of [{ head: [0] }, { head: [0, 0] }, { rows: 1, columns: 1 }, { txac: 0x301 },
    { flags: 0x78930021 }, { flags: 0x78a30021 }]) {
    assert.deepEqual(sampler(combined(opts), "cpu")(250).cells, Array(128).fill(0));
    assert.ok(sampler(combined(opts), "compute")(250).curves![4] > 0);
  }
  assert.deepEqual(sampler(combined({ head: [1, 3] }), "cpu")(750).cells, Array(128).fill(2));
  assert.deepEqual(sampler(combined({ style: 1 }), "cpu")(250).cells, Array(128).fill(3));
  const both = sampler(combined({ style: 2 }), "compare")(250);
  assert.deepEqual(new Set(both.cells.filter((_, i) => !(i % 2))), new Set([0, 1, 2, 3]));
  assert.deepEqual(both.cells.filter((_, i) => i % 2), Array(128).fill(3));
  assert.ok(both.curves![5] > 0);
});
