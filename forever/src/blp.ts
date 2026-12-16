type Format = "bc1" | "bc1a" | "bc2" | "bc3";
type Mip = { width: number; height: number; data: Uint8Array };

function blockFormat(depth: number, encoding: number): Format {
  if (encoding === 0 && depth === 0) return "bc1";
  if (encoding === 0 && depth === 1) return "bc1a";
  if (encoding === 1 && (depth === 4 || depth === 8)) return "bc2";
  if (encoding === 7 && depth === 8) return "bc3";
  throw Error(`Unsupported BLP2 alpha depth ${depth}, encoding ${encoding}`);
}

/** Compressed mip views share the input buffer and can be uploaded directly. */
export function readBlp(data: Uint8Array) {
  const header = 148 + 256 * 4; // BLP2 reserves a palette even for block compression.
  if (data.length < header) throw Error("Truncated BLP2 header");
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  if (view.getUint32(0) !== 0x424c5032) throw Error("Expected BLP2");
  if (view.getUint32(4, true) !== 1 || data[8] !== 2)
    throw Error("Unsupported BLP2 encoding, expected a block-compressed texture");
  const format = blockFormat(data[9], data[10]);
  const blockBytes = format === "bc1" || format === "bc1a" ? 8 : 16;
  const width = view.getUint32(12, true), height = view.getUint32(16, true);
  if (!width || !height || (width & (width - 1)) || (height & (height - 1)))
    throw Error("Invalid BLP2 dimensions");

  const mipmaps: Mip[] = [];
  const lastLevel = data[11] ? Math.log2(Math.max(width, height)) : 0;
  let w = width, h = height, end = header;
  for (let level = 0; level < 16; level++) {
    const offset = view.getUint32(20 + 4 * level, true);
    const size = view.getUint32(84 + 4 * level, true);
    if (!offset && !size) continue;
    const expected = Math.ceil(w / 4) * Math.ceil(h / 4) * blockBytes;
    if (level !== mipmaps.length || level > lastLevel)
      throw Error("Invalid BLP2 mip chain");
    if (offset < end || offset + size > data.length)
      throw Error(`Invalid BLP2 mip ${level} range or size`);
    // Older rectangular chains store max(1, area / 16) blocks or a
    // single block once either dimension drops below four texels. Keep
    // the complete mip prefix and never read into the following mip.
    if (level && size < expected && Math.min(w, h) < 4 &&
        (size === blockBytes || size === Math.max(1, w * h / 16) * blockBytes)) break;
    if (size !== expected) throw Error(`Invalid BLP2 mip ${level} size`);
    end = offset + size;
    mipmaps.push({ width: w, height: h, data: data.subarray(offset, end) });
    w = Math.max(1, w / 2);
    h = Math.max(1, h / 2);
  }
  if (!mipmaps.length) throw Error("Missing BLP2 base mip");
  return { width, height, format, mipmaps };
}
