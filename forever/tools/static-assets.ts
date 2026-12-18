// Local build only. A raw log, player cache or client archive is never an
// input to this exporter. Only the compiled showcase routes can be public.
import {readFileSync,readdirSync,writeFileSync,existsSync} from "node:fs";
import {dirname,join} from "node:path";
import {parseArgs} from "node:util";
import {gunzipSync} from "node:zlib";
import {selectedKills,showcaseRun} from "../src/guide-examples.ts";
import {talentArt} from "../src/library-identity.ts";
import {bodyInventory} from "./replay-body.ts";
import {packWriter,digest} from "./static-pack.ts";
import {openPack} from "./pack.ts";
import {withSupplement} from "./spell-supplement.ts";
import {showcaseRoutes} from "./showcase-routes.ts";
import {iconPNG} from "./hud-icon.ts";
import type {Routes} from "./serve.ts";
const inputs=["references","observations","transforms","details","races","bodies","motion","shapeshift","inspection"];
const {values}=parseArgs({options:Object.fromEntries(["pack","supplement","out",...inputs].map(k=>[k,{type:"string" as const}]))});
function required(k:string){
  const v=values[k];
  if(!v)throw Error("Supply --"+k);
  return v;
}
const root=required("out"),dir=join(root,"assets"),folder=join(dir,"forever");
if(existsSync(dir))throw Error("Build into a fresh output directory");
const pack=withSupplement(openPack(required("pack")),required("supplement"));
const writer=packWriter(folder,pack);
const MiB=1024**2;
const routes:Routes=new Map();
showcaseRoutes(routes,pack,required("bodies"),digest);
const inventory=bodyInventory();
const rooms=[],sources:Record<string,string>={};
let specIcons;
const resources=new Map<string,number>();
const mainSpell=JSON.parse(pack.read("catalog:spells").toString()).spells[5487]?.iconFile;
for(const [id,kill] of selectedKills){
  const run=showcaseRun(id),prefix="/run/"+run;
  sources[kill.recording]=kill.code;
  const index=JSON.parse(readFileSync("private/showcases/"+id+"/index.json","utf8"));
  for(const key of index.resources)resources.set(key,(resources.get(key)??0)+1);
  const read=(key:string)=>JSON.parse(gunzipSync(routes.get(prefix+key)!.body).toString());
  if(!specIcons)specIcons=talentArt(read("/evidence/"+kill.fight).inspection.branches,mainSpell);
  const raid=read("/raid.json");
  if(raid.recording!==kill.recording||!raid.chapters.some((c:{id:number})=>c.id===kill.fight))throw Error("Invalid recording "+id);
  const {map,name,encounter}=read("/arena/"+id);
  if(encounter!==id)throw Error("Incorrect arena "+id);
  rooms.push({map,name,encounter});
  writer.flush();
  for(const [path,r] of routes){
    if(!path.startsWith(prefix+"/"))continue;
    const sub=path.slice(prefix.length);
    if(!/^\/(?:raid\.json|(?:hud|chapter|arena|evidence)\/\d+|cooldowns\/[a-f0-9]{64})$/.test(sub))throw Error("Unexpected showcase route");
    const bytes=gunzipSync(r.body);
    if(sub.startsWith("/chapter/"))inventory.include(JSON.parse(bytes.toString()));
    writer.put(path,bytes);
  }
}
writer.flush();
writer.compact(true);
const marks="read:interface/targetingframe/ui-raidtargetingicons.blp";
writer.put("/icon/raid-marks.png",iconPNG(pack.read(marks)),128*1024);
for(const [path,r] of routes)if(path.startsWith("/icon/")&&!writer.has(path))writer.put(path,r.body,128*1024);
writer.flush();
for(const [path,r] of routes)if(path.startsWith("/world/")){
  writer.put(path,r.body);
  if(!path.slice(7).includes("/"))console.log(path);
}
writer.flush();
writer.compact(false);
const list=join(dirname(required("pack")),"verified-listfile.csv");
const icons=existsSync(list)?readFileSync(list,"utf8").split(/\r?\n/).filter(s=>/^\d+;interface[\\/]icons[\\/]/i.test(s)).join("\n"):"";
for(const name of inputs){
  const payload=JSON.parse(readFileSync(required(name),"utf8").replace(/^\uFEFF/,""));
  writer.put("extra:"+name,Buffer.from(JSON.stringify(payload)));
}
if(icons)writer.put("extra:icons",Buffer.from(icons));
const keys:string[]=[];
for(const name of ["pack","supplement"]){
  const manifest=JSON.parse(readFileSync(join(required(name),"manifest.json"),"utf8"));
  keys.push(...Object.keys(manifest.files));
}
for(const key of keys.filter(k=>k.startsWith("catalog:")&&!k.startsWith("catalog:terrain-")))writer.put(key,pack.read(key));
writer.flush();
for(const key of keys.filter(k=>k.startsWith("map:"))){writer.put(key,pack.read(key));writer.flush();}
writer.compact(true);
for(const [key] of [...resources].sort((a,b)=>b[1]-a[1])){
  const path="/asset/"+encodeURIComponent(key);
  // Avoid pulling unrelated equipment into a chapter. Large originals
  // still need efficient sequential reads during local reconstruction.
  const bytes=routes.get(path)!.body;
  writer.put(key,bytes,bytes.length>MiB/2?8*MiB:MiB/4);
}
writer.flush();
writer.compact(false);
for(const file of readdirSync(dirname(required("bodies")))){
  if(!/^\d+\.blp$/.test(file))continue;
  const key="read:id:"+file.slice(0,-4);
  if(!pack.has(key)&&!writer.has(key))writer.put(key,readFileSync(join(dirname(required("bodies")),file)));
}
// Walk the cold resources in pack order to avoid repeatedly decompressing
// the same source chunks. Smaller bundles bound one-off equipment downloads.
for(const key of keys){
  if(writer.has(key)||key.startsWith("catalog:"))continue;
  if(!/^(read|world|model):/.test(key))throw Error("Unexpected resource "+key);
  writer.put(key,pack.read(key),2*MiB);
}
writer.compact(true);
const bodies=inventory.write(writer,key=>routes.get("/asset/"+encodeURIComponent(key))?.body);
const summary=writer.finish();
console.log(summary);
const tour:Record<string,string>={};
for(const id of [3337,3349,251084])for(const ext of ["json","bin"]){
  const file="/tour/"+id+"."+ext;
  const data=readFileSync("private"+file+".gz");
  if(data.length>25*MiB)throw Error("Tour exceeds Cloudflare limit");
  tour[file]=digest(data)+".bin";
  writeFileSync(join(folder,tour[file]),data);
}
writeFileSync(join(dir,"_headers"),"/*\n  Access-Control-Allow-Origin: *\n  Cross-Origin-Resource-Policy: cross-origin\n  Cache-Control: public, max-age=31536000, immutable\n  X-Content-Type-Options: nosniff\n");
if(readdirSync(folder).length>19999)throw Error("Too many static files");
writeFileSync(join(root,"release.json"),JSON.stringify({...summary,bodies,revision:pack.revision,rooms,specIcons,sources,tour}));
