import type {RankingEntry,RankingSearch} from "./library-wcl.mjs";

export type BoardPage={id:number;entries:RankingEntry[];more:boolean;error?:string};
type Query=(q:string,vars:Record<string,unknown>,version:string,signal:AbortSignal)=>Promise<{worldData?:Record<string,{rows?:unknown}|null>}>;
type Cache=Map<string,{time:number;task:Promise<BoardPage[]>}>;

// One request per metric. Keep the individual cursors separate: a quiet boss
// can be exhausted while the opening encounter still has hundreds of pages.
export function bossPages(query:Query,signal:AbortSignal,cache:Cache,ids:number[],search:RankingSearch,
  read:(result:unknown,search:RankingSearch)=>Pick<BoardPage,"entries"|"more">){
  const {partition,difficulty,size,region,page}=search;
  if(!ids.length||ids.some(id=>!Number.isSafeInteger(id)||id<=0)||!Number.isSafeInteger(page)||page<1)
    throw Error("Invalid boss page.");
  const guild=["speed","progress","execution"].includes(search.metric);
  const metric=search.metric==="tanks"?"dps":search.metric;
  const role=search.metric==="tanks"?"Tanks":search.className;
  const withRole=!guild&&!!role;
  const extras={...(search.serverSlug?{serverSlug:search.serverSlug}:{}),...(!guild&&search.specName?{specName:search.specName}:{})};
  const declarations=Object.keys(extras).map(k=>",$"+k+":String").join("");
  const args="metric:$metric,partition:$partition,difficulty:$difficulty,size:$size,serverRegion:$region,page:$page"+(withRole?",className:$role":"")+Object.keys(extras).map(k=>","+k+":$"+k).join("");
  const field=guild?"fightRankings":"characterRankings";
  const vars={partition,difficulty,size,region:region||null,page,metric,...extras,...(withRole?{role}:{})};
  const key=JSON.stringify([ids,vars]);
  const cached=cache.get(key);
  if(cached&&Date.now()-cached.time<120000)return cached.task;
  const aliases=ids.map(id=>`b${id}:encounter(id:${id}){rows:${field}(${args})}`).join("\n");
  const task=query(`query($metric:${guild?"Fight":"Character"}RankingMetricType!,$partition:Int!,$difficulty:Int!,$size:Int,$region:String,$page:Int!${withRole?",$role:String!":""}${declarations}){worldData{${aliases}}}`,vars,"forever",signal)
    .then(({worldData})=>ids.map(id=>{
      try{return {id,...read(worldData?.["b"+id]?.rows,{...search,metric,encounter:id})};}
      catch(e){return {id,entries:[],more:false,error:e instanceof Error?e.message:String(e)};}
    })).catch(e=>{cache.delete(key);throw e;});
  if(cache.size>=20)cache.delete(cache.keys().next().value!);
  cache.set(key,{time:Date.now(),task});
  return task;
}

export function progressRows(pages:BoardPage[]){
  const rows=new Map<string,{guild:RankingEntry;kills:Map<number,RankingEntry>}>();
  for(const {id,entries} of pages)for(const r of entries){
    const g=r.guild;
    const region=g?.region||r.region,realm=g?.server||r.server;
    const key=g?.id?"id:"+g.id:realm&&region&&r.name&&r.name!=="Unknown"?JSON.stringify([region,realm,r.name]).toLowerCase():"";
    if(!key)continue;
    let row=rows.get(key);
    if(!row){row={guild:r,kills:new Map()};rows.set(key,row);}
    const old=row.kills.get(id);
    if(!old||(r.killTime??Infinity)<(old.killTime??Infinity))row.kills.set(id,r);
  }
  return [...rows.values()].map(row=>({...row,last:Math.max(...[...row.kills.values()].map(k=>k.killTime??Infinity))}))
    .sort((a,b)=>b.kills.size-a.kills.size||a.last-b.last||a.guild.name.localeCompare(b.guild.name));
}

export function mergeReports<T extends {code:string}>(existing:T[],next:T[]){
  const rows=new Map(existing.map(r=>[r.code,r]));
  for(const r of next)if(!rows.has(r.code))rows.set(r.code,r);
  return [...rows.values()];
}
