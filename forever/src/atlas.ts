import type { Reader } from "./scene.ts";
import { readRgba } from "./rgba.ts";

export type Rect = [number, number, number, number];
export type Layer = { fileDataID: number; blend: number; rect: Rect };
export type Atlas = { width: number; height: number; layers: Layer[] };

export function validateAtlas({width, height, layers}: Atlas) {
  if (![width, height].every(n => Number.isSafeInteger(n) && n > 0 && n <= 4096) || !layers.length)
    throw Error("Invalid body texture dimensions");
  for (const {fileDataID, blend, rect: [x,y,w,h]} of layers) {
    if (!Number.isSafeInteger(fileDataID) || fileDataID <= 0 ||
        ![x,y,w,h].every(Number.isSafeInteger) || x < 0 || y < 0 || w < 1 || h < 1 ||
        x+w > width || y+h > height || (blend !== 1 && blend !== 15))
      throw Error("Invalid or unsupported body texture layer");
  }
}

// A fresh image for each distinct BLP, shared across every character using
// this layer. Compose only once per appearance, never on a frame tick.
export function compositor(read: Reader) {
  const sources = new Map<number, OffscreenCanvas>();
  return (atlas: Atlas) => {
    validateAtlas(atlas);
    const canvas = new OffscreenCanvas(atlas.width, atlas.height);
    const context = canvas.getContext("2d")!;
    for (const {fileDataID, rect, blend} of atlas.layers) {
      let image = sources.get(fileDataID);
      if (!image) {
        const {width, height, data} = readRgba(read("read:id:" + fileDataID));
        image = new OffscreenCanvas(width, height);
        const source = image.getContext("2d")!;
        const pixels = source.createImageData(width, height);
        pixels.data.set(data);
        source.putImageData(pixels, 0, 0);
        sources.set(fileDataID, image);
      }
      if (blend === 1) context.clearRect(...rect);
      context.drawImage(image, ...rect);
    }
    return canvas;
  };
}
