// browserQuery returns the single report directly, unlike report collections.
type Query=(doc:string,vars:Record<string,unknown>,version:string,signal:AbortSignal)=>Promise<any>;
type Context={query:Query;signal:AbortSignal;feeds:Map<string,unknown>};
export type Table="DamageDone"|"Healing"|"DamageTaken"|"Threat"|"Ranks"|"HealingRanks";
export function reportData(current:()=>Context){
  async function read(code:string,ids:number[],key:string,field:string,cancel:AbortSignal){
    if(!/^[a-zA-Z0-9]{16}$/.test(code)||!ids.length||ids.some(i=>!Number.isSafeInteger(i)||i<=0))throw Error("Invalid report selection.");
    const {feeds,query,signal}=current();
    const cache=key+"/"+code+"/"+ids.join(",");
    if(feeds.has(cache))return feeds.get(cache);
    const combined=AbortSignal.any([signal,cancel]);
    const response=await query(`query($code:String!,$fights:[Int]!){
      reportData{report(code:$code){${field}}}
    }`,{code,fights:ids},"forever",combined);
    combined.throwIfAborted();
    if(response)feeds.set(cache,response);
    return response;
  }
  return {
    async fightDetails(code:string,fight:number,cancel:AbortSignal){
      const r=await read(code,[fight],"details","playerDetails(fightIDs:$fights,includeCombatantInfo:true)",cancel);
      return r?.playerDetails;
    },
    async phases(code:string,fight:number,cancel:AbortSignal){
      const r=await read(code,[fight],"phases","fights(fightIDs:$fights){id phaseTransitions{id startTime}}",cancel);
      return r?.fights?.find((f:{id:number})=>f.id===fight)?.phaseTransitions??[];
    },
    async table(code:string,ids:number[],kind:Table,cancel:AbortSignal){
      if(kind==="Ranks"||kind==="HealingRanks"){
        const rank=(date:string)=>`rankings(fightIDs:$fights,playerMetric:${kind==="Ranks"?"dps":"hps"},compare:Parses,timeframe:${date})`;
        return read(code,ids,kind,"today:"+rank("Today")+" historical:"+rank("Historical"),cancel);
      }
      if(!["DamageDone","DamageTaken","Healing","Threat"].includes(kind))throw Error("Unsupported table.");
      const r=await read(code,ids,kind,`table(fightIDs:$fights,dataType:${kind})`,cancel);
      return r?.table?.data?.entries;
    }
  };
}
type Row=Record<string,any>;
const obj=(x:unknown):x is Row=>!!x&&typeof x==="object"&&!Array.isArray(x);
const numeric=(v:unknown):v is number=>typeof v==="number"&&Number.isFinite(v);
export function tableRows(raw:unknown){
  if(!Array.isArray(raw))return [];
  return raw.filter(obj).flatMap(r=>typeof r.name==="string"&&numeric(r.total)&&Number.isSafeInteger(r.id)&&r.id>0?
    [{id:r.id as number,name:r.name as string,total:r.total,active:numeric(r.activeTime)?r.activeTime:undefined}]:[]).sort((a,b)=>b.total-a.total);
}
export function rankRows(raw:unknown,fight:number,boss:number){
  type Score={pct:number;count?:number;bracket?:number};
  type Ranked={name:string;spec:string;role:string;realm:string;amount?:number;today?:Score;historical?:Score};
  const rows=new Map<string,Ranked>(),categories=new Set<string>();
  if(!obj(raw))return [];
  for(const period of ["historical","today"] as const){
    const results=raw[period]?.data;
    if(!Array.isArray(results))continue;
    const entry=results.find(f=>f?.fightID===fight&&f.encounter?.id===boss&&f.kill===1);
    if(!entry)continue;
    categories.add(JSON.stringify([entry.partition,entry.difficulty,entry.size]));
    for(const group of Object.values(entry.roles??{})){
      if(!obj(group)||!Array.isArray(group.characters))continue;
      for(const r of group.characters){
        if(!obj(r)||typeof r.name!=="string"||typeof r.class!=="string"||typeof r.spec!=="string"||
          !numeric(r.rankPercent)||r.rankPercent<0||r.rankPercent>100)continue;
        const realm=typeof r.server?.name==="string"?r.server.name:"";
        const key=JSON.stringify([r.name,r.class,r.spec,realm]);
        const row:Ranked=rows.get(key)??{name:r.name,spec:r.spec,role:r.class,realm,amount:numeric(r.amount)?r.amount:undefined};
        row[period]={pct:r.rankPercent,count:numeric(r.totalParses)?r.totalParses:undefined,bracket:numeric(r.bracketPercent)?r.bracketPercent:undefined};
        rows.set(key,row);
      }
    }
  }
  if(categories.size>1)throw Error("Published ranks use different partitions, difficulties or raid sizes.");
  return [...rows.values()].sort((a,b)=>(b.amount??0)-(a.amount??0));
}
