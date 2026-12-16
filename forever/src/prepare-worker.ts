import {sha256} from "@noble/hashes/sha2.js";
import {gzipSync,gunzipSync,zlibSync} from "fflate";
import {encodeIcon} from "./png.ts";
import {reconstruct} from "../tools/reconstruct.ts";
import {reportSpellArt} from "../tools/report-spells.ts";
import {readImport,type ImportData} from "./import-data.ts";
import {checkIndex,unpack} from "./static-pack.ts";
import {saveRun} from "./local-runs.ts";
import {guildIndex} from "./guilds.ts";
const hash=(bytes:Uint8Array)=>Buffer.from(sha256(bytes)).toString("hex");
function crc32(data:Uint8Array){
  let sum=-1;
  for(const b of data){
    sum^=b;
    for(let i=0;i<8;i++)sum=(sum>>>1)^((sum&1)?0xedb88320:0);
  }
  return (sum^-1)>>>0;
}
// The synchronous compiler runs only in this throwaway worker. Its resource
// reader talks to the service worker's verified, decompressed pack cache.
function read(key:string){
  const xhr=new XMLHttpRequest();
  xhr.open("GET","/__pack/"+key,false);
  xhr.responseType="arraybuffer";
  xhr.send();
  if(xhr.status!==200)throw Error("Game data unavailable. Reload the page and retry.");
  return new Uint8Array(xhr.response);
}
async function prepare(job:ImportData&{append?:string}){
  const index=checkIndex(JSON.parse(new TextDecoder().decode(read("index"))));
  const has=(key:string)=>Object.hasOwn(index.entries,key);
  const recent=new Map<number,Uint8Array>();
  let total=0;
  function chunk(id:number){
    const hit=recent.get(id);
    if(hit){recent.delete(id);recent.set(id,hit);return hit;}
    const bytes=read(String(id));
    recent.set(id,bytes);total+=bytes.length;
    while(total>128*1024*1024){
      const first=recent.keys().next().value!;
      total-=recent.get(first)!.length;recent.delete(first);
    }
    return bytes;
  }
  function file(key:string){
    if(!has(key))throw Error("Missing client resource "+key);
    const parts=index.entries[key];
    return Buffer.from(unpack(parts,parts.map(([id])=>chunk(id))).buffer);
  }
  const original=readImport(job,id=>has("map:"+id),s=>gunzipSync(Buffer.from(s,"base64")));
  const logArt=reportSpellArt(original.abilities,has("extra:icons")?file("extra:icons").toString():"");
  const shared={has:(path:string)=>path.startsWith("/asset/")?has(decodeURIComponent(path.slice(7))):has(path)};
  const result=reconstruct({
    values:{raid:job.kind==="forever-run",hud:true,bodies:"bodies",races:"races",motion:"motion",
      shapeshift:"shapeshift",inspection:"inspection",observations:"observations",transforms:"transforms",details:"details",references:"references"},
    original,imported:{kind:job.kind,shared},logArt,guilds:guildIndex(original),
    pack:{build:index.build,revision:index.revision,has,read:file,release:()=>recent.clear()},
    json:path=>path?JSON.parse(file("extra:"+path).toString()):undefined,
    readBody:id=>file("read:id:"+id),hash,gzip:s=>gzipSync(new TextEncoder().encode(s),{level:1}),
    iconPNG:bytes=>encodeIcon(bytes,crc32,b=>zlibSync(b,{level:3}))
  });
  const first=result.chapters.find(c=>!c.reason)??(result.section&&result.chapters[0]);
  if(!first)throw Error(result.chapters[0]?.reason??"No playable chapter");
  result.finish(first,hash(Buffer.from("wcl:"+original.report.code)));
  for(const entry of result.routes.values()){
    if(entry.type==="application/json"&&!entry.encoding&&entry.body.length>16384&&entry!==result.routes.get("/raid.json")){
      entry.body=gzipSync(entry.body,{level:1});entry.encoding="gzip";
    }
  }
  return saveRun(index.revision,original.report.code,result.routes,job.append);
}
self.onmessage=async e=>{
  try{self.postMessage({url:await prepare(e.data)});}
  catch(error){self.postMessage({error:error instanceof Error?error.message:"Unable to prepare replay"});}
};
