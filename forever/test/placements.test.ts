import assert from "node:assert/strict";
import test from "node:test";
import { localToWorld, placements } from "../src/placements.ts";

function chunk(name: string, data: Buffer) {
  const header = Buffer.alloc(8);
  header.write([...name].reverse().join(""));
  header.writeUInt32LE(data.length, 4);
  return Buffer.concat([header, data]);
}

function tile(...rows: Buffer[]) {
  const names = Buffer.from("__classic/42.wmo\0__classic/7442757.wmo\0");
  const ids = Buffer.alloc(8);
  ids.writeUInt32LE(names.indexOf(0) + 1, 4);
  return Buffer.concat([
    Buffer.alloc(7), chunk("MVER", Buffer.alloc(4)), chunk("MWMO", names),
    chunk("MWID", ids), chunk("MODF", Buffer.concat(rows)), chunk("MCNK", Buffer.alloc(13)),
  ]).subarray(7);
}

function near(actual: number[], expected: number[]) {
  expected.forEach((v, i) => assert.ok(Math.abs(actual[i] - v) < 1e-8, `${actual} vs ${expected}`));
}

test("the Wild King location reads one tile and maps a raw MOVT point to its collision vertex", () => {
  const row = Buffer.alloc(64);
  row.writeUInt32LE(1);
  row.writeUInt32LE(69319159, 4);
  [2793.77734375, 915.9381713867188, 21857.21484375].forEach((v, i) => row.writeFloatLE(v, 8 + 4*i));
  [10, 20, 30, 40, 50, 60].forEach((v, i) => row.writeFloatLE(v, 32 + 4*i));
  const reads: string[] = [];
  const result = placements(key => { reads.push(key); return tile(row); }, "2981", -4799, 14272);
  assert.deepEqual(reads, ["world:world/maps/2981/2981_5_40.adt"]);
  assert.equal(result.length, 1);
  const [p] = result;
  assert.equal(p.instance, 69319159);
  assert.equal(p.root, "world:__classic/7442757.wmo");
  assert.equal(p.scale, 1);
  near(localToWorld(p, [-51.65229415893555, -0.665107250213623, 3.903876543045044]),
    [-4738.895882924397, 14273.554430166882, 919.8420479297638]);
  const c = 51200 / 3;
  near(p.bounds[0], [c - 60, c - 40, 20]);
  near(p.bounds[1], [c - 30, c - 10, 50]);
});

test("MODF applies roll, pitch and yaw to each instance with its own scale flag", () => {
  const row = Buffer.alloc(64);
  for (const offset of [20, 24, 28]) row.writeFloatLE(90, offset);
  row.writeUInt16LE(2048, 62);
  const scaled = Buffer.from(row);
  scaled.writeUInt16LE(4, 56);
  const [a, b] = placements(() => tile(row, scaled), "2981", 0, 0);
  assert.deepEqual([a.scale, b.scale], [1, 2]);
  const [x, y] = a.origin;
  near(localToWorld(a, [1, 2, 3]), [x - 3, y - 2, -1]);
  near(localToWorld(b, [1, 2, 3]), [x - 6, y - 4, -2]);
});

test("distinguishes empty tiles from malformed placement data", () => {
  const parse = (bytes: Uint8Array) => placements(() => bytes, "2981", 0, 0);
  assert.deepEqual(parse(tile()), []);
  assert.throws(() => parse(tile().subarray(0, -1)), /Truncated/);
  assert.throws(() => parse(tile(Buffer.alloc(63))), /MODF/);
  const invalid = Buffer.alloc(64);
  invalid.writeUInt32LE(2);
  assert.throws(() => parse(tile(invalid)), /name index/);
  assert.throws(() => placements(() => assert.fail(), "2981", Infinity, 0), /coordinates/);
});
