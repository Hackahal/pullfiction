import type {Cue} from "./cues.ts";
import type {Unit} from "./log.ts";
import type {Visual} from "./spell-visuals.ts";
import {compileTrack} from "./track.ts";
import type {Scene} from "./scene.ts";
import type {WorldGroup} from "./world.ts";
import {localToWorld,type Placement} from "./placements.ts";

export type LavaHit={t:number;x:number;y:number};
export type Vent={x:number;y:number;z:number};

// The lair uses the same material for the bottom and steep sides of
// each fissure. Only upward-facing triangles can vent lava.
export function fissureVents(group:Pick<WorldGroup,"indices"|"positions"|"materials"|"batches">,placement:Placement){
  const vents:Vent[]=[];
  const vertex=(i:number)=>{
    const offset=group.indices[i]*3;
    return localToWorld(placement,group.positions.subarray(offset,offset+3));
  };
  for(const {start,count,material} of group.batches){
    if(group.materials[material].textures[0]!=="__classic/128581.blp")continue;
    for(let i=start;i<start+count;i+=3){
      const a=vertex(i),b=vertex(i+1),c=vertex(i+2);
      const x=b[0]-a[0],y=b[1]-a[1],z=b[2]-a[2],u=c[0]-a[0],v=c[1]-a[1],w=c[2]-a[2];
      const up=x*v-y*u;
      if(up<=.65*Math.hypot(y*w-z*v,z*u-x*w,up))continue;
      vents.push({x:(a[0]+b[0]+c[0])/3,y:(a[1]+b[1]+c[1])/3,z:(a[2]+b[2]+c[2])/3});
    }
  }
  return vents;
}

// 1297431 is environmental damage with no visual kit. Its resource
// coordinates belong to the victim, not to an emitter in the room.
export function lavaHits(events:readonly unknown[],start:number):LavaHit[]{
  const hits:LavaHit[]=[];
  for(const event of events){
    if(!event||typeof event!=="object")continue;
    const {type,abilityGameID,timestamp,resourceActor,x,y}=event as Record<string,unknown>;
    if(type==="damage"&&abilityGameID===1297431&&resourceActor===2&&
       typeof timestamp==="number"&&typeof x==="number"&&typeof y==="number"&&(x||y))
      hits.push({t:timestamp-start,x:y/100,y:-x/100});
  }
  return hits;
}

export function eruptionWaves(data:Pick<Scene,"map"|"units"|"cues"|"lavaHits">,vents:Vent[]){
  if(data.map!==249||!vents.length)return [];
  const boss=data.units.find(u=>u.entry===10184);
  if(!boss)return [];
  const at=compileTrack(boss.track,true);
  const roars=data.cues.filter(c=>c.id===boss.id&&c.instance===boss.instance&&c.spell===22686&&c.kind==="cast");
  return roars.map(({t})=>{
    const pose=at(t);
    const origin=pose.kind==="unknown"?boss.track.samples.findLast(s=>s.t<=t)??boss.track.samples[0]:pose;
    const hits=data.lavaHits?.filter(h=>h.t>=t&&h.t<t+4000)??[];
    // The log only reports cracks that hit someone. Estimate the rest
    // from the outward progression (~34 yd/s), even on a clean dodge.
    const delays=vents.map(({x,y})=>{
      const radial=origin?Math.hypot(x-origin.x,y-origin.y)/34:0;
      let delay=radial;
      let nearest=6;
      for(const hit of hits){
        const distance=Math.hypot(x-hit.x,y-hit.y);
        if(distance>=nearest)continue;
        const weight=Math.min(1,(6-distance)/3);
        delay=radial*(1-weight)+weight*((hit.t-t)/1000);
        nearest=distance;
      }
      return delay;
    });
    return {start:t,end:t+1000*(Math.max(...delays)+1.2),delays};
  });
}

// WCL reports horizontal coordinates. The client places kit 267634's
// nine fire patches 25 yards below the airborne dragon. Bound flight
// with actual air attacks and ground-only releases, never a pull timer.
export function onyxiaFlight(unit:Unit,cues:Cue[]){
  const own=cues.filter(c=>c.id===unit.id&&c.instance===unit.instance);
  const air=own.filter(c=>c.spell===18392||c.spell===1297517);
  if(!air.length)return;
  const first=air[0].t,last=air.at(-1)!.t;
  const ground=own.filter(c=>[19983,18435,15847,18500,22686,19633].includes(c.spell));
  const before=ground.findLast(c=>c.t<first)?.t??0;
  const after=ground.find(c=>c.t>last)?.t;
  // The run to the takeoff point is grounded. Work backwards from
  // the first fireball to the last sustained movement across the room.
  const samples=unit.track.samples;
  const edge=samples.findLast(s=>s.t<=first);
  const left=edge&&samples.findLast(s=>s.t>=before&&s.t<edge.t&&Math.hypot(s.x-edge.x,s.y-edge.y)>12);
  const rise=Math.max(before,(left?.t??first)-2200);
  const land=after===undefined?Infinity:Math.max(last,after-3500);
  return (t:number)=>{
    const a=Math.max(0,Math.min(1,(t-rise)/2200,(land+2200-t)/2200));
    return 25*a*a*(3-2*a);
  };
}

// The delays are relative to one launch transform. Sampling the moving
// actor at each patch's start would advance the fire twice as far.
export function breathPatch(v:Visual,cues:Cue[],unit:Unit){
  if(v.kit!==267634||v.spell!==1297517||!v.offset||v.plantedAt===undefined)return;
  const cast=cues.findLast(c=>c.t<=v.start&&c.spell===v.spell&&c.kind==="cast"&&c.id===v.id&&c.instance===v.instance);
  if(!cast||v.start-cast.t>5000)return;
  const a=unit.track.samples.findLast(s=>s.t<=cast.t);
  if(!a||cast.t-a.t>2000)return;
  const b=unit.track.samples.find(s=>s.t>=cast.t+4000&&s.t<=cast.t+5500);
  const angle=b&&Math.hypot(b.x-a.x,b.y-a.y)>40?Math.atan2(b.y-a.y,b.x-a.x):a.facing;
  if(angle==null)return;
  const [dx,dy]=v.offset;
  return {x:a.x+dx*Math.cos(angle)-dy*Math.sin(angle),y:a.y+dx*Math.sin(angle)+dy*Math.cos(angle)};
}
