import { Matrix4, Vector3 } from "three";
import type { Visual } from "./spell-visuals.ts";
import { BWR, CSL, CSR, CST } from "./effect-data.ts";

type Place=(key:string,slot:number,t:number,out:Matrix4)=>boolean;
export type Path=(t:number,out:Matrix4)=>Matrix4;
const radians=Math.PI/180;

// Boulder_Missile (165756) has a centered 800 ms revolution on clip 0.
// Clip 144 adds a two-unit vertical hop, amplified by the effect scale.
// Let the skeleton supply the only spin. The world transform just steers.
function rollingRadius(v:Visual){
  const [min,max]=v.scaleRange??[0,Infinity];
  return .26*Math.max(min,Math.min(v.scale,max));
}
export function rollingAnimation(v:Visual,elapsed:number){
  const revolutions=elapsed*v.roll!.speed/(1000*2*Math.PI*rollingRadius(v));
  // Rotation is a global sequence, translation is clip-local.
  const ms=800*revolutions;
  return {clip:0,ms,now:ms};
}

// A rolling summon follows the launch heading even after its caster turns.
// Evaluate from absolute replay time so particle history and seeks agree.
export function rollingPath(v:Visual,origin:[number,number,number],
    height:(x:number,y:number)=>number|undefined):Path|null {
  const r=v.roll!,z0=height(r.x,r.y);
  if(z0===undefined)return null;
  const dx=Math.cos(r.yaw),dy=Math.sin(r.yaw);
  const radius=rollingRadius(v);
  return (time,out)=>{
    const d=Math.max(0,Math.min(time,v.end)-v.start)*r.speed/1000;
    const x=r.x+d*dx,y=r.y+d*dy,z=height(x,y)??z0;
    out.makeRotationZ(r.yaw);
    return out.setPosition(x-origin[0],y-origin[1],z-origin[2]+(r.dust?0:radius));
  };
}

// Area-trigger projectiles have no homing socket. Use one uninterrupted
// trajectory across the birth and hold animation intervals.
export function areaFlight(path:NonNullable<Visual["travel"]>,origin:[number,number,number],
    height:(x:number,y:number)=>number|undefined):Path|null {
  const {from,to,arc,start,end}=path,z0=height(from.x,from.y),z1=height(to.x,to.y);
  if(z0===undefined||z1===undefined||end<=start)return null;
  const dx=to.x-from.x,dy=to.y-from.y,yaw=Math.atan2(dy,dx);
  return (time,out)=>{
    const p=Math.min(1,Math.max(0,(time-start)/(end-start)));
    const x=from.x+p*dx,y=from.y+p*dy,z=z0+(z1-z0)*p;
    const h=arc?z+4*(1-p)+p*(1-p)*Math.hypot(dx,dy)*.7:(height(x,y)??z)+2.25;
    return out.makeRotationZ(yaw).setPosition(x-origin[0],y-origin[1],h-origin[2]);
  };
}

// Prismatic Aegis uses motion 5069, a 20% arc with 200 degrees of
// roll. The second model follows the terrain under the same arc.
export function orbPath(v:Visual,place:Place,origin:[number,number,number],
    height:(x:number,y:number)=>number|undefined):Path|null {
  const orb=v.orb!,socket=new Matrix4(),source=v.id+":"+v.instance;
  if(!place(source,34,v.start,socket))return null;
  const from=new Vector3().setFromMatrixPosition(socket),endZ=height(orb.x,orb.y);
  if(endZ===undefined)return null;
  const to=new Vector3(orb.x-origin[0],orb.y-origin[1],endZ-origin[2]);
  const point=new Vector3(),length=from.distanceTo(to),roll=new Matrix4();
  const yaw=Math.atan2(to.y-from.y,to.x-from.x);
  return (time,out)=>{
    const p=Math.min(1,Math.max(0,(time-v.start)/(v.end-v.start)));
    point.lerpVectors(from,to,p);
    out.makeRotationZ(yaw);
    if(orb.shadow){
      point.z=(height(point.x+origin[0],point.y+origin[1])??endZ)-origin[2];
    }else{
      point.z+=4*p*(1-p)*length*.2;
      out.multiply(roll.makeRotationX(p*200*radians));
    }
    return out.setPosition(point);
  };
}

// Benilla's CMissile path is +X forward with the other axes based on
// world up. A shortest-arc rotation would also roll a pitched projectile.
const z=new Vector3(0,0,1);
export function missilePath(v:Visual,place:Place,homing:boolean,strict=false,
    world?:{origin:[number,number,number];height:(x:number,y:number)=>number|undefined}):Path|null {
  const m=v.missile!;
  const source=v.id+":"+v.instance;
  const socket=new Matrix4();
  function endpoint(key:string,slots:number[],at:number) {
    for (const slot of slots) if (place(key,slot,at,socket))
      return new Vector3().setFromMatrixPosition(socket);
  }
  // An authored slot wins. Otherwise follow the casting marker cascade,
  // including the ranged release on bodies which expose it.
  const markers=[CSL,CSR,CST];
  if (!m.point) markers.push(-1);
  const launch=v.attachment!==-1 ? [v.attachment,...markers] :
    m.ranged ? [BWR,35,36,...markers] : m.ranged===false ? markers : [-1];
  const destination=[m.attachment,15,19,-1];
  if (strict) {
    if (v.attachment!==-1) launch.length=1;
    destination.length=1;
  }
  const targetAt=(at:number)=>m.point ? undefined : endpoint(m.id+":"+m.instance,destination,at);
  function floorPoint({x,y}:{x:number;y:number}) {
    const height=world?.height(x,y);
    if (!world || height===undefined) return;
    const [ox,oy,oz]=world.origin;
    return new Vector3(x-ox,y-oy,height-oz);
  }
  // An observed ground launch is independent of casting sockets. Several
  // casts at one XY can disagree on facing without changing that origin.
  const from=m.point && m.origin ? floorPoint(m.origin) : endpoint(source,launch,v.start);
  let to:Vector3|undefined;
  if (m.point) {
    // Sample exactly the same floor as the planted impact. No unit socket
    // or intervening victim pose participates in a fixed destination.
    to=floorPoint(m.point);
  } else to=targetAt(v.end);
  if (!from || !to || from.distanceToSquared(to)<1e-8) return null;
  const length=from.distanceTo(to), span=v.end-v.start;
  // Integrate speedScalar = .2 + 2 * progress. Normalize distance to keep
  // the measured arrival instant, including when a target changes position.
  const progress=(u:number)=>m.motion===4659 ? u*(.2+u)/1.2 :
    m.motion===5084 ? u*(.4+7*u*u/3)/(.4+7/3) : u;
  // Fixed-clock samples of Benilla's remaining-distance integrator. Each
  // time maps to a pose independently of frame order, also for trail births.
  const count=homing && !m.point ? Math.max(1,Math.ceil(span/100)) : 1;
  const points=[from];
  for (let i=1;i<count;i++) {
    const actual=targetAt(v.start+span*i/count);
    if (!actual && strict) return null;
    const aim=actual ?? to;
    const a=progress((i-1)/count), b=progress(i/count);
    points.push(points[i-1].clone().lerp(aim,(b-a)/(1-a)));
  }
  points.push(to);
  const forward=new Vector3(), side=new Vector3(), up=new Vector3(), point=new Vector3();
  const rotation=new Matrix4();
  return (time,out)=>{
    const u=Math.min(1,Math.max(0,(time-v.start)/span)), p=progress(u);
    const i=Math.min(count-1,Math.floor(u*count));
    const a=progress(i/count), b=progress((i+1)/count);
    point.lerpVectors(points[i],points[i+1],(p-a)/(b-a));
    forward.subVectors(points[i+1],points[i]);
    if (forward.lengthSq()<1e-8) forward.subVectors(to,from);
    forward.normalize();
    side.crossVectors(z,forward);
    if (side.lengthSq()<1e-6) side.set(0,1,0);
    up.crossVectors(forward,side).normalize();
    side.crossVectors(up,forward).normalize();
    out.makeBasis(forward,side,up);
    // Closed-form subset of build 71346 SpellMissileMotion. Offsets are
    // in the travel frame. Only the model spins, never the homing axis.
    const seconds=u*span/1000;
    switch(m.motion) {
      case 13: case 38: case 4708: case 4900: {
        const height=m.motion===4708 ? .30 : m.motion===4900 ? .20 : .15;
        point.addScaledVector(up,4*p*(1-p)*length*height);
        if (m.motion===38) out.multiply(rotation.makeRotationY(seconds*360*radians));
        if (m.motion===4900) out.multiply(rotation.makeRotationX(p*200*radians));
        break;
      }
      case 5084: out.multiply(rotation.makeRotationX(seconds*500*radians)); break;
      case 5063: out.multiply(rotation.makeRotationZ(seconds*1080*radians)); break;
      case 5217: case 5218: {
        if (m.motion===5217) {
          const angle=((m.index ?? 0)*90+p*720)*radians, radius=.45*(1-p)**1.25;
          point.addScaledVector(up,radius*Math.cos(angle)).addScaledVector(side,radius*Math.sin(angle));
        }
        out.multiply(rotation.makeRotationX(seconds*250*radians));
      }
    }
    return out.setPosition(point);
  };
}
