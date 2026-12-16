import type {Chapter} from "./raid.ts";
import {ability,participant,type Contribution,type Metric} from "./evidence.ts";
import type {Interval} from "./hud-raid.ts";

export type Group="player"|"spell"|"other";
export function groupKey(row:Contribution,group:Group,metric:Metric){
  if(group==="player")return String(row.actor);
  if(group==="spell")return String(ability(row.event));
  return participant(row.event,metric==="taken"?"source":"target").join("/");
}

// Full-pull bins never shift when the highlighted interval changes. Clip the
// total against individual timestamps, including events on either boundary.
export function series(rows:Contribution[],start:number,duration:number,group:Group,metric:Metric,key:string){
  const values=new Float64Array(Math.max(1,Math.ceil(duration/1000)));
  const matches:Contribution[]=[];
  for(const row of rows){
    if(key!=="all"&&groupKey(row,group,metric)!==key)continue;
    const t=row.event.timestamp-start;
    if(t<0||t>duration)continue;
    values[Math.min(values.length-1,Math.floor(t/1000))]+=row.value;
    matches.push(row);
  }
  return {values,selection:([a,b]:Interval)=>{
    const part=matches.filter(r=>r.event.timestamp>=start+a&&r.event.timestamp<=start+b);
    return {rows:part,total:part.reduce((sum,r)=>sum+r.value,0)};
  }};
}

function coverage(chapters:Chapter[],a:number,b:number){
  let end=a,total=0;
  for(const c of chapters){
    const from=Math.max(end,c.start),to=Math.min(b,c.start+c.duration);
    if(to>from){total+=to-from;end=to;}
  }
  return total;
}
export function runSplits(source:Chapter[]){
  const chapters=[...source].sort((a,b)=>a.start-b.start);
  const start=chapters[0]?.start??0,end=chapters.reduce((n,c)=>Math.max(n,c.start+c.duration),start);
  const available=chapters.filter(c=>!c.reason);
  const summary=(a:number,b:number)=>{
    const combat=coverage(chapters,a,b),elapsed=b-a;
    return {elapsed,combat,idle:elapsed-combat,unavailable:combat-coverage(available,a,b),
      wipes:chapters.filter(c=>c.kind==="Wipe"&&c.start>=a&&c.start<b).length};
  };
  let at=start;
  function split(b:number,kill?:Chapter){
    const row={...summary(at,b),kill,finish:b-start,first:available.find(c=>c.start>=at&&c.start<b)};
    at=b;
    return row;
  }
  const splits=chapters.filter(c=>c.kind==="Kill").sort((a,b)=>a.start+a.duration-b.start-b.duration)
    .map(c=>split(c.start+c.duration,c));
  if(at<end)splits.push(split(end));
  return {start,...summary(start,end),splits};
}

export type Point={x:number;y:number};
export function nearby(origin:Point,players:{id:number;point?:Point}[],radius:number){
  let unknown=0;
  const rows:{id:number;distance:number}[]=[];
  for(const {id,point} of players){
    if(!point){unknown++;continue;}
    const distance=Math.hypot(point.x-origin.x,point.y-origin.y);
    if(distance<=radius)rows.push({id,distance});
  }
  return {unknown,rows:rows.sort((a,b)=>a.distance-b.distance||a.id-b.id)};
}
