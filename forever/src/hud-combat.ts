import {dispelHistory} from "./dispel-history.ts";
import {castHistory} from "./cast-history.ts";
export type SpellInfo={name:string;icon?:number;dispelType?:number;channel?:boolean;periodicSpells?:number[];areaCast?:string;areaDamage?:string;castMs?:number;durationMs?:number;cooldown?:import("./inspection.ts").Cooldown};
export type Aura={
  spell:number; source:number; harmful:boolean; start:number; end:number;
  first:"apply"|"refresh"|"stack"; last:"remove"|"death"|"reapply"|"unknown";
  dispelled?:"exact"|"adjacent";
  changes:[number,number][]; refresh:number[];
};
export type Cast={spell:number;start:number;end:number;outcome:"cast"|"interrupt"|"unknown"|"death"|"remove";target?:number;by?:number;expected?:number;channel?:boolean;hits?:number[];inferredHits?:number[]};
export type Release=[at:number,spell:number,target?:number];
export type ResponseEvent={kind:"interrupt"|"dispel";at:number;spell:number;by:number;action:number};
export type CombatUnit={responses?:ResponseEvent[];auras:Aura[];casts:Cast[];channels?:Cast[];releases:Release[]};
export type Combat={units:Record<number,CombatUnit>;names:Record<number,string>;spells:Record<number,SpellInfo>};
type Row=Record<string,unknown>&{timestamp:number};
const number=(n:unknown)=>typeof n==="number"&&Number.isSafeInteger(n)?n:0;

// The playback clock and the review ledger apply identical state transitions.
// Review also preserves the exact record that opened or closed each interval.
export function auraTracker(duration:number,notify?:(target:number,aura:Aura|undefined,event:Row,closed:boolean)=>void){
  const active=new Map<number,Map<string,Aura>>();
  function observe(target:number,source:number,spell:number,t:number,kind:string,e:Row,out?:Aura[]){
    if(!spell||!/^(apply|refresh|remove)(debuff|buff)(stack)?$/.test(kind))return;
    const harmful=kind.includes("debuff"),key=[source,spell,harmful,number(e.sourceInstance)||1].join("/");
    let list=active.get(target);
    if(!list)active.set(target,list=new Map());
    let aura=list.get(key);
    const stack=kind.endsWith("stack"),remove=kind.startsWith("remove");
    if(remove&&!stack){
      if(aura){aura.end=t;aura.last="remove";list.delete(key);}
      notify?.(target,aura,e,true);
      return;
    }
    if(aura && !stack && kind.startsWith("apply")){
      aura.end=t;aura.last="reapply";notify?.(target,aura,e,true);aura=undefined;
    }
    if(!aura){
      aura={spell,source,harmful,start:t,end:duration+1,first:stack?"stack":kind.startsWith("refresh")?"refresh":"apply",
        last:"unknown",changes:[],refresh:[]};
      out?.push(aura);
      list.set(key,aura);
    }
    if(kind.startsWith("refresh"))aura.refresh.push(t);
    const prior=aura.changes.at(-1)?.[1]??1;
    aura.changes.push([t,number(e.stack)||Math.max(1,prior+(stack?(remove?-1:1):0))]);
    notify?.(target,aura,e,false);
  }
  function death(target:number,t:number,e:Row){
    const list=active.get(target);
    if(!list)return;
    for(const a of list.values()){a.end=t;a.last="death";notify?.(target,a,e,true);}
    list.clear();
  }
  return {observe,death};
}

export function combatIndex(events:readonly import("./evidence.ts").RecordEvent[],start:number,duration:number,names:Record<number,string>,
  tracked:Set<number>,lookup?:(spell:number)=>SpellInfo|undefined,resolve:(id:number,instance:unknown)=>number=id=>id):Combat{
  const units:Combat["units"]={},spells:Combat["spells"]={};
  const {closed:dispelled}=dispelHistory(events);
  const auras=auraTracker(duration,dispelled.size?(_,a,e,closed)=>{
    if(closed&&a?.last==="remove"){
      const match=dispelled.get(e);
      if(match)a.dispelled=match;
    }
  }:undefined);
  for(const id of tracked){
    units[id]={auras:[],casts:[],releases:[]};
  }
  for(const e of events){
    const t=e.timestamp-start,source=resolve(number(e.sourceID),e.sourceInstance),target=resolve(number(e.targetID),e.targetInstance),kind=String(e.type);
    const spell=number(e.abilityGameID)||number((e.ability as {guid?:number})?.guid);
    const caster=units[source],victim=units[target];
    for(const id of [spell,number(e.extraAbilityGameID),number(e.killingAbilityGameID)])
      if(id>0&&!spells[id])spells[id]=lookup?.(id)??{name:id===1?"Melee":"Spell "+id};
    if(victim && (kind==="death"||kind==="instakill")&&!e.isFeign){
      auras.death(target,t,e);
    }
    const affected=number(e.extraAbilityGameID);
    if(victim&&affected&&(kind==="interrupt"||kind==="dispel"))
      (victim.responses??=[]).push({kind,at:t,spell:affected,by:source,action:spell});
    if(!spell)continue;
    if(caster&&kind==="cast")caster.releases.push(target>0?[t,spell,target]:[t,spell]);
    if(victim)auras.observe(target,source,spell,t,kind,e,victim.auras);
  }
  for(const row of castHistory(events,start,duration,id=>spells[id],resolve)){
    const e=row.start??row.release;
    if(!e)continue;
    const unit=units[resolve(number(e.sourceID),e.sourceInstance)];
    if(!unit)continue;
    if(row.windup)unit.casts.push(row.windup);
    if(row.channel)(unit.channels??=[]).push(row.channel);
  }
  for(const unit of Object.values(units))unit.channels?.sort((a,b)=>a.start-b.start);
  return {units,names,spells};
}

// Keep indices local to this mounted chapter. A seek costs one binary search
// and checks only intervals overlapping that second, including long buffs.
export function combatClock(unit:CombatUnit){
  const buckets=new Map<number,Aura[]>();
  for(const a of unit.auras)for(let s=Math.floor(a.start/1000);s*1000<a.end;s++){
    let list=buckets.get(s);
    if(!list)buckets.set(s,list=[]);
    list.push(a);
  }
  // All consumers share this index. A stack change, refresh or removal
  // can change what is visible without changing the number of active auras.
  const boundaries:number[]=[];
  for(const a of unit.auras){
    boundaries.push(a.start,a.end);
    for(const [at] of a.changes)if(at!==a.start)boundaries.push(at);
    for(const at of a.refresh)boundaries.push(at);
  }
  boundaries.sort((a,b)=>a-b);
  function auraVersion(t:number){
    let lo=0,hi=boundaries.length;
    while(lo<hi){
      const mid=(lo+hi)>>>1;
      if(boundaries[mid]<=t)lo=mid+1;else hi=mid;
    }
    return lo;
  }
  const spans=unit.channels?.length?[...unit.casts,...unit.channels].sort((a,b)=>a.start-b.start):unit.casts;
  const releases=unit.releases.filter(r=>r[1]!==1);
  function releasedAt(time:number){
    let lo=0,hi=releases.length;
    while(lo<hi){
      const mid=(lo+hi)>>>1;
      if(releases[mid][0]<=time)lo=mid+1;else hi=mid;
    }
    const r=releases[lo-1];
    if(!r||time-r[0]>=1500||releases[lo-2]?.[0]===r[0])return;
    // Never resurrect an older release after a shorter cast or channel.
    const stage=latest(time);
    if(stage&&(stage.start>=r[0]||stage.end>r[0]))return;
    return r;
  }
  function latest(time:number){
    let lo=0,hi=spans.length;
    while(lo<hi){
      const mid=(lo+hi)>>>1;
      if(spans[mid].start<=time)lo=mid+1;else hi=mid;
    }
    return spans[lo-1];
  }
  function interruptedAt(time:number){
    const c=latest(time);
    return c?.outcome==="interrupt"&&time>=c.end&&time<c.end+850?c:undefined;
  }
  function castAt(time:number){
    const last=latest(time);
    return last && time<last.end ? last : undefined;
  };
  return Object.assign((time:number)=>({
    auras:(buckets.get(Math.floor(time/1000))??[]).filter(a=>a.start<=time&&a.end>time),
    cast:castAt(time)
  }),{castAt,interruptedAt,releasedAt,auraVersion});
}

export function castProgress(cast:Cast,time:number){
  return cast.end<=cast.start?0:Math.min(1,Math.max(0,(time-cast.start)/(cast.end-cast.start)));
}

// An interrupted cast should never accelerate towards 100% as a result
// of knowing in advance that the player is about to interrupt it.
export function castDuration(c:Cast){
  const elapsed=c.end-c.start;
  // A completed channel can last until its shield breaks. The nominal
  // spell limit may be an hour even if the actual removal took seconds.
  if(c.channel&&c.outcome==="remove")return elapsed;
  return c.expected&&c.outcome!=="cast"?Math.max(c.expected,elapsed):elapsed;
}
export function castFill(c:Cast,time:number){
  const length=castDuration(c);
  const fraction=length>0?Math.max(0,Math.min(1,(Math.min(time,c.end)-c.start)/length)):0;
  return c.channel?1-fraction:fraction;
}

export function spellEvents(unit:CombatUnit){
  type Entry={t:number;end:number;spell:number;note:string;target?:number};
  const events:Entry[]=unit.casts.map(c=>({t:c.start,end:c.end,spell:c.spell,
    note:c.outcome==="cast"?"":c.outcome==="unknown"?"Unconfirmed":c.outcome==="interrupt"?"Interrupted":"Died"}));
  const finished=new Map<string,Entry[]>();
  for(const [i,c] of unit.casts.entries())if(c.outcome==="cast"){
    const key=c.spell+"/"+c.end;
    const list=finished.get(key);
    if(list)list.push(events[i]);else finished.set(key,[events[i]]);
  }
  for(const [t,spell,target] of unit.releases){
    let entry=finished.get(spell+"/"+t)?.shift();
    if(!entry){
      if(spell===1)continue;
      entry={t,end:t,spell,note:""};
      events.push(entry);
    }
    if(target)entry.target=target;
  }
  return events.sort((a,b)=>a.t-b.t);
}
