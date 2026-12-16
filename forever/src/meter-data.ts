import {ability,contributions,metrics,participant,type Contribution,type Evidence,type Metric} from "./evidence.ts";
import type {HudData} from "./hud-data.ts";
import {amountIn,type Interval} from "./hud-raid.ts";

export const meterMetrics={...metrics,deaths:"Deaths"};
export type MeterMetric=keyof typeof meterMetrics;
export type Member=HudData["actors"][number];
export type MeterScope="live"|"pull"|"range";

export function meterRange(scope:MeterScope,t:number,duration:number,range?:Interval):Interval{
  return scope==="range"&&range?range:[0,scope==="pull"?duration:t];
}

export function meterDeaths(actors:Member[],[start,end]:Interval,id?:number){
  return actors.flatMap(a=>id&&id!==a.id?[]:a.deaths.filter(t=>t>=start&&t<=end).map(t=>({actor:a,t})))
    .sort((a,b)=>b.t-a.t||a.actor.id-b.actor.id);
}

export function standings(actors:Member[],channel:MeterMetric,range:Interval){
  const rows=actors.map(actor=>({actor,n:channel==="deaths"?meterDeaths([actor],range).length:amountIn(actor[channel],range)}))
    .filter(r=>r.n>0).sort((a,b)=>b.n-a.n||a.actor.id-b.actor.id);
  const sum=rows.reduce((n,r)=>n+r.n,0);
  const count=channel==="casts"||channel==="interrupts"||channel==="dispels"||channel==="deaths";
  const seconds=(range[1]-range[0])/1000;
  return {rows,sum,count,seconds};
}

// Build an index only on demand. Hovering another player or following the
// clock reuses the same event attribution as the full breakdown.
export function meterIndex(data:Evidence,metric:Metric){
  const actors=new Map<number,Contribution[]>();
  for(const row of contributions(data,metric,[0,data.duration])){
    const list=actors.get(row.actor);
    if(list)list.push(row);else actors.set(row.actor,[row]);
  }
  return (id:number,[start,end]:Interval)=>{
    const spells=new Map<number,number>(),targets=new Map<string,number>();
    for(const {event,value} of actors.get(id)??[]){
      const t=event.timestamp-data.start;
      if(t<start)continue;
      if(t>end)break;
      const n=ability(event),[other,instance]=participant(event,metric==="taken"?"source":"target");
      spells.set(n,(spells.get(n)??0)+value);
      const key=other+"/"+instance;
      if(other)targets.set(key,(targets.get(key)??0)+value);
    }
    const top=<T>(values:Map<T,number>,count:number)=>[...values].sort((a,b)=>b[1]-a[1]).slice(0,count);
    return {spells:top(spells,4),targets:top(targets,3)};
  };
}

export function meterEase(elapsed:number){
  const p=Math.min(1,Math.max(0,elapsed/190));
  return 1-(1-p)**3;
}
