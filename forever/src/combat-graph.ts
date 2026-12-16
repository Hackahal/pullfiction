import {ability,contributions,participant,type Contribution,type Evidence} from "./evidence.ts";
import type {Interval} from "./hud-raid.ts";

export const rates={damage:"DPS",taken:"DTPS",healing:"HPS",shields:"APS",overheal:"OHPS"};
export type GraphMetric=keyof typeof rates;
export type GraphMode="rate"|"total"|"hits";
export type GraphSettings={metric:GraphMetric;mode:GraphMode;window:number};
export const defaults=(metric:GraphMetric="damage"):GraphSettings=>({metric,mode:"rate",window:5000});

export type GraphHit=Contribution & {t:number;spell:number;other:string};
const cache=new WeakMap<Evidence,Map<GraphMetric,GraphHit[]>>();
export function graphHits(data:Evidence,metric:GraphMetric){
  let index=cache.get(data);
  if(!index)cache.set(data,index=new Map());
  let hits=index.get(metric);
  if(!hits){
    hits=contributions(data,metric,[0,data.duration]).map(r=>({...r,t:r.event.timestamp-data.start,
      spell:ability(r.event),other:participant(r.event,metric==="taken"?"source":"target").join("/")}));
    index.set(metric,hits);
  }
  return hits;
}

export function graphSeries(hits:GraphHit[],prior:GraphHit[]=[]){
  const history=prior.length?[...prior,...hits]:hits;
  const sums=[0];
  for(const hit of history)sums.push(sums[sums.length-1]+hit.value);
  const total=sums[history.length]-sums[prior.length];
  function after(t:number){
    let lo=0,hi=history.length;
    while(lo<hi){
      const mid=(lo+hi)>>>1;
      if(history[mid].t<=t)lo=mid+1;else hi=mid;
    }
    return lo;
  }
  const at=(t:number)=>sums[Math.max(prior.length,after(t))]-sums[prior.length];
  // Only the rolling line sees history before the left edge. Zooming
  // must not change its value at a given moment.
  function rate(t:number,window:number){
    return (sums[after(t)]-sums[after(t-window)])*1000/window;
  }
  function nearest(t:number){
    const i=Math.max(0,after(t)-prior.length),left=hits[i-1],right=hits[i];
    return !right||left&&t-left.t<=right.t-t?left:right;
  }
  return {hits,history,total,at,rate,nearest,after};
}
export type GraphSeries=ReturnType<typeof graphSeries>;

export function graphSlice(all:GraphHit[],range:Interval,player:number,other:string){
  const hits:GraphHit[]=[],groups=new Map<number,GraphHit[]>(),targets=new Map<string,number>();
  const prior:GraphHit[]=[],previous=new Map<number,GraphHit[]>();
  for(const hit of all){
    if(player&&hit.actor!==player)continue;
    targets.set(hit.other,(targets.get(hit.other)??0)+hit.value);
    if(hit.t<=range[0]-30000||hit.t>range[1]||other&&hit.other!==other)continue;
    const before=hit.t<range[0],bucket=before?previous:groups;
    (before?prior:hits).push(hit);
    const id=player?hit.spell:hit.actor;
    const group=bucket.get(id);
    if(!group)bucket.set(id,[hit]);else group.push(hit);
  }
  const rows=Array.from(groups,([id,events])=>({id,series:graphSeries(events,previous.get(id))}))
    .sort((a,b)=>b.series.total-a.series.total||a.id-b.id);
  return {rows,series:graphSeries(hits,prior),targets:[...targets].sort((a,b)=>b[1]-a[1]).map(([id])=>id)};
}

export function graphAverage(amount:number,[start,end]:Interval){
  return end>start?amount*1000/(end-start):0;
}
export function graphRange(a:number,b:number,duration:number):Interval{
  const clamp=(n:number)=>Math.max(0,Math.min(duration,Math.round(n)));
  return [clamp(Math.min(a,b)),clamp(Math.max(a,b))];
}

// Use the largest individual event per screen column, never their sum.
// This also supplies the exact event for hover and click at dense zooms.
export function peakColumns(series:GraphSeries,[start,end]:Interval,width:number){
  const n=Math.max(1,Math.floor(width)),columns=Array<GraphHit|undefined>(n);
  for(const hit of series.hits){
    const x=Math.min(n-1,Math.floor((hit.t-start)*n/Math.max(1,end-start)));
    if(!columns[x]||columns[x]!.value<hit.value)columns[x]=hit;
  }
  return columns;
}

// Retain true peaks between samples, including events right at the end.
export function graphPoints(series:GraphSeries,[start,end]:Interval,mode:GraphMode,window:number,width:number){
  const points:[number,number][]=[];
  const span=Math.max(1,end-start),n=Math.max(1,Math.floor(width));
  let peak=0,peaks:ReturnType<typeof peakColumns>|undefined;
  if(mode==="hits"){
    peaks=peakColumns(series,[start,end],n);
    peaks.forEach((hit,i)=>{
      if(hit){points.push([i,hit.value]);peak=Math.max(peak,hit.value);}
    });
  }else if(mode==="total"){
    points.push([0,0]);
    let sum=0;
    for(const hit of series.hits){
      const x=(hit.t-start)*n/span;
      points.push([x,sum],[x,sum+=hit.value]);
    }
    points.push([n,sum]);peak=sum;
  }else{
    // Each event enters once and exits exactly one window later.
    const hits=series.history;
    let enter=0,exit=0,sum=0;
    while(enter<hits.length&&hits[enter].t<=start)sum+=hits[enter++].value;
    while(exit<enter&&hits[exit].t<=start-window)sum-=hits[exit++].value;
    peak=sum*1000/window;
    points.push([0,peak]);
    while(enter<hits.length||exit<hits.length){
      const t=Math.min(hits[enter]?.t??Infinity,(hits[exit]?.t??Infinity)+window);
      if(t>end)break;
      const x=(t-start)*n/span;
      points.push([x,sum*1000/window]);
      while(enter<hits.length&&hits[enter].t===t)sum+=hits[enter++].value;
      while(exit<hits.length&&hits[exit].t+window===t)sum-=hits[exit++].value;
      points.push([x,sum*1000/window]);peak=Math.max(peak,sum*1000/window);
    }
    points.push([n,sum*1000/window]);
  }
  return {points,peak,peaks};
}
