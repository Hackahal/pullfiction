import {Vector3} from "three";
import type {CameraMode} from "./replay-camera.ts";
import type {Overhead} from "./bookmarks.ts";
import type {TerrainCover} from "./terrain-cover.ts";

export type Departure={
  eye:Vector3;aim:Vector3;map:number;mode?:CameraMode;overhead?:Overhead;
};

// Carry the previous bearing and zoom. A free camera can be looking up
// from underground or have its pivot just in front of the lens.
export function arrivalOffset(from:Departure){
  const offset=from.eye.clone().sub(from.aim);
  const length=offset.length();
  if(!length)return new Vector3(-38,0,45);
  if(from.mode==="fly"||offset.z<.05*length){
    const yaw=Math.atan2(offset.y,offset.x);
    offset.set(Math.cos(yaw),Math.sin(yaw),.85).setLength(Math.max(45,Math.min(length,100)));
  }
  return offset;
}

// Movement uses real time. Both endpoints are fixed for the duration of
// the shot, independently of combat time and the number of frames drawn.
export function pullCamera(from:Departure,map:number,destination:Vector3,offset:Vector3,
                           terrain:TerrainCover["rangeAt"],quick=false){
  const start=from.aim.clone(),eye=from.eye.clone();
  if(from.overhead){
    start.set(from.overhead.x,from.overhead.y,start.z);
    eye.copy(start).add(offset);
  }
  const end=destination.clone(),landing=end.clone().add(offset);
  const distance=start.distanceTo(end);
  const remote=from.map!==map||distance>540||Math.abs(start.z-end.z)>135;
  const span=Math.max(distance,eye.distanceTo(landing));
  const duration=remote?460:span<2?0:Math.min(2350,260+120*Math.sqrt(span))*(quick ? .65 : 1);
  // A separate instance or a portal has no traversable space in between.
  // Dissolve into a short descent at the destination instead of crossing void.
  if(remote){
    start.copy(end);
    eye.copy(landing).addScaledVector(offset,.16);
  }
  const underground=(p:Vector3)=>(terrain(p.x,p.y)?.low??-Infinity)>p.z+5;
  let lift=remote?0:Math.min(118,distance*.36+Math.abs(start.z-end.z)*.35);
  if(!remote&&!from.overhead){
    if(underground(start)||underground(end))lift=Math.min(lift,8);
    else{
      // Check the existing terrain height index once per trip. Raise the
      // arc over intervening ridges without snapping the camera each frame.
      const probe=new Vector3();
      for(let i=1;i<32;i++){
        const u=i/32;
        probe.lerpVectors(eye,landing,u);
        const ridge=terrain(probe.x,probe.y)?.high;
        if(ridge!==undefined)lift=Math.max(lift,Math.min(150,(ridge+5-probe.z)/(4*u*(1-u))));
      }
    }
  }
  function sample(ms:number,outEye:Vector3,outAim:Vector3){
    const t=duration?Math.min(1,Math.max(0,ms/duration)):1;
    const u=t*t*(3-2*t);
    outAim.lerpVectors(start,end,u);
    outEye.lerpVectors(eye,landing,u);
    outEye.z+=4*u*(1-u)*lift;
    return t===1;
  }
  return {duration,remote,sample,destination:end};
}
