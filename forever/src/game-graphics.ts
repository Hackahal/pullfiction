import {glFroxels} from "./webgl-froxels.ts";
import {LightShadows,shadowFrames} from "./light-shadows.ts";
import {atmosphere} from "./atmosphere.ts";
import {expandBody} from "./replay-bodies.ts";
import {stillwind} from "./stillwind.ts";
import {lavaEruptions} from "./lava-eruptions.ts";
import { arena, chapterObjects } from "./arena.ts";
import {mapCeiling,mapInterior} from "./tactical-layout.ts";
import {hasMist} from "./gloom-mist.ts";
import { prepareFrame } from "./frame.ts";
import {gpuVisibility} from "./gpu-visibility.ts";
import {gpuActors} from "./gpu-actors.ts";
import {spriteVisibility} from "./sprite-visibility.ts";
import {gpuEffects} from "./gpu-effects.ts";
import {combatPipeline,type CombatCache} from "./combat-pipeline.ts";
import { actors, type DrawnActor } from "./actors.ts";
import {playerNames} from "./player-names.ts";
import { textureLoader } from "./texture.ts";
import { combatPalette } from "./skin.ts";
import { unitShadows, shadowTexture } from "./shadows.ts";
import { unitKeys } from "./hud-hostiles.ts";
import type {Scene} from "./scene.ts";
import type {Raid} from "./raid.ts";
import type {HudData} from "./hud-data.ts";
import * as T from "three";
import {ambientOcclusion} from "./occlusion.ts";
import {transitionPass} from "./object-fade.ts";
import {selectionOutline} from "./selection-outline.ts";


// Shader setup and first uploads belong to the initial map load. Otherwise
// a turn toward a new group of buildings can stall the entire combat clock.
export async function prepareWorld(renderer:T.WebGLRenderer,stage:T.Group,target:T.WebGLRenderTarget|null=null) {
  const images=new Set<T.Texture>();
  stage.traverse(node=>{
    if (!(node instanceof T.Mesh)) return;
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
      if (!(material instanceof T.ShaderMaterial)) continue;
      for (const {value} of Object.values(material.uniforms))
        for (const image of Array.isArray(value)?value:[value])
          if (image instanceof T.Texture) images.add(image);
    }
  });
  // Three keys programs by output color space as well as by shader.
  const previous=renderer.getRenderTarget();
  try{
    if(target)renderer.setRenderTarget(target);
    const programs=renderer.compileAsync(stage,new T.PerspectiveCamera(),new T.Scene());
    for (const image of images) renderer.initTexture(image);
    // KHR_parallel_shader_compile signals link completion. Three otherwise
    // waits until the first visible frame to reflect attributes & uniforms.
    return programs.then(()=>{
      stage.traverse(node=>{
        if(!(node instanceof T.Mesh))return;
        for(const m of Array.isArray(node.material)?node.material:[node.material]){
          const {currentProgram}=renderer.properties.get(m) as {currentProgram?:{getUniforms():unknown}};
          currentProgram?.getUniforms();
        }
      });
    });
  }finally{if(target)renderer.setRenderTarget(previous);}
}

// The first scene draw uploads actors and links combat programs on the GPU
// process. Check once per mount, independently of camera travel or input.
// There is no synchronous wait, and no work on subsequent play or seek.
export async function firstFrame(renderer:T.WebGLRenderer) {
  const gl=renderer.getContext() as WebGL2RenderingContext;
  const sync=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
  if(!sync)return;
  gl.flush();
  const start=performance.now();
  try{
    while(performance.now()-start<2000&&gl.clientWaitSync(sync,0,0)===gl.TIMEOUT_EXPIRED)
      await new Promise(resolve=>setTimeout(resolve,8));
  }finally{gl.deleteSync(sync);}
}

export function displayPasses(renderer:T.WebGLRenderer){
  const ao=ambientOcclusion(renderer),outline=selectionOutline(renderer),transitions=transitionPass(renderer);
  const simulation:CombatCache={};
  return {ao,outline,transitions,simulation,dispose(){ao.dispose();outline.dispose();transitions.dispose();}};
}

export function releaseScene(scene:T.Scene,renderer:T.WebGLRenderer,replacing:boolean){
    // The next mount acquires its programs synchronously in this same
    // task. Keep the old materials alive until then, so shared programs
    // never fall to zero references and get linked again during playback.
    const retired=new Set<T.Material>();
    const images = new Set<T.Texture>();
    scene.traverse(node=>{
      if (!(node instanceof T.Mesh)) return;
      if (node instanceof T.SkinnedMesh) node.skeleton.dispose();
      if (node instanceof T.InstancedMesh) node.dispose();
      node.geometry.dispose();
      for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
        if (material instanceof T.ShaderMaterial) for (const {value} of Object.values(material.uniforms))
          for (const image of Array.isArray(value)?value:[value])
            if (image instanceof T.Texture) images.add(image);
        retired.add(material);
      }
    });
    const release=()=>{for(const material of retired)material.dispose();};
    if(replacing)queueMicrotask(release);else release();
    for (const image of images) image.dispose();
    scene.clear();
    renderer.renderLists.dispose();
}

const expanded=new WeakMap<Uint8Array,Uint8Array>();
export function combatStage(data:Scene,files:Map<string,Uint8Array>,world:ReturnType<typeof arena>|undefined,
  renderer:T.WebGLRenderer,passes:ReturnType<typeof displayPasses>,camera:T.PerspectiveCamera,
  hooks:{start:number;mechanics?:number[];raid?:Pick<Raid,"engagements">;hud?:{actors:{id:number;name:string;guild?:string}[];enemies?:HudData["enemies"]};room?:unknown},
  reviewing:boolean,params:URLSearchParams,trace:boolean,webgpu=false){
  // Simulation workers get the same sparse payload as the render worker,
  // avoiding a full copy of every empty joint span for each lane.
  const source = (key:string) => {
    const bytes=files.get(data.bodyKeys?.[key]??key);
    if(!bytes)throw Error("Missing scene resource "+key);
    return bytes;
  };
  const read = (key:string) => {
    const bytes=source(key);
    if(!data.bodyKeys?.[key])return bytes;
    if(!expanded.has(bytes))expanded.set(bytes,expandBody(bytes));
    return expanded.get(bytes)!;
  };
  const textures = textureLoader(read, data.atlases);
  const scene = new T.Scene();
  scene.background = new T.Color(0x171c23);
  const combat = new T.Scene();
  combat.position.fromArray(data.origin);
  const platforms=world?chapterObjects(data,read,textures):undefined;
  if(world&&platforms)scene.add(world.stage,platforms,combat);
  const winds=world&&!hooks.room?stillwind(data,scene):undefined;
  const lava=world&&!hooks.room?lavaEruptions(data,world.vents,scene):undefined;
  // Static placements never need new world matrices as the camera moves.
  // Detached actor rigs already carry their evaluated palettes.
  scene.updateMatrixWorld(true);
  scene.matrixWorldAutoUpdate=false;
  const atlas=combatPalette();
  const lights=new LightShadows();
  let fog:ReturnType<typeof glFroxels>|undefined;
  shadowFrames.set(scene,lights);
  const refresh=(node:T.Object3D)=>{
    if(node.matrixWorldAutoUpdate||node.matrixAutoUpdate)node.updateWorldMatrix(false,false);
    // Only batch character and equipment skins. Keep spell textures
    // independent of the shared character texture and of each other.
    if(node instanceof T.SkinnedMesh && node.material[0]?.defines?.M2_SURFACE){
      if(atmosphere.enabled)lights.moving.add(node);
      if(!webgpu)atlas.submit(node);
      if(useFast)actorsGPU?.collect(node);
    }
    if(useFast&&batchEffects)collectEffect(node);
  };
  const playback={start:hooks.start,engagements:hooks.raid?.engagements?.filter(e=>e.fight===data.fight)};
  const frameAt = prepareFrame(data,playback);
  const shrouded=hasMist(data.units);
  function terrainView(rows:ReturnType<typeof frameAt>,time:number){
    if(!world)return;
    winds?.(time);
    lava?.(time);
    if(shrouded)world.mist.update(rows,time,world.center);
    else world.mist.mistInfo.value[0]=-1;
  }
  const pipeline=world&&!reviewing&&!hooks.room&&hooks.raid&&typeof Worker!=="undefined"&&params.get("serial")!=="1"
    ?combatPipeline(data,source,playback,passes.simulation,trace,
        params.get("lanes")==="1"?1:params.get("lanes")==="3"?3:
        (globalThis.navigator?.hardwareConcurrency??1)>=6?2:1):undefined;
  const drawn:DrawnActor[]=[];
  const keyOf=unitKeys(hooks.hud?.enemies);
  const heights=new Map<DrawnActor["unit"],number>();
  const overheadNames=hooks.hud&&!reviewing&&!hooks.room&&world?playerNames(combat,hooks.hud.actors):undefined;
  const seats=overheadNames?.seats??new Map<number,import("./player-names.ts").NameSeat>();
  let highlighted:DrawnActor|undefined,selectedKey=0;
  function recordHeight(actor:DrawnActor){
    overheadNames?.add(actor);
    const {mesh,unit}=actor;
    const geometry=mesh.geometry;
    if(!geometry.boundingBox)geometry.computeBoundingBox();
    const top=geometry.boundingBox!.max.z*mesh.scale.z;
    if(Number.isFinite(top))heights.set(unit,Math.max(.25,top));
    if(selectedKey&&keyOf(unit)===selectedKey)highlighted=actor;
  }
  let pool:ReturnType<typeof actors>|undefined;
  const shadows=world&&files.has(shadowTexture) ? unitShadows(combat,data,read,textures,webgpu?(params.get("compareWebGPU")==="1"?"compare":"compute"):"cpu") : undefined;

  // Opt in per stage for profiling. Reference captures always use the
  // standard renderer, even when the editor URL carries experiment flags.
  const experiment=(stage:string)=>!webgpu&&!!world&&!reviewing&&(params.get("gpu")==="1"||params.has(stage));
  const batchEffects=experiment("gpuEffects");
  const actorsGPU=experiment("gpuActors")?gpuActors(renderer,scene,camera):undefined;
  const visibility=experiment("gpuVisibility")?gpuVisibility(renderer,camera):undefined;
  let useFast=!!(batchEffects||actorsGPU||visibility);
  const gpu=useFast?gpuEffects(renderer,scene,camera,rows=>{
    if(useFast){visibility?.compact(rows);actorsGPU?.compact(rows);}
  }):undefined;

  function begin(selection:number,names?:boolean){
    drawn.length=0;heights.clear();highlighted=undefined;selectedKey=selection;
    overheadNames?.begin(names!==undefined,!!names,selectedKey);
  }
  const sprites=spriteVisibility(),hidden:T.Mesh[]=[];
  function collectEffect(node:T.Object3D){
    if(!node.userData.effectStream)return;
    if(world?.room.active&&node.userData.effectStream==="sprite"&&node instanceof T.Mesh&&
       !sprites.visible(node,world?.room)){
      node.visible=false;
      hidden.push(node);
    }else gpu?.collect(node);
  }
  function submit(draw:()=>void){
    atlas.begin();
    try{
      // Outdoors, scanning every active particle costs more than the
      // instances it eliminates. Only pay for the scan with real cover.
      if(useFast&&batchEffects&&world?.room.active){
        sprites.begin(camera);
        world.props.traverseVisible(collectEffect);
      }
      combat.traverseVisible(refresh);
      if(atmosphere.enabled&&world){
        lights.prepare(camera,world.casters);
        if(!webgpu){
          lights.drawGL(renderer);
          (fog??=glFroxels(renderer)).render();
        }
      }
      draw();
    }finally{
      gpu?.finish();
      for(const node of hidden)node.visible=true;
      hidden.length=0;
    }
  }
  function dispose(replacing:boolean){
    pipeline?.dispose(replacing);
    if(world)scene.remove(world.stage);
    fog?.dispose();
    lights.dispose();
    visibility?.dispose();gpu?.dispose();actorsGPU?.dispose();atlas.dispose();
    releaseScene(scene,renderer,replacing);
  }
  function actorPool(){
    return pool??=actors(combat,data,read,textures,frameAt.displayMotionAt,frameAt.displayAt,
      undefined,reviewing?a=>drawn.push(a):recordHeight,webgpu);
  }
  const interior=mapInterior(data);
  const ceiling=interior?mapCeiling(data.floor):undefined;
  function mapFloor(map:T.OrthographicCamera,draw:(scene:T.Scene)=>void){
    if(!world)return;
    // Exclude the entire combat tree, including temporary spell geometry.
    // Never call cast.begin/finish here: doing so loses the worker's poses.
    const hidden=scene.children.filter(n=>n.visible&&n!==world.stage&&n!==platforms);
    for(const node of hidden)node.visible=false;
    // A temporary search phase must never get baked into the cached floor.
    const mist=world.mist.mistInfo.value,prior=mist[0];
    mist[0]=-1;
    try{world.overhead(renderer,map,hooks.start,()=>draw(scene),interior,ceiling);}
    finally{
      mist[0]=prior;
      for(const node of hidden)node.visible=true;
    }
  }
  function tactical(map:T.OrthographicCamera,t:number,bare:boolean,props:readonly import("./plan-studio.ts").Prop[],
    draw:(scene:T.Scene)=>void,players=true){
    if(!world)return;
    const cast=actorPool();
    begin(0);
    cast.begin();
    cast.finish(t,map,bare,{mechanics:hooks.mechanics??[],players});
    shadows?.finish();
    for(const prop of props)cast.prop(prop,t,map);
    // The perspective draw packer embeds the old camera in its vertices.
    // Update effect world transforms without submitting to that packer.
    combat.traverseVisible(node=>{
      if(node.matrixWorldAutoUpdate||node.matrixAutoUpdate)node.updateWorldMatrix(false,false);
    });
    world.overhead(renderer,map,hooks.start+t,()=>draw(scene),interior,ceiling);
  }
  // The UI can request a death clip duration without creating a second
  // live scene. Instantiate the local actor pool only if it is needed.
  return {scene,combat,heights,keyOf,read,textures,drawn,frameAt,enclosed:world?.enclosed(interior),terrainView,pipeline,shadows,seats,
    get cast(){return actorPool();},tactical,mapFloor,
    begin,submit,dispose,fast:(active:boolean)=>{useFast=!!gpu&&active;},gpu,
    selected:()=>highlighted};
}
