import assert from "node:assert/strict";
import test from "node:test";
import { readBlp } from "../src/blp.ts";

// An 8×2 texture with an unaligned start and a gap after the base mip.
function fixture(depth = 0, encoding = 0, block = 8) {
  const data = new Uint8Array(1172 + 5 * block + 7 + 3).subarray(3);
  const view = new DataView(data.buffer, data.byteOffset);
  const set = (offset: number, value: number) => view.setUint32(offset, value, true);
  data.set([66, 76, 80, 50, 1, 0, 0, 0, 2, depth, encoding, 1]);
  set(12, 8);
  set(16, 2);
  let offset = 1172;
  for (const [level, size] of [2 * block, block, block, block].entries()) {
    set(20 + 4 * level, offset);
    set(84 + 4 * level, size);
    data.fill(10 + level, offset, offset + size);
    offset += size + (level === 0 ? 7 : 0);
  }
  return { data, set };
}

test("block formats preserve GPU bytes, alpha mode and rectangular mip sizes", () => {
  for (const [depth, encoding, bytes, format] of [
    [0, 0, 8, "bc1"], [1, 0, 8, "bc1a"], [4, 1, 16, "bc2"],
    [8, 1, 16, "bc2"], [8, 7, 16, "bc3"],
  ] as const) {
    const { data } = fixture(depth, encoding, bytes);
    const texture = readBlp(data);
    assert.deepEqual([texture.format, texture.width, texture.height], [format, 8, 2]);
    assert.deepEqual(texture.mipmaps.map(m => [m.width, m.height, m.data.length]), [
      [8, 2, 2 * bytes], [4, 1, bytes], [2, 1, bytes], [1, 1, bytes],
    ]);
    texture.mipmaps.forEach((m, i) => {
      assert.equal(m.data.buffer, data.buffer);
      assert.ok(m.data.every(v => v === 10 + i));
    });
  }
});

test("single-level textures work without manufacturing lower levels", () => {
  const { data } = fixture();
  data[11] = 0;
  data.fill(0, 24, 84);
  data.fill(0, 88, 148);
  assert.equal(readBlp(data).mipmaps.length, 1);
});

test("legacy rectangular tail with one block for 2×8 stops at the last complete level", () => {
  const { data, set } = fixture();
  set(12, 4);
  set(16, 16);
  set(84, 32);
  set(24, 1172 + 32);
  const texture = readBlp(data);
  assert.deepEqual(texture.mipmaps.map(m => [m.width, m.height]), [[4, 16]]);
});

test("BC1 bow texture stops before the one-block 16×2 tail", () => {
  const data = new Uint8Array(1172+64+8), view = new DataView(data.buffer);
  data.set([66,76,80,50,1,0,0,0,2,0,0,1]);
  for (const [at,n] of [[12,32],[16,4],[20,1172],[24,1236],[84,64],[88,8]])
    view.setUint32(at,n,true);
  assert.deepEqual(readBlp(data).mipmaps.map(m=>m.data.length),[64]);
  view.setUint32(88,4,true);
  assert.throws(()=>readBlp(data), /mip 1 size/);
});

test("reject non-BLP2, unsupported codecs, invalid dimensions and malformed mip tables", () => {
  const { data } = fixture();
  assert.throws(() => readBlp(data.subarray(0, 147)), /header/);
  assert.throws(() => readBlp(data.subarray(0, -1)), /mip 3/);
  for (const [index, value] of [[3, 49], [4, 0], [8, 1], [8, 3], [9, 8], [10, 8]]) {
    const { data } = fixture();
    data[index] = value;
    assert.throws(() => readBlp(data), /Expected BLP2|Unsupported BLP2/);
  }
  for (const [offset, value] of [[12, 0], [16, 3], [20, 100], [24, 1172], [84, 15], [88, 0]]) {
    const { data, set } = fixture();
    set(offset, value);
    assert.throws(() => readBlp(data), /Invalid BLP2/);
  }
  data.fill(0, 24, 28);
  data.fill(0, 88, 92);
  assert.throws(() => readBlp(data), /chain/);
  data.fill(0, 20, 148);
  assert.throws(() => readBlp(data), /base mip/);
});
