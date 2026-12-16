import {receiveChapter,type ChapterMessage} from "./chapter-batches.ts";
import {keepRun} from "./run-url.ts";
import type {Scene} from "./scene.ts";

export function prefetchChapter(id:number){
  const worker=new Worker(keepRun("/chapter-worker.js"));
  const receive=receiveChapter(id);
  let frame=0,foreground=false;
  let cancel:()=>void;
  function next(){
    frame=0;
    worker.postMessage("next");
  }
  const promise=new Promise<Scene>((resolve,reject)=>{
    cancel=()=>reject(new DOMException("Chapter no longer needed","AbortError"));
    worker.onerror=e=>reject(Error(e.message||"Chapter worker failed"));
    worker.onmessageerror=()=>reject(Error("Unreadable chapter batch"));
    worker.onmessage=({data}:MessageEvent<ChapterMessage>)=>{
      try{
        const scene=receive(data);
        if(scene)resolve(scene);
        else if(foreground)next();
        else frame=requestAnimationFrame(next);
      }catch(error){reject(error);}
    };
    worker.postMessage(id);
  }).finally(()=>{
    cancelAnimationFrame(frame);
    worker.terminate();
  });
  return {promise,cancel(){cancel();},promote(){
    foreground=true;
    if(frame){cancelAnimationFrame(frame);next();}
  }};
}
