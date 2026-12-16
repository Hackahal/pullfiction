import * as T from "three";
import { readBlp } from "./blp.ts";
import type { Reader } from "./scene.ts";
import { compositor, type Atlas } from "./atlas.ts";
import { readRgba } from "./rgba.ts";

const formats = {
  bc1: T.RGB_S3TC_DXT1_Format, bc1a: T.RGBA_S3TC_DXT1_Format,
  bc2: T.RGBA_S3TC_DXT3_Format, bc3: T.RGBA_S3TC_DXT5_Format,
} as const;

// Sampler addressing is per binding. A BLP may be clamped on one material
// and tiled on another, so a FileDataID alone is insufficient for this cache.
export function textureLoader(read: Reader, atlases: Record<string, Atlas>) {
  const images = new Map<string, T.Texture>();
  const compose = compositor(read);
  function image(key: string) {
    if (Object.hasOwn(atlases, key)) {
      const map = new T.CanvasTexture(compose(atlases[key]));
      map.flipY = false;
      return map;
    }
    const bytes = read(key);
    if (bytes[8] !== 2) {
      const { width, height, data } = readRgba(bytes);
      const map = new T.DataTexture(data, width, height);
      map.generateMipmaps = true;
      map.minFilter = T.LinearMipmapLinearFilter;
      map.magFilter = T.LinearFilter;
      return map;
    }
    const { format, width, height, mipmaps } = readBlp(bytes);
    const map = new T.CompressedTexture(mipmaps, width, height, formats[format]);
    map.minFilter = mipmaps.length === 1 ? T.LinearFilter : T.LinearMipmapLinearFilter;
    return map;
  }
  return (key: string, flags: number) => {
    const id = key + ":" + (flags & 3);
    const stored = images.get(id);
    if (stored) return stored;
    const map = image(key);
    if (flags & 1) map.wrapS = T.RepeatWrapping;
    if (flags & 2) map.wrapT = T.RepeatWrapping;
    map.anisotropy = 4;
    map.needsUpdate = true;
    images.set(id, map);
    return map;
  };
}
export type Textures = (key: string, flags: number) => T.Texture;
