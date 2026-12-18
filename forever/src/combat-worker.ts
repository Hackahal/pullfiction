import {expandBody} from "./replay-bodies.ts";
import {particleMode,type ParticleMode} from "./particle-sprites.ts";
import {renderWorker} from "./game-worker.ts";
import {homeWorker} from "./home-worker.ts";
import {Camera,Scene as Stage,Texture} from "three";
import {actors} from "./actors.ts";
import {prepareFrame} from "./frame.ts";
import {CombatFrame} from "./combat-frame.ts";
import type {Scene} from "./scene.ts";

export type Setup={particles?:ParticleMode;lane:number;lanes:number;retain:string[];scene:Scene;playback:Parameters<typeof prepareFrame>[1];models:Map<string,Uint8Array>};
export type Job={t:number;eye:number[];buffer?:ArrayBuffer;trace?:boolean};
export type Reply={ready:true}|{t:number;buffer:ArrayBuffer;ms?:number;started?:number};

function simulation({scene,playback,models,lane,lanes,particles="cpu"}:Setup){
  const at=prepareFrame(scene,playback);
  const camera=new Camera();
  // Only model data is used for simulation. Texture decoding, material
  // animation and WebGL ownership stay with the visible renderer.
  const texture=new Texture();
  const cast=actors(new Stage(),scene,key=>{
    const model=models.get(key);
    if(!model)throw Error("Missing simulation model "+key);
    return model;
  },()=>texture,at.displayMotionAt,at.displayAt,undefined,undefined,particles!=="cpu");
  return ({t,eye,buffer}:Job)=>{
    const packet=new CombatFrame(true,buffer);
    packet.lane=lane;packet.lanes=lanes;
    camera.quaternion.fromArray(eye);
    cast.begin(packet);
    for(const {unit,pose} of at(t))if(pose.kind!=="unknown")cast.show(unit,pose,camera);
    cast.finish(t,camera);
    return packet.buffer;
  };
}

let run:ReturnType<typeof simulation>;
let previous=new Map<string,Uint8Array>();
if(location.search==="?flight")homeWorker();
else if(location.search==="?render")renderWorker();
else self.onmessage=({data}:MessageEvent<Setup|Job>)=>{
  if("scene" in data){
    // Keep only the intersection of successive chapters. Scene-specific
    // motion, sockets, histories and render pools always start fresh.
    for(const [key,model] of data.models)if(data.scene.bodyKeys?.[key])
      data.models.set(key,expandBody(model));
    for(const key of data.retain){
      const bytes=previous.get(key);
      if(!bytes)throw Error("Missing retained model "+key);
      data.models.set(key,bytes);
    }
    previous=data.models;
    particleMode(data.particles??"cpu");
    run=simulation(data);
    self.postMessage({ready:true});
  }else{
    const start=data.trace?performance.now():0;
    const buffer=run(data);
    const ms=data.trace?performance.now()-start:undefined;
    self.postMessage({t:data.t,buffer,ms,started:data.trace?performance.timeOrigin+start:undefined},{transfer:[buffer]});
  }
};
