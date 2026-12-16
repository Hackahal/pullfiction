import type {Fight} from "./library-wcl.mjs";
import type {Raid} from "./raid.ts";

// Small first request. Nearby pulls share a preparation pass, but don't
// download long stretches of downtime or re-read an already built chapter.
export function nextSection(chapters:Fight[],done:Set<number>,priority=0){
  const first=chapters.findIndex(c=>c.id===priority&&!done.has(c.id));
  const index=first>=0?first:chapters.findIndex(c=>!done.has(c.id));
  if(index<0)return [];
  const batch=[chapters[index]];
  const limit=first>=0||!done.size?30_000:360_000;
  for(const c of chapters.slice(index+1)){
    if(done.has(c.id)||batch.length>=12||c.endTime-batch[0].startTime>limit)break;
    batch.push(c);
  }
  return batch;
}

export type RunMessage={request:number}|{updated:true}|{failed:string};
export function runChannel(id:string){return new BroadcastChannel("forever-run-"+id);}

export function mergeIndex(raid:Raid,next:Raid){
  if(raid.recording!==next.recording||next.chapters.length!==raid.chapters.length||
     next.chapters.some((c,i)=>c.id!==raid.chapters[i].id||c.start!==raid.chapters[i].start))
    throw Error("The raid changed. Reopen this report.");
  // Keep the chapter references captured by the mounted timeline and review tools.
  next.chapters.forEach((c,i)=>{
    if(!c.pending)Object.assign(raid.chapters[i],c,{pending:false});
  });
  raid.engagements=next.engagements;
  raid.portraits=next.portraits;
  raid.arenas=next.arenas;
}

let request:((id:number,priority:boolean)=>Promise<void>)|undefined;
export function ensureChapter(id:number,priority=true){return request?.(id,priority);}
export function subscribeRun(raid:Raid,id:string,refresh:()=>void){
  if(!raid.chapters.some(c=>c.pending))return;
  const channel=runChannel(id);
  const pending=new Map<number,Set<{resolve:()=>void;reject:(e:Error)=>void}>>();
  let failed:Error|undefined;
  function settle(){
    for(const [key,callbacks] of pending){
      const chapter=raid.chapters.find(c=>c.id===key);
      if(chapter?.pending&&!failed)continue;
      pending.delete(key);
      for(const cb of callbacks){
        if(chapter?.pending&&failed)cb.reject(failed);
        else cb.resolve();
      }
    }
  }
  request=async(key,priority)=>{
    if(!raid.chapters.find(c=>c.id===key)?.pending)return;
    if(failed)throw failed;
    if(priority)channel.postMessage({request:key} satisfies RunMessage);
    return new Promise<void>((resolve,reject)=>{
      const list=pending.get(key)??new Set();
      pending.set(key,list);
      const timeout=setTimeout(()=>{
        list.delete(callback);
        reject(Error("Pull "+key+" is still waiting for the report. Reopen the run from the report tab."));
      },90000);
      const callback={resolve:()=>{clearTimeout(timeout);resolve();},reject:(e:Error)=>{clearTimeout(timeout);reject(e);}};
      list.add(callback);
    });
  };
  async function sync(){
    try{
      const response=await fetch("/run/"+id+"/raid.json");
      if(!response.ok)throw Error("Replay expired. Reopen the report.");
      mergeIndex(raid,await response.json());
      refresh();
      if(!raid.chapters.some(c=>c.pending)){channel.close();request=undefined;}
    }catch(error){failed=error as Error;}
    settle();
  }
  channel.onmessage=({data}:MessageEvent<RunMessage>)=>{
    if("updated" in data)void sync();
    if("failed" in data){failed=Error(data.failed);settle();}
  };
  // A new section can finish while the editor is booting.
  void sync();
}
