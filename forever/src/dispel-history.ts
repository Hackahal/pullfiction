import {casterKey} from "./cast-history.ts";
import {ability,type RecordEvent} from "./evidence.ts";

export type DispelMatch={event:RecordEvent;removal?:RecordEvent;match:"exact"|"adjacent"|"unpaired"|"ambiguous"};
export function dispelHistory(events:readonly RecordEvent[]){
  const last=new Map<string,number[]>(),dispels:DispelMatch[]=[];
  const closed=new Map<Record<string,unknown>,"exact"|"adjacent">();
  if(!events.some(e=>e.type==="dispel"))return {dispels,closed};
  // The dispel names its victim and effect, not its original caster.
  // Never pick between competing removals or reuse one for two dispels.
  for(let i=0;i<events.length;i++){
    const e=events[i];
    if(e.type==="removebuff"||e.type==="removedebuff"||e.type==="removebuffstack"||e.type==="removedebuffstack"){
      const k=casterKey(e,"target")+"/"+ability(e);
      const prior=last.get(k);
      if(prior?.length&&events[prior[0]].timestamp===e.timestamp)prior.push(i);
      else last.set(k,[i]);
    }else if(e.type==="dispel"){
      const row:DispelMatch={event:e,match:"unpaired"};
      dispels.push(row);
      if(!e.extraAbilityGameID||!e.targetID||e.targetID<1)continue;
      const k=casterKey(e,"target")+"/"+e.extraAbilityGameID;
      const candidates=(last.get(k)??[]).filter(n=>{
        const removal=events[n],dt=e.timestamp-removal.timestamp;
        const polarity=typeof e.isBuff!=="boolean"||e.isBuff===removal.type.startsWith("removebuff");
        return polarity&&(dt===0||dt===1&&n===i-1);
      });
      if(candidates.length!==1){
        if(candidates.length>1){row.match="ambiguous";last.delete(k);}
        continue;
      }
      const n=candidates[0],removal=events[n];
      last.set(k,last.get(k)!.filter(j=>j!==n));
      row.removal=removal;
      row.match=e.timestamp===removal.timestamp?"exact":"adjacent";
    }
  }
  for(const d of dispels)if(d.removal&&!d.removal.type.endsWith("stack")&&(d.match==="exact"||d.match==="adjacent"))
    closed.set(d.removal,d.match);
  return {dispels,closed};
}
