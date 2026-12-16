import {chapterBatches,type ChapterMessage} from "./chapter-batches.ts";
import {runURL} from "./run-url.ts";
import type {Scene} from "./scene.ts";

// One worker per speculative chapter. A jump can cancel both the download
// and any outstanding batch by terminating the worker.
const send=(batch:ChapterMessage)=>self.postMessage(batch);
let stream:ReturnType<typeof chapterBatches>|undefined;
self.onmessage=async({data}:MessageEvent<number|"next">)=>{
  try{
    if(data!=="next"){
      const response=await fetch(runURL("/chapter/"+data));
      if(!response.ok)throw Error(response.status===422?await response.text():"Failed to load chapter "+data);
      stream=chapterBatches(await response.json() as Scene);
    }
    const batch=stream!.next();
    send(batch.done?{done:true}:batch.value);
  }catch(error){send({error:error instanceof Error?error.message:String(error)});}
};
