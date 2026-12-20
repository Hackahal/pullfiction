import assert from "node:assert/strict";
import test from "node:test";
import { sampler, sheet } from "./particle-sheet.ts";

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
    { flags: 0x130023 }, { rows: 1, columns: 1 }, { columns: 0 }]) {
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
