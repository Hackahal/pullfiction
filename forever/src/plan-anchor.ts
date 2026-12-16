import type {Anchor,Layer,Mark,Point} from "./plan-document.ts";
import type {Floor} from "./plan-ink.ts";
import type {PositionAt} from "./plan-review.ts";
import type {Evidence,Window} from "./plan-timing.ts";
import {clipContains} from "./plan-selection.ts";
import {atTime} from "./hud-data.ts";
import type {Aura} from "./hud-combat.ts";
import type {Unit} from "./log.ts";

export type Center={name:string;id?:number;dead?:boolean;expires?:number;stacks?:number;priority?:boolean}&(
  {point:Point;kind:"observed"|"interpolated";reason?:undefined}|
  {reason:string;point?:undefined;kind?:undefined});

// A dispel stops the marker, but never changes the deadline players faced.
// A first stack observation is not evidence of when the spell was applied.
function auraDeadline(a:Aura,t:number,duration:number|undefined){
  if(!duration||duration<=0)return;
  const start=a.refresh.findLast(ms=>ms<=t)??(a.first==="stack"?undefined:a.start);
  if(start!==undefined&&start+duration>t)return start+duration;
}

// These bands describe crowding, not a guarantee of surviving a hit.
const bands=[
  {color:"#55edac",opacity:.42},{color:"#ffe06e",opacity:.55},
  {color:"#ff973e",opacity:.72},{color:"#ff5058",opacity:.88},
  {color:"#b2bdcc",opacity:.38}
];
export function densityStyle(count:number|undefined){
  return bands[count===undefined?4:count===0?0:count<=2?1:count<=4?2:3];
}

export function bearerLayer(layer:Layer){
  const t=layer.rule.trigger;
  return (t.kind==="buff"||t.kind==="debuff")&&t.subject.kind!=="boss";
}

// Keep the authored example in the portable file. Match a new roster and
// creature instances once per recording. Never reuse the previous pull's IDs.
export function anchorResolver(e:Evidence,at:PositionAt){
  const players=new Map<number,Unit>(),bosses=new Map<number,Unit[]>();
  const roster=new Map(e.stats.actors.map(p=>[p.id,p.name]));
  const names=new Map<string,number[]>();
  for(const [id,name] of roster)names.set(name,[...(names.get(name)??[]),id]);
  for(const u of e.scene.units){
    if(u.type==="Player")players.set(u.id,u);
    if(u.type==="NPC")bosses.set(u.entry,[...(bosses.get(u.entry)??[]),u]);
  }
  const cache=new Map<Unit,Center>();
  let time=NaN;
  function locate(u:Unit,name:string,t:number):Center{
    if(t!==time){time=t;cache.clear();}
    const cached=cache.get(u);
    if(cached)return cached;
    const pose=at(u,t);
    const center:Center=!pose||pose.kind==="unknown"?
      {name,id:u.id,reason:pose?"Position gap · "+pose.reason:"No position"}:
      {name,id:u.id,kind:pose.kind,dead:pose.deadSince!==undefined,point:[pose.x,pose.y,pose.z]};
    cache.set(u,center);
    return center;
  }
  function player(id:number,t:number):Center{
    const name=roster.get(id),unit=players.get(id);
    return name&&unit?locate(unit,name,t):{name:name??"Aura bearer",reason:"No movement track"};
  }
  function one(anchor:Anchor,t:number,w?:Window):Center{
    if(anchor.kind==="density")return {name:"Raid density",reason:"Follows the whole raid"};
    if(anchor.kind==="affected"){
      return w?.actor?player(w.actor,t):{name:"Aura bearer",reason:"No matching player aura"};
    }
    if(anchor.kind==="player"){
      const ids=names.get(anchor.name);
      if(ids?.length===1)return player(ids[0],t);
      return {name:anchor.name,reason:ids?"Ambiguous player name":"Absent from this pull"};
    }
    const units=bosses.get(anchor.entry);
    if(!units?.length)return {name:"Boss",reason:"No matching creature"};
    const name=e.stats.combat.names[units[0].id]??"Boss";
    if(units.length===1)return locate(units[0],name,t);
    const located=units.map(u=>locate(u,name,t)).filter(c=>c.point);
    return located.length===1?located[0]:{name,reason:located.length?"Multiple matching creatures":"No position"};
  }
  function current(anchor:Anchor,t:number,layer:Layer,windows:Window[]):Center[]{
    if(anchor.kind==="density")return Array.from(roster.keys(),id=>player(id,t)).filter(c=>!c.dead);
    if(anchor.kind!=="affected")return [one(anchor,t)];
    if(!bearerLayer(layer))return [{name:"Aura bearer",reason:"Link a player aura to this layer"}];
    const active=new Map<number,Center>();
    for(const w of windows)if(w.actor&&clipContains(w,t,e.scene.duration)&&
      !(w.exclusiveEnd&&!w.clippedEnd&&w.end===t)&&!active.has(w.actor))
    {
      const spell=anchor.dispelFirstWith;
      const priority=spell!==undefined&&e.stats.combat.units[w.actor]?.auras.some(a=>
        a.harmful&&a.spell===spell&&a.start<=t&&t<a.end);
      // A layer's lead/tail can extend past the aura. Use the actual aura for
      // its stack count and removal, even when seeking backwards in a loop.
      const trigger=layer.rule.trigger;
      const aura=anchor.timer&&(trigger.kind==="debuff"||trigger.kind==="buff")?
        e.stats.combat.units[w.actor]?.auras.find(a=>a.harmful===(trigger.kind==="debuff")&&
          a.spell===trigger.spell&&a.start<=t&&t<a.end):undefined;
      const stacks=aura?atTime(aura.changes,t)?.[1]:undefined;
      const expires=anchor.timer==="duration"&&aura?
        auraDeadline(aura,t,e.stats.combat.spells[aura.spell]?.durationMs):
        anchor.timer?(aura?.last==="unknown"?undefined:aura?.end):
        w.open||w.clippedEnd?undefined:w.end;
      active.set(w.actor,{...one(anchor,t,w),priority,expires,stacks});
    }
    return active.size?[...active.values()]:[one(anchor,t)];
  }
  // Match the horizontal radius of the drawn ring. Cache each player's
  // position once per frame even when several bearers check the same raid.
  function nearby(center:Center,t:number,radius:number){
    if(!center.point||center.dead||center.id===undefined)return;
    let count=0,missing=false;
    for(const id of roster.keys()){
      if(id===center.id)continue;
      const other=player(id,t);
      if(other.dead)continue;
      if(!other.point){missing=true;continue;}
      const dx=center.point[0]-other.point[0],dy=center.point[1]-other.point[1];
      if(dx*dx+dy*dy<=radius*radius)count++;
    }
    // With partial coverage this is a lower bound. Never claim a clear ring.
    return missing&&!count?undefined:count;
  }
  function clearance(center:Center,t:number,radius:number){
    const count=nearby(center,t,radius);
    return count===undefined?"unknown":count?"near":"clear";
  }
  return {one,current,nearby,clearance};
}

// Preserve the world direction of a path. Terrain height at the destination
// can differ for each vertex. Reject a partial move if a vertex has no floor.
export function atCenter(mark:Mark,point:Point,floor:Floor):Mark|undefined{
  if(mark.to&&mark.anchor?.kind==="boss"&&mark.anchor.tip)return {...mark,to:point};
  const result={...mark,point};
  const shift=([x,y]:Point):Point|undefined=>{
    const u=point[0]+(x-mark.point[0]),v=point[1]+(y-mark.point[1]),z=floor(u,v);
    if(z!==undefined)return [u,v,z];
  };
  if(mark.to){
    result.to=shift(mark.to);
    if(!result.to)return;
  }
  if(mark.shape){
    const points:Point[]=[];
    for(const p of mark.shape.points){
      const q=shift(p);
      if(!q)return;
      points.push(q);
    }
    result.shape={...mark.shape,points};
  }
  return result;
}
