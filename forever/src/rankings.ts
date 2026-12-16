import type {Chapter} from "./raid.ts";
import {atTime,type HudData} from "./hud-data.ts";

export type Options={compare:"Parses"|"Rankings";timeframe:"Historical"|"Today";bracket:"overall"|"itemLevel"};
export const defaultRanks:Options={compare:"Parses",timeframe:"Today",bracket:"overall"};
export type Threshold={dps:number;percentile:number};
export type Reference={
  player:{name:string;className:string;server:string;spec:string;role:string;population:number;
    percentile:number|null;bracketPercentile:number|null;bracket:number|null;amount:number};
  curve:Threshold[]|null;note:string|null;
};
export type RankResult={version:1;recording:string;fight:number;options:Options;data:{
  category:{encounter:number;partition:number;difficulty:number;size:number};
  fetchedAt:number;references:Reference[];
}};
type Player=Pick<HudData["actors"][number],"role"|"name"|"id"|"damage">;
export function standing(players:Player[],t:number){
  const list=players.map(p=>({p,total:atTime(p.damage,t)?.[1]??0}));
  list.sort((a,b)=>b.total-a.total||a.p.id-b.p.id);
  let position=0;
  return list.map(({p,total},i)=>{
    if(!i||list[i-1].total!==total)position=i+1;
    return {player:p,total,position:total?position:undefined,dps:t>0?total*1000/t:undefined};
  });
}
const rate=(n:number)=>Number.isFinite(n)&&n>=0;
const percent=(n:number)=>rate(n)&&n<=100;
const realm=(name:string)=>name.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu,"");
export function realmOf(stats:Pick<HudData,"identities">,id:number){
  const identity=stats.identities?.[id];
  if(!identity)return "";
  const parts=JSON.parse(identity);
  return parts[0]==="Player"&&typeof parts[2]==="string"?parts[2]:"";
}

export function linkRanks(result:RankResult,chapter:Chapter,recording:string,stats:Pick<HudData,"actors"|"identities">){
  const {options,data}=result;
  if(result.version!==1||!recording||result.recording!==recording||result.fight!==chapter.id||
    chapter.kind!=="Kill"||!chapter.encounterID||data?.category?.encounter!==chapter.encounterID||
    chapter.difficulty!==undefined&&chapter.difficulty!==data.category.difficulty)
    throw Error("Rankings belong to a different recording, kill or difficulty.");
  const {partition,size,difficulty}=data.category;
  if(!Number.isSafeInteger(partition)||partition<=0||!Number.isSafeInteger(size)||size<=0||
    !Number.isSafeInteger(difficulty)||difficulty<0||!Number.isSafeInteger(data.fetchedAt)||data.fetchedAt<=0||
    !Number.isFinite(new Date(data.fetchedAt).getTime())||!Array.isArray(data.references)||data.references.length>100||
    !["Parses","Rankings"].includes(options?.compare)||!["Historical","Today"].includes(options.timeframe)||
    !["overall","itemLevel"].includes(options.bracket))throw Error("Invalid ranking category.");
  const matches=new Map<number,Reference[]>();
  for(const entry of data.references){
    const p=entry.player;
    if(!p||![p.name,p.className,p.server,p.spec,p.role].every(s=>typeof s==="string"&&s.length<150)
      ||!p.name||!p.className||!Number.isSafeInteger(p.population)||p.population<0||
      (p.bracket!==null&&(!Number.isSafeInteger(p.bracket)||p.bracket<1))||
      [p.percentile,p.bracketPercentile].some(v=>v!==null&&!percent(v))||
      (entry.note!==null&&typeof entry.note!=="string"))throw Error("Invalid player ranking.");
    const people=stats.actors.filter(a=>{
      if(a.name!==p.name||a.role!==p.className)return false;
      const server=realmOf(stats,a.id);
      return !server||!!p.server&&realm(server)===realm(p.server);
    });
    if(people.length!==1)continue;
    const id=people[0].id;
    const rows=matches.get(id)??[];rows.push(entry);matches.set(id,rows);
  }
  const linked=new Map<number,{entry:Reference;recorded:number|null;project?:(dps:number)=>number|undefined}>();
  for(const [id,rows] of matches){
    if(rows.length!==1)continue;
    const entry=rows[0],p=entry.player;
    const recorded=p.role==="healers"?null:options.bracket==="overall"?p.percentile:p.bracketPercentile;
    const project=p.role!=="healers"&&options.compare==="Rankings"&&options.timeframe==="Today"&&
      (options.bracket==="overall"||p.bracket!==null)&&p.population>=2&&entry.curve?curve(entry.curve):undefined;
    linked.set(id,{entry,recorded,project});
  }
  return linked;
}

// Sampled leaderboard pages can arrive out of order. Reject a changed
// distribution. Extrapolation beyond the sample would invent a percentile.
export function curve(points:Threshold[]){
  if(!Array.isArray(points)||points.length<2||points.length>2500||
    points.some(r=>!r||!rate(r.dps)||!percent(r.percentile)))return;
  const sorted=[...points].sort((a,b)=>a.dps-b.dps||a.percentile-b.percentile);
  if(sorted.some((r,i)=>i>0&&r.percentile<sorted[i-1].percentile))return;
  return (dps:number)=>{
    if(!rate(dps)||dps<sorted[0].dps||dps>sorted.at(-1)!.dps)return;
    let lo=0,hi=sorted.length;
    while(lo<hi){
      const mid=(lo+hi)>>>1;
      if(sorted[mid].dps<=dps)lo=mid+1;else hi=mid;
    }
    const a=sorted[lo-1],b=sorted[lo];
    if(a.dps===dps)return a.percentile;
    return a.percentile+(b.percentile-a.percentile)*(dps-a.dps)/(b.dps-a.dps);
  };
}
