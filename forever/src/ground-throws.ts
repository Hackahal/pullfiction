import { distance, fit } from "./ground-fit.ts";
import type { Landing, Point } from "./hyjal-ground.ts";
import type { readPull } from "./log.ts";
import { compileTrack } from "./track.ts";

type Actor={id:number;instance:number};
type Row=Record<string,unknown>;
type Release={start:number;emit:(point:Landing)=>void};
type Hit={at:number;target:Actor;point?:Point};
type Group={source:Actor;spell:number;casts:Release[];hits:Hit[]};
const key=(a:Actor)=>a.id+":"+a.instance;

// Build 71346: all direct damage selectors (16,0) on visual 148 use a
// fixed five-yard SpellRadius. Other grenades range from 3 to 10 yards.
// The shared missile alone does not establish a radius or a destination.
const speedYardsPerSecond=14, radius=5;
export function isGroundThrow(visual:unknown,speed:unknown,selectors:Row[]) {
  const [s]=selectors;
  return visual===148 && speed===speedYardsPerSecond && selectors.length===1 && s.index===0 &&
    s.effect===2 && s.a===16 && s.b===0 && s.chain===0 && s.trigger===0;
}

export function groundThrows(pull:ReturnType<typeof readPull>) {
  const groups=new Map<string,Group>();
  function add(source:Actor,spell:number,t:number,e:Row,target:Actor|undefined,emit:(point:Landing)=>void) {
    const k=key(source)+":"+spell;
    let group=groups.get(k);
    if (!group) groups.set(k,group={source,spell,casts:[],hits:[]});
    if (e.type==="cast" && (e.targetID===-1 || e.targetID==null)) group.casts.push({start:t,emit});
    if (e.type!=="damage" || !target || source===target || e.isAoE!==true || e.tick ||
        typeof e.amount!=="number" || !(e.amount>0) || [0,7,8,10,13,14].includes(Number(e.hitType))) return;
    // Use the victim observation on this row, even when the log aliases
    // two NPCs to one instance and the actor track has a conflict.
    const {x,y}=e;
    const point=e.resourceActor===2 && typeof x==="number" && typeof y==="number" &&
      Number.isFinite(x+y) && (x || y) ? {x:y/100,y:-x/100} : undefined;
    group.hits.push({at:t,target,point});
  }
  function resolve(missing:(spell:number)=>void) {
    if (!groups.size) return;
    const units=new Map(pull.units.map(u=>[key(u),u]));
    for (const {source,spell,casts,hits} of groups.values()) {
      const unit=units.get(key(source));
      if (!unit) continue;
      const pose=compileTrack(unit.track,unit.type==="NPC");
      // Same 50 ms splash grouping as hyjal-ground. Observed throws can
      // split one damage batch across several adjacent milliseconds.
      const batches:Hit[][]=[];
      for (const hit of hits) {
        const last=batches.at(-1);
        if (last && hit.at-last[0].at<=50) last.push(hit);
        else batches.push([hit]);
      }
      // A single cast can fit two batches, or two casts can fit one
      // batch. Reject both ambiguities independently of iteration order.
      const candidates=new Map<Release,Landing[]>();
      const counts=new Map<number,number>();
      for (const batch of batches) {
        const at=batch[0].at;
        const points=batch.flatMap(h=>h.point?[h.point]:[]);
        if (points.length!==batch.length || new Set(batch.map(h=>key(h.target))).size<2 ||
            !points.some(p=>p.x!==points[0].x || p.y!==points[0].y)) continue;
        for (const cast of casts) {
          const {start}=cast;
          if (start>=at || at>=pull.duration || unit.deaths?.some(d=>d.start<=start && start<d.end)) continue;
          const origin=pose(start);
          if (origin.kind!=="observed") continue;
          const range=speedYardsPerSecond*(at-start)/1000;
          if (Math.abs(distance(origin,points[0])-range)>radius) continue;
          const {point,error}=fit(points,origin,range);
          if (error>radius) continue;
          const list=candidates.get(cast) ?? [];
          list.push({...point,at,estimated:true,splashRadius:radius,method:"throw time and splash"});
          candidates.set(cast,list);
          counts.set(at,(counts.get(at)??0)+1);
        }
      }
      for (const cast of casts) {
        const list=candidates.get(cast);
        if (list?.length===1 && counts.get(list[0].at)===1) cast.emit(list[0]);
        else missing(spell);
      }
    }
  }
  return {add,resolve};
}
