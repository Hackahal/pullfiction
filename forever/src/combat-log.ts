import {ability,type RecordEvent} from "./evidence.ts";
import {involves, type reviewSubject} from "./review-subject.ts";
import {outcome} from "./incoming.ts";

export const logKinds=["All","Damage","Healing","Casts","Auras","Deaths","Interrupts","Dispels"] as const;
export type LogKind=typeof logKinds[number];
export type LogFilter={kind:LogKind;search:string;spell:number};

function category(type:string):LogKind|undefined{
  switch(type){
    case "damage":return "Damage";
    case "heal":case "absorbed":return "Healing";
    case "cast":case "begincast":return "Casts";
    case "death":case "instakill":return "Deaths";
    case "interrupt":return "Interrupts";
    case "dispel":case "steal":return "Dispels";
    default:if(type.includes("buff"))return "Auras";
  }
}

// Index only on the first text query. Ordinary playback just moves an index
// through the sorted result array, including ties in their recorded order.
export function logIndex(events:RecordEvent[],describe:(e:RecordEvent)=>string){
  let text:string[]|undefined;
  return (filter:LogFilter,subject:ReturnType<typeof reviewSubject>,start:number,end:number)=>{
    const words=filter.search.toLowerCase().split(/\s+/).filter(Boolean);
    const ids=words.filter(w=>/^#?\d+$/.test(w)).map(w=>Number(w.replace("#","")));
    const terms=words.filter(w=>!/^#?\d+$/.test(w));
    if(terms.length&&!text)text=events.map(e=>describe(e).toLowerCase());
    return events.filter((e,i)=>{
      if(e.timestamp<start||e.timestamp>end||!involves(e,subject))return false;
      if(filter.kind!=="All"&&category(e.type)!==filter.kind)return false;
      const matches=(id:number)=>ability(e)===id||e.extraAbilityGameID===id;
      if(filter.spell&&!matches(filter.spell))return false;
      return ids.every(matches)&&terms.every(w=>text![i].includes(w));
    });
  };
}

export function logResult(e:RecordEvent,value:string,kind:string){
  if(e.type==="damage"||e.type==="heal"){
    const result=outcome(e);
    if(!e.amount&&["Miss","Absorb","Dodge","Parry","Immune","Full resist"].includes(result))return result;
    return value+(result.startsWith("Critical")?"!":"");
  }
  if(e.type==="absorbed")return "◈ "+value;
  if(e.type.endsWith("stack"))return (e.type.startsWith("remove")?"↓":"↑")+value;
  if(e.type.includes("buff")){
    const change=e.type.startsWith("remove")?"−":e.type.startsWith("refresh")?"↻":"+";
    return change+(e.type.endsWith("debuff")?"Debuff":"Buff");
  }
  switch(e.type){
    case "begincast":return "Casting";
    case "instakill":case "death":return "Died";
    case "interrupt":return "Kick";
    case "resourcechange":return Number(e.resourceChange)>0?"+"+value:value;
    default:return value||kind;
  }
}
