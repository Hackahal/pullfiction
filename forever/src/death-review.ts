import {ability,participant,type Evidence,type RecordEvent} from "./evidence.ts";
import type {HudData} from "./hud-data.ts";

export type Death={id:number;name:string;t:number;spell:number;source:number;instance:number};

// Let the pose settle for 750 ms. A resurrection starts a new life at
// exactly its timestamp, so stop on the last millisecond of this one.
export function deathReplayEnd(t:number,fallMs:number|undefined,duration:number,returnAt?:number){
  return Math.max(t,Math.min(duration,(returnAt??Infinity)-1,t+(fallMs??0)+750));
}

// Position by log time so a seek, pause or speed change gives the same frame.
// Each side has its own stack. Overlapping hits never cover one another.
export function deathCues(rows:RecordEvent[],victim:number,origin:number){
  const slots=[[] as number[],[] as number[]];
  return rows.flatMap(e=>{
    const kind=e.type;
    if(e.targetID!==victim||!e.amount||e.amount<=0||e.isFeign||
       (kind!=="damage"&&kind!=="heal"&&kind!=="absorbed"))return [];
    const at=e.timestamp-origin,side=kind==="damage"?0:1,stack=slots[side];
    let lane=stack.findIndex(end=>end<=at);
    if(lane===-1)lane=stack.length;
    const end=at+1150;
    stack[lane]=end;
    return [{at,end,lane,side,kind,amount:e.amount,spell:ability(e)}];
  });
}

// Use the HUD life boundaries, including its resurrection and duplicate-death
// handling. Never infer a killer from the last nearby damage event.
export function recordedDeaths(data:Evidence,players:Pick<HudData["actors"][number],"id"|"name"|"deaths">[]){
  const records=new Map<string,RecordEvent>();
  for(const e of data.events){
    if(e.isFeign||e.type!=="death"&&e.type!=="instakill")continue;
    const key=e.targetID+"/"+(e.timestamp-data.start);
    if(!records.has(key)||e.type==="death")records.set(key,e);
  }
  return players.flatMap(({id,name,deaths})=>deaths.map(t=>{
    const row=records.get(id+"/"+t);
    const [source,instance]=row?participant(row,"source"):[0,1];
    return {t,id,name,source,instance,spell:row?ability(row):0};
  })).sort((a,b)=>a.t-b.t);
}

// A short run of the same lethal ability is useful evidence of a shared
// problem. It doesn't establish that the same cast hit everyone.
export function deathGroups(items:Death[]){
  const groups:Death[][]=[];
  for(const item of items){
    const group=groups.at(-1),first=group?.[0];
    if(group&&first&&item.spell&&item.spell===first.spell&&item.t-first.t<=5000&&
      (item.spell!==1||item.source>0&&item.source===first.source&&item.instance===first.instance)){
      group.push(item);
    }else groups.push([item]);
  }
  return groups;
}

export function incomingSummary(rows:RecordEvent[],victim:number){
  let damage=0,healing=0,absorbed=0;
  const spells=new Map<number,{amount:number;hits:number;spell:number}>();
  for(const e of rows){
    if(e.targetID!==victim||!e.amount||e.amount<0)continue;
    if(e.type==="heal")healing+=e.amount;
    if(e.type==="absorbed")absorbed+=e.amount;
    if(e.type!=="damage")continue;
    damage+=e.amount;
    const spell=ability(e),entry=spells.get(spell)??{spell,amount:0,hits:0};
    entry.hits++;entry.amount+=e.amount;spells.set(spell,entry);
  }
  const main=[...spells.values()].sort((a,b)=>b.amount-a.amount)[0];
  return {damage,healing,absorbed,main};
}

export function victimHealth(e:RecordEvent,id:number){
  const target=e.targetID===id?e.targetResources??(e.resourceActor===2?e:undefined):undefined;
  const sample=target??(e.sourceID===id?e.sourceResources??(e.resourceActor===1?e:undefined):undefined);
  const hp=sample?.hitPoints,max=sample?.maxHitPoints;
  if(hp==null||max==null||max<=0||hp<0||hp>max)return;
  return {hp,max};
}
