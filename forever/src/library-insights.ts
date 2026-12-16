import type {Listing,RankingEntry} from "./library-wcl.mjs";
import {asChapter,closestWipe} from "./library-data.ts";

export function quantile(sorted:number[],q:number){
  if(!sorted.length)return undefined;
  const p=Math.max(0,Math.min(1,q))*(sorted.length-1);
  return sorted[Math.floor(p)]+(sorted[Math.ceil(p)]-sorted[Math.floor(p)])*(p%1);
}
export function distribution(entries:RankingEntry[],percentile=50){
  const groups=new Map<string,RankingEntry[]>();
  for(const entry of entries){
    if(!Number.isFinite(entry.amount))continue;
    const k=[entry.spec,entry.className].filter(Boolean).join(" ")||"Unclassified";
    if(!groups.has(k))groups.set(k,[]);
    groups.get(k)!.push(entry);
  }
  return [...groups].map(([label,rows])=>{
    rows.sort((a,b)=>a.amount-b.amount);
    const amounts=rows.map(r=>r.amount),p=(n:number)=>quantile(amounts,n/100)!;
    const value=p(percentile);
    const example=rows.filter(r=>r.fightID&&r.reportCode).reduce<RankingEntry|undefined>((best,r)=>
      !best||Math.abs(r.amount-value)<Math.abs(best.amount-value)?r:best,undefined);
    return {label,rows,value,example,min:p(0),low:p(25),median:p(50),high:p(75),max:p(100)};
  }).sort((a,b)=>b.value-a.value);
}

// Match duplicate uploads only with positive guild identity, the same boss,
// roster, outcome and nearly identical absolute times. Keep uncertain pulls.
export function attempts(reports:Listing[]){
  const seen=new Map<string,number[]>(),codes=new Set<string>();
  const result=[];
  for(const report of reports){
    if(codes.has(report.code))continue;
    codes.add(report.code);
    const g=report.guild;
    const actors=new Map(report.masterData?.actors.map(a=>[a.id,a]));
    for(const f of report.fights??[]){
      if(f.completeRaid||!(f.encounterID>0)||f.endTime<=f.startTime)continue;
      const start=report.startTime+f.startTime,end=report.startTime+f.endTime;
      const names=[...new Set(f.friendlyPlayers)].map(i=>actors.get(i)).filter(a=>a?.name).map(a=>a!.name+"@"+(a!.server??"")).sort();
      if(g?.server?.slug&&g.server.region?.slug&&names.length>=2&&names.length===new Set(f.friendlyPlayers).size){
        const id=JSON.stringify([g.name,g.server.slug,g.server.region.slug,f.encounterID,f.kill,names]).toLowerCase();
        const prior=seen.get(id)??[];
        if(prior.some((t,i)=>i%2===0&&Math.abs(start-t)<1500&&Math.abs(end-prior[i+1])<1500))continue;
        prior.push(start,end);seen.set(id,prior);
      }
      result.push({start,end,report,c:asChapter(f)});
    }
  }
  return result.sort((a,b)=>a.start-b.start);
}
export function progression(reports:Listing[]){
  const all=attempts(reports),groups=new Map<number,typeof all>();
  for(const row of all){
    const id=row.c.encounterID!;
    if(!groups.has(id))groups.set(id,[]);
    groups.get(id)!.push(row);
  }
  return [...groups].map(([boss,rows])=>{
    const kills=rows.filter(r=>r.c.kind==="Kill"),closest=closestWipe(rows.map(r=>r.c));
    const first=kills[0],best=rows.find(r=>r.c===closest);
    const fastest=kills.slice().sort((a,b)=>a.c.duration-b.c.duration)[0];
    return {boss,rows,first,best,fastest,kills:kills.length,rate:kills.length/rows.length,
      toFirst:first?rows.indexOf(first)+1:undefined};
  });
}
type ObjectRow=Record<string,any>;
const object=(o:unknown):o is ObjectRow=>!!o&&typeof o==="object"&&!Array.isArray(o);
const number=(...args:unknown[])=>args.find((n):n is number=>typeof n==="number"&&Number.isFinite(n));
const text=(...args:unknown[])=>args.find((n):n is string=>typeof n==="string"&&n.length>0);
const valid=(s:unknown):s is string=>typeof s==="string"&&/^[a-zA-Z0-9]{16}$/.test(s);
export function parseHistory(raw:unknown){
  if(!object(raw))return [];
  const rows=raw.ranks??raw.rankings??raw.data?.ranks;
  if(!Array.isArray(rows))return [];
  return rows.filter(object).flatMap(r=>{
    const amount=number(r.amount,r.bestAmount),date=number(r.startTime,r.killTime,r.report?.startTime);
    if(amount==null)return [];
    const code=r.report?.code??r.reportCode,fight=number(r.report?.fightID,r.fightID);
    return [{amount,date,code:valid(code)?code:undefined,fight:Number.isSafeInteger(fight)&&fight!>0?fight:undefined,
      duration:number(r.duration),ilvl:number(r.ilvl,r.itemLevel),spec:text(r.spec?.name,r.spec),guild:text(r.guild?.name,r.guild),
      historical:number(r.historicalPercent,r.historicalRankPercent),today:number(r.todayPercent,r.todayRankPercent),
      percentile:number(r.rankPercent,r.percent),historicalCount:number(r.historicalTotalParses,r.historicalParses),
      todayCount:number(r.todayTotalParses,r.todayParses),count:number(r.totalParses)}];
  }).sort((a,b)=>(b.date??0)-(a.date??0));
}
export function raceRows(raw:unknown,max:number,scope:"world"|"region"|"realm"="world"){
  const list=Array.isArray(raw)?raw:object(raw)?raw.guilds??raw.rankings??raw.data?.guilds??raw.data:undefined;
  if(!Array.isArray(list))return [];
  return list.filter(object).flatMap(r=>{
    const name=text(r.guild?.name,r.guildName,r.name),id=number(r.guild?.id,r.guildID,r.id);
    const kills=number(r.kills,r.bossesKilled,r.progress,r.killCount,Array.isArray(r.kills)?r.kills.length:undefined);
    if(!name||!Number.isInteger(kills)||kills!<0||kills!>max)return [];
    const rank=scope==="region"?number(r.regionRank,r.regionalRank,r.rank):scope==="realm"?number(r.realmRank,r.serverRank,r.rank):number(r.worldRank,r.rank);
    return [{name,id,rank,kills:kills!,pulls:number(r.pulls,r.pullCount),
      best:number(r.bestPercent,r.bestPercentage),boss:text(r.encounter?.name,r.boss?.name,r.encounterName),
      faction:r.guild?.faction??r.faction}];
  });
}
export function starRows(raw:unknown){
  if(!object(raw))return [];
  const rows=raw.allStars;
  if(!Array.isArray(rows))return [];
  return rows.filter(object).flatMap(r=>{
    const points=number(r.points);
    return points==null?[]:[{points,spec:text(r.spec?.name,r.spec),rank:number(r.rank),total:number(r.total),percent:number(r.rankPercent)}];
  });
}
