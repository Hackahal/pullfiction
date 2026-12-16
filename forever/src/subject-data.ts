import type {Cast, Release} from "./hud-combat.ts";
import type {Aura} from "./hud-combat.ts";
import type {Evidence} from "./evidence.ts";
import {isProtection} from "./raid-layout.ts";

export type Recipient={id:number;at:number;spell:number;kind:"cast"|"channel"|"last"};

// WCL records action recipients, not the unit's selected-target pointer.
// Keep the original instance key and never look ahead to a release.
// Simultaneous hits on several units cannot establish one recipient.
export function targetRecipient(source:number,releases:readonly Release[],ms:number,active?:Cast):Recipient|undefined{
  if(active?.target&&active.start<=ms&&ms<active.end)
    return active.target===source?undefined:{id:active.target,at:active.start,spell:active.spell,kind:active.channel?"channel":"cast"};
  let lo=0,hi=releases.length;
  while(lo<hi){
    const mid=(lo+hi)>>>1;
    if(releases[mid][0]<=ms)lo=mid+1;else hi=mid;
  }
  while(lo>0){
    const at=releases[lo-1][0];
    if(ms-at>=6000)return;
    let id=0,spell=0;
    while(lo>0&&releases[lo-1][0]===at){
      const [,n,to]=releases[--lo];
      if(!to||to===source)continue;
      if(id&&id!==to)return;
      id=to;spell=n;
    }
    if(id)return {id,at,spell,kind:"last"};
  }
}

export function recentHealth(data:Evidence,id:number,instance:number,ms:number){
  const end=data.start+ms,rows=data.events,events=[];
  let lo=0,hi=rows.length;
  while(lo<hi){
    const mid=(lo+hi)>>>1;
    if(rows[mid].timestamp<=end)lo=mid+1;else hi=mid;
  }
  for(let i=lo-1;i>=0&&events.length<6;i--){
    const e=rows[i];
    if(e.timestamp<end-5000)break;
    if(e.targetID===id&&(e.targetInstance||1)===instance&&e.amount&&
       (e.type==="heal"||e.type==="damage"||e.type==="absorbed"))events.push(e);
  }
  return events;
}

export function orderEffects(effects:Aura[],bosses:Set<number>){
  const rank=(a:Aura)=>bosses.has(a.source)?0:isProtection(a.spell)?1:a.last!=="unknown"?2:3;
  return effects.sort((a,b)=>rank(a)-rank(b)||b.start-a.start||a.spell-b.spell);
}
