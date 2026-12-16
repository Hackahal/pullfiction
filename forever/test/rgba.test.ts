import assert from "node:assert/strict";
import test from "node:test";
import { readRgba } from "../src/rgba.ts";

function image(codec: number, depth: number, mode: number, w: number, h: number, body: number[]) {
  const b = Buffer.alloc(1172 + 5 + body.length).subarray(3);
  b.write("BLP2");
  b.writeUInt32LE(1, 4);
  b.set([codec, depth, mode, 0], 8);
  b.writeUInt32LE(w, 12);
  b.writeUInt32LE(h, 16);
  b.writeUInt32LE(1174, 20);
  b.writeUInt32LE(body.length, 84);
  b.set(body, 1174);
  return b;
}

test("indexed textures read BGRA palette entries and a separate little-endian alpha plane", () => {
  for (const [depth, plane, alpha] of [
    [0, [], [255, 255, 255, 255]],
    [1, [9], [255, 0, 0, 255]],
    [4, [0x20, 0xf8], [0, 34, 136, 255]],
    [8, [0, 7, 126, 255], [0, 7, 126, 255]],
  ] as const) {
    const b = image(1, depth, 8, 2, 2, [0, 1, 255, 0, ...plane]);
    b.set([33, 22, 11, 0, 66, 55, 44, 99], 148);
    b.set([99, 88, 77, 255], 148 + 255*4);
    assert.deepEqual([...readRgba(b).data], [
      11,22,33,alpha[0], 44,55,66,alpha[1], 77,88,99,alpha[2], 11,22,33,alpha[3],
    ]);
  }
});

test("raw BGRA converts to unpremultiplied RGBA without changing the source", () => {
  const b = image(3, 8, 8, 1, 2, [3,2,1,0, 6,5,4,50]);
  const { width, height, data } = readRgba(b);
  assert.deepEqual([width, height], [1, 2]);
  assert.deepEqual([...data], [1,2,3,0, 4,5,6,50]);
  assert.deepEqual([...b.subarray(-4)], [6,5,4,50]);
});

test("BC1 decodes four colors and distinguishes opaque from transparent black", () => {
  const block = [0,248, 31,0, 0xe4,0,0,0];
  assert.deepEqual([...readRgba(image(2, 0, 0, 4, 1, block)).data],
    [255,0,0,255, 0,0,255,255, 170,0,85,255, 85,0,170,255]);
  for (const depth of [0, 1]) {
    const reversed = [31,0, 0,248, 0x0e,0,0,0];
    assert.deepEqual([...readRgba(image(2, depth, 0, 2, 1, reversed)).data],
      [127,0,127,255, 0,0,0,depth ? 0 : 255]);
  }
});

test("BC2 always interpolates four colors, clips partial blocks and uses explicit alpha", () => {
  const block = [0xf1,0,0,0,0,0,0,0, 31,0,0,248,255,0,0,0];
  const { data } = readRgba(image(2, 4, 1, 2, 8, [...block, ...block]));
  assert.equal(data.length, 64);
  for (const row of [0, 4])
    assert.deepEqual([...data.subarray(row*8, row*8+8)], [170,0,85,17, 170,0,85,255]);
});

test("BC3 unpacks crossing three-bit indices with both alpha interpolation modes", () => {
  const indices = [0x88,0xc6,0xfa]; // selectors 0 through 7
  const block = (a: number, b: number) => [a,b, ...indices, ...indices, 0,0,0,0,0,0,0,0];
  const { data } = readRgba(image(2, 8, 7, 8, 4, [...block(240,30), ...block(10,210)]));
  const values = [240,30,210,180, 10,210,50,90, 150,120,90,60, 130,170,0,255];
  assert.deepEqual([...data.filter((_, i) => i%4 === 3)], [...values, ...values]);
});

test("malformed layouts, truncated data and unsupported codecs fail before decoding", () => {
  const b = image(1, 8, 8, 1, 1, [0, 255]);
  assert.throws(() => readRgba(b.subarray(0, 900)), /header/);
  assert.throws(() => readRgba(b.subarray(0, -1)), /base mip/);
  for (const [at, value] of [[0, 0], [8, 4], [9, 2], [12, 0], [16, 3], [20, 1], [84, 1]]) {
    const corrupt = Buffer.from(b);
    corrupt[at] = value;
    assert.throws(() => readRgba(corrupt), /BLP2/);
  }
});
