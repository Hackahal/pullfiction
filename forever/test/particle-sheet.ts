import { Texture, type InstancedBufferGeometry, type InterleavedBufferAttribute, type Mesh, type ShaderMaterial } from "three";
import { particleMode, type ParticleMode } from "../src/particle-sprites.ts";
import { readParticles } from "../src/particles.ts";

// One burst, so changing time samples the very same births. The default
// matches the empty head track and 4x4 sheet on the transformation smoke.
export function sheet({
  flags = 0x30023, rows = 4, columns = 4, style = 0, head = [] as number[], tail = [] as number[],
  layers = false, third = 1, txac = 0,
} = {}) {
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
  const count = layers ? 3 : 1;
  const textures = table(0x5c, count, 16);
  for (let i = 0; i < count; i++) {
    const name = "__classic/" + (10 + i) + ".blp\0";
    b.write(name, table(textures + 16 * i + 8, name.length, 1));
  }
  const p = table(0x13c, 1, 504);
  b.writeUInt32LE(0x8000, p + 4);
  b.writeUInt16LE(layers ? 7 : 2, p + 40);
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
  if (layers) {
    b.writeUInt32LE(1, extra + 84);
    b.writeUInt32LE(third, extra + 88);
    [1, 0.5, 0.25, 0.5, -0.5, 0.125].forEach((v, i) => b.writeFloatLE(v, extra + 92 + i * 4));
    b.writeUInt32LE(txac, extra + 152);
  }
  b.writeFloatLE(1, extra + 132);
  b.writeFloatLE(1, extra + 136);
  b.write("PFP6", extra + 248);
  b.writeUInt32LE(extra, extra + 252);
  b.writeUInt32LE(1, extra + 256);
  return b.subarray(0, extra + 260);
}

export function sampler(bytes: Buffer, mode: ParticleMode = "cpu") {
  const previous = particleMode();
  try {
    particleMode(mode);
    const fx = readParticles(bytes).spawn(key => new Texture({ name: key }));
    const draw = fx.mesh.children[0] as Mesh<InstancedBufferGeometry, ShaderMaterial>;
    const attr = draw.geometry.getAttribute("cell") as InterleavedBufferAttribute;
    const { uniforms, defines } = draw.material;
    return (ms: number, seed = 42) => {
      fx.sample(ms, 5000 + ms, seed);
      const n = draw.geometry.instanceCount;
      const { array, stride } = attr.data;
      return {
        cells: Array.from({ length: n }, (_, i) => attr.getX(i)),
        rows: Array.from(array.slice(0, n * stride)), stride,
        curves: draw.userData.curves as Float32Array | undefined,
        textures: ["primary", "second", "third"].map(k => uniforms[k].value?.image.name),
        grid: uniforms.grid.value, zoom: uniforms.zoom.value, defines,
      };
    };
  } finally {
    particleMode(previous);
  }
}
