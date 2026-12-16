import { readBlp } from "./blp.ts";

function rgb565(color: number, palette: Uint8Array, offset: number) {
  const r = color >> 11, g = (color >> 5) & 63, b = color & 31;
  palette[offset] = (r << 3) | (r >> 2);
  palette[offset+1] = (g << 2) | (g >> 4);
  palette[offset+2] = (b << 3) | (b >> 2);
}

function blocks(bytes: Uint8Array) {
  const { width, height, format, mipmaps } = readBlp(bytes);
  const src = mipmaps[0].data;
  const view = new DataView(src.buffer, src.byteOffset, src.byteLength);
  const data = new Uint8Array(width * height * 4);
  const colors = new Uint8Array(12), alpha = new Uint8Array(8);
  const bc1 = format === "bc1" || format === "bc1a";
  let base = 0;
  for (let y = 0; y < height; y += 4) {
    for (let x = 0; x < width; x += 4, base += bc1 ? 8 : 16) {
      const p = bc1 ? base : base + 8;
      const c0 = view.getUint16(p, true), c1 = view.getUint16(p+2, true);
      const three = bc1 && c0 <= c1;
      rgb565(c0, colors, 0);
      rgb565(c1, colors, 3);
      for (let i = 0; i < 3; i++) {
        const a = colors[i], b = colors[i+3];
        colors[i+6] = three ? (a+b)/2 : (2*a+b)/3;
        colors[i+9] = three ? 0 : (a+2*b)/3;
      }
      if (format === "bc3") {
        const a = alpha[0] = src[base], b = alpha[1] = src[base+1];
        const steps = a > b ? 7 : 5;
        alpha[6] = 0;
        alpha[7] = 255;
        for (let i = 1; i < steps; i++) alpha[i+1] = ((steps-i)*a + i*b)/steps;
      }
      const selectors = view.getUint32(p+4, true);
      for (let row = 0; row < 4 && y+row < height; row++) {
        for (let col = 0; col < 4 && x+col < width; col++) {
          const i = 4*row + col, index = (selectors >>> (2*i)) & 3;
          const out = ((y+row)*width + x+col)*4;
          data[out] = colors[3*index];
          data[out+1] = colors[3*index+1];
          data[out+2] = colors[3*index+2];
          if (format === "bc3") {
            const a = base + 2 + ((3*i) >> 3);
            data[out+3] = alpha[(view.getUint16(a, true) >> ((3*i) & 7)) & 7];
          } else if (format === "bc2") {
            data[out+3] = ((src[base+(i >> 1)] >> (4*(i & 1))) & 15)*17;
          } else data[out+3] = format === "bc1a" && three && index === 3 ? 0 : 255;
        }
      }
    }
  }
  return { width, height, data };
}

/** Base mip for compositing, in file row order with straight alpha and unmodified RGB space. */
export function readRgba(bytes: Uint8Array) {
  if (bytes[8] === 2) return blocks(bytes);
  const header = 148 + 256*4;
  if (bytes.length < header) throw Error("Truncated BLP2 header");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u = (at: number) => view.getUint32(at, true);
  if (view.getUint32(0) !== 0x424c5032 || u(4) !== 1) throw Error("Expected BLP2");
  const indexed = bytes[8] === 1, depth = bytes[9];
  if (indexed ? ![0, 1, 4, 8].includes(depth) : bytes[8] !== 3 || (depth !== 0 && depth !== 8))
    throw Error("Unsupported BLP2 encoding or alpha depth");
  const width = u(12), height = u(16), start = u(20), size = u(84);
  if (!width || !height || (width & (width-1)) || (height & (height-1)))
    throw Error("Invalid BLP2 dimensions");
  const count = width*height;
  const expected = indexed ? count + Math.ceil(count*depth/8) : count*4;
  if (start < header || size !== expected || start + size > bytes.length)
    throw Error("Invalid BLP2 base mip");
  const data = new Uint8Array(count*4);
  const mask = (1 << depth) - 1;
  for (let i = 0; i < count; i++) {
    const p = indexed ? 148 + bytes[start+i]*4 : start + 4*i;
    data[4*i] = bytes[p+2];
    data[4*i+1] = bytes[p+1];
    data[4*i+2] = bytes[p];
    if (!depth) data[4*i+3] = 255;
    else if (!indexed) data[4*i+3] = bytes[p+3];
    else {
      const bit = i*depth, packed = bytes[start+count+Math.floor(bit/8)];
      data[4*i+3] = ((packed >> (bit & 7)) & mask) * (255/mask);
    }
  }
  return { width, height, data };
}
