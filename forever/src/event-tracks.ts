import {ability,participant,type RecordEvent,type Evidence} from "./evidence.ts";
import type {Channel,EventMarks} from "./hud-channels.ts";

// A match is a recorded point, never a reconstructed cast or an aura lifetime.
// Split mixed searches before pinning so the icon and action always mean one thing.
export function eventGroups(rows:RecordEvent[]){
  const groups=new Map<string,RecordEvent[]>();
  for(const e of rows){
    const key=[e.type,ability(e),e.extraAbilityGameID??0,e.type.startsWith("worldmarker")?e.icon:""].join("/");
    const group=groups.get(key);
    if(group)group.push(e);else groups.set(key,[e]);
  }
  return [...groups.values()].sort((a,b)=>b.length-a.length||a[0].timestamp-b[0].timestamp);
}

type Format={
  title:(e:RecordEvent)=>string;
  kind:(type:string)=>string;
  unit:(e:RecordEvent,side:"source"|"target")=>string;
  value:(e:RecordEvent)=>string;
};
export function responsesTo(data:Evidence,first:RecordEvent){
  const [id,instance]=participant(first,"target");
  if(!first.extraAbilityGameID || id<=0)return [first];
  return data.events.filter(e=>e.type===first.type && e.extraAbilityGameID===first.extraAbilityGameID &&
    e.targetID===id && (e.targetInstance||1)===instance);
}

// In cast review the subject is one affected ability on one instance.
// Each record retains the spell and source that actually responded.
export function responseChannel(data:Evidence,first:RecordEvent,format:Format,spellName:(id:number)=>string):Channel{
  const spell=first.extraAbilityGameID;
  if(!spell)return eventChannel(data,[first],"Full pull",format);
  const events=responsesTo(data,first);
  const title=spellName(spell),subtitle=format.kind(first.type)+" · "+format.unit(first,"target");
  const ids=recordIndices(data,events),key="response/"+data.fight+"/"+ids.join(",");
  const items=events.map((e,i)=>{
    const t=e.timestamp-data.start,source=format.unit(e,"source"),response=ability(e);
    return {t,end:t,name:source,spell:response||undefined,record:ids[i],
      note:[response?spellName(response):"",title,subtitle].filter(Boolean).join(" · ")};
  });
  return {mode:"event",pull:data.fight,spell,marks:{key,title,subtitle,description:title+" · "+subtitle+" · Full pull",items}};
}

// Keep ordered identities, including equal timestamps and equal amounts.
// Never retain the whole export when leaving a pull.
function recordIndices(data:Evidence,group:RecordEvent[]){
  let index=0;
  return group.map(e=>{
    while(index<data.events.length&&data.events[index]!==e)index++;
    if(index>=data.events.length)throw Error("Track records must belong to this pull in log order");
    return index++;
  });
}

export function eventChannel(data:Evidence,group:RecordEvent[],context:string,format:Format,condition?:EventMarks["condition"]):Channel{
  if(!group.length||eventGroups(group).length!==1)throw Error("Choose one event type and ability");
  const first=group[0],spell=ability(first)||undefined;
  const marker=first.type.startsWith("worldmarker")&&typeof first.icon==="number"?first.icon:undefined;
  const title=format.title(first),kind=format.kind(first.type);
  function common(side:"source"|"target"){
    const key=participant(first,side);
    return key[0]>0&&group.every(e=>{
      const [id,n]=participant(e,side);
      return key[0]===id&&key[1]===n;
    })?format.unit(first,side):"";
  }
  const src=common("source"),dst=common("target");
  const subject=src&&dst&&src!==dst?src+" → "+dst:src||dst;
  const subtitle=[spell?kind:"",subject||group.length+" matches"].filter(Boolean).join(" · ");
  const description=[title,subtitle,context].filter(Boolean).join(" · ");
  const ids=recordIndices(data,group);
  const items=group.map((e,i)=>{
    const t=e.timestamp-data.start;
    const from=participant(e,"source")[0]>0?format.unit(e,"source"):"";
    const to=participant(e,"target")[0]>0?format.unit(e,"target"):"";
    const amount=format.value(e);
    const name=[amount,!dst&&to?to:!src?from:""].filter(Boolean).join(" · ");
    const who=from&&to&&from!==to?from+" → "+to:from||to;
    const delta=typeof e.amount!=="number"?undefined:e.type==="heal"?e.amount:e.type==="damage"?-e.amount:undefined;
    return {t,end:t,name,spell,marker,delta,record:ids[i],note:[title,spell?kind:"",who].filter(Boolean).join(" · ")};
  });
  const key="event/"+data.fight+"/"+ids.join(",");
  return {mode:"event",pull:data.fight,spell,marks:{key,title,subtitle:condition&&spell?kind:subtitle,description,items,marker,condition}};
}
