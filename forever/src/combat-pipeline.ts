import {particleMode} from "./particle-sprites.ts";
import type {Quaternion} from "three";
import {CombatFrame} from "./combat-frame.ts";
import type {Setup,Job,Reply} from "./combat-worker.ts";
import {modelKey} from "./model-assets.ts";
import type {Scene,Reader} from "./scene.ts";

type Resident={workers:Worker[];sources:Map<string,Uint8Array>};
export type CombatCache={idle?:Resident};

// Prepare the next exact timestamp across independent workers. Only one
// timestamp is in flight, so seeking cannot accumulate a backlog.
export function combatPipeline(data:Scene,read:Reader,playback:Setup["playback"],cache:CombatCache,trace=false,lanes=1){
  const prior=cache.idle;
  cache.idle=undefined;
  const workers=Array.from({length:lanes},(_,i)=>prior?.workers[i]??new Worker("/combat-worker.js"));
  for(const old of prior?.workers.slice(lanes)??[])old.terminate();
  const spares:(ArrayBuffer|undefined)[]=[],results:Exclude<Reply,{ready:true}>[]=[];
  let ready=0,busy=0,scheduled=NaN,failed=false;
  const simulation:number[]=[],waits:number[]=[];
  let waitingAt:number|undefined;
  function report(){
    if(!simulation.length)return "";
    const mean=(values:number[])=> (values.reduce((a,b)=>a+b,0)/values.length).toFixed(2);
    const p99=(values:number[])=>values.slice().sort((a,b)=>a-b)[Math.ceil(.99*values.length)-1].toFixed(2);
    return " · Simulation avg/P99 "+mean(simulation)+"/"+p99(simulation)+" ms"+
      " · Handoff avg/P99 "+mean(waits)+"/"+p99(waits)+" ms";
  }
  let wake:(()=>void)|undefined;
  let warmed:(()=>void)|undefined;
  function warm(t:number,rotation:Quaternion){
    if(failed)return Promise.resolve();
    return new Promise<void>(resolve=>{warmed=resolve;submit(t,rotation,true);});
  }
  function notify(){
    warmed?.();
    warmed=undefined;
    const next=wake;
    wake=undefined;
    next?.();
  }
  const eye=[0,0,0,1];
  let hits=0,local=0;
  function terminate(){
    for(const w of workers){
      w.onmessage=w.onerror=w.onmessageerror=null;
      w.terminate();
    }
  }
  workers.forEach((worker,i)=>{
    worker.onmessage=({data}:MessageEvent<Reply>)=>{
      if("ready" in data){ready++;return;}
      results[i]=data;
      if(--busy===0)notify();
    };
    worker.onerror=worker.onmessageerror=()=>{
      failed=true;ready=busy=results.length=0;
      terminate();notify();
    };
  });
  const sources=new Map<string,Uint8Array>();
  function include(id:{fileDataID:number;classicFileDataID?:number}){
    const key=modelKey(id);
    if(sources.has(key))return;
    const source=read(key);
    sources.set(key,source);
  }
  for(const a of data.appearances){
    if(a.base?.alpha)include(a.base);
    for(const f of a.forms)if(f.display?.alpha)include(f.display);
  }
  for(const fileDataID of [...data.effectMeshes,...data.particleModels,...data.ribbonModels])include({fileDataID});
  // Simulation and rendering must agree about particle slots even for
  // chapters authored before an emitter was supported. Send names, no pixels.
  const resources=data.resources.filter(key=>key.startsWith("read:id:"));
  const scene={...data,resources,objects:[],groups:[],terrain:[],atlases:{},spellNames:{}};
  workers.forEach((worker,lane)=>{
    const retain:string[]=[],models=new Map<string,Uint8Array>();
    for(const [key,source] of sources){
      if(prior?.workers[lane]&&prior.sources.get(key)===source)retain.push(key);
      else models.set(key,source.slice());
    }
    const message:Setup={particles:particleMode(),scene,playback,models,retain,lane,lanes};
    worker.postMessage(message,Array.from(models.values(),x=>x.buffer as ArrayBuffer));
  });
  function take(t:number,rotation:Quaternion,profile?:import("./frame-profile.ts").Recorder){
    if(!busy&&results.length===lanes){
      if(results.every(packet=>packet.t===t)){
        hits++;
        if(trace&&results[0].ms!==undefined){
          const start=Math.min(...results.map(r=>r.started!));
          const ms=Math.max(...results.map(r=>r.started!+r.ms!))-start;
          profile?.simulation({start,ms});
          simulation.push(ms);
          waits.push(waitingAt===undefined?0:performance.now()-waitingAt);
          waitingAt=undefined;
        }
        const rotated=rotation.x!==eye[0]||rotation.y!==eye[1]||rotation.z!==eye[2]||rotation.w!==eye[3];
        const frames=results.map(packet=>{
          const frame=new CombatFrame(false,packet.buffer);
          frame.rotated=rotated;
          return frame;
        });
        results.length=0;
        const root=frames[0];
        if(lanes>1){root.peers=frames;root.lanes=lanes;}
        return root;
      }
      for(let i=0;i<lanes;i++)spares[i]=results[i].buffer;
      results.length=0;
    }
    local++;
  }
  function submit(t:number,rotation:Quaternion,warm=false){
    if(failed||(ready!==lanes&&!warm)||busy)return;
    scheduled=t;
    busy=lanes;
    rotation.toArray(eye);
    workers.forEach((worker,i)=>{
      const buffer=spares[i]??results[i]?.buffer;
      const job:Job={t,eye,buffer,trace:trace&&!warm};
      worker.postMessage(job,buffer?[buffer]:[]);
    });
    spares.length=results.length=0;
  }
  // A result already in the worker's message queue can arrive just
  // after RAF. Let that task deliver it instead of rebuilding the entire
  // effect history on the UI thread after a long run of worker frames.
  function pending(t:number,resume:()=>void){
    if(!busy||scheduled!==t)return false;
    if(trace)waitingAt=performance.now();
    wake=resume;
    return true;
  }
  // A rewind or resume may target a different instant from the previous
  // queued job. Prime that exact sample before the first presentation.
  function prime(t:number,rotation:Quaternion){
    if(ready===lanes&&!busy&&results[0]?.t!==t)submit(t,rotation);
  }
  return {warm,take,submit,prime,pending,report,reset(){
      simulation.length=waits.length=0;
      hits=local=0;
    },cancel(){wake=undefined;waitingAt=undefined;},recycle(frame:CombatFrame){
      for(let i=0;i<lanes;i++)spares[i]=(frame.peers?.[i]??frame).buffer;
    },
    stats:()=>({hits,local}),dispose(replacing=false){
      wake=undefined;
      if(replacing&&ready===lanes&&!busy){
        // A render worker receives dispose and open as separate tasks.
        // Give the next chapter a bounded window to reclaim the worker.
        for(const worker of workers)worker.onmessage=worker.onerror=worker.onmessageerror=null;
        const idle=cache.idle={workers,sources};
        setTimeout(()=>{
          if(cache.idle===idle){cache.idle=undefined;terminate();}
        },2000);
      }else terminate();
      notify();
    }};
}
