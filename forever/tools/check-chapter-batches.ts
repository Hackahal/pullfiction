// Compare the worker transport to the unmodified scene JSON, including
// optional floor layers, log ordering and all nested geometry and effects.
import assert from "node:assert/strict";
import {chapterBatches,receiveChapter} from "../src/chapter-batches.ts";
import type {Raid} from "../src/raid.ts";
import type {Scene} from "../src/scene.ts";
const base="http://127.0.0.1:"+Number(process.argv[2]??18146);
async function get<T>(path:string):Promise<T>{
  const response=await fetch(base+path);
  if(!response.ok)throw Error(path+" "+response.status);
  return response.json();
}
const raid=await get<Raid>("/raid.json");
let pulls=0,visuals=0,batches=0,largest=0,peakBatch="",maxTime=0;
for(const {id,duration,reason} of raid.chapters){
  if(reason||!duration)continue;
  const scene=await get<Scene>("/chapter/"+id);
  const receive=receiveChapter(id);
  for(const batch of chapterBatches(scene)){
    const size=JSON.stringify(batch).length;
    if(size>largest){largest=size;peakBatch=id+"/"+("header" in batch?"header":batch.index);}
    const start=performance.now();
    receive(structuredClone(batch));
    maxTime=Math.max(maxTime,performance.now()-start);
    batches++;
  }
  const copy=receive({done:true});
  assert.deepEqual(copy,scene,"Worker altered scene "+id);
  pulls++;visuals+=scene.visuals.length;
}
console.log({pulls,visuals,batches,largest,peakBatch,maxTime});
