import type {Raid} from "./raid.ts";
import {mergeSections} from "./import-data.ts";
export type LocalFile={type:string;body:Uint8Array;encoding?:"gzip"};
type Meta={id:string;expires:number;size:number;revision:string;raid:Raid;code:string};
const limit=384*1024*1024;
const request=<T>(q:IDBRequest<T>)=>new Promise<T>((resolve,reject)=>{
  q.onsuccess=()=>resolve(q.result);
  q.onerror=()=>reject(q.error);
});
async function open(){
  const req=indexedDB.open("pullfiction.forever.replays",1);
  req.onupgradeneeded=()=>{
    req.result.createObjectStore("files");
    req.result.createObjectStore("runs",{keyPath:"id"});
  };
  return request(req);
}
export function localKey(path:string){
  return /^\/(?:raid\.json|(?:chapter|hud|arena|evidence)\/\d+|cooldowns\/[a-f0-9]{64}|icon\/\d+\.png)$/.test(path);
}
export async function saveRun(revision:string,code:string,routes:Map<string,LocalFile>,append?:string){
  const id=append??crypto.randomUUID().replaceAll("-","");
  if(!/^[a-f0-9]{32}$/.test(id))throw Error("Invalid local replay ID");
  const index=routes.get("/raid.json");
  if(!index)throw Error("Missing replay index");
  let raid:Raid=JSON.parse(new TextDecoder().decode(index.body));
  const size=[...routes.values()].reduce((s,r)=>s+r.body.byteLength,0);
  const db=await open();
  try{
    const tx=db.transaction(["runs","files"],"readwrite");
    const runs=tx.objectStore("runs"),files=tx.objectStore("files");
    const all:Meta[]=await request(runs.getAll());
    const now=Date.now(),prior=all.find(r=>r.id===id);
    if(append){
      if(!prior||prior.revision!==revision||prior.code!==code||prior.expires<now)throw Error("Reopen the expired report.");
      raid=mergeSections(prior.raid,raid);
    }
    const meta={id,revision,code,raid,size:size+(prior?.size??0),expires:now+7200000};
    if(meta.size>limit)throw Error("Prepared replay exceeds the local cache budget");
    let used=meta.size,count=1;
    for(const row of all.sort((a,b)=>b.expires-a.expires)){
      if(row.id===id)continue;
      if(row.expires<=now||row.revision!==revision||used+row.size>limit||count>=6){
        files.delete(IDBKeyRange.bound([row.id,""],[row.id,"\uffff"]));runs.delete(row.id);
      }else{used+=row.size;count++;}
    }
    for(const [key,value] of routes){
      if(key!=="/raid.json"&&localKey(key))files.put(value,[id,key]);
    }
    runs.put(meta);
    await new Promise<void>((ok,fail)=>{tx.oncomplete=()=>ok();tx.onabort=()=>fail(tx.error);});
    return "/?fight="+raid.initial+"&run="+id;
  }finally{db.close();}
}
export async function localFile(revision:string,id:string,path:string):Promise<LocalFile|undefined>{
  if(!localKey(path))return;
  const db=await open();
  try{
    const tx=db.transaction(["runs","files"]);
    const runs=tx.objectStore("runs");
    const current=(m:Meta)=>m?.revision===revision&&m.expires>Date.now();
    const rows:Meta[]=id?[await request(runs.get(id))]:await request(runs.getAll());
    for(const m of rows.filter(current)){
      if(path==="/raid.json")return {type:"application/json",body:new TextEncoder().encode(JSON.stringify({...m.raid,reportCode:m.code}))};
      const value=await request(tx.objectStore("files").get([m.id,path]));
      if(value)return value;
    }
  }finally{db.close();}
}
