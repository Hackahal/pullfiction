import {details,saveDraft,type Store} from "./plan-catalog.ts";
import {readStrategy,type Strategy} from "./plan-document.ts";

export type RaidPlan={kind:"raid";version:1;name:string;raid:number;sections:Strategy[]};
export type PlanFile=Strategy|RaidPlan;
export type RaidIndex={name:string;raid:number;key:string;bosses:number[]};
const prefix="forever.plan.raid.v1.";
export const sectionKey=(key:string,id:number)=>key+"."+id;
export const isRaid=(doc:PlanFile):doc is RaidPlan=>"kind" in doc&&doc.kind==="raid";

export function readFile(value:string):PlanFile{
  const doc=JSON.parse(value);
  if(doc?.kind!=="raid")return readStrategy(value,doc?.map,doc?.encounter);
  if(doc.version!==1||!Number.isSafeInteger(doc.raid)||typeof doc.name!=="string"||!doc.name.trim()||doc.name.length>256||
    !Array.isArray(doc.sections)||!doc.sections.length||doc.sections.length>64)throw Error("Invalid raid plan.");
  const sections=doc.sections.map((s:Strategy)=>readStrategy(JSON.stringify(s),s.map,s.encounter));
  if(new Set(sections.map((s:Strategy)=>s.encounter)).size!==sections.length)throw Error("Duplicate encounter.");
  return {version:1,kind:"raid",name:doc.name,raid:doc.raid,sections};
}

export function raidIndex(store:Store,trash=false){
  const rows:RaidIndex[]=[];
  for(let i=0;i<store.length;i++){
    const key=store.key(i)!;
    if(!key.startsWith(prefix)||!/^[a-f0-9-]{36}$/.test(key.slice(prefix.length)))continue;
    try{
      const {name,raid,bosses}=JSON.parse(store.getItem(key)!);
      if(Array.isArray(bosses)&&bosses.length&&typeof name==="string"&&(trash||!details(store,key).trash))rows.push({key,name,raid,bosses});
    }catch{ /* Leave damaged entries untouched. */ }
  }
  return rows;
}
export function readRaid(store:Store,row:RaidIndex):RaidPlan{
  return {kind:"raid",version:1,name:row.name,raid:row.raid,sections:row.bosses.map(id=>{
    const value=store.getItem(sectionKey(row.key,id))!;
    return readStrategy(value,JSON.parse(value).map,id);
  })};
}
// Each boss uses its own editor save and undo/import history. Only the small
// index is needed to choose a plan while playing back a multi-hour raid.
export function saveRaid(store:Store,doc:RaidPlan,key=prefix+crypto.randomUUID()){
  const valid=readFile(JSON.stringify(doc));
  if(!isRaid(valid))throw Error("Expected a raid plan.");
  const before=new Map<string,string|null>();
  const prior=JSON.parse(store.getItem(key)??"null") as RaidIndex|null;
  const bosses=valid.sections.map(s=>s.encounter);
  try{
    for(const s of valid.sections){
      const k=sectionKey(key,s.encounter),raw=JSON.stringify(s);
      const old=store.getItem(k);
      if(old===raw)continue;
      before.set(k,old);
      store.setItem(k,raw);
    }
    saveDraft(store,key,JSON.stringify({name:valid.name,raid:valid.raid,bosses}),Date.now(),!prior);
  }catch(e){
    for(const [k,v] of [...before].reverse())if(v===null)store.removeItem(k);else store.setItem(k,v);
    throw e;
  }
  for(const id of prior?.bosses??[])if(!bosses.includes(id)){
    store.removeItem(sectionKey(key,id));
    store.removeItem(sectionKey(key,id)+".backup");
  }
  return key;
}
