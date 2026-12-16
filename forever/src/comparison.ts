import type {HudData} from "./hud-data.ts";
import {ability,contributions,participant,type Contribution,type Evidence,type Metric} from "./evidence.ts";
import type {Interval} from "./hud-raid.ts";

export type Sample={stats:HudData;data:Evidence;external?:{title:string;code:string}};
export type Group="actor"|"spell"|"source"|"target";
export type Filters=Partial<Record<Group,string>>;
export type Anchor={key:string;spell:number;boss:string;kind:"start"|"release";n:number;a:number;b:number};
export type Series={sample:Sample;range:Interval;rows:Contribution[];total:number;pet:number;actor:number};
export type Pair={left:Series;right:Series;clipped:boolean;duration:number;offset:number;links?:Map<number,number>};

// Keys in a report are local. Only link identities observed exactly once
// on each side. In particular a pair of adds with the same entry is unsafe.
export function reportLinks(a:HudData,b:HudData){
  function index(s:HudData){
    const ids=new Map<string,number>();
    function add(id:number,unique=true){
      const key=s.identities?.[id];
      if(key)ids.set(key,unique&&!ids.has(key)?id:0);
    }
    for(const p of s.actors)add(p.id);
    for(const e of s.enemies??[])if(e.boss)add(e.actor,e.id===e.actor);
    return ids;
  }
  const right=index(b),links=new Map<number,number>();
  for(const [key,id] of index(a)){
    const peer=right.get(key);
    if(id&&peer)links.set(id,peer);
  }
  return links;
}

export function mappedFilters(filters:Filters,links:Map<number,number>){
  const out={...filters};
  for(const k of ["source","target","actor"] as const){
    if(!filters[k])continue;
    const [id,n]=filters[k].split("/").map(Number),peer=links.get(id);
    if(!peer||k!=="actor"&&n!==1)return;
    out[k]=k==="actor"?String(peer):peer+"/1";
  }
  return out;
}

// Never use a generated replay ID or a mob's name to pair a boss across
// attempts. Only a single, identified boss per report actor can anchor time.
export function sharedCasts(left:HudData,right:HudData,links?:Map<number,number>){
  function catalog(h:HudData,translation?:Map<number,number>){
    const hits=new Map<string,{boss:string;kind:Anchor["kind"];spell:number;times:number[]}>();
    for(const boss of h.enemies??[]){
      if(!boss.boss||h.enemies!.some(e=>e.actor===boss.actor&&e.id!==boss.id))continue;
      const u=h.combat.units[boss.id],actor=translation?translation.get(boss.actor):boss.actor;
      if(!u||!actor)continue;
      function add(spell:number,kind:Anchor["kind"],time:number){
        if(spell<=1)return;
        const key=[actor,kind,spell].join("/");
        let entry=hits.get(key);
        if(!entry)hits.set(key,entry={boss:boss.name,kind,spell,times:[]});
        entry.times.push(time);
      }
      for(const c of u.casts)add(c.spell,"start",c.start);
      for(const [t,id] of u.releases)add(id,"release",t);
    }
    return hits;
  }
  const a=catalog(left),b=catalog(right,links&&new Map([...links].map(([l,r])=>[r,l]))),out:Anchor[]=[];
  for(const [key,entry] of a){
    const other=b.get(key);
    if(!other)continue;
    const {boss,kind,spell}=entry;
    for(let i=0;i<Math.min(entry.times.length,other.times.length);i++)
      out.push({key:key+"/"+(i+1),boss,kind,spell,n:i+1,a:entry.times[i],b:other.times[i]});
  }
  return out.sort((x,y)=>x.a-y.a||x.b-y.b);
}

export function pairedPeriod(range:Interval,a:number,b:number,offset:number){
  // Offset is the second cast's local time minus the first one's. Limit
  // both clocks to observed combat and never pad the end of a wipe.
  const start=Math.max(0,range[0],-offset),end=Math.min(a,range[1],b-offset);
  if(start>end)return;
  return {a:[start,end] as Interval,b:[start+offset,end+offset] as Interval,
    clipped:start!==range[0]||end!==range[1],duration:end-start};
}

export function groupKey(group:Group,r:Contribution){
  if(group==="actor")return String(r.actor);
  if(group==="spell")return String(ability(r.event));
  return participant(r.event,group).join("/");
}
export function fits(r:Contribution,filters:Filters){
  for(const k in filters)if(groupKey(k as Group,r)!==filters[k as Group])return false;
  return true;
}
export function comparableUnit(s:Sample,key:string){
  const [id,n]=key.split("/").map(Number);
  return !!s.data.players[id]||!!s.stats.enemies?.some(m=>m.boss&&m.id===m.actor&&m.actor===id&&m.instance===n);
}
export function compare(a:Sample,b:Sample,metric:Metric,range:Interval,actors:readonly [number,number],offset=0,filters:Filters={},includePets=true):Pair|undefined{
  const links=b.external?reportLinks(a.stats,b.stats):undefined;
  const second=links?mappedFilters(filters,links):filters;
  if(!second||!links&&a.data.fight!==b.data.fight&&[filters.source,filters.target].some(k=>k&&(!comparableUnit(a,k)||!comparableUnit(b,k))))
    throw Error("Filtered unit cannot be identified across attempts");
  const match=pairedPeriod(range,a.data.duration,b.data.duration,offset);
  if(!match)return;
  function collect(sample:Sample,period:Interval,actor:number,filters:Filters):Series{
    if(actor&&!sample.stats.actors.some(p=>p.id===actor))throw Error("Selected player absent from pull "+sample.data.fight);
    const rows:Contribution[]=[];
    let total=0,pet=0;
    for(const r of contributions(sample.data,metric,period,actor)){
      if(!fits(r,filters))continue;
      if(metric!=="taken"&&sample.data.owners[r.event.sourceID??0]){
        if(!includePets)continue;
        pet+=r.value;
      }
      total+=r.value;rows.push(r);
    }
    return {sample,range:period,rows,total,pet,actor};
  }
  return {left:collect(a,match.a,actors[0],filters),right:collect(b,match.b,actors[1],second),duration:match.duration,clipped:match.clipped,offset,links};
}
export function pairedGroups(pair:Pair,group:Group){
  type Side={rows:Contribution[];value:number};
  const groups=new Map<string,{key:string;left:Side;right:Side}>();
  const cross=pair.left.sample.data.fight!==pair.right.sample.data.fight;
  const peer=pair.links&&new Map([...pair.links].map(([l,r])=>[r,l]));
  const separate=new Set<string>();
  for(const side of ["left","right"] as const){
    const {rows,sample}=pair[side];
    const common=new Set(sample.stats.enemies?.filter(m=>m.boss&&m.id===m.actor).map(m=>m.actor));
    for(const row of rows){
      let key=groupKey(group,row);
      // A repeated trash actor #1 isn't necessarily the same spawn next pull.
      if(peer&&group!=="spell"){
        const [id,n]=group==="actor"?[row.actor,1]:participant(row.event,group);
        const matched=side==="left"?pair.links!.has(id)&&id:peer.get(id);
        if(matched&&n===1)key=group==="actor"?String(matched):matched+"/1";
        else{key+="/"+side;separate.add(key);}
      }else if(cross&&(group==="source"||group==="target")){
        const [id]=participant(row.event,group);
        if(!sample.data.players[id]&&!common.has(id))key+="/"+sample.data.fight;
      }
      let part=groups.get(key);
      if(!part)groups.set(key,part={key,left:{rows:[],value:0},right:{rows:[],value:0}});
      part[side].rows.push(row);part[side].value+=row.value;
    }
  }
  const available=sidesForPlayers(pair);
  return Array.from(groups.values(),g=>{
    const id=Number(g.key.split("/")[0]);
    const player=group==="actor"||group!=="spell"&&!!(pair.left.sample.data.players[id]||pair.right.sample.data.players[id]);
    const unmatched=peer?separate.has(g.key):(player&&!available.has(id))||g.key.split("/").length>2||
      group==="actor"&&pair.left.actor!==pair.right.actor;
    return {...g,delta:unmatched?undefined:g.right.value-g.left.value};
  }).sort((x,y)=>Math.abs(y.delta??0)-Math.abs(x.delta??0)||
    y.left.value-x.left.value||x.key.localeCompare(y.key));
}
function sidesForPlayers(pair:Pair){
  const right=new Set(pair.right.sample.stats.actors.map(p=>p.id));
  return new Set(pair.left.sample.stats.actors.map(p=>p.id).filter(id=>right.has(id)));
}

export function comparisonBins(pair:Pair,limit:number){
  const step=[100,200,500,1000,2000,5000,10000,15000,30000,60000].find(n=>pair.duration<=n*limit)
    ??Math.ceil(pair.duration/Math.max(1,limit));
  const size=Math.max(1,Math.ceil(pair.duration/step));
  const bins=Array.from({length:size},(_,i)=>({from:i*step,to:i===size-1?pair.duration:(i+1)*step-1,left:0,right:0}));
  for(const side of ["left","right"] as const){
    const s=pair[side];
    for(const {event,value} of s.rows){
      const offset=event.timestamp-s.sample.data.start-s.range[0];
      bins[Math.min(size-1,Math.floor(offset/step))][side]+=value;
    }
  }
  return {bins,step};
}
export function perSecond(n:number,duration:number){
  return duration>0?n*1000/duration:undefined;
}
