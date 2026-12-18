import {decompress} from "fzstd";
// Browser service worker, never a Cloudflare function. Only immutable pack
// URLs reach the asset origin. Private replay IDs and paths stay on-device.
import {checkIndex,unpack,type PackIndex} from "./static-pack.ts";
import {localFile} from "./local-runs.ts";
declare const RELEASE:{root:string;path:string;tour:Record<string,string>;arenas:Record<string,string>};
const scope=globalThis as unknown as {
  addEventListener(name:"message",handler:(e:{data:unknown;waitUntil(p:Promise<unknown>):void})=>void):void;
  skipWaiting():Promise<void>;clients:{claim():Promise<void>};
  addEventListener(name:string,handler:(e:{request:Request;respondWith(r:Promise<Response>):void;waitUntil(p:Promise<unknown>):void})=>void):void;
};
scope.addEventListener("install",e=>e.waitUntil(scope.skipWaiting()));
scope.addEventListener("activate",e=>e.waitUntil(scope.clients.claim()));
async function verified(file:string){
  const res=await fetch(RELEASE.root+file,{credentials:"omit",redirect:"error",cache:"force-cache"});
  if(!res.ok)throw Error("Unavailable asset "+file);
  const bytes=await res.arrayBuffer();
  const hash=new Uint8Array(await crypto.subtle.digest("SHA-256",bytes));
  if(Array.from(hash,b=>b.toString(16).padStart(2,"0")).join("")+".bin"!==file)throw Error("Asset verification failed");
  return bytes;
}
async function download(file:string){
  const bytes=await verified(file);
  return new Response(bytes).body!.pipeThrough(new DecompressionStream("gzip"));
}
let manifest:Promise<PackIndex>|undefined;
function load(){
  return manifest??=download(RELEASE.path).then(s=>new Response(s).json()).then(checkIndex)
    .catch(e=>{manifest=undefined;throw e;});
}
scope.addEventListener("message",e=>{
  if(e.data==="prepare-index")e.waitUntil(load().catch(()=>{}));
});
const pending=new Map<number,Promise<Uint8Array>>();
const cached=new Map<number,Uint8Array>();
// A full map followed by the actors would evict the entire start of the
// map on every reload. Protect a bounded share of the decoded cache for
// the last map's first blocks. The rest remains available to the importer.
const firstBlocks=new Set<number>();
let lastMap="";
function prioritize(index:PackIndex,map:string){
  if(map===lastMap)return;
  lastMap=map;
  firstBlocks.clear();
  let bytes=0;
  for(let i=0;index.entries[map+"/"+i];i++){
    for(const [id] of index.entries[map+"/"+i]){
      if(firstBlocks.has(id))continue;
      bytes+=index.chunks[id][1];
      if(bytes>mapBudget)return;
      firstBlocks.add(id);
    }
  }
}
const largeCache=((navigator as Navigator & {deviceMemory?:number}).deviceMemory??0)>=8;
const budget=(largeCache?256:128)*1024*1024;
const mapBudget=(largeCache?224:64)*1024*1024;
let used=0;
async function chunk(index:PackIndex,id:number){
  const prior=cached.get(id);
  if(prior){cached.delete(id);cached.set(id,prior);return prior;}
  const flight=pending.get(id);
  if(flight)return flight;
  const [hash,length]=index.chunks[id];
  const p=verified(hash+".bin").then(async data=>{
    const bytes=new DataView(data).getUint32(0,true)===0xfd2fb528
      ?decompress(new Uint8Array(data))
      :new Uint8Array(await new Response(new Response(data).body!.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
    if(bytes.byteLength!==length)throw Error("Chunk length mismatch");
    cached.set(id,bytes);used+=length;
    while(used>budget){
      const oldest=[...cached.keys()].find(id=>!firstBlocks.has(id))!;
      used-=cached.get(oldest)!.length;cached.delete(oldest);
    }
    return bytes;
  }).finally(()=>pending.delete(id));
  pending.set(id,p);return p;
}
function reply(body:BodyInit,type="application/octet-stream"){
  return new Response(body,{headers:{"Content-Type":type,"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
}
const missing=()=>new Response("Resource not found",{status:404});
async function resource(path:string){
  if(Object.hasOwn(RELEASE.tour,path))return reply(await download(RELEASE.tour[path]),path.endsWith(".json")?"application/json":undefined);
  const index=await load();
  if(path==="/__pack/index")return reply(JSON.stringify(index),"application/json");
  const piece=/^\/__pack\/(\d+)$/.exec(path);
  if(piece&&index.chunks[+piece[1]])return reply((await chunk(index,+piece[1])).slice());
  if(Object.hasOwn(RELEASE.arenas,path))path=RELEASE.arenas[path];
  const asset=path.startsWith("/asset/");
  const key=asset?decodeURIComponent(path.slice(7)):path;
  const parts=Object.hasOwn(index.entries,key)?index.entries[key]:undefined;
  if(parts){
    if(/^\/world\/\d+$/.test(path)){
      prioritize(index,path);
      // The editor always requests the first eight blocks after parsing the
      // manifest. Start their immutable downloads during that round trip.
      for(let i=0;i<8;i++)for(const [id] of index.entries[path+"/"+i]??[])
        void chunk(index,id).catch(()=>{}); // The actual request retries failures.
    }
    const files=await Promise.all(parts.map(([id])=>chunk(index,id)));
    return reply(unpack(parts,files),asset||/^\/world\/\d+\/\d+$/.test(path)?undefined:
      path.startsWith("/icon/")?"image/png":"application/json");
  }
  const run=/^\/run\/([a-f0-9]{32})(\/.*)$/.exec(path);
  if(!run&&!path.startsWith("/icon/"))return missing();
  const file=await localFile(index.revision,run?.[1]??"",run?.[2]??path);
  if(!file)return missing();
  const data=file.body.slice();
  return reply(file.encoding?new Response(data).body!.pipeThrough(new DecompressionStream("gzip")):data,file.type);
}
scope.addEventListener("fetch",e=>{
  const url=new URL(e.request.url);
  if(url.origin!==location.origin||e.request.method!=="GET")return;
  if(/^\/(?:asset|world|icon|arena|run|__pack)\//.test(url.pathname)||Object.hasOwn(RELEASE.tour,url.pathname))
    e.respondWith(resource(url.pathname).catch(error=>{console.error(error);return new Response("Unable to read game data",{status:503});}));
});
