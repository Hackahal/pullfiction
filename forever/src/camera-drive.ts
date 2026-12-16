import {Vector3} from "three";
import {flightStep,turn,type CameraMode} from "./replay-camera.ts";

// Key edges and mouse deltas travel independently of replay state, timing
// reports and HUD acknowledgements. All times below are wall milliseconds.
export type CameraMotion=
  | {kind:"keys";codes:string[]}
  | {kind:"look"|"orbit";dx:number;dy:number}
  | {kind:"zoom";delta:number};
export type CameraPose={epoch:number;eye:number[];aim:number[]};
type Anchor={cameraEpoch?:number;eye:number[];aim:number[];automatic?:CameraMode;height:number};

export class CameraDrive{
  readonly eye=new Vector3();
  readonly aim=new Vector3();
  readonly offset=new Vector3();
  private direction=new Vector3();
  private delta=new Vector3();
  private keys=new Set<string>();
  private epoch?:number;
  private mode?:CameraMode;
  private height=1;
  private last=0;
  get enabled(){return this.epoch!==undefined;}
  get moving(){return this.enabled&&this.mode==="fly"&&this.keys.size>0;}
  reset(){
    this.keys.clear();
    this.epoch=undefined;
  }
  sync(anchor:Anchor,now:number){
    this.height=Math.max(1,anchor.height);
    if(anchor.cameraEpoch===undefined){this.reset();return;}
    // An ordinary HUD refresh or seek must never rewind a moving camera.
    if(this.epoch===anchor.cameraEpoch)return;
    this.keys.clear();
    this.epoch=anchor.cameraEpoch;
    this.mode=anchor.automatic;
    this.eye.fromArray(anchor.eye);
    this.aim.fromArray(anchor.aim);
    this.offset.subVectors(this.eye,this.aim);
    this.last=now;
  }
  advance(now:number){
    if(!this.moving)return;
    const dt=Math.max(0,Math.min(.1,(now-this.last)/1000));
    this.last=Math.max(now,this.last);
    this.direction.copy(this.offset).normalize().negate();
    flightStep(this.direction,this.keys,dt,this.delta);
    this.eye.add(this.delta);
    this.aim.add(this.delta);
  }
  apply(motion:CameraMotion,now:number){
    if(!this.enabled)return;
    this.advance(now);
    const fly=this.mode==="fly";
    if(motion.kind==="keys"){
      if(!fly)return;
      this.keys.clear();
      for(const key of motion.codes)this.keys.add(key);
      this.last=now;
      return;
    }
    const length=this.offset.length()||5;
    if(fly){
      this.direction.copy(this.offset).normalize().negate();
      if(motion.kind==="look"){
        turn(this.direction,motion.dx,motion.dy);
        this.offset.copy(this.direction).multiplyScalar(-length);
      }else if(motion.kind==="zoom"){
        this.eye.addScaledVector(this.direction,-2*Math.sign(motion.delta));
      }
      this.aim.copy(this.eye).sub(this.offset);
      return;
    }
    if(motion.kind==="orbit"){
      // OrbitControls uses viewport height on both axes with WoW Z up.
      const k=2*Math.PI/this.height;
      const yaw=Math.atan2(this.offset.y,this.offset.x)-motion.dx*k;
      const min=this.mode==="orbit"?-Math.PI/2+Math.PI/180:.05;
      const pitch=Math.max(min,Math.min(Math.PI/2-1e-6,
        Math.atan2(this.offset.z,Math.hypot(this.offset.x,this.offset.y))+motion.dy*k));
      this.offset.set(Math.cos(yaw)*Math.cos(pitch),Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch)).multiplyScalar(length);
    }else if(motion.kind==="zoom"){
      this.offset.setLength(Math.min(400,Math.max(5,length*Math.pow(.95,-motion.delta*.01))));
    }
    this.eye.copy(this.aim).add(this.offset);
  }
  snapshot(eye:Vector3,aim:Vector3):CameraPose|undefined{
    if(this.epoch===undefined)return;
    return {epoch:this.epoch,eye:eye.toArray(),aim:aim.toArray()};
  }
}
