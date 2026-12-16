import {Vector4,type Camera} from "three";
import type {Obstacle} from "./plate-layout.ts";
import type {Orbit} from "./bookmarks.ts";
import type {Positioned,prepareFrame} from "./frame.ts";
import type {Unit} from "./log.ts";

type Point={x:number;y:number};
type Sample=ReturnType<ReturnType<typeof prepareFrame>["positionAt"]>;
const clip=new Vector4();

// Do the perspective divide only in front of the camera. Dividing by a
// negative w would send a player behind the left shoulder to the right.
export function screenTarget(camera:Camera,p:Point&{z:number},width:number,height:number){
  clip.set(p.x,p.y,p.z,1).applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix);
  const x=clip.x*width/2,y=-clip.y*height/2;
  const behind=clip.w<=0;
  if(behind||Math.abs(clip.z)>clip.w){
    const len=Math.hypot(x,y);
    const reach=2*Math.hypot(width,height);
    return {x:width/2+(len?x*reach/len:0),y:height/2+(len?y*reach/len:reach),behind};
  }
  return {x:width/2+x/clip.w,y:height/2+y/clip.w,behind};
}

// Cache the unoccupied rectangles for one badge size. Subdivide only on
// window edges, so a moving camera never has to read DOM geometry.
export function openSpace(width:number,height:number,w:number,h:number,obstacles:readonly Obstacle[]){
  const x=w/2+6,y=h/2+6;
  let free=[{l:x,t:42+y,r:width-x,b:height-y}];
  for(const a of obstacles){
    const left=a.left-x,right=a.left+a.width+x,top=a.top-y,bottom=a.top+a.height+y;
    const next:typeof free=[];
    for(const box of free){
      const {l,t,r,b}=box;
      if(r<=left||l>=right||t>=bottom||b<=top){next.push(box);continue;}
      if(l<left)next.push({l,t,r:left,b});
      if(r>right)next.push({l:right,t,r,b});
      if(t<top)next.push({l:Math.max(l,left),t,r:Math.min(r,right),b:top});
      if(b>bottom)next.push({l:Math.max(l,left),t:bottom,r:Math.min(r,right),b});
    }
    free=next;
  }
  return (point:Point)=>{
    let best=Infinity,place:Point|undefined;
    for(const {l,t,r,b} of free){
      if(r<l||b<t)continue;
      const x=Math.max(l,Math.min(r,point.x)),y=Math.max(t,Math.min(b,point.y));
      const d=(x-point.x)**2+(y-point.y)**2;
      if(d<best){best=d;place={x,y};if(!d)break;}
    }
    return place;
  };
}

export function translatedOrbit(view:Orbit,aim:Orbit["aim"]):Orbit{
  const [x,y,z]=view.eye;
  return {aim,eye:[x+aim[0]-view.aim[0],y+aim[1]-view.aim[1],z+aim[2]-view.aim[2]]};
}

export function gapLabel(p:Sample){
  if(!p)return "No position track";
  if(p.kind!=="unknown")return "";
  switch(p.reason){
    case "floor":case "unsupported-floor":case "floor-step":return "Unverified floor";
    case "teleport":return "Teleport gap";
    case "building":case "prop":return "Blocked path";
    case "conflict":return "Conflicting positions";
    case "displacement":return "Uncertain movement";
    case "outside":return "No position";
    default:return "Position gap";
  }
}

// Never jump to another unit with the same name or an unplaceable sample.
export function nextPosition(unit:Unit,t:number,at:(unit:Unit,ms:number)=>Sample){
  const samples=unit.track.samples;
  let lo=0,hi=samples.length;
  while(lo<hi){
    const mid=(lo+hi)>>1;
    if(samples[mid].t<=t)lo=mid+1;else hi=mid;
  }
  for(let i=lo;i<samples.length;i++){
    const ms=samples[i].t;
    const pose=at(unit,ms);
    if(pose&&pose.kind==="observed")return ms;
  }
}
export function centerHeight(pose:Positioned,height?:number){
  return pose.z+(pose.deadSince!==undefined ? .25 : Math.min(3,(height??2)*.5));
}
