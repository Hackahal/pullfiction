import type {CameraMotion,CameraPose} from "./camera-drive.ts";
import type {WorldData} from "./arena.ts";
import type {Scene} from "./scene.ts";
import type {HudData} from "./hud-data.ts";
import type {Prop} from "./plan-studio.ts";
import type {Engagement} from "./engagements.ts";
import type {NameSeat} from "./player-names.ts";
import type {CameraMode} from "./replay-camera.ts";
import {terrainCover,type TerrainCover} from "./terrain-cover.ts";
import {sameMini,type MiniView} from "./minimap.ts";

export type Assets=Map<string,Uint8Array>;
export type GameInput={
  graphics?:import("./graphics.ts").Graphics;
  width:number;height:number;ratio:number;mode:string;renderDistance:number;
  rotation:number[];eye:number[];aim:number[];offset:number[];near:number;
  follow:number;automatic?:CameraMode;subject:number;outline?:string;names?:boolean;
  props:Prop[];bare:boolean;travel:boolean;overhead?:{view:number[];projection:number[];playerSpells?:boolean};
  rate:number;loop?:readonly [number,number];end:number;measure:boolean;cameraAt?:number;cameraEpoch?:number;
};
export type GameChapter={
  data:Scene;start:number;engagements?:Engagement[];mechanics?:number[];
  actors:{id:number;name:string;guild?:string}[];enemies:HudData["enemies"];
  assets:Assets;params:string;
};
export type ObserverView={eye:number[];rotation:number[];reference:boolean;cameraAt?:number};
export type VisibilityCounts={calls:number;excluded:number;stats:number[]};
export type GameRequest=
  |{op:"minimap";id:number;canvas:OffscreenCanvas}
  |{op:"miniView";id:number;view?:MiniView}
  |{op:"motion";id:number;motion:CameraMotion;at:number}
  |{op:"observe";id:number;pose?:ObserverView}
  |{op:"canvas";canvas:OffscreenCanvas;webgpu?:boolean;compare?:boolean}
  |{op:"terrain";info:WorldData;files:Assets}
  |{op:"world";info:WorldData;files:Assets;occlusion:boolean}
  |{op:"open";id:number;chapter:GameChapter}
  |{op:"dispose"|"pause"|"prepare";id:number}
  |{op:"view";id:number;revision:number;input:GameInput;at?:number;play:boolean}
  |{op:"ack";id:number;revision:number};
export type GameSnapshot={
  op:"frame";id:number;revision:number;time:number;ended:boolean;sequence:number;submissions?:number[];
  profile?:import("./frame-profile.ts").ProfileFrame[];
  pose?:CameraPose;
  heights:[number,number][];seats:Map<number,NameSeat>;report?:string;
};
export type GameReply=
  |{op:"timing";id:number;samples:number[]}
  |{op:"visibility";id:number;counts:VisibilityCounts}
  |{op:"map";map:number;cells:TerrainCover["cells"]}
  |{op:"ready";id:number;gpu:string}
  |{op:"error";message:string}
  |GameSnapshot;

// During normal follow playback the renderer computes the focus from the
// live pose. Ignore that translation when the orbit itself hasn't changed.
// Plans and map navigation have their own transforms, so send those live.
function sameView(a:GameInput,b:GameInput){
  if(a.props.length||b.props.length||a.overhead||b.overhead||a.travel||b.travel)return false;
  const same=(left:number[],right:number[])=>left.every((x,i)=>x===right[i]);
  return a.graphics===b.graphics&&a.width===b.width&&a.height===b.height&&a.ratio===b.ratio&&a.mode===b.mode&&a.renderDistance===b.renderDistance&&
    a.follow===b.follow&&a.automatic===b.automatic&&a.subject===b.subject&&a.outline===b.outline&&
    a.names===b.names&&a.bare===b.bare&&a.rate===b.rate&&a.end===b.end&&a.measure===b.measure&&
    a.loop?.[0]===b.loop?.[0]&&a.loop?.[1]===b.loop?.[1]&&
    (a.cameraEpoch!==undefined||b.cameraEpoch!==undefined?a.cameraEpoch===b.cameraEpoch:
      Math.abs(a.near-b.near)<1e-10&&same(a.rotation,b.rotation)&&same(a.offset,b.offset)&&
      (a.follow>=0||same(a.eye,b.eye)&&same(a.aim,b.aim)));
}

// Confirm that the worker bundle and its independent frame clock are
// available before handing over the canvas. Transfer is irreversible.
export async function connectRenderer(){
  const worker=new Worker("/combat-worker.js?render");
  const supported=await new Promise<{webgpu:boolean}|false>((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error("Renderer did not start")),15000);
    worker.onmessage=({data})=>{
      clearTimeout(timer);
      if(data?.op==="support")resolve(data.supported?{webgpu:!!data.webgpu}:false);
      else reject(Error("Unexpected render worker startup message"));
    };
    worker.onerror=e=>{
      clearTimeout(timer);
      if(e.message)reject(Error(e.message));
      else resolve(false); // The server may predate the worker bundle.
    };
  }).catch(reason=>{worker.terminate();throw reason;});
  if(supported)return Object.assign(worker,supported);
  worker.terminate();
  console.warn("Render worker unavailable. Playing on the main thread.");
}

export function useWebGPU(params:URLSearchParams,available:boolean){
  if(params.has("webgpu"))return params.get("webgpu")==="1";
  // Keep the explicit WebGL experiment switches usable for A/B tests.
  return available&&!["gpu","gpuActors","gpuEffects","gpuVisibility"].some(key=>params.has(key));
}

// A single canvas and map cache live for the whole report. Never send
// combat packets, scene graphs or framebuffer copies through the UI thread.
export function gameBridge(canvas:HTMLCanvasElement,fail:(error:Error)=>void,worker:Worker & {webgpu?:boolean}){
  const post=(message:GameRequest,transfer:Transferable[]=[])=>worker.postMessage(message,transfer);
  let chapter=0,revision=0;
  let timing:((samples:number[])=>void)|undefined;
  let inspect:((counts:VisibilityCounts)=>void)|undefined;
  let present:((frame:GameSnapshot)=>void)|undefined;
  type Waiter<T>={resolve:(value:T)=>void;reject:(reason:Error)=>void};
  const maps=new Map<number,Waiter<TerrainCover>>();
  const resident=new Set<string>();
  let ready:Waiter<void>|undefined;
  let failure:Error|undefined;
  function failed(reason:Error){
    if(failure)return;
    failure=reason;
    worker.terminate();
    for(const pending of maps.values())pending.reject(reason);
    maps.clear();
    ready?.reject(reason);
    ready=undefined;
    fail(reason);
  }
  worker.onerror=e=>failed(Error(e.message||"Render worker failed"));
  worker.onmessageerror=()=>failed(Error("Unreadable render worker message"));
  worker.onmessage=({data}:MessageEvent<GameReply>)=>{
    if(data.op==="error"){failed(Error(data.message));return;}
    if(data.op==="map"){
      maps.get(data.map)?.resolve(terrainCover(data.cells));
      maps.delete(data.map);
      return;
    }
    if(data.id!==chapter)return;
    if(data.op==="timing"){timing?.(data.samples);return;}
    if(data.op==="visibility"){inspect?.(data.counts);return;}
    if(data.op==="ready"){canvas.dataset.gpu=data.gpu;ready?.resolve();ready=undefined;return;}
    if(data.revision!==revision)return;
    // The producer only allows one outstanding notification. It renders
    // freely while a busy editor is handling (or hasn't even seen) it.
    present?.(data);
    post({op:"ack",id:data.id,revision:data.revision});
  };
  const output=canvas.transferControlToOffscreen();
  const params=new URLSearchParams(globalThis.location?.search);
  const webgpu=useWebGPU(params,!!worker.webgpu);
  post({op:"canvas",canvas:output,webgpu,compare:params.get("compareWebGPU")==="1"},[output]);
  return {
    canvas,
    terrain(info:WorldData,files:Assets){
      if(failure)throw failure;
      post({op:"terrain",info,files},[...new Set([...files.values()].map(b=>b.buffer as ArrayBuffer))]);
    },
    world(info:WorldData,files:Assets,occlusion:boolean){
      if(failure)throw failure;
      const cover=new Promise<TerrainCover>((resolve,reject)=>maps.set(info.world.map,{resolve,reject}));
      const buffers=new Set<ArrayBuffer>();
      for(const bytes of files.values())buffers.add(bytes.buffer as ArrayBuffer);
      post({op:"world",info,files,occlusion},[...buffers]);
      return cover;
    },
    open(config:Omit<GameChapter,"assets">,files:Assets,show:(frame:GameSnapshot)=>void,sample?:(samples:number[])=>void){
      if(failure)throw failure;
      const assets:Assets=new Map();
      for(const key of config.data.resources)if(!resident.has(key)){
        const bytes=files.get(key);
        if(!bytes)throw Error("Missing chapter asset "+key);
        assets.set(key,bytes);resident.add(key);
      }
      const id=++chapter;
      let priorMini:MiniView|undefined;
      let prior:GameInput|undefined;
      revision=0;present=show;timing=sample;
      post({op:"open",id,chapter:{...config,assets}});
      return {
        minimap(surface:HTMLCanvasElement){
          const mini=surface.transferControlToOffscreen();
          post({op:"minimap",id,canvas:mini},[mini]);
        },
        miniView(view?:MiniView){
          if(sameMini(view,priorMini))return;
          priorMini=view;
          post({op:"miniView",id,view});
        },
        prepare(){
          if(failure)throw failure;
          return new Promise<void>((resolve,reject)=>{
            ready={resolve,reject};
            post({op:"prepare",id});
          });
        },
        view(input:GameInput,at:number|undefined,play:boolean){
          if(at!==undefined)revision++;
          else if(prior&&sameView(input,prior))return;
          prior=input.props.length?undefined:input;
          post({op:"view",id,revision,input,at,play});
        },
        motion(motion:CameraMotion,timeStamp=performance.now()){
          // Include UI queueing delay in the input-to-submission graph.
          post({op:"motion",id,motion,at:performance.timeOrigin+timeStamp});
        },
        observe(pose?:ObserverView,update?:(counts:VisibilityCounts)=>void){
          inspect=update;post({op:"observe",id,pose});
        },
        pause(){revision++;post({op:"pause",id});},
        dispose(){revision++;present=inspect=timing=undefined;ready?.resolve();ready=undefined;post({op:"dispose",id});}
      };
    }
  };
}
export type GameBridge=ReturnType<typeof gameBridge>;
