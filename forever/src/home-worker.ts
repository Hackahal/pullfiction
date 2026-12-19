import * as T from "three";
import {arena,landscapeStage,type WorldData} from "./arena.ts";
import {atmosphere} from "./atmosphere.ts";
import {basePatches} from "./clutter.ts";
import {environmentKey,readEnvironment} from "./environment.ts";
import {defaults,setGraphics} from "./graphics.ts";
import {modelKey} from "./model-assets.ts";
import {textureLoader} from "./texture.ts";
import {combatStage,displayPasses} from "./game-graphics.ts";
import type {Raid} from "./raid.ts";
import type {Scene} from "./scene.ts";
import type {FlightInput} from "./home-flight.ts";
import {drawDistance,setViewRange} from "./draw-distance.ts";

import {tourFiles,type SparseRanges} from "./tour-scenes.ts";

type Manifest={ranges?:SparseRanges;scene:Scene;info:WorldData;start:number;engagements:Raid["engagements"]};

// Older tours predate the map lighting export. Load just the lighting
// tables through the verified game cache while the compact scene downloads.
async function tourLighting({world}:WorldData){
  if(world.environment||typeof STATIC_FOREVER==="undefined"||!STATIC_FOREVER)return;
  const signal=AbortSignal.timeout(5000);
  async function optional(key:string){
    try{
      const response=await fetch("/asset/"+encodeURIComponent(key),{signal});
      if(response.ok)return new Uint8Array(await response.arrayBuffer());
    }catch{ /* The embedded lighting still works offline. */ }
  }
  const [catalog,fogs,lights]=await Promise.all([
    optional("catalog:lighting"),
    world.terrain.length?optional(environmentKey(world,"fogs")):undefined,
    world.terrain.length?optional(environmentKey(world,"lgt")):undefined
  ]);
  world.environment=readEnvironment(fogs,lights);
  return catalog;
}

export function tourArena(info:WorldData,files:Map<string,Uint8Array>,msaa:boolean){
  const read=(key:string)=>{
    const data=files.get(key);
    if(!data)throw Error("Missing tour resource "+key);
    return data;
  };
  const textures=textureLoader(read,{});
  const land=landscapeStage(info,read,textures);
  // Extra patches can select models absent from a 16-patch export. Filter
  // after scattering to preserve the seeded positions of every other plant.
  land.plants=land.plants.filter(p=>(p.patch??0)<basePatches||files.has(modelKey(p)));
  return arena(info,read,textures,msaa,false,undefined,land);
}

async function load(canvas:OffscreenCanvas,boss:number){
  const renderer=new T.WebGLRenderer({canvas,antialias:true});
  if(!renderer.extensions.has("WEBGL_compressed_texture_s3tc"))throw Error("S3TC textures unavailable");
  const url="/tour/"+boss;
  const response=await fetch(url+".json?v=7");
  if(!response.ok)throw Error("Tour scene unavailable");
  const {scene,info,start,engagements,ranges}:Manifest=await response.json();
  const [assets,catalog]=await Promise.all([fetch(url+".bin?v=7"),tourLighting(info)]);
  if(!assets.ok)throw Error("Tour resources unavailable");
  const files=tourFiles(new Uint8Array(await assets.arrayBuffer()),info.blocks[0],ranges);
  if(catalog)files.set("catalog:lighting",catalog);
  // The lair roof shadows the entire dragon in both shots. Use the Light
  // world-shadow setting here, leaving character shadows at full strength.
  setGraphics(boss===251084?{...defaults,shadows:50}:defaults);
  const world=tourArena(info,files,!!renderer.getContext().getContextAttributes()?.antialias);
  const passes=displayPasses(renderer);
  const camera=new T.PerspectiveCamera(42,16/9,.12,240);
  camera.up.set(0,0,1);
  const game=combatStage(scene,files,world,renderer,passes,camera,{start,raid:{engagements}},false,new URLSearchParams("serial=1"),false);
  const pivot=game.frameAt(boss===3337?14000:boss===3349?141000:160500).find(r=>r.unit.role==="Boss")?.pose;
  if(!pivot||pivot.kind==="unknown")throw Error("Missing tour anchor");
  const center=new T.Vector3(pivot.x,pivot.y,pivot.z);
  const curve=(points:number[][])=>new T.CatmullRomCurve3(points.map(([x,y,z])=>new T.Vector3(x,y,z)),false,"catmullrom",.45);
  const rail=boss===251084?curve([[-38,-40,1],[-25,-49,3],[-31,-58,26],[-52,-62,52],[-68,-57,66]]):
    boss===3349?curve([[-5,-31,19],[-6,-26,24],[-11,-26,44],[-15,-24,57],[-25,-31,68]]):curve([[-15,-24,5.6],[6,-15,4.4],[23,-7,7.8],[31,18,29],[17,28,68]]);
  const aims=boss===251084?curve([[-8,10,3],[-10,7,3],[-27,-17,-8],[-59,-30,-22],[-71,-34,-23]]):
    boss===3349?curve([[-10,1,2],[-10,2,2],[-16,0,1],[-18,1,1],[-25,3,1]]):curve([[-8,4,4.1],[4,1,4.3],[1,4,2.4],[5,3,1],[17,11,0]]);
  const aim=new T.Vector3();
  const {cast,shadows}=game;
  let first=true;
  return ({q,x,y,width,time:t}:FlightInput)=>{
    if(width!==canvas.width)renderer.setDrawingBufferSize(width,Math.round(width*9/16),1);
    rail.getPoint(q,camera.position);
    aims.getPoint(q,aim);
    camera.position.sub(aim).applyAxisAngle(camera.up,x);
    camera.position.z+=y;
    aim.add(center);
    camera.position.add(aim);
    camera.lookAt(aim);
    const range=camera.position.distanceTo(aim);
    setViewRange(camera,T.MathUtils.clamp(range*.012,.12,.95),drawDistance(range));
    camera.updateMatrixWorld();
    const rows=game.frameAt(t);
    game.terrainView(rows,t);
    game.begin(0);
    atmosphere.begin(true,scene.origin,scene.floor.vertices[0]?.[2]);
    cast.begin();
    for(const {unit,pose} of rows){
      if(pose.kind==="unknown")continue;
      const display=cast.show(unit,pose,camera);
      if(display)shadows?.cast(display,pose);
    }
    cast.finish(t,camera);
    shadows?.finish();
    world.blockers.reset(camera,performance.now(),true);
    for(const {unit,pose} of rows){
      const h=game.heights.get(unit);
      if(h&&pose.kind!=="unknown")world.blockers.add(pose,h);
    }
    world.update(start+t,camera);
    atmosphere.pack(camera,world.lamps,aim,t);
    if(first){
      // Queue the opening pose's shaders together before the first draw
      // waits on individual programs. Match the AO pass's output format.
      renderer.setRenderTarget(passes.ao.color);
      try{renderer.compile(game.scene,camera);}
      finally{renderer.setRenderTarget(null);}
      first=false;
    }
    game.submit(()=>passes.ao.draw(game.scene,camera));
    passes.transitions.draw(world.blockers.layer.group,camera,passes.ao.sceneDepth);
    // Project the plan with the very same matrix that rendered this frame,
    // including the visitor's orbit and the scroll-driven camera movement.
    if(boss===3337)return [];
    const marks:{color:string;path:string;label?:string;at?:number[]}[]=[];
    const project=(x:number,y:number,z:number)=>{
      const p=new T.Vector3(x,y,z).project(camera);
      return [Math.round(4000*(1+p.x))/10,Math.round(2250*(1-p.y))/10];
    };
    if(boss===251084&&q>.56){
      const a=pivot.facing!,dx=Math.cos(a),dy=Math.sin(a);
      const at=(d:number,w:number)=>project(center.x+dx*d-dy*w,center.y+dy*d+dx*w,-84);
      marks.push({color:"#ff9360",path:`M${at(5,-9)}L${at(105,-9)}L${at(105,9)}L${at(5,9)}Z`});
      for(const s of [-1,1]){
        const end=at(53,21*s);
        marks.push({color:"#afffe6",path:`M${at(53,s*5)}L${end} M${at(49,17*s)}L${end}L${at(57,17*s)}`});
      }
    }else if(boss===3349){
      const ring=(x:number,y:number,r:number,color:string,label:string,z=center.z+.18)=>{
        const points=Array.from({length:41},(_,i)=>project(x+Math.cos(i*Math.PI/20)*r,y+Math.sin(i*Math.PI/20)*r,z));
        const [u]=project(x,y,z);
        marks.push({color,label,at:[u,Math.max(...points.map(p=>p[1]))+14],path:"M"+points.join("L")+"Z"});
      };
      if(q<.32){
        ring(center.x-7,center.y,3.8,"#ffdb90","Tank");
        ring(center.x+6,center.y,4.7,"#94efdc","Melee");
      }else if(q>.48){
        const fixate=scene.visuals.findLast(v=>v.spell===1327369&&v.start<=t&&t<=v.end);
        const target=rows.find(r=>r.unit.id===fixate?.id&&r.unit.instance===fixate?.instance)?.pose;
        const spirit=rows.find(r=>r.unit.id===1284&&r.unit.instance===2&&r.pose.kind!=="unknown")?.pose;
        if(target&&target.kind!=="unknown"&&spirit&&spirit.kind!=="unknown"){
          ring(spirit.x,spirit.y,2.1,"#ffbd79","Wild Spirit",spirit.z+4.4);
          ring(target.x,target.y,1.8,"#a4edff","Target");
          const at=(x:number,y:number)=>project(center.x+x,center.y+y,center.z+.18);
          marks.push({color:"#a4edff",path:`M${project(target.x,target.y,center.z+.18)}Q${at(0,-5)} ${at(7,-2)} M${at(5,-5)}L${at(7,-2)}L${at(4,-1)}`});
        }
      }
    }
    return marks;
  };
}

export function homeWorker(){
  let render:Awaited<ReturnType<typeof load>>;
  self.onmessage=async({data}:MessageEvent<FlightInput&{canvas?:OffscreenCanvas}>)=>{
    try{
      if(data.canvas)render=await load(data.canvas,data.boss);
      const marks=render(data);
      self.postMessage({q:data.q,marks});
    }catch(error){
      self.postMessage({error:error instanceof Error?error.stack||error.message:String(error)});
    }
  };
}
