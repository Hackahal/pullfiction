import { modelView } from "./field-view.ts";
/** Geometry for the first skin profile of a converted Forever model. */
export type Model = {
  positions: Float32Array;
  normals: Float32Array;
  uvs: [Float32Array, Float32Array];
  boneIndices: Uint8Array;
  boneWeights: Uint8Array; // Four unorm8 influences, in native bone order.
  indices: Uint16Array;
  batches: ModelBatch[];
};

export type ModelBatch = {
  start: number;
  count: number;
  section: number; // Geoset ID, not the section's index within this skin.
  shader: number;
  flags: number;
  blend: number;
  batchFlags: number;
  layer: number;
  // UV 0/1 select vertex channels, 0xffff reflection, -1 a parameter-only binding.
  layers: { slot: number; type: number; flags: number; path: string; uv: number }[];
};

function check(valid: boolean, what: string): asserts valid {
  if (!valid) throw Error(`Invalid PFM1 ${what}`);
}

export function readModel(bytes: Uint8Array): Model {
  const data = modelView(bytes);
  const u32 = (p: number) => data.getUint32(p, true);
  const u16 = (p: number) => data.getUint16(p, true);
  const decoder = new TextDecoder("utf-8", { fatal: true });
  check(bytes.length >= 0x14c && decoder.decode(bytes.subarray(0, 4)) === "MD20" &&
    u32(4) === 256 && decoder.decode(bytes.subarray(0x144, 0x148)) === "PFM1" &&
    u32(0x148) === 1, "header");

  function table(p: number, stride: number) {
    const count = u32(p), offset = u32(p + 4);
    check(!count || (offset >= 0x14c && offset + count * stride <= bytes.length), "table range");
    const at = (index: number) => {
      check(index < count, "table index");
      return offset + index * stride;
    };
    return { count, offset, at };
  }

  const vertices = table(0x44, 48);
  const profile = table(0x4c, 44).at(0);
  const lookup = table(profile, 2), triangles = table(profile + 8, 2);
  check(triangles.count % 3 === 0, "triangle count");
  const indices = new Uint16Array(triangles.count);
  let n = 0;
  for (let i = 0; i < indices.length; i++) {
    const index = u16(lookup.at(u16(triangles.at(i))));
    check(index < vertices.count, "vertex index");
    indices[i] = index;
    n = Math.max(n, index + 1);
  }
  // Keep the original indices and omit the unused tail of lower-detail vertices.
  const positions = new Float32Array(n * 3), normals = new Float32Array(n * 3);
  const uvs: Model["uvs"] = [new Float32Array(n * 2), new Float32Array(n * 2)];
  const boneIndices = new Uint8Array(n * 4), boneWeights = new Uint8Array(n * 4);
  const boneCount = u32(0x34);
  function attribute(p: number) {
    const v = data.getFloat32(p, true);
    check(Number.isFinite(v), "vertex attribute");
    return v;
  }
  for (let i = 0; i < n; i++) {
    const p = vertices.at(i);
    for (let j = 0; j < 3; j++) {
      positions[i * 3 + j] = attribute(p + j * 4);
      normals[i * 3 + j] = attribute(p + 20 + j * 4);
    }
    for (let j = 0; j < 4; j++) {
      const weight = data.getUint8(p + 12 + j), bone = data.getUint8(p + 16 + j);
      check(!weight || bone < boneCount, "weighted bone index");
      boneIndices[i * 4 + j] = bone;
      boneWeights[i * 4 + j] = weight;
      uvs[j >> 1][i * 2 + (j & 1)] = attribute(p + 32 + j * 4);
    }
  }

  const sections = table(profile + 24, 32), draws = table(profile + 32, 24);
  const materials = table(0x84, 4), textures = table(0x5c, 16);
  const bindings = table(0x94, 2), coords = table(0x9c, 2);
  const batches = Array.from({ length: draws.count }, (_, i) => {
    const p = draws.at(i), section = sections.at(u16(p + 4));
    const start = u16(section + 2) * 65536 + u16(section + 8), count = u16(section + 10);
    check(start % 3 === 0 && count % 3 === 0 && start + count <= indices.length, "section range");
    const material = materials.at(u16(p + 10));
    const shader = u16(p + 2), declared = u16(p + 14);
    // Most packed shaders sample two layers. The guild cape has three
    // sampled layers followed by three heraldry parameters without UVs.
    const sampled = shader & 0x8000 ? declared : Math.min(2, declared);
    check(shader === 0x801c ? declared === 6 : sampled <= 3, "layer count");
    const combo=u16(p+16);
    function layer(slot:number, uv:number) {
      const t = textures.at(slot);
      const type = u32(t), flags = u32(t + 4);
      check(uv === -1 || uv === 0 || uv === 1 || uv === 0xffff, "UV selector");
      let path = "";
      if (type === 0) {
        const name = table(t + 8, 1);
        path = decoder.decode(bytes.subarray(name.offset, name.offset + name.count)).replace(/\0+$/, "");
      }
      return { slot, type, flags, path, uv };
    }
    const layers = Array.from({ length: sampled }, (_, j) =>
      layer(u16(bindings.at(combo+j)), j>=3 ? -1 : u16(coords.at(u16(p+18)+j))));
    // Projected Mod_Mod2x quads can also bind a stationary alpha mask.
    // The converter keeps its texture slot but only two UV selectors:
    // the mask uses the original (unscrolled) first channel. Never require
    // an otherwise unused third binding on arbitrary packed shaders.
    if (shader===0x4014 && declared===3 && count===6 && (u16(material)&0x40) &&
        u16(material+2)===2 && data.getUint8(p)===0x8c && combo+2<bindings.count &&
        layers.every((l,j)=>l.type===0 && (l.flags&3)===3 && l.uv===j)) {
      const transform=u16(p+22), lookup=table(0xac,2), slot=u16(bindings.at(combo+2));
      if (transform+2<lookup.count && slot<textures.count && u16(lookup.at(transform))<u32(0x74) &&
          u16(lookup.at(transform+1))<u32(0x74) && u16(lookup.at(transform+2))===0xffff) {
        const mask=layer(slot,0);
        if (!mask.type && !(mask.flags&3) && mask.path) layers.push(mask);
      }
    }
    return { start, count, section: u16(section), shader, flags: u16(material),
      blend: u16(material + 2), batchFlags: data.getUint8(p), layer: u16(p + 12), layers };
  });
  return { positions, normals, uvs, boneIndices, boneWeights, indices, batches };
}
