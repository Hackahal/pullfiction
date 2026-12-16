import type { Display } from "./appearance.ts";
import type { Model, ModelBatch } from "./model.ts";
import { textureKey } from "./scene.ts";

export type Surface = Partial<Pick<Display, "bakeFileDataID" | "textures" | "hairFileDataID" |
  "geosets" | "atlasKeys" | "objectTexture">>;
export function layerKey(display: Surface, layer: ModelBatch["layers"][number]) {
  if (layer.type === 0) return textureKey(layer.path);
  if (display.atlasKeys?.[layer.type]) return display.atlasKeys[layer.type];
  const id = layer.type === 1 ? display.bakeFileDataID :
    layer.type === 2 ? display.objectTexture : layer.type === 6 ? display.hairFileDataID :
    layer.type >= 11 && layer.type <= 13 ? display.textures?.[layer.type - 11] : undefined;
  return id ? "read:id:" + id : undefined;
}

export function modelKey(display: {fileDataID: number; classicFileDataID?: number}) {
  return "model:id:" + (display.classicFileDataID ?? display.fileDataID);
}

// Geoset 0 is the core mesh. Each subsequent group of 100 contains
// mutually exclusive variants, selected independently of the texture slot.
export function modelDraws(model: Model, display: Surface) {
  const draws: { batch: ModelBatch; keys: string[]; index: number }[] = [];
  for (const [index, batch] of model.batches.entries()) {
    const group = Math.floor(batch.section / 100);
    const selected = display.geosets?.[group] ?? (group && batch.layers[0]?.type === 1 ? 1 : 0);
    if (batch.section && !((display.bakeFileDataID || display.atlasKeys) &&
        selected > 0 && batch.section % 100 === selected)) continue;
    const keys = batch.layers.map(layer => layerKey(display, layer));
    if (keys.length && keys.every((key): key is string => key !== undefined))
      draws.push({ batch, keys, index });
  }
  return draws;
}

type Draw=ReturnType<typeof modelDraws>[number];

function samePass(a:Draw,b:Draw){
  const x=a.batch,y=b.batch;
  return x.shader===y.shader && x.flags===y.flags && x.blend===y.blend &&
    x.batchFlags===y.batchFlags && x.layer===y.layer && a.keys.length===b.keys.length &&
    x.layers.every((v,i)=>v.uv===y.layers[i].uv && v.flags===y.layers[i].flags && a.keys[i]===b.keys[i]);
}

// Only adjacent passes. Never sort triangles, skip repeats, move through a
// different blend pass or include the hidden geosets between index ranges.
export function skinPasses(indices:Uint16Array,draws:Draw[],sameTracks:(a:number,b:number)=>boolean){
  const passes:Draw[]=[];
  let count=0;
  for(const draw of draws){
    const last=passes.at(-1);
    if(last && samePass(last,draw) && sameTracks(last.index,draw.index)){
      last.batch.count+=draw.batch.count;
    }else{
      passes.push({...draw,batch:{...draw.batch,start:count}});
    }
    count+=draw.batch.count;
  }
  if(passes.length===draws.length)return {indices,draws};
  const packed=new Uint16Array(count);
  let offset=0;
  for(const {batch} of draws){
    packed.set(indices.subarray(batch.start,batch.start+batch.count),offset);
    offset+=batch.count;
  }
  return {indices:packed,draws:passes};
}
