import type {prepareFrame} from "./frame.ts";
import type {Assignment,Layer,Mark,Strategy} from "./plan-document.ts";
import {readStrategy} from "./plan-document.ts";
import {resolveTiming,type Evidence,type Window} from "./plan-timing.ts";
import type {Raid} from "./raid.ts";
import {anchorResolver,bearerLayer,type Center} from "./plan-anchor.ts";

export type PositionAt=ReturnType<typeof prepareFrame>["positionAt"];
export type Bindings=Map<string,string[]>;
// A class/role hint is useful only when one unassigned player covers
// one unassigned slot. Never infer roster membership from proximity.
export function rosterSuggestions(slots:string[],bindings:Bindings,players:{name:string;role:string;hints:string[]}[]){
  const taken=new Set(slots.flatMap(slot=>bindings.get(slot)??[]));
  const candidates=new Map<string,string[]>(),uses=new Map<string,number>();
  const unique=new Set<string>(),duplicates=new Set<string>();
  for(const p of players){
    if(unique.has(p.name))duplicates.add(p.name);
    unique.add(p.name);
  }
  for(const slot of slots){
    if(bindings.get(slot)?.length)continue;
    const role=slot.replace(/\s+\d+$/,"").toLowerCase();
    const matches=players.filter(p=>!taken.has(p.name)&&
      [p.role,...p.hints].some(h=>h&&h.toLowerCase()===role)).map(p=>p.name);
    candidates.set(slot,matches);
    for(const name of matches)uses.set(name,(uses.get(name)??0)+1);
  }
  const result=new Map<string,string>();
  for(const [slot,names] of candidates){
    if(names.length===1&&uses.get(names[0])===1&&!duplicates.has(names[0]))result.set(slot,names[0]);
  }
  return result;
}
export type Reading={
  name:string;id?:number;reason?:string;dead?:true;
  center?:Center;
  position?:{kind:"observed"|"interpolated";distance:number;x:number;y:number;z:number;inside:boolean;between?:[number,number]};
};
export type Check={time?:number;details?:string;reason?:string;readings:Reading[]};
export type Review={bindings:Bindings;copies:{date:number;doc:Strategy;slots:[string,string[]][]}[]};
export function reviewKey(raid:Raid,fight:number,map:number,encounter:number){
  const c=raid.chapters.find(p=>p.id===fight);
  if(!raid.recording||!encounter||!c||c.encounterID!==encounter)return;
  return ["forever.review.v1",raid.recording,map,encounter,fight,c.start,c.duration].join(".");
}
export function readReview(raw:string,map:number,encounter:number):Review{
  const {copies,slots}=JSON.parse(raw);
  if(!Array.isArray(copies)||!Array.isArray(slots))throw Error("Invalid saved review");
  function parseSlots(list:unknown[]):Bindings{
    const bindings:Bindings=new Map();
    for(const entry of list){
      if(!Array.isArray(entry))throw Error("Invalid slot");
      const [name,players]=entry;
      if(typeof name!=="string"||!Array.isArray(players)||players.some(p=>typeof p!=="string"))throw Error("Invalid slot");
      bindings.set(name,[...new Set<string>(players)]);
    }
    return bindings;
  }
  return {bindings:parseSlots(slots),copies:copies.map(c=>{
    if(!Number.isSafeInteger(c.date))throw Error("Invalid revision");
    return {date:c.date,slots:[...parseSlots(c.slots)],doc:readStrategy(JSON.stringify(c.doc),map,encounter)};
  })};
}
export function assignee(a:Assignment){
  return "name" in a.who?a.who.name:a.who.kind==="raid"?"Whole raid":"Aura bearer";
}
export const canFollow=bearerLayer;
export function canRelease(layer:Layer){
  const t=layer.rule.trigger;
  return t.kind==="cast"||t.kind==="channel"||t.kind==="release";
}
export function assignedMarks(layers:Layer[]){
  return layers.flatMap(layer=>layer.marks.filter(m=>m.assignment).map(mark=>({layer,mark})));
}
export function destinations(layer:Layer){
  return layer.marks.filter(m=>m.assignment&&!m.to&&!m.shape);
}
// Earlier v3 plans use the drawn ring as the check boundary. New checks
// can specify an independent distance without drawing a ring on every slot.
export const tolerance=(m:Mark)=>m.assignment?.tolerance??m.radius;
export function setPositionChecks(layer:Layer,check:Assignment["check"],radius:number){
  if(check==="release"&&!canRelease(layer))throw Error("Choose a cast, channel or release first");
  if(check&&(!Number.isFinite(radius)||radius<=0||radius>1000))throw Error("Invalid radius");
  for(const mark of destinations(layer)){
    if(check){
      mark.assignment!.check=check;
      mark.assignment!.tolerance=radius;
    }else{
      delete mark.assignment!.check;
      delete mark.assignment!.tolerance;
    }
  }
}
export function reviewContext(e:Evidence,at:PositionAt,bindings:Bindings){
  const anchors=anchorResolver(e,at);
  const players=e.stats.actors;
  const units=new Map(e.scene.units.filter(u=>u.type==="Player").map(u=>[u.id,u]));
  const names=new Map<string,number[]>();
  for(const a of players)names.set(a.name,[...(names.get(a.name)??[]),a.id]);
  function named(name:string){
    const found=names.get(name);
    if(!found?.length)return {name,reason:"Absent from this pull"};
    if(found.length>1)return {name,reason:"Ambiguous player name"};
    return {name,id:found[0]};
  }
  function roster(layer:Layer,a:Assignment,w:Window):Reading[]{
    const who=a.who;
    switch(who.kind){
      case "player":return [named(who.name)];
      case "slot":return (bindings.get(who.name)??[]).map(named);
      case "raid":return players.map(({id,name})=>({id,name}));
      case "affected":{
        const actor=canFollow(layer)&&players.find(p=>p.id===w.actor);
        return actor?[{name:actor.name,id:actor.id}]:[];
      }
    }
  }
  function measure(r:Reading,time:number,mark:Mark):Reading{
    if(!r.id)return r;
    if(r.center?.reason)return {...r,reason:r.center.name+" · "+r.center.reason};
    if(r.center?.id===r.id)return {...r,reason:"Follows this player · No independent check"};
    const u=units.get(r.id);
    if(!u)return {...r,reason:"No movement track"};
    const death=u.deaths?.find(d=>time>=d.start&&time<d.end);
    if(death)return {...r,dead:true,reason:death.start===time?"Died at check":"Dead at this time"};
    const pose=at(u,time);
    if(!pose||pose.kind==="unknown")return {...r,reason:pose?"Position gap · "+pose.reason:"No position"};
    const {x,y,z,kind}=pose;
    const center=r.center?.point??mark.point;
    const distance=Math.hypot(x-center[0],y-center[1]);
    let between:[number,number]|undefined;
    if(kind==="interpolated"){
      const samples=u.track.samples;
      let lo=0,hi=samples.length;
      while(lo<hi){
        const mid=(lo+hi)>>>1;
        if(samples[mid].t<=time)lo=mid+1;else hi=mid;
      }
      if(!lo||lo===samples.length)return {...r,reason:"No bracketing observations"};
      between=[samples[lo-1].t,samples[lo].t];
    }
    return {...r,position:{kind:r.center?.kind==="interpolated"?"interpolated":kind,x,y,z,distance,inside:distance<=tolerance(mark)!,between}};
  }
  return (layer:Layer,mark:Mark,match?:ReturnType<typeof resolveTiming>):Check[]=>{
    const a=mark.assignment;
    const gap=(reason:string):Check=>({reason,readings:[]});
    if(!a)return [gap("No assignment")];
    if(mark.anchor?.kind==="affected"&&!canFollow(layer))return [gap("Link a player aura to this layer")];
    if(a.who.kind==="affected"&&!canFollow(layer))return [gap("Link a player aura to this layer")];
    if(a.check==="release"&&!canRelease(layer))return [gap("Link a cast or release to this layer")];
    if(a.check&&(!tolerance(mark)||mark.to||mark.shape))return [gap("Position checks require a destination ring or tolerance")];
    const {windows,reason}=match??(layer.rule.trigger.kind==="clips"?
      {windows:[{start:mark.start,end:mark.end} as Window],reason:undefined}:resolveTiming(layer.rule,e));
    if(!windows.length)return [gap(reason??"No matching event")];
    return windows.map(w=>{
      const time=a.check==="release"?w.release:a.check==="end"?w.end:w.start;
      if(time===undefined)return {...gap("No release"),details:w.note};
      if(a.check==="end"&&(w.open||w.clippedEnd))return gap(w.open?"End unobserved":"End beyond this pull");
      if(time<0||time>e.scene.duration||w.end<=w.start)return gap("Outside this pull");
      const list=roster(layer,a,w);
      if(!list.length)return {...gap(a.who.kind==="slot"?"Choose the roster for this slot":"No matching players"),time};
      const center=mark.anchor&&anchors.one(mark.anchor,time,w);
      return {time,details:w.note,readings:list.map(r=>{
        const row=center?{...r,center}:r;
        return a.check?measure(row,time,mark):row;
      })};
    });
  };
}

export type Comparison={mark:Mark;reading:Reading};
export type CheckGroup={time?:number;rows:Comparison[];reason?:string};

export function nearestOccurrence(windows:Window[],time:number){
  let best=Infinity,index=0;
  for(const [i,w] of windows.entries()){
    const distance=Math.max(0,w.start-time,time-w.end);
    if(distance<best){best=distance;index=i;}
  }
  return index;
}

// Keep exceptions and holes in the evidence visible on a short sheet.
// In each category preserve the plan's placement order.
export function reviewPriority({reading:r}:Comparison){
  if(r.reason)return 1;
  if(!r.position)return 5;
  if(r.position.kind==="interpolated")return r.position.inside?3:2;
  return r.position.inside?4:0;
}

// Resolve a linked layer once, then evaluate only the chosen occurrence.
// Simultaneous applications can have different bearers, so preserve the
// window identity even when their timestamps are identical.
export function layerReview(layer:Layer,e:Evidence,at:PositionAt,bindings:Bindings){
  const check=reviewContext(e,at,bindings);
  const marks=layer.marks.filter(m=>m.assignment);
  const clips=layer.rule.trigger.kind==="clips";
  const resolved=clips?undefined:resolveTiming(layer.rule,e);
  const windows=resolved?.windows??[];
  function occurrence(index:number){
    const window=windows[index];
    if(resolved&&windows.length&&!window)throw Error("Unknown layer occurrence");
    const match=window?{windows:[window]}:resolved;
    const groups=new Map<number|string,CheckGroup>();
    for(const mark of marks){
      const {time,reason,readings}=check(layer,mark,match)[0];
      const key=time??reason??"No timing";
      const group=groups.get(key)??{time,rows:[] as Comparison[],reason:time===undefined?reason:undefined};
      if(reason)group.rows.push({mark,reading:{name:assignee(mark.assignment!),reason}});
      for(const reading of readings)group.rows.push({mark,reading});
      groups.set(key,group);
    }
    return [...groups.values()].sort((a,b)=>(a.time??Infinity)-(b.time??Infinity));
  }
  return {windows,occurrence};
}

export function checkSummary(rows:Comparison[]){
  let inside=0,outside=0,estimates=0,gaps=0,dead=0,instructions=0;
  for(const {reading:r} of rows){
    if(r.dead)dead++;
    else if(r.reason)gaps++;
    else if(!r.position)instructions++;
    else if(r.position.kind==="interpolated")estimates++;
    else if(r.position.inside)inside++;
    else outside++;
  }
  return {inside,outside,estimates,gaps,dead,instructions};
}
