import {readFileSync,writeFileSync,mkdirSync} from "node:fs";
import {parseArgs} from "node:util";
import {gunzipSync,gzipSync} from "node:zlib";
import {openPack} from "./pack.ts";
import {withSupplement} from "./spell-supplement.ts";
import {worldFiles} from "./world-files.ts";
import {shots,poseInterval} from "../src/tour-scenes.ts";
import {tracedClips} from "../src/animation.ts";
import {actors} from "../src/actors.ts";
import {prepareFrame} from "../src/frame.ts";
import {shadowTexture} from "../src/shadows.ts";
import {readParticles} from "../src/particles.ts";
import {modelKey} from "../src/model-assets.ts";
import {arena,chapterObjects,type WorldData} from "../src/arena.ts";
import {textureLoader} from "../src/texture.ts";
import type {Raid} from "../src/raid.ts";
import type {Scene} from "../src/scene.ts";
import * as T from "three";

const {values}=parseArgs({options:{pack:{type:"string"},supplement:{type:"string"},id:{type:"string"},bodies:{type:"string"}}});
const pack=withSupplement(openPack(values.pack!),values.supplement,true);
mkdirSync("private/tour",{recursive:true});
for(const {id,from,to} of shots){
  if(values.id&&Number(values.id)!==id)continue;
  const dir="private/showcases/"+id+"/";
  const meta=JSON.parse(readFileSync(dir+"index.json","utf8"));
  const readJSON=(path:string)=>JSON.parse(gunzipSync(readFileSync(dir+meta.paths.indexOf(path)+".gz")).toString());
  const raid:Raid=readJSON("/raid.json");
  const scene:Scene=readJSON("/chapter/"+meta.fight);
  const chapter=raid.chapters.find(c=>c.id===scene.fight)!;
  const start=chapter.start,engagements=raid.engagements?.filter(e=>e.fight===chapter.id);
  const frame=prepareFrame(scene,{start,engagements});
  const pivot=frame(from).find(r=>r.unit.role==="Boss")?.pose;
  if(!pivot||pivot.kind==="unknown")throw Error("Missing boss");
  const {x,y}=pivot;
  console.log(id,x,y,pivot.z,pivot.facing);
  const files=new Map<string,Buffer>();
  const cached=(key:string)=>{
    const bodyID=/^read:id:(\d+)$/.exec(key)?.[1];
    const data=files.get(key)??(bodyID&&!pack.has(key)?readFileSync(values.bodies+"/"+bodyID+".blp"):pack.read(key));
    files.set(key,data);
    return data;
  };
  const {world,emitters}=worldFiles(scene.map,cached,pack.has);
  const info:WorldData={world,emitters,blocks:[]};
  const radius=id===251084?125:50;
  world.doodads=world.doodads.filter(p=>Math.hypot(p.origin[0]-x,p.origin[1]-y)<radius);
  world.groups=world.groups.filter(({placement:p})=>p.bounds.every((v,i)=>
    i===0?v[0]<=x+radius&&v[1]<=y+radius:v[0]>=x-radius&&v[1]>=y-radius));
  const size=1600/3;
  world.terrain=world.terrain.filter(r=>Math.abs((31.5-r.row)*size-x)<size/2+radius&&Math.abs((31.5-r.column)*size-y)<size/2+radius);
  const used=new Map<string,Uint8Array>();
  const read=(key:string)=>{
    const result=cached(key);
    used.set(key,result);
    return result;
  };
  arena(info,read,textureLoader(read,{}),true);
  for(const fileDataID of emitters){
    const model=used.get(modelKey({fileDataID}));
    if(model)for(const key of readParticles(model).keys)read(key);
  }
  const scenery=new Set(used.keys());
  const texture=new T.Texture();
  function load(key:string){
    const atlas=scene.atlases[key];
    if(atlas)for(const layer of atlas.layers)read("read:id:"+layer.fileDataID);
    else read(key);
    return texture;
  }
  scene.visuals=scene.visuals.filter(v=>v.start<=to&&v.end>=from-2500);
  scene.beams=scene.beams?.filter(v=>v.start<=to&&v.end>=from);
  const ids=new Set(scene.visuals.map(v=>v.fileDataID));
  scene.particleModels=scene.particleModels.filter(v=>ids.has(v));
  scene.ribbonModels=scene.ribbonModels.filter(v=>ids.has(v));
  scene.effectMeshes=scene.effectMeshes.filter(v=>ids.has(v));
  chapterObjects(scene,read,load);
  for(const actor of scene.appearances)for(const display of [actor.base,...actor.forms.map(f=>f.display)]){
    if(display)tracedClips.set(cached(modelKey(display)),new Set());
  }
  const cast=actors(new T.Scene(),scene,read,load,frame.displayMotionAt,frame.displayAt);
  const camera=new T.PerspectiveCamera();
  const times=new Set<number>([to]);
  for(let t=from;t<=to;t+=poseInterval)times.add(t);
  for(const v of scene.visuals)if(v.start>=from)times.add(v.start);
  for(const t of [...times].sort((a,b)=>a-b)){
    cast.begin();
    for(const {unit,pose} of frame(t))if(pose.kind!=="unknown")cast.show(unit,pose,camera);
    cast.finish(t,camera);
  }
  if(scene.resources.includes(shadowTexture))read(shadowTexture);
  const stats=new Map<string,number>();
  for(const [key,data] of used){
    const rig=tracedClips.get(data);
    if(rig?.size&&data.length>500000)used.set(key,tourRig(data,rig));
    const label=(scenery.has(key)?"map":"actor")+key.split(":")[0];
    stats.set(label,(stats.get(label)??0)+gzipSync(used.get(key)!).length);
  }
  scene.resources=[];
  info.blocks=[[...used].map(([key,b])=>[key,b.length])];
  // Most PFM1 data is now empty. Avoid sending hundreds of MB of zeros
  // through the browser's HTTP decoder. Keep original offsets in memory.
  const ranges:Record<string,number[]>={};
  for(const [key,data] of used){
    if(data.length<500000||!key.startsWith("model:"))continue;
    const spans:number[]=[],chunks:Uint8Array[]=[];
    let first=0;
    for(let i=0;i<data.length;){
      if(data[i]){i++;continue;}
      const start=i++;
      while(i<data.length&&!data[i])i++;
      if(i-start<256)continue;
      if(first<start){spans.push(first,start-first);chunks.push(data.subarray(first,start));}
      first=i;
    }
    if(!first)continue;
    if(first<data.length){spans.push(first,data.length-first);chunks.push(data.subarray(first));}
    ranges[key]=spans;
    used.set(key,Buffer.concat(chunks));
  }
  const manifest={scene,info,start,engagements,ranges};
  const out="private/tour/"+id;
  writeFileSync(out+".json.gz",gzipSync(JSON.stringify(manifest)));
  writeFileSync(out+".bin.gz",gzipSync(Buffer.concat([...used.values()])));
  console.log(id,stats);
}
// PFM1 tracks use inclusive key ranges. Clear only the private joint
// timelines, preserving every shared/global track and overlapping keys.
function tourRig(bytes:Uint8Array,actions:Set<number>){
  const copy=Buffer.from(bytes);
  const u=(at:number)=>copy.readUInt32LE(at);
  const slots=Array.from({length:u(0x1c)},(_,i)=>actions.has(i));
  for(let i=0;i<u(0x34);i++)for(const p of [12,40,68]){
    const t=u(0x38)+108*i+p,count=u(t+12);
    if(!count||copy.readInt16LE(t+2)!==-1||u(t+4)!==slots.length)continue;
    const times=u(t+16),values=u(t+24),stride=p===40?16:12;
    copy.fill(0,times,times+count*4);
    copy.fill(0,values,values+count*stride);
    slots.forEach((keep,j)=>{
      const range=u(t+8)+8*j;
      if(!keep){copy.fill(0,range,range+8);return;}
      const a=u(range),b=u(range+4)+1;
      for(const [offset,n] of [[times,4],[values,stride]]){
        const first=offset+a*n;
        copy.set(bytes.subarray(first,offset+b*n),first);
        // Keep 13 mantissa bits for pose tracks in the small web preview.
        if(n!==4)for(let k=first;k<offset+b*n;k+=4)
          copy.writeUInt32LE((u(k)&~1023)>>>0,k);
      }
    });
  }
  return copy;
}
