import {dispelHistory} from "./dispel-history.ts";
import {auraTracker,type Aura} from "./hud-combat.ts";
import type {HudData} from "./hud-data.ts";
import type {Interval} from "./hud-raid.ts";
import {ability,contributions,participant,type RecordEvent,type Evidence} from "./evidence.ts";

export type AuraRun={
  target:number;source:string;aura:Aura;first:number;last:number;changes:number[];until:number;
};
export type Unpaired={target:number;source:string;index:number};
export type Effect={spell:number;harmful:boolean;runs:AuraRun[];unpaired:Unpaired[]};
export type AuraLedger=ReturnType<typeof auraLedger>;
export const effectKey=(spell:number,harmful:boolean)=>spell+"/"+Number(harmful);

// Built only on demand. Ordinals, not timestamps, decide whether a hit came
// before an application, a removal, or death within a single millisecond.
export function auraLedger(data:Evidence,stats:HudData){
  const ids=new Map((stats.enemies??[]).map(u=>[u.actor+"/"+u.instance,u.id]));
  const players=new Set(stats.actors.map(p=>p.id));
  const resolve=(id:number,n=1)=>players.has(id)?id:ids.get(id+"/"+(n||1))??0;
  // An aura can target a pet, a trapped player object or an NPC that never
  // engages. These pull-local keys never become scene actors or pet owners.
  const otherTargets=new Map<number,{actor:number;instance:number}>();
  const byInstance=new Map<string,number>();
  const resolveAura=(id:number,n=1)=>resolve(id,n)||byInstance.get(id+"/"+(n||1))||0;
  const effects=new Map<string,Effect>(),byUnit=new Map<number,AuraRun[]>();
  const entries=new Map<Aura,AuraRun>();
  const order=new Map<RecordEvent,number>();
  const {dispels,closed:dispelled}=dispelHistory(data.events);
  let i=0,untracked=0;
  const tracker=auraTracker(data.duration,(target,aura,_,closed)=>{
    let run=aura&&entries.get(aura);
    if(!run){
      const event=data.events[i],source=participant(event,"source").join("/");
      const spell=ability(event),harmful=event.type.includes("debuff"),key=effectKey(spell,harmful);
      let effect=effects.get(key);
      if(!effect)effects.set(key,effect={spell,harmful,runs:[],unpaired:[]});
      if(!aura){effect.unpaired.push({source,target,index:i});return;}
      run={target,source,aura,first:i,last:data.events.length,changes:[],until:aura.start};
      entries.set(aura,run);
      effect.runs.push(run);
      let rows=byUnit.get(target);
      if(!rows)byUnit.set(target,rows=[]);
      rows.push(run);
    }
    run.until=data.events[i].timestamp-data.start;
    if(closed){
      run.last=i;
      const match=dispelled.get(data.events[i]);
      if(match&&run.aura.last==="remove")run.aura.dispelled=match;
    }else run.changes.push(i);
  });
  for(;i<data.events.length;i++){
    const e=data.events[i];
    order.set(e,i);
    if(!e.type.includes("buff")&&e.type!=="death"&&e.type!=="instakill")continue;
    const actor=e.targetID??0,instance=e.targetInstance||1,t=e.timestamp-data.start;
    let target=resolveAura(actor,instance);
    if(!target&&actor>0&&e.type.includes("buff")&&ability(e)){
      target=-(otherTargets.size+1);
      byInstance.set(actor+"/"+instance,target);
      otherTargets.set(target,{actor,instance});
    }
    if(!target){if(e.type.includes("buff"))untracked++;continue;}
    if(e.type==="death"||e.type==="instakill"){
      if(!e.isFeign)tracker.death(target,t,e);
    }else tracker.observe(target,resolve(e.sourceID??0,e.sourceInstance)||e.sourceID||0,ability(e),t,e.type,e);
  }
  function before(target:number,e:RecordEvent){
    const index=order.get(e);
    if(index===undefined)throw Error("Event does not belong to this pull");
    return (byUnit.get(target)??[]).filter(r=>r.first<index&&r.last>=index).map(run=>{
      const n=run.changes.findLastIndex(i=>i<index);
      return {run,stack:run.aura.changes[n][1],open:run.last===data.events.length&&run.changes.at(-1)!<index};
    });
  }
  return {effects,resolve,resolveAura,otherTargets,players,data,order,untracked,before,dispels};
}

export function clipEffect(ledger:AuraLedger,e:Effect,range:Interval,unit:(id:number)=>boolean,source=""):Effect{
  const match=(r:AuraRun|Unpaired)=>unit(r.target)&&(!source||source===r.source);
  const runs=e.runs.filter(r=>match(r)&&r.aura.start<=range[1]&&r.aura.end>=range[0]);
  const unpaired=e.unpaired.filter(r=>{
    const t=ledger.data.events[r.index].timestamp-ledger.data.start;
    return match(r)&&t>=range[0]&&t<=range[1];
  });
  return {...e,runs,unpaired};
}
export function mergeSpans(spans:Interval[]){
  const out:[number,number][]=[];
  for(const [a,b] of spans.sort((x,y)=>x[0]-y[0])){
    if(a>=b)continue;
    const last=out.at(-1);
    if(last&&last[1]>=a)last[1]=Math.max(last[1],b);
    else out.push([a,b]);
  }
  return out;
}
// Known intervals end at removal, replacement, death or the last positive
// observation. An open tail is drawn separately and excluded from measured time.
export function coverage(runs:AuraRun[],[start,end]:Interval){
  const spans=(known:boolean)=>mergeSpans(runs.map(r=>[Math.max(start,r.aura.start),Math.min(end,known?r.until:r.aura.end)]));
  const known=spans(true),possible=spans(false);
  const duration=(items:Interval[])=>items.reduce((sum,[a,b])=>sum+b-a,0);
  const ms=duration(known),open=duration(possible)-ms;
  let peak=0,refreshes=0,applies=0,partial=0;
  for(const r of runs){
    const a=r.aura;
    if(a.first!=="apply")partial++;
    else if(a.start>=start&&a.start<=end)applies++;
    refreshes+=a.refresh.filter(t=>t>=start&&t<=end).length;
    for(let i=0;i<a.changes.length;i++){
      const [t,n]=a.changes[i];
      if(t<=end&&(t>=start||(a.changes[i+1]?.[0]??a.end)>start))peak=Math.max(peak,n);
    }
  }
  return {known,possible,ms,open,peak,refreshes,applies,partial,ratio:end>start?ms/(end-start):undefined};
}
export function affected(effect:Effect,range:Interval){
  const groups=new Map<number,{runs:AuraRun[];unpaired:Unpaired[]}>();
  function get(target:number){
    let g=groups.get(target);
    if(!g)groups.set(target,g={runs:[],unpaired:[]});
    return g;
  }
  for(const r of effect.runs)get(r.target).runs.push(r);
  for(const r of effect.unpaired)get(r.target).unpaired.push(r);
  return [...groups].map(([target,g])=>({target,...g,...coverage(g.runs,range)}))
    .sort((a,b)=>b.ms-a.ms||b.runs.length-a.runs.length||a.target-b.target);
}
export function effectRecords(ledger:AuraLedger,e:Effect){
  const indices=new Set(e.unpaired.map(r=>r.index));
  for(const r of e.runs){
    for(const i of r.changes)indices.add(i);
    if(r.last<ledger.data.events.length)indices.add(r.last);
  }
  return [...indices].sort((a,b)=>a-b).map(i=>ledger.data.events[i]);
}
export type During="external"|"healing"|"taken"|"casts"|"damage"|"incoming";
export function during(ledger:AuraLedger,e:Effect,range:Interval,mode:During,includeOpen=false){
  const byTarget=new Map<number,AuraRun[]>();
  for(const r of e.runs){
    let rows=byTarget.get(r.target);
    if(!rows)byTarget.set(r.target,rows=[]);
    rows.push(r);
  }
  const metric=mode==="external"?"healing":mode==="incoming"?"damage":mode;
  let uncertain=0;
  const rows=contributions(ledger.data,metric,range).filter(({event,actor})=>{
    const id=mode==="damage"||mode==="casts"?ledger.resolve(event.sourceID??0,event.sourceInstance):
      ledger.resolveAura(event.targetID??0,event.targetInstance);
    if(!id||mode==="external"&&actor===id)return false;
    const index=ledger.order.get(event)!;
    let open=false;
    for(const r of byTarget.get(id)??[]){
      if(r.first>=index||r.last<=index)continue;
      if(r.aura.last!=="unknown"||index<=r.changes.at(-1)!)return true;
      open=true;
    }
    if(open)uncertain++;
    return open&&includeOpen;
  });
  return {metric,rows,uncertain};
}
