import { randomBytes } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { parseArgs } from "node:util";
import { gzipSync,gunzipSync } from "node:zlib";
import { Worker, parentPort, workerData } from "node:worker_threads";
import type { Routes } from "./serve.ts";
import type { Raid } from "../src/raid.ts";

// Only the Forever replay preparer receives a log. No file names, output flags,
// request credentials or URLs come from the client. Never write logs to disk.
type ImportJob={kind:"forever-pull"|"forever-run"; body:Uint8Array; shared:Set<string>;archive?:boolean};
type Prepared={fight:number; routes:Routes};
export const imported:ImportJob|undefined=workerData?.kind==="forever-pull"||workerData?.kind==="forever-run"?workerData:undefined;
const MiB=1024*1024,maxPrepared=384*MiB,maxRuns=6;
const shared=(path:string)=>path.startsWith("/asset/")||path.startsWith("/icon/")||path.startsWith("/world/");
const allowed=/^\/(?:raid\.json|(?:chapter|hud|arena|evidence)\/\d+|cooldowns\/[a-f0-9]{64})$/;
const rejected="Cannot prepare replay. ";

export function readImport(job:ImportJob,hasMap:(id:number)=>boolean){
  let raw;
  try {raw=JSON.parse(new TextDecoder().decode(job.body));}
  catch {throw Error(rejected+"Expected a JSON report.");}
  const f=raw?.fight;
  if(raw?.gameVersion!=="forever"||raw.replay!==undefined||typeof raw.report?.code!=="string"||
     !/^[a-zA-Z0-9]{16}$/.test(raw.report.code)||!Number.isSafeInteger(f?.startTime)||!Number.isSafeInteger(f.endTime)||
     f.endTime<=f.startTime||!Array.isArray(raw.actors))
    throw Error(rejected+"Choose a WoW Forever report.");
  if(![249,2981,3052].includes(f.gameZone?.id)||!hasMap(f.gameZone.id))
    throw Error(rejected+"The matching raid map is unavailable on this replay server.");
  if(job.kind==="forever-run"&&raw.eventPages!==undefined){
    if(raw.events!==undefined||!Array.isArray(raw.eventPages)||raw.eventPages.length>250)
      throw Error(rejected+"Invalid event pages.");
    raw.events=[];
    let remaining=1024*MiB;
    for(const encoded of raw.eventPages){
      try{
        if(typeof encoded!=="string")throw Error();
        const page=gunzipSync(Buffer.from(encoded,"base64"),{maxOutputLength:Math.min(remaining,32*MiB)});
        remaining-=page.byteLength;
        const events=JSON.parse(page.toString("utf8"));
        if(!Array.isArray(events)||events.length>10000)throw Error();
        raw.events.push(...events);
      }catch{throw Error(rejected+"Unreadable or oversized event page.");}
    }
    delete raw.eventPages;
  }
  if(!Array.isArray(raw.events)||(!raw.events.length&&!(job.kind==="forever-run"&&raw.section)))throw Error(rejected+"No recorded events.");
  if(job.kind==="forever-run"){
    if(f.id!=="run"||f.completeRaid!==true||!Array.isArray(f.chapters)||!f.chapters.length||
       f.chapters.length>1000||raw.events.length>2_500_000)
      throw Error(rejected+"Invalid or oversized raid run.");
    const seen=new Set<number>();
    for(const c of f.chapters){
      if(!Number.isSafeInteger(c?.id)||c.id<=0||seen.has(c.id)||c.completeRaid||c.chapters!==undefined||
         c.gameZone?.id!==f.gameZone.id||!Number.isSafeInteger(c.startTime)||!Number.isSafeInteger(c.endTime)||
         c.startTime<f.startTime||c.endTime>f.endTime||c.endTime<=c.startTime)
        throw Error(rejected+"Invalid chapter in raid run.");
      seen.add(c.id);
    }
    if(raw.section!==undefined&&(!Array.isArray(raw.section)||!raw.section.length||raw.section.length>seen.size||
      !raw.section.every((id:number)=>seen.has(id))||new Set(raw.section).size!==raw.section.length))
      throw Error(rejected+"Invalid raid section.");
  }else if(!Number.isSafeInteger(f.id)||f.id<=0||f.chapters!==undefined||f.completeRaid)
    throw Error(rejected+"Choose a single WoW Forever pull.");
  return raw;
}

export function finishImport(job:ImportJob,fight:number,routes:Routes,checks:Map<string,()=>string|undefined>){
  for(const validate of checks.values())if(validate())throw Error(rejected+"The pull failed strict replay checks.");
  const selected:Routes=new Map();
  let bytes=0;
  for(const [key,value] of routes){
    if(job.archive&&key.startsWith("/asset/"))continue;
    if(shared(key)?job.shared.has(key):!allowed.test(key))continue;
    // Scenes and HUD data are repetitive and can otherwise dwarf a whole raid's event log.
    const item=job.kind==="forever-run"&&key!=="/raid.json"&&!value.encoding&&value.type==="application/json"&&value.body.length>16384
      ? {...value,encoding:"gzip" as const,body:gzipSync(value.body,{level:1})}:value;
    bytes+=item.body.byteLength;
    if(bytes>maxPrepared)throw Error(rejected+"The prepared scene is too large.");
    selected.set(key,item);
  }
  parentPort!.postMessage({fight,routes:selected} satisfies Prepared);
}

export function prepare(job:ImportJob,signal:AbortSignal){
  // Inherit exactly the asset options used by the local server.
  const paths=["pack","references","observations","transforms","details","races","bodies",
    "motion","shapeshift","supplement","inspection"];
  const {values}=parseArgs({strict:false,options:Object.fromEntries(paths.map(key=>[key,{type:"string" as const}]))});
  const argv=["--log","-","--hud"];
  const run=job.kind==="forever-run";
  if(run)argv.push("--raid");
  if(values.dev)argv.push("--dev");
  for(const key of paths)if(typeof values[key]==="string")argv.push("--"+key,values[key]);
  return new Promise<Prepared>((resolve,reject)=>{
    const worker=new Worker(new URL("./replay.ts",import.meta.url),{
      argv,workerData:job,transferList:[job.body.buffer as ArrayBuffer],resourceLimits:{maxOldGenerationSizeMb:run?3072:1024},
      stdout:true,stderr:true,
    });
    worker.stdout.resume();worker.stderr.resume();
    const cancel=()=>{
      reject(Error("Replay preparation was cancelled or timed out."));
      void worker.terminate();
    };
    signal.addEventListener("abort",cancel,{once:true});
    let result:Prepared|undefined;
    worker.once("message",packet=>{result=packet;});
    worker.once("error",error=>{
      const message=error instanceof Error?error.message:"";
      if(message.startsWith(rejected))reject(error);
      else if(message==="No continuous player track"||message==="No supported player positions on scene floor")
        reject(Error(rejected+message+"."));
      else reject(Error("This replay could not be reconstructed with the installed client data."));
    });
    worker.once("exit",code=>{
      signal.removeEventListener("abort",cancel);
      if(!code&&result)resolve(result);
      else reject(Error("The replay preparer stopped before the scene was ready."));
    });
    if(signal.aborted)cancel();
  });
}

// Append only disjoint pulls from the same recording and timeline. A route
// becomes visible with its HUD and evidence in one synchronous installation.
export function mergeSections(before:Raid,part:Raid):Raid{
  if(!before.recording||before.recording!==part.recording||before.chapters.length!==part.chapters.length)
    throw Error("The raid recording changed. Reopen the report.");
  const chapters=before.chapters.map((c,i)=>{
    const next=part.chapters[i];
    if(c.id!==next.id||c.start!==next.start||c.duration!==next.duration||c.encounterID!==next.encounterID||
      (!next.pending&&!c.pending))throw Error("Raid sections overlap or changed.");
    return next.pending?c:next;
  });
  return {...before,chapters,portraits:{...part.portraits,...before.portraits},
    arenas:[...new Set([...(before.arenas??[]),...(part.arenas??[])])],
    engagements:[...(before.engagements??[]),...(part.engagements??[])].sort((a,b)=>a.start-b.start)};
}

// The parent keeps a small in-memory set of prepared pulls. Shared game assets
// have pack-defined IDs. Per-log paths always require their own random run ID.
export function importer(routes:Routes,port:number){
  const base=new Set([...routes.keys()].filter(shared));
  const runs=new Map<string,{keys:string[];bytes:number;expiry:NodeJS.Timeout}>();
  const refs=new Map<string,number>();
  let busy=false,total=0;
  function expire(id:string){
    const run=runs.get(id);
    if(!run)return;
    runs.delete(id);clearTimeout(run.expiry);total-=run.bytes;
    for(const key of run.keys){
      const n=(refs.get(key)??1)-1;
      if(n)refs.set(key,n);
      else {refs.delete(key);routes.delete(key);}
    }
  }
  function install({fight,routes:prepared}:Prepared,append?:string){
    const id=append??randomBytes(16).toString("hex"),prefix="/run/"+id;
    const run=runs.get(id);
    if(append&&!run)throw Error("This replay expired. Reopen the report.");
    const index=prepared.get("/raid.json");
    if(!index)throw Error("Missing raid index.");
    const part:Raid=JSON.parse(Buffer.from(index.body).toString("utf8"));
    for(const c of part.chapters){
      if(!c.pending&&!c.reason&&(!prepared.has("/chapter/"+c.id)||!prepared.has("/hud/"+c.id)||!prepared.has("/evidence/"+c.id)))
        throw Error("Incomplete combat data for pull "+c.id+".");
    }
    const previous=routes.get(prefix+"/raid.json");
    if(previous){
      const combined=mergeSections(JSON.parse(Buffer.from(previous.body).toString("utf8")),part);
      index.body=Buffer.from(JSON.stringify(combined));
      fight=combined.initial;
    }else if(!prepared.has("/chapter/"+fight))throw Error("No playable pulls in this section.");
    const keys=new Set(run?.keys);
    const additions:Routes=new Map();
    let bytes=(run?.bytes??0)-(previous?.body.length??0);
    for(const [path,value] of prepared){
      const key=shared(path)?path:prefix+path;
      if(base.has(key)||keys.has(key)&&path!=="/raid.json")continue;
      additions.set(key,value);
      bytes+=value.body.byteLength;
    }
    if(bytes>maxPrepared)throw Error("This replay exceeds the prepared scene memory limit.");
    for(const [key,value] of additions){
      if(!routes.has(key)||key===prefix+"/raid.json")routes.set(key,value);
      if(!keys.has(key))refs.set(key,(refs.get(key)??0)+1);
      keys.add(key);
    }
    total+=bytes-(run?.bytes??0);
    if(run){clearTimeout(run.expiry);runs.delete(id);}
    runs.set(id,{keys:[...keys],bytes,expiry:setTimeout(()=>expire(id),2*60*60*1000).unref()});
    while(runs.size>maxRuns||total>maxPrepared)expire(runs.keys().next().value!);
    return "/?fight="+fight+"&run="+id;
  }
  return async(req:IncomingMessage,res:ServerResponse)=>{
    function send(code:number,data:{error:string}|{url:string}){
      if(!res.destroyed)res.writeHead(code,{"Content-Type":"application/json","Cache-Control":"no-store",
        "Cross-Origin-Resource-Policy":"same-origin"}).end(JSON.stringify(data));
    }
    const host="127.0.0.1:"+port,h=req.headers;
    if(req.url!=="/import"||req.method!=="POST"||h.host!==host||h.origin!=="http://"+host||
       h["sec-fetch-site"]&&h["sec-fetch-site"]!=="same-origin")
      return send(403,{error:"Only local imports are allowed."});
    if(!/^application\/json(?:;|$)/i.test(h["content-type"]??"")||h["content-encoding"])
      return send(415,{error:"Expected a JSON report."});
    const run=h["x-forever-run"]==="1",limit=run?480:64;
    const append=h["x-forever-append"];
    if(append!==undefined&&(!run||typeof append!=="string"||!runs.has(append)))
      return send(404,{error:"The prepared replay expired. Reopen the report."});
    const length=Number(h["content-length"]);
    if(!Number.isSafeInteger(length)||length<=0||length>limit*MiB)
      return send(413,{error:"Replay exceeds the "+limit+" MiB import limit."});
    if(busy)return send(409,{error:"Another replay is still being prepared. Try again shortly."});
    busy=true;
    const controller=new AbortController();
    res.once("close",()=>controller.abort());
    try {
      const body=new Uint8Array(length);
      let offset=0;
      for await(const part of req){body.set(part,offset);offset+=part.length;}
      if(offset!==length)throw Error("Incomplete report upload.");
      const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(run?300_000:90_000)]);
      const result=await prepare({kind:run?"forever-run":"forever-pull",body,shared:base},signal);
      if(!signal.aborted)send(200,{url:install(result,append)});
      else send(408,{error:"Replay preparation timed out."});
    }catch(error){
      send(422,{error:error instanceof Error?error.message:"Could not prepare the replay."});
    }finally{busy=false;}
  };
}
