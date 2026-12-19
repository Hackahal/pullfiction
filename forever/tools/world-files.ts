import { readEnvironment } from "../src/environment.ts";
import { worldGeometry } from "../src/stage.ts";
import { readWorld } from "../src/world.ts";
import { textureKey } from "../src/scene.ts";
import { terrainLayers } from "../src/terrain.ts";
import type { GroundEffects } from "../src/clutter.ts";
import { modelKey, modelDraws } from "../src/model-assets.ts";
import { readModel } from "../src/model.ts";
import { supportsBatch } from "../src/skin.ts";
import { readParticles } from "../src/particles.ts";
import { readBlp } from "../src/blp.ts";
import { readRgba } from "../src/rgba.ts";
import { liquidResources, oceanBump } from "../src/liquid.ts";
import { skyResources } from "../src/sky.ts";

// One inventory per client map. Keep collision selection independent. A roof,
// cave or neighboring tile can be visible without a single logged position.
export function worldFiles(map:number, read:(key:string)=>Buffer, has:(key:string)=>boolean,digest?:(data:Uint8Array)=>string) {
  const keys=new Set<string>(), textures=new Set<string>();
  const world=worldGeometry(read,map);
  const directory=world.terrain[0]?.key.split("/").at(-2)??String(map);
  const satellite=(suffix:string)=>{
    const key="world:world/maps/"+directory+"/"+directory+"_"+suffix+".wdt";
    return has(key)?read(key):undefined;
  };
  world.environment=readEnvironment(satellite("fogs"),satellite("lgt"));
  const effectIDs=new Set<number>(), detailModels=new Set<number>();
  const catalog:GroundEffects=has("catalog:clutter") ? JSON.parse(read("catalog:clutter").toString()).effects : {};
  const resource=(key:string)=>{keys.add(key);return read(key);};
  for (const tile of world.terrain) {
    if (tile.wet) keys.add(tile.key);
    if (tile.textured) for (const layer of terrainLayers(resource(tile.key))) {
      for (const name of layer.keys) textures.add(name);
      for (const id of layer.effects) if (id && id!==0xffffffff) effectIDs.add(id);
    }
  }
  // Keep the landscape self-contained at the front of the map stream.
  for(const key of textures)keys.add(key);
  const terrainFiles=keys.size;
  const missingEffects:number[]=[];
  for (const id of effectIDs) {
    const effect=catalog[id];
    if (!effect) { missingEffects.push(id); continue; }
    if (!Number.isInteger(effect.density) || effect.density<0 || effect.density>255 || effect.slots.length!==4)
      throw Error("Invalid ground effect "+id);
    for (const slot of effect.slots) if (slot) {
      if (!Number.isInteger(slot.file) || slot.file<=0 || !Number.isInteger(slot.weight) || slot.weight<0 ||
          slot.scale.length!==2 || slot.yaw.length!==2 || ![...slot.scale,...slot.yaw].every(Number.isFinite))
        throw Error("Invalid ground effect slot "+id);
      detailModels.add(slot.file);
    }
  }
  const groups=new Set<string>(), shaders:Record<number,number>={};
  for (const {placement,group} of world.groups) {
    const id=placement.root+":"+group;
    if (groups.has(id)) continue;
    groups.add(id);
    const building=readWorld(resource,placement.root,group);
    for (const {material} of building.batches) {
      const row=building.materials[material];
      shaders[row.shader]=(shaders[row.shader]??0)+1;
      for (const path of row.textures) if (path) textures.add(textureKey(path));
    }
  }
  const gaps:Record<number,string>={}, ready=new Set<number>(), emitters:number[]=[];
  for (const fileDataID of new Set([...world.doodads.map(d=>d.fileDataID),...detailModels])) {
    const key=modelKey({fileDataID});
    if (!has(key)) { gaps[fileDataID]="missing model"; continue; }
    const bytes=read(key);
    const model=readModel(bytes), draws=modelDraws(model,{});
    const unsupported=draws.find(d=>!supportsBatch(d.batch));
    const missing=draws.flatMap(d=>d.keys).find(k=>!has(k));
    if (draws.length<model.batches.length) gaps[fileDataID]="unresolved mesh batch";
    if (bytes.readUInt32LE(0x134)) gaps[fileDataID]="unbound scenery ribbons";
    if (unsupported) gaps[fileDataID]="shader "+unsupported.batch.shader;
    else if (missing) gaps[fileDataID]="missing "+missing;
    else if (draws.length) {
      for (const d of draws) for (const k of d.keys) textures.add(k);
      ready.add(fileDataID);
    }
    if (bytes.readUInt32LE(0x13c) && !missing && !unsupported) {
      const fx=readParticles(bytes);
      if (fx.skipped) gaps[fileDataID]=fx.skipped+" unsupported scenery emitters";
      const texture=fx.keys.find(k=>!has(k));
      if (texture) gaps[fileDataID]="missing "+texture;
      if (fx.count && fx.keys.every(has)) {
        emitters.push(fileDataID);
        ready.add(fileDataID);
        for (const k of fx.keys) textures.add(k);
      }
    }
    if (ready.has(fileDataID)) keys.add(key);
    else gaps[fileDataID]??="no drawable component";
  }
  const placements=world.doodads.length;
  world.clutter={};
  for (const id of effectIDs) {
    const effect=catalog[id];
    if (effect) world.clutter[id]={...effect,slots:effect.slots.map(s=>s && ready.has(s.file) ? s : null)};
  }
  world.doodads=world.doodads.filter(d=>ready.has(d.fileDataID));
  const liquids=liquidResources(world,read);
  if(liquids.some(key=>/^read:xtextures\/(river|ocean)\//.test(key)) && has(oceanBump))textures.add(oceanBump);
  for (const key of [...liquids,...skyResources(map,read)]) {
    if (key.startsWith("read:")) textures.add(key);
    else keys.add(key);
  }
  for (const key of textures) {
    const data=resource(key);
    if (data[8]===2) readBlp(data);
    else readRgba(data);
  }
  // Serve several related files per response, avoiding thousands of fetches.
  const blocks:[string,number][][]=[];
  let bytes=0, size=0, written=0, terrainBlocks=0;
  const copies=new Map<string,string>(),aliases:Record<string,string>={};
  for (const key of keys) {
    const data=read(key),n=data.length;
    if(digest){
      const hash=digest(data),prior=copies.get(hash);
      if(prior&&written>=terrainFiles){aliases[key]=prior;continue;}
      copies.set(hash,key);
    }
    if (!blocks.length || size+n>8*1024*1024) {blocks.push([]);size=0;}
    blocks[blocks.length-1].push([key,n]);
    size+=n;
    bytes+=n;
    if(++written===terrainFiles)terrainBlocks=blocks.length;
  }
  const report={...world.diagnostics,tiles:world.terrain.length,groups:world.groups.length,shaders,
    placements,ready:world.doodads.length,models:ready.size,gaps,emitters:emitters.length,
    clutter:{effects:effectIDs.size,models:[...detailModels].filter(id=>ready.has(id)).length,missingEffects},
    textures:textures.size,bytes};
  return {world,emitters,blocks,terrainBlocks,aliases,report};
}
