import {ChainHops} from "./projectile-events.ts";
import type {Scene} from "./scene.ts";
import type {Visual} from "./spell-visuals.ts";

type UnitShot=Visual & {missile:Extract<Visual["missile"],{id:number}>};

// Prepared chapters predate chain-aware flight matching. They have no
// SpellEffect table, but retain Ricochet's launch model and timed impact kit.
// Upgrade once before worker dispatch, leaving the saved recording intact.
export function restoreRicochet(scene:Pick<Scene,"visuals"|"cues">){
  const spell=1272758;
  const casts=scene.cues.filter(c=>c.kind==="cast"&&c.spell===spell);
  if(!casts.length)return;
  const records=scene.visuals.filter(v=>v.spell===spell);
  const remove=new Set<Visual>(),add:Visual[]=[];
  for(const [i,cast] of casts.entries()){
    const stop=casts[i+1]?.t??Infinity;
    const shots=records.filter((v):v is UnitShot=>
      !!v.missile && !v.missile.point && v.start>=cast.t && v.start<stop);
    if(!shots.length||shots.some(v=>v.id!==cast.id||v.instance!==cast.instance||
        v.start!==cast.t||v.missile.estimated||v.kit!==29086))continue;
    const template=shots[0],missile=template.missile;
    // Include witnessed misses, and recover legs dropped by the old
    // caster-to-victim distance check. Never create extra impact effects.
    const hits=new Map<string,{id:number;instance:number;t:number}>();
    for(const v of records)if(v.kit===269118&&!v.missile&&v.start>cast.t&&v.start<stop)
      hits.set(v.id+":"+v.instance,{id:v.id,instance:v.instance,t:v.start});
    for(const v of shots){
      const m=v.missile;
      hits.set(m.id+":"+m.instance,{id:m.id,instance:m.instance,t:v.end});
    }
    if(hits.size<2||hits.size>20||hits.size<shots.length)continue;
    const hops=new ChainHops();
    for(const {id,instance,t} of [...hits.values()].sort((a,b)=>a.t-b.t)){
      const hop=hops.origin(t);
      add.push({...template,...hop?.actor,start:hop?.t??cast.t,end:t,
        attachment:hop?missile.attachment:template.attachment,missile:{...missile,id,instance}});
      hops.arrive({id,instance},t);
    }
    for(const v of shots)remove.add(v);
  }
  if(add.length)scene.visuals=scene.visuals.filter(v=>!remove.has(v)).concat(add).sort((a,b)=>a.start-b.start);
}
