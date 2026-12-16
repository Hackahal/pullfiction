import type {Scene} from "./scene.ts";
import type {Floor} from "./ground.ts";

// Structured cloning a whole scene blocks the receiving thread, even when
// JSON parsing ran elsewhere. Enumerate arrays in the same order on both
// sides of the worker boundary. Keep optional fields and empty lists intact.
type Surface=Floor&{water?:Floor;fallback?:Surface[]};
function lists(scene:Scene){
  const result:{list:readonly unknown[];size:number}[]=[];
  function add(list:readonly unknown[],size:number){result.push({list,size});}
  add(scene.visuals,256);
  add(scene.cues,384);
  if(scene.beams)add(scene.beams,128);
  add(scene.appearances,32);
  for(const u of scene.units)add(u.track.samples,512);
  function floor(surface:Surface){
    add(surface.vertices,1024);add(surface.indices,8192);
    if(surface.water)floor(surface.water);
    surface.fallback?.forEach(floor);
  }
  floor(scene.floor);
  return result;
}
function emptyFloor(surface:Surface):Surface{
  const header:Surface={...surface,vertices:[],indices:[]};
  if(surface.water)header.water=emptyFloor(surface.water);
  if(surface.fallback)header.fallback=surface.fallback.map(emptyFloor);
  return header;
}
type Batch={header:Scene;lengths:number[]}|{index:number;offset:number;rows:unknown[]};
export type ChapterMessage=Batch|{done:true}|{error:string};
export function* chapterBatches(scene:Scene):Generator<Batch>{
  const header:Scene={...scene,visuals:[],cues:[],appearances:[],floor:emptyFloor(scene.floor),
    units:scene.units.map(u=>({...u,track:{...u.track,samples:[]}}))};
  if(scene.beams)header.beams=[];
  const sources=lists(scene);
  yield {header,lengths:sources.map(({list})=>list.length)};
  for(const [index,{list,size}] of sources.entries())
    for(let i=0;i<list.length;i+=size)yield {index,offset:i,rows:list.slice(i,i+size)};
}
export function receiveChapter(id:number){
  let scene:Scene|undefined,targets:ReturnType<typeof lists>,lengths:number[];
  return (batch:ChapterMessage)=>{
    if("error" in batch)throw Error(batch.error);
    if("header" in batch){
      if(scene||batch.header.fight!==id)throw Error("Chapter changed during load");
      scene=batch.header;
      targets=lists(scene);
      lengths=batch.lengths;
      if(lengths.length!==targets.length)throw Error("Chapter layout mismatch");
    }else if(!scene)throw Error("Missing chapter header");
    else if("done" in batch){
      if(targets.some(({list},i)=>list.length!==lengths[i]))throw Error("Incomplete chapter "+id);
      return scene;
    }else{
      // Only the fresh arrays in the received header are mutable during assembly.
      const target=targets[batch.index]?.list;
      if(!target||target.length!==batch.offset||target.length+batch.rows.length>lengths[batch.index])
        throw Error("Unexpected chapter batch");
      (target as unknown[]).push(...batch.rows);
    }
  };
}
