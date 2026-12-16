import {ability,participant,type RecordEvent,type Evidence} from "./evidence.ts";

const schools=["Physical","Holy","Fire","Nature","Frost","Shadow","Arcane"];
const names=Array.from({length:128},(_,mask)=>schools.filter((_,i)=>mask&(1<<i)).join(" / "));
export function schoolName(data:Evidence,e:RecordEvent){
  const mask=data.schools?.[ability(e)];
  return names[mask??0]||"Unknown school";
}

// Shared WCL codes match WoWAnalyzer src/game/HIT_TYPES.ts. Partial resists
// are evidenced by the amount. Preserve unclassified codes for inspection.
const outcomes:Record<number,string>={
  0:"Miss",1:"Hit",2:"Critical",3:"Absorb",4:"Block",5:"Critical block",
  7:"Dodge",8:"Parry",10:"Immune",14:"Full resist"
};
export function outcome(e:RecordEvent){
  if(e.hitType==null)return "Unknown outcome";
  if((e.hitType===16||e.hitType===17)&&(e.resisted??0)>0)
    return e.hitType===17?"Critical · partial resist":"Partial resist";
  return outcomes[e.hitType]??"Hit type "+e.hitType;
}
export function support(data:Evidence,e:RecordEvent){
  const src=e.sourceID??0,owner=data.owners[src]??src;
  if(!data.players[owner])return "Other / unknown";
  return owner===e.targetID?"Self":"External";
}
export type IncomingAxis="recipient"|"attacker"|"ability"|"school"|"outcome"|"healer"|"origin";
export type IncomingField="amount"|"unmitigatedAmount"|"mitigated"|"blocked"|"resisted"|"absorbed"|"overkill"|"overheal";
export type IncomingGroup={key:string;rows:RecordEvent[];total:number};
export function groupIncoming(data:Evidence,events:RecordEvent[],axis:IncomingAxis,field:IncomingField|"count"){
  const groups=new Map<string,IncomingGroup>();
  for(const e of events){
    const key=axis==="school"?schoolName(data,e):axis==="outcome"?outcome(e):axis==="origin"?support(data,e):
      axis==="recipient"?String(e.targetID):axis==="ability"?String(ability(e)):participant(e,"source").join("/");
    let g=groups.get(key);
    if(!g)groups.set(key,g={key,rows:[],total:0});
    g.rows.push(e);
    g.total+=field==="count"?1:e[field]??0;
  }
  return [...groups.values()].sort((a,b)=>b.total-a.total||b.rows.length-a.rows.length);
}
export function measured(rows:RecordEvent[],key:IncomingField){
  const entries=rows.filter(e=>Number.isFinite(e[key]));
  return {entries,total:entries.reduce((n,e)=>n+e[key]!,0)};
}

// A damage record and its shield attribution describe the same absorption.
// Only the damage amount enters DTPS. Only effective direct heals are
// subtracted from it, even when the recipient supplied their own shield.
export function incoming(data:Evidence,range:readonly [number,number],id?:number){
  const attacks:RecordEvent[]=[],heals:RecordEvent[]=[],shields:RecordEvent[]=[];
  for(const e of data.events){
    const t=e.timestamp-data.start;
    if(t<range[0])continue;
    if(t>range[1])break;
    if(!e.targetID||!data.players[e.targetID]||(id!==undefined&&e.targetID!==id))continue;
    if(e.type==="damage")attacks.push(e);
    else if(e.type==="heal")heals.push(e);
    else if(e.type==="absorbed")shields.push(e);
  }
  const self=heals.filter(e=>support(data,e)==="Self"),external=heals.filter(e=>support(data,e)==="External");
  const other=heals.filter(e=>support(data,e)==="Other / unknown");
  const taken=measured(attacks,"amount"),own=measured(self,"amount");
  const seconds=(range[1]-range[0])/1000;
  // Do not infer the effective amount from overkill, resists or armor.
  const complete=taken.entries.length===attacks.length&&own.entries.length===self.length;
  const rate=seconds>0&&attacks.length&&complete?(taken.total-own.total)/seconds:undefined;
  return {attacks,heals,shields,self,external,other,taken,own,rate,seconds};
}
