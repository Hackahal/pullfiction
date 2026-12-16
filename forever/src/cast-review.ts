import type {DispelMatch} from "./dispel-history.ts";
import {castHistory,type Attempt} from "./cast-history.ts";
import type {RecordEvent} from "./evidence.ts";
import type {AuraLedger,AuraRun} from "./aura-ledger.ts";
import type {HudData} from "./hud-data.ts";
import type {Interval} from "./hud-raid.ts";

export type SpellCast=Attempt<RecordEvent>;
export type Dispel=DispelMatch&{run?:AuraRun;delay?:number;stack?:number};
export type CastReview=ReturnType<typeof castReview>;
export function castReview(ledger:AuraLedger,stats:HudData){
  const {data}=ledger;
  const attempts=castHistory(data.events,data.start,data.duration,id=>stats.combat.spells[id],
    (id,n)=>ledger.resolve(id,Number(n)||1)||id);
  const related=new Map<RecordEvent,SpellCast>();
  for(const a of attempts){
    for(const e of [a.start,a.release,a.interrupt,a.boundary])if(e)related.set(e,a);
  }
  const interrupts=attempts.filter(r=>r.interrupt).sort((a,b)=>a.interrupt!.timestamp-b.interrupt!.timestamp);
  const removed=new Map<number,AuraRun>();
  for(const effect of ledger.effects.values())for(const run of effect.runs){
    if(run.aura.last==="remove")removed.set(run.last,run);
    for(const i of run.changes)if(data.events[i].type.startsWith("remove"))removed.set(i,run);
  }
  const dispels:Dispel[]=ledger.dispels.map(d=>({...d})),cleared=new Map<RecordEvent,Dispel>();
  for(const row of dispels){
    cleared.set(row.event,row);
    const removal=row.removal;
    if(!removal)continue;
    cleared.set(removal,row);
    const run=row.run=removed.get(ledger.order.get(removal)!);
    if(removal.type.endsWith("stack"))row.stack=removal.stack;
    if(run?.aura.first==="apply")row.delay=removal.timestamp-data.start-run.aura.start;
  }
  return {attempts,interrupts,related,dispels,cleared};
}
export function eventOf(a:SpellCast){return (a.start??a.release??a.interrupt)!;}
// The cast row starts at the first event, while a channel row starts at
// release. Equal-time attempts are ambiguous and should open the list.
export function attemptAt(index:CastReview,ledger:AuraLedger,actor:number,spell:number,t:number,channel:boolean){
  let match:SpellCast|undefined;
  for(const a of index.attempts){
    if(a.spell!==spell||channel&&!a.channel)continue;
    const e=channel?a.release:a.start??a.release;
    if(!e||e.timestamp!==ledger.data.start+t||ledger.resolve(e.sourceID??0,e.sourceInstance)!==actor)continue;
    if(match)return;
    match=a;
  }
  return match;
}
export function outcome(a:SpellCast){
  if(a.interrupt)return a.channel?"Channel interrupted":a.start?"Interrupted":"No start";
  if(a.release)return "Released";
  return a.windup?.outcome==="death"?"Death":"Unconfirmed";
}
export function interruptDelay(a:SpellCast){
  const from=a.channel?a.release:a.start;
  return a.interrupt&&from?a.interrupt.timestamp-from.timestamp:undefined;
}
export function inWindow(e:RecordEvent,start:number,[lo,hi]:Interval){
  const t=e.timestamp-start;
  return t>=lo&&t<=hi;
}
