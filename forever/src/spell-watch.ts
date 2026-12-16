import type {AuraLedger,AuraRun} from "./aura-ledger.ts";
import {eventOf,interruptDelay,type SpellCast,type CastReview,type Dispel} from "./cast-review.ts";
import {ability,participant,type RecordEvent} from "./evidence.ts";
import type {Aura} from "./hud-combat.ts";
import {recoveryAt,type CooldownTrack} from "./cooldowns.ts";

// The leading edge of each icon is the time of the first observation.
// Each group starts at a fixed timestamp. A later event may join it, but
// must never move its anchor or increase its count before the event occurs.
export type WatchCast={item:SpellCast;at:number;group:number;target:number;recipient:number;release?:number};
export const slotMs=750;
export function watchedCasts(ledger:AuraLedger,casts:CastReview){
  const lanes=new Map<number,WatchCast[]>();
  const recipient=(e?:RecordEvent)=>e&&e.targetID&&e.targetID>0?ledger.resolve(...participant(e,"target"))||e.targetID:0;
  for(const item of casts.attempts){
    if(item.spell===1||!item.spell||!(item.start||item.release))continue;
    const event=eventOf(item),id=ledger.resolve(...participant(event,"source"));
    if(!id)continue;
    const at=event.timestamp-ledger.data.start;
    const lane=lanes.get(id)??[],previous=lane.at(-1);
    const group=previous&&at<previous.group+slotMs?previous.group:at;
    lane.push({item,at,group,target:recipient(item.start),recipient:recipient(item.release),
      release:item.release?item.release.timestamp-ledger.data.start:undefined});
    lanes.set(id,lane);
  }
  return lanes;
}
export function castGroups(rows:WatchCast[],first:number,last:number){
  const groups=new Map<number,WatchCast[]>();
  for(let i=first;i<=last;i++){
    const row=rows[i],g=groups.get(row.group);
    if(g)g.push(row);else groups.set(row.group,[row]);
  }
  return groups;
}
export function pastIndex(rows:readonly {at:number}[],t:number){
  let l=0,h=rows.length;
  while(l<h){
    const m=(l+h)>>>1;
    if(rows[m].at<=t)l=m+1;else h=m;
  }
  return l-1;
}
export function castAtTime(row:WatchCast,t:number){
  if(t<row.at)return;
  const released=row.release!==undefined&&t>=row.release;
  const stage=released?row.item.channel:row.item.windup;
  const target=released?row.recipient||row.target:row.target;
  const end=stage?.end??row.release??row.at;
  const active=!!stage&&t<stage.end;
  const state=active?stage!.channel?"Channeling":"Casting":stage?stage.outcome==="interrupt"?"Interrupted":
    stage.outcome==="death"?"Death":stage.outcome==="remove"?"Channel ended":"Unconfirmed":"Released";
  return {stage,active,end,state,target};
}
export function currentCast(rows:WatchCast[],last:number,t:number){
  // Instant abilities can occur during another cast. Keep the active bar.
  for(let i=last;i>=0;i--){
    const r=rows[i];
    if(!r.item.windup&&!r.item.channel)continue;
    if(castAtTime(r,t)?.active)return r;
    break;
  }
  return rows[last];
}

export type Response={kind:"interrupt"|"dispel";at:number;event:RecordEvent;item:SpellCast|Dispel;
  spell:number;action:number;delay?:number;note:string};
export function responses(ledger:AuraLedger,index:CastReview){
  const rows:Response[]=[];
  for(const item of index.interrupts){
    const event=item.interrupt!;
    rows.push({kind:"interrupt",at:event.timestamp-ledger.data.start,item,event,spell:item.spell,action:ability(event),
      delay:interruptDelay(item),note:item.channel?"Channel":item.start?"Cast":"No matching start"});
  }
  for(const item of index.dispels){
    const {event,delay}=item;
    rows.push({kind:"dispel",at:event.timestamp-ledger.data.start,item,event,spell:event.extraAbilityGameID??0,action:ability(event),delay,
      note:item.match==="ambiguous"?"Multiple removals":!item.removal?"Unpaired":
        item.stack!==undefined?"Stack lost":item.match==="adjacent"?"Likely removal":"Removed"});
  }
  return rows.sort((a,b)=>a.at-b.at||ledger.order.get(a.event)!-ledger.order.get(b.event)!);
}

export function timerAt(track:CooldownTrack,effects:readonly Aura[],t:number){
  const state=recoveryAt(track,t);
  const active=effects.filter(a=>a.start<=t&&t<a.end);
  const known=active.filter(a=>a.last!=="unknown");
  const until=active.length&&active.length===known.length?Math.max(...known.map(a=>a.end)):undefined;
  const remaining=state.remaining;
  // A passed base timer does not prove availability. A use before the pull
  // is relevant only when it can affect this pull or shares a timer.
  const source=state.source;
  const prior=source&&source.at<0;
  const elapsed=remaining===0&&source&&(!prior||!!recoveryAt(track,0).remaining);
  return {state,active:active.length,until,elapsed:!!elapsed};
}

// Different sources can coexist. Never add their stacks together. Unknown
// tails are distinguished from an interval bracketed by observations.
export function activeEffects(runs:AuraRun[],t:number){
  let unknown=0;
  const active:{run:AuraRun;stack:number}[]=[];
  for(const run of runs){
    if(run.aura.start>t||run.aura.end<=t)continue;
    if(t>run.until){unknown++;continue;}
    const stack=run.aura.changes.findLast(change=>change[0]<=t)?.[1];
    if(stack!==undefined)active.push({run,stack});
  }
  return {active,unknown};
}
