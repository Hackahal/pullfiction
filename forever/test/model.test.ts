import assert from "node:assert/strict";
import test from "node:test";
import { readModel } from "../src/model.ts";
import { modelFields } from "../tools/model-fields.ts";

function fixture(start = 0) {
  // Deliberately non-aligned, like a model in a larger byte array.
  const b = Buffer.alloc(1400 + start * 2).subarray(1);
  b.write("MD20");
  b.writeUInt32LE(256, 4);
  b.write("PFM1", 0x144);
  b.writeUInt32LE(1, 0x148);
  b.writeUInt32LE(2, 0x34);
  let end = 0x14c;
  function table(p: number, n: number, stride: number) {
    b.writeUInt32LE(n, p);
    b.writeUInt32LE(end, p + 4);
    end += n * stride;
    return end - n * stride;
  }
  const vertex = table(0x44, 4, 48);
  b.writeFloatLE(-2.5, vertex);
  b.set([127, 128, 0, 0, 1, 0, 0, 0], vertex + 12);
  b.writeFloatLE(1, vertex + 28);
  b.writeFloatLE(0.75, vertex + 32);
  b.writeFloatLE(-1.25, vertex + 44);
  const view = table(0x4c, 1, 44);
  const lookup = table(view, 3, 2);
  b.set([2, 0, 0, 0, 1, 0], lookup);
  const triangles = table(view + 8, start + 3, 2);
  b.set([0, 0, 1, 0, 2, 0], triangles + 2 * start);
  const section = table(view + 24, 1, 32);
  b.writeUInt16LE(1507, section);
  b.writeUInt16LE(start >>> 16, section + 2);
  b.writeUInt16LE(start & 0xffff, section + 8);
  b.writeUInt16LE(3, section + 10);
  const batch = table(view + 32, 1, 24);
  b[batch] = 8;
  b.writeUInt16LE(0x8002, batch + 2);
  b.writeUInt16LE(1, batch + 12);
  b.writeUInt16LE(2, batch + 14);
  const mat = table(0x84, 1, 4);
  b.set([20, 0, 2, 0], mat);
  const textures = table(0x5c, 2, 16);
  b.writeUInt32LE(11, textures + 16);
  b.writeUInt32LE(3, textures + 20);
  const path = "art.blp\0";
  b.write(path, table(textures + 8, path.length, 1));
  const bindings = table(0x94, 6, 2);
  b.writeUInt16LE(1, bindings);
  const coords = table(0x9c, 3, 2);
  b.writeUInt16LE(65535, coords + 2);
  return { bytes: b.subarray(0, end), vertex, lookup, section, batch, bindings, coords };
}

test("model audit walks child records and counts byte reads on referenced vertices", () => {
  const {bytes, batch} = fixture();
  const b = Buffer.concat([bytes, Buffer.alloc(216)]);
  b.writeUInt32LE(bytes.length, 0x38);
  b.writeInt16LE(-1, bytes.length + 8);
  b.writeInt16LE(-1, bytes.length + 116);
  b.writeInt16LE(-1, batch + 8);
  b.writeUInt16LE(0xffff, batch + 20);
  const {fields, error} = modelFields(42, b);
  assert.equal(error, undefined);
  const field = (path: string) => fields.find(f => f.path === "PFM1." + path)!;
  assert.equal(field("vertices[].weights").present, 4);
  assert.equal(field("vertices[].weights").read, 3);
  assert.equal(field("vertices[].boneIndices").read, 3);
  assert.equal(field("profiles[].draws[].flags").read, 1);
  assert.equal(field("profiles[].draws[].uvAnimation").read, 0);
  assert.equal(field("profiles[].sections[].indexStart").read, 1);
  assert.equal(field("profiles[].sections[].center").read, 0);
});

test("view 0 resolves indexed geometry, bone influences, UVs and texture slots", () => {
  const m = readModel(fixture().bytes);
  assert.deepEqual(m.indices, new Uint16Array([2, 0, 1]));
  assert.equal(m.positions.length, 9); // Exclude the last, unused vertex.
  assert.equal(m.positions[0], -2.5);
  assert.equal(m.normals[2], 1);
  assert.equal(m.uvs[0][0], 0.75);
  assert.equal(m.uvs[1][1], -1.25);
  assert.deepEqual([...m.boneWeights.slice(0, 4)], [127, 128, 0, 0]);
  assert.deepEqual([...m.boneIndices.slice(0, 4)], [1, 0, 0, 0]);
  assert.deepEqual(m.batches, [{
    start: 0, count: 3, section: 1507, shader: 0x8002,
    flags: 20, blend: 2, batchFlags: 8, layer: 1,
    layers: [
      { slot: 1, type: 11, flags: 3, path: "", uv: 0 },
      { slot: 0, type: 0, flags: 0, path: "art.blp", uv: 65535 },
    ],
  }]);
});

test("retains wide section starts and distinguishes cape parameters from UVs", () => {
  const { bytes, batch, coords } = fixture(65538);
  bytes.writeUInt16LE(0x801c, batch + 2);
  bytes.writeUInt16LE(6, batch + 14);
  bytes.writeUInt16LE(1, coords + 2);
  const [draw] = readModel(bytes).batches;
  assert.equal(draw.start, 65538);
  assert.deepEqual(draw.layers.map(l => l.uv), [0, 1, 0, -1, -1, -1]);
});

test("rejects foreign formats, bad references and truncated tables", () => {
  const { bytes, vertex, lookup, section, bindings } = fixture();
  const read = () => readModel(bytes);
  assert.throws(() => readModel(bytes.subarray(0, -1)), /table range/);
  bytes.writeUInt16LE(2, bindings);
  assert.throws(read, /table index/);
  bytes.writeUInt16LE(6, section + 10);
  assert.throws(read, /section range/);
  bytes[vertex + 16] = 2;
  assert.throws(read, /weighted bone/);
  bytes.writeUInt16LE(4, lookup);
  assert.throws(read, /vertex index/);
  for (const p of [0, 4, 0x144, 0x148]) {
    bytes[p] ^= 1;
    assert.throws(read, /header/);
    bytes[p] ^= 1;
  }
});
