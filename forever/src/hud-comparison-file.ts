import type {Sample} from "./comparison.ts";
import type {Destination,Reference} from "./comparison-file.ts";
import type {Request} from "./comparison-worker.ts";
import type {Combat} from "./hud-combat.ts";
import type {RecordEvent} from "./evidence.ts";

// A single read-only reference per active encounter. Reuse its last pull for
// another metric. Release the worker when the user detaches or changes pull.
export function comparisonSource(lifetime:AbortSignal){
  let worker:Worker|undefined,ref:Reference|undefined,cached:Sample|undefined,selected:File|undefined;
  function clear(){
    worker?.terminate();worker=undefined;ref=undefined;cached=undefined;selected=undefined;
  }
  lifetime.addEventListener("abort",clear,{once:true});
  async function read(file:File,dest:Destination,spells:Combat["spells"],prefer:(ref:Reference)=>number,signal:AbortSignal){
    if(signal.aborted)throw signal.reason;
    if(file!==selected){clear();selected=file;}
    if(ref&&cached&&prefer(ref)===cached.data.fight)return {ref,sample:cached};
    return new Promise<{ref:Reference;sample:Sample}>((resolve,reject)=>{
      const reuse=worker&&ref;
      const w=worker??=new Worker("/comparison-worker.js");
      const send=(m:Request)=>w.postMessage(m);
      let sample:Sample|undefined;
      const dispose=()=>{
        signal.removeEventListener("abort",abort);
        w.onmessage=w.onerror=w.onmessageerror=null;
      };
      function fail(error:Error){
        dispose();w.terminate();if(w===worker)worker=undefined;
        reject(error);
      }
      const abort=()=>fail(signal.reason);
      signal.addEventListener("abort",abort,{once:true});
      w.onerror=w.onmessageerror=()=>fail(Error("Could not read the comparison file"));
      w.onmessage=({data}:MessageEvent<{ref?:Reference;sample?:Sample;batch?:RecordEvent[];done?:boolean;error?:string}>)=>{
        if(data.error){fail(Error(data.error));return;}
        if(data.ref){ref=data.ref;send({id:prefer(ref),spells});return;}
        if(data.sample)sample=data.sample;
        if(!sample||!ref){fail(Error("Incomplete comparison file"));return;}
        if(data.batch)sample.data.events.push(...data.batch);
        if(data.done){cached=sample;dispose();resolve({ref,sample});}
        else send("next");
      };
      if(reuse)send({id:prefer(reuse),spells});
      else send({file,destination:dest});
    });
  }
  return {clear,read,get file(){return selected;},get ref(){return ref;},get last(){return cached?.data.fight;}};
}
