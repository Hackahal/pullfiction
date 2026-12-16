// CPU-only companion to the in-browser orbit benchmark. No texture decoding,
// terrain, DOM, GPU submission or drawing. Keep these out of the timings.
import { createHash } from "node:crypto";
import { Session } from "node:inspector/promises";
import * as T from "three";
import { actors } from "../src/actors.ts";
import { prepareFrame } from "../src/frame.ts";
import type { Scene } from "../src/scene.ts";
import { shadowTexture, unitShadows } from "../src/shadows.ts";

const [fight="1",startMs="38000",port="18146"]=process.argv.slice(2);
const start=Number(startMs);
const base="http://127.0.0.1:"+Number(port);
async function get(path:string){
  const res=await fetch(base+path);
  if(!res.ok)throw Error(path+" "+res.status);
  return res;
}
const data:Scene=await (await get("/chapter/"+Number(fight))).json();
const files=new Map<string,Uint8Array>();
const queue=data.resources.filter(k=>k.startsWith("model:") || k===shadowTexture);
await Promise.all(Array.from({length:10},async()=>{
  while(queue.length){
    const key=queue.pop()!;
    files.set(key,new Uint8Array(await (await get("/asset/"+encodeURIComponent(key))).arrayBuffer()));
  }
}));
function read(key:string){
  const v=files.get(key);
  if(!v)throw Error("Missing "+key);
  return v;
}
const scene=new T.Scene(), camera=new T.PerspectiveCamera(42,1366/768,.12,65536);
scene.position.fromArray(data.origin);
const at=prepareFrame(data),textures=new Map<string,T.Texture>();
function texture(key:string,flags:number){
  const name=key+":"+flags;
  if(!textures.has(name))textures.set(name,Object.assign(new T.Texture(),{name}));
  return textures.get(name)!;
}
const cast=actors(scene,data,read,texture,at.motionAt,at.positionAt);
const shadows=files.has(shadowTexture)?unitShadows(scene,data,read,texture):undefined;
const axis=new T.Vector3(-.65,0,.76).normalize(),focus=new T.Vector3().fromArray(data.origin);
const boss=data.units.find(u=>u.role==="Boss");
camera.up.set(0,0,1);
function frame(i:number){
  const t=start+1000*i/60,rows=at(t);
  const target=rows.find(row=>row.unit===boss)?.pose;
  if(target && target.kind!=="unknown")focus.set(target.x,target.y,target.z+2);
  camera.position.copy(axis).multiplyScalar(59).applyAxisAngle(camera.up,i*Math.PI/300).add(focus);
  camera.lookAt(focus);
  cast.begin();
  for(const {unit,pose} of rows){
    if(pose.kind==="unknown")continue;
    const display=cast.show(unit,pose,camera);
    if(display)shadows?.cast(display,pose);
  }
  cast.finish(t,camera);
  shadows?.finish();
}
// Byte comparison across runs. Include traversal order, world transforms, bone
// palettes, instance matrices and streamed particle/ribbon attributes.
const hash=createHash("sha256");
// Include one transform and material key per sprite, independent of how
// consecutive emitters are grouped into instanced draw calls.
const spriteHash=createHash("sha256");
// Ignore draw boundaries only if adjacent triangle ranges use identical
// material state. Keep model order, index order and all animated channels.
const skinHash=createHash("sha256");
function skinDigest(mesh:T.SkinnedMesh){
  const g=mesh.geometry;
  const index=g.getIndex()!;
  skinHash.update("mesh");
  let prior="";
  for(const group of g.groups){
    const m=(Array.isArray(mesh.material)?mesh.material[group.materialIndex??0]:mesh.material) as T.ShaderMaterial;
    if(!m.visible||!group.count)continue;
    const u=m.uniforms;
    const key=JSON.stringify([m.defines,m.side,m.transparent,m.depthWrite,m.depthTest,m.blending,m.blendSrc,m.blendDst,
      u.tint.value.toArray(),u.opacity.value,u.glowWeight?.value,u.effectAlpha.value,
      ...["primary","secondary","tertiary"].map(k=>u[k]?.value?.name)]);
    if(key!==prior){skinHash.update(key);prior=key;}
    skinHash.update(index.array.subarray(group.start,group.start+group.count));
  }
}
function digest(i:number){
  scene.updateMatrixWorld(true);
  let particles=0,sprites=0,skins=0,batches=0;
  scene.traverseVisible(obj=>{
    if(!(obj instanceof T.Mesh))return;
    hash.update(new Float64Array(obj.matrixWorld.elements));
    if(obj instanceof T.SkinnedMesh){
      skins++;
      skinDigest(obj);
      batches+=(obj.geometry as T.BufferGeometry).groups.filter(g=>!Array.isArray(obj.material)||obj.material[g.materialIndex??0]?.visible).length;
      obj.skeleton.update();
      hash.update(obj.skeleton.boneMatrices!);
    }
    if(obj instanceof T.InstancedMesh)hash.update(obj.instanceMatrix.array.subarray(0,obj.count*16));
    const g:T.BufferGeometry=obj.geometry;
    if(g instanceof T.InstancedBufferGeometry && g.attributes.center instanceof T.InterleavedBufferAttribute){
      const buffer=g.attributes.center.data;
      const m=obj.material as T.ShaderMaterial;
      const prefix=JSON.stringify([obj.matrixWorld.elements,m.defines,m.uniforms.grid.value,m.uniforms.zoom.value,m.uniforms.effectAlpha.value,
        ...["primary","second","third"].map(k=>m.uniforms[k].value?.name)]);
      for(let j=0;j<g.instanceCount;j++){
        spriteHash.update(prefix);
        spriteHash.update(buffer.array.subarray(j*buffer.stride,(j+1)*buffer.stride));
      }
      hash.update(buffer.array.subarray(0,g.instanceCount*buffer.stride));
      particles+=g.instanceCount;
      sprites++;
    }
    if(g.attributes.position instanceof T.InterleavedBufferAttribute){
      const buffer=g.attributes.position.data;
      if(buffer.version)hash.update(buffer.array);
    }
    hash.update(JSON.stringify(g.drawRange));
    for(const a of Object.values(g.attributes)){
      if(a instanceof T.BufferAttribute && a.version>0)hash.update(a.array);
    }
  });
  if(i%200===0)console.log({skins,batches,sprites,particles});
}
console.log(data.title,start,files.size,"resources");
for(let i=0;i<600;i++){
  frame(i);
  if(i%10===0)digest(i);
}
console.log("60 sampled frames",hash.digest("hex"));
console.log("Ordered sprites",spriteHash.digest("hex"));
console.log("Ordered skin draws",skinHash.digest("hex"));
if(process.argv.includes("--digest"))process.exit(0);
for(let pass=0;pass<2;pass++){
  const times=[];
  for(let i=0;i<600;i++){
    const t=performance.now();
    frame(i);
    times.push(performance.now()-t);
  }
  times.sort((a,b)=>a-b);
  console.log("mean / p50 / p95 / p99 / max ms", [times.reduce((a,b)=>a+b)/600,times[299],times[569],times[593],times[599]].map(n=>n.toFixed(2)).join(" / "));
}
const session=new Session();
session.connect();
await session.post("Profiler.enable");
await session.post("Profiler.setSamplingInterval",{interval:100});
await session.post("Profiler.start");
for(let i=0;i<600;i++)frame(i);
const {profile}=await session.post("Profiler.stop");
session.disconnect();
const totals=new Map<string,{self:number;inclusive:number}>();
const path=new Set<string>();
const nodes=new Map(profile.nodes.map(n=>[n.id,n]));
function visit(id:number):number{
  const {callFrame:c,children,hitCount:self=0}=nodes.get(id)!;
  const key=(c.url.split("/").pop()??"")+":"+(c.lineNumber+1)+" "+c.functionName;
  const aggregate=totals.get(key)??{self:0,inclusive:0};
  totals.set(key,aggregate);
  const recursive=path.has(key);
  path.add(key);
  const count=self+(children??[]).reduce((n,k)=>n+visit(k),0);
  aggregate.self+=self;
  if(!recursive){
    aggregate.inclusive+=count;
    path.delete(key);
  }
  return count;
}
const n=visit(profile.nodes[0].id);
for(const field of ["self","inclusive"] as const){
  console.log("Self %  Total %  Function (sorted by "+field+")");
  for(const [name,v] of [...totals].sort((a,b)=>b[1][field]-a[1][field]).slice(0,18)){
    console.log(...[v.self,v.inclusive].map(k=>(100*k/n).toFixed(1).padStart(7)),name);
  }
}
